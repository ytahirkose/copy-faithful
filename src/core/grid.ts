import { cleanCellElement } from "./clean";
import { DEFAULT_MAX_CELLS, DEFAULT_MAX_COLS, DEFAULT_MAX_ROWS } from "./security";
import type {
  CellAlign,
  CellCoord,
  CellSection,
  ExtractedTableInternal,
  ExtractOptions,
  GridCell,
  TableGrid
} from "./types";

const ARIA_TABLE_ROLES = new Set(["table", "grid", "treegrid"]);

interface RawRowInfo {
  element: Element;
  section: CellSection;
  cells: Element[];
}

interface PlacedOrigin {
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
  cell: GridCell;
  element: Element;
}

export function isTableLikeElement(el: Element): boolean {
  if (el.tagName === "TABLE") return true;
  const role = el.getAttribute("role")?.toLowerCase();
  return role !== undefined && ARIA_TABLE_ROLES.has(role);
}

export function findClosestTable(node: Node | null): Element | null {
  let current: Node | null = node;
  while (current) {
    if (current.nodeType === 1 /* ELEMENT_NODE */) {
      const el = current as Element;
      if (isTableLikeElement(el)) return el;
    }
    if (current.parentNode) {
      current = current.parentNode;
    } else if ("host" in current && (current as ShadowRoot).host) {
      current = (current as ShadowRoot).host;
    } else {
      break;
    }
  }
  return null;
}

function getClosestAriaTable(el: Element): Element | null {
  let current: Element | null = el.parentElement;
  while (current) {
    const role = current.getAttribute("role")?.toLowerCase();
    if (role && ARIA_TABLE_ROLES.has(role)) return current;
    current = current.parentElement;
  }
  return null;
}

function parseSpanAttr(value: string | null, defaultVal: number): number {
  if (value === null) return defaultVal;
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed) || parsed < 0) return defaultVal;
  return parsed;
}

function parseAlign(value: string | null | undefined): CellAlign | undefined {
  switch (value?.toLowerCase().trim()) {
    case "left":
    case "start":
      return "left";
    case "center":
      return "center";
    case "right":
    case "end":
      return "right";
    default:
      return undefined;
  }
}

function detectCellAlign(cellEl: Element): CellAlign | undefined {
  const attrAlign = parseAlign(cellEl.getAttribute("align"));
  if (attrAlign) return attrAlign;

  const htmlEl = cellEl as HTMLElement;
  const inlineAlign = parseAlign(htmlEl.style?.textAlign);
  if (inlineAlign) return inlineAlign;

  if (cellEl.isConnected && typeof globalThis.getComputedStyle === "function") {
    try {
      const computed = globalThis.getComputedStyle(cellEl).textAlign;
      if (computed === "right" || computed === "end") {
        return "right";
      }
      // Skip UA stylesheet's default `th { text-align: center }` when there is no explicit align attr or inline style.
      if (computed === "center" && cellEl.tagName !== "TH") {
        return "center";
      }
    } catch {
      // Ignore getComputedStyle errors.
    }
  }
  return undefined;
}

function collectNativeRows(table: Element): RawRowInfo[] {
  const headRows: RawRowInfo[] = [];
  const bodyRows: RawRowInfo[] = [];
  const footRows: RawRowInfo[] = [];

  const pushRow = (tr: Element, section: CellSection): void => {
    const cells = Array.from(tr.children).filter(
      (child) => child.tagName === "TD" || child.tagName === "TH"
    );
    const info: RawRowInfo = { element: tr, section, cells };
    if (section === "head") headRows.push(info);
    else if (section === "foot") footRows.push(info);
    else bodyRows.push(info);
  };

  for (const child of Array.from(table.children)) {
    const tag = child.tagName;
    if (tag === "THEAD" || tag === "TBODY" || tag === "TFOOT") {
      const section: CellSection = tag === "THEAD" ? "head" : tag === "TFOOT" ? "foot" : "body";
      for (const rowChild of Array.from(child.children)) {
        if (rowChild.tagName === "TR") pushRow(rowChild, section);
      }
    } else if (tag === "TR") {
      pushRow(child, "body");
    }
  }

  return [...headRows, ...bodyRows, ...footRows];
}

function collectAriaRows(gridEl: Element): RawRowInfo[] {
  const rows: RawRowInfo[] = [];
  const candidates = Array.from(gridEl.querySelectorAll('[role="row"]'));

  for (const rowEl of candidates) {
    if (getClosestAriaTable(rowEl) !== gridEl) continue;

    const cells = Array.from(
      rowEl.querySelectorAll(
        '[role="columnheader"],[role="rowheader"],[role="cell"],[role="gridcell"]'
      )
    ).filter((cell) => cell.closest('[role="row"]') === rowEl);
    if (cells.length === 0) continue;

    const allColumnHeaders = cells.every(
      (cell) => cell.getAttribute("role")?.toLowerCase() === "columnheader"
    );
    const inHeaderGroup =
      rowEl.parentElement?.getAttribute("role")?.toLowerCase() === "rowgroup" && allColumnHeaders;
    const section: CellSection = allColumnHeaders || inHeaderGroup ? "head" : "body";
    rows.push({ element: rowEl, section, cells });
  }

  // Ensure header rows lead if DOM order matches standard ARIA grids.
  return rows;
}

function computeColAlignments(
  rows: readonly (readonly GridCell[])[],
  colCount: number
): (CellAlign | undefined)[] {
  const alignments: (CellAlign | undefined)[] = Array.from({ length: colCount }, () => undefined);
  for (let c = 0; c < colCount; c++) {
    let countsLeft = 0;
    let countsCenter = 0;
    let countsRight = 0;
    let headerAlign: CellAlign | undefined;

    for (const row of rows) {
      const cell = row[c];
      if (!cell || cell.spannedBy || !cell.align) continue;
      if (cell.isHeader && !headerAlign) headerAlign = cell.align;
      if (cell.section === "body") {
        if (cell.align === "right") countsRight++;
        else if (cell.align === "center") countsCenter++;
        else if (cell.align === "left") countsLeft++;
      }
    }

    if (countsRight > countsCenter && countsRight > countsLeft) alignments[c] = "right";
    else if (countsCenter > countsLeft && countsCenter > countsRight) alignments[c] = "center";
    else if (countsLeft > 0) alignments[c] = "left";
    else alignments[c] = headerAlign;
  }
  return alignments;
}

function createEmptyCell(section: CellSection): GridCell {
  return {
    text: "",
    section,
    isHeader: section === "head",
    rowSpan: 1,
    colSpan: 1,
    valueType: "auto"
  };
}

export function extractTableInternal(
  element: Element,
  options: ExtractOptions = {}
): ExtractedTableInternal {
  const maxRows = options.maxRows ?? DEFAULT_MAX_ROWS;
  const maxCols = options.maxCols ?? DEFAULT_MAX_COLS;
  const maxCells = options.maxCells ?? DEFAULT_MAX_CELLS;
  const pruneEmptyRows = options.pruneEmptyRows !== false;
  const pruneChromeOnlyColumns = options.pruneChromeOnlyColumns !== false;

  const isNative = element.tagName === "TABLE";
  const rawRows = isNative ? collectNativeRows(element) : collectAriaRows(element);

  let truncated = false;
  const sectionEndRow = new Map<CellSection, number>();
  for (let i = 0; i < rawRows.length && i < maxRows; i++) {
    sectionEndRow.set(rawRows[i]!.section, i);
  }
  if (rawRows.length > maxRows) {
    truncated = true;
  }

  const rowLimit = Math.min(rawRows.length, maxRows);
  const occupied = new Map<string, boolean>();
  const origins: PlacedOrigin[] = [];
  let maxColUsed = 0;
  let totalPlaced = 0;

  for (let r = 0; r < rowLimit; r++) {
    const rawRow = rawRows[r]!;
    let c = 0;

    for (const cellEl of rawRow.cells) {
      while (occupied.has(`${r}:${c}`)) c++;
      if (c >= maxCols || totalPlaced >= maxCells) {
        truncated = true;
        break;
      }

      const role = cellEl.getAttribute("role")?.toLowerCase();
      const rawRowSpan = isNative
        ? parseSpanAttr(cellEl.getAttribute("rowspan"), 1)
        : parseSpanAttr(cellEl.getAttribute("aria-rowspan"), 1);
      const rawColSpan = isNative
        ? parseSpanAttr(cellEl.getAttribute("colspan"), 1)
        : parseSpanAttr(cellEl.getAttribute("aria-colspan"), 1);

      const sectionEnd = sectionEndRow.get(rawRow.section) ?? r;
      const desiredRowSpan = rawRowSpan === 0 ? sectionEnd - r + 1 : rawRowSpan;
      const rowSpan = Math.max(1, Math.min(desiredRowSpan, rowLimit - r));
      const colSpan = Math.max(1, Math.min(rawColSpan === 0 ? 1 : rawColSpan, maxCols - c));

      if (c + rawColSpan > maxCols || r + desiredRowSpan > maxRows) {
        truncated = true;
      }

      const cleaned = cleanCellElement(cellEl, options);
      const isHeader =
        rawRow.section === "head" ||
        cellEl.tagName === "TH" ||
        role === "columnheader" ||
        role === "rowheader";
      const align = detectCellAlign(cellEl);

      const gridCell: GridCell = {
        text: cleaned.text,
        section: rawRow.section,
        isHeader,
        rowSpan,
        colSpan,
        valueType: cleaned.valueType
      };
      if (cleaned.links.length > 0) gridCell.links = cleaned.links;
      if (align) gridCell.align = align;
      if (cleaned.chromeOnly) gridCell.chromeOnly = true;

      origins.push({ row: r, col: c, rowSpan, colSpan, cell: gridCell, element: cellEl });

      for (let dr = 0; dr < rowSpan; dr++) {
        for (let dc = 0; dc < colSpan; dc++) {
          occupied.set(`${r + dr}:${c + dc}`, true);
          totalPlaced++;
        }
      }

      if (c + colSpan > maxColUsed) maxColUsed = c + colSpan;
      c += colSpan;
    }

    if (totalPlaced >= maxCells && r + 1 < rowLimit) {
      truncated = true;
      break;
    }
  }

  // Decide which rows and columns to keep (pruning chrome-only rows and columns).
  const keepRows = new Array<boolean>(rowLimit).fill(true);
  if (pruneEmptyRows) {
    for (let r = 0; r < rowLimit; r++) {
      const rowOrigins = origins.filter((o) => o.row === r);
      if (rowOrigins.length > 0 && rowOrigins.every((o) => o.cell.chromeOnly === true)) {
        keepRows[r] = false;
      }
    }
  }

  const keepCols = new Array<boolean>(maxColUsed).fill(true);
  if (pruneChromeOnlyColumns) {
    const hasKeptBodyOrFoot = rawRows
      .slice(0, rowLimit)
      .some((row, idx) => keepRows[idx] && row.section !== "head");

    for (let col = 0; col < maxColUsed; col++) {
      const colOrigins = origins.filter((o) => keepRows[o.row] && o.col === col && o.colSpan === 1);
      if (colOrigins.length === 0) continue;

      if (hasKeptBodyOrFoot) {
        const bodyCells = colOrigins.filter((o) => o.cell.section === "body");
        const footCells = colOrigins.filter((o) => o.cell.section === "foot");
        const bodyIsChromeOnly =
          bodyCells.length > 0
            ? bodyCells.every((o) => o.cell.chromeOnly === true)
            : footCells.length > 0 && footCells.every((o) => o.cell.chromeOnly === true);
        const footIsSafeToDrop = footCells.every(
          (o) => o.cell.chromeOnly === true || o.cell.text === ""
        );
        if (bodyIsChromeOnly && footIsSafeToDrop) {
          // Ensure header cell for this column does not contain real data text unless it's blank/chrome.
          const headSingle = colOrigins.filter((o) => o.cell.section === "head");
          const headersOkToDrop =
            headSingle.length === 0 ||
            headSingle.every(
              (o) =>
                o.cell.chromeOnly === true ||
                o.cell.text === "" ||
                /^(select|actions?)$/i.test(o.cell.text)
            );
          if (headersOkToDrop) {
            keepCols[col] = false;
          }
        }
      } else if (colOrigins.every((o) => o.cell.chromeOnly === true)) {
        keepCols[col] = false;
      }
    }
  }

  const rowMap: number[] = [];
  const keptRowSections: CellSection[] = [];
  for (let r = 0; r < rowLimit; r++) {
    if (keepRows[r]) {
      rowMap[r] = keptRowSections.length;
      keptRowSections.push(rawRows[r]!.section);
    } else {
      rowMap[r] = -1;
    }
  }

  const colMap: number[] = [];
  let newColCount = 0;
  for (let c = 0; c < maxColUsed; c++) {
    if (keepCols[c]) {
      colMap[c] = newColCount++;
    } else {
      colMap[c] = -1;
    }
  }

  const newRowCount = keptRowSections.length;
  const matrix: GridCell[][] = Array.from({ length: newRowCount }, (_, r) =>
    Array.from({ length: newColCount }, () => createEmptyCell(keptRowSections[r]!))
  );

  const cellMap = new Map<Element, CellCoord>();

  for (const origin of origins) {
    const keptRowsForOrigin: number[] = [];
    for (let r = origin.row; r < origin.row + origin.rowSpan; r++) {
      if (keepRows[r] && rowMap[r] !== undefined && rowMap[r]! >= 0) {
        keptRowsForOrigin.push(rowMap[r]!);
      }
    }
    const keptColsForOrigin: number[] = [];
    for (let c = origin.col; c < origin.col + origin.colSpan; c++) {
      if (keepCols[c] && colMap[c] !== undefined && colMap[c]! >= 0) {
        keptColsForOrigin.push(colMap[c]!);
      }
    }

    if (keptRowsForOrigin.length === 0 || keptColsForOrigin.length === 0) continue;

    const targetRow = keptRowsForOrigin[0]!;
    const targetCol = keptColsForOrigin[0]!;
    const newRowSpan = keptRowsForOrigin.length;
    const newColSpan = keptColsForOrigin.length;

    const placedCell: GridCell = {
      ...origin.cell,
      rowSpan: newRowSpan,
      colSpan: newColSpan
    };

    matrix[targetRow]![targetCol] = placedCell;
    cellMap.set(origin.element, {
      row: targetRow,
      col: targetCol,
      rowSpan: newRowSpan,
      colSpan: newColSpan
    });

    for (let dr = 0; dr < newRowSpan; dr++) {
      for (let dc = 0; dc < newColSpan; dc++) {
        if (dr === 0 && dc === 0) continue;
        matrix[targetRow + dr]![targetCol + dc] = {
          text: placedCell.text,
          section: placedCell.section,
          isHeader: placedCell.isHeader,
          rowSpan: 1,
          colSpan: 1,
          valueType: placedCell.valueType,
          spannedBy: { row: targetRow, col: targetCol }
        };
      }
    }
  }

  let headerRowCount = 0;
  for (let r = 0; r < newRowCount; r++) {
    if (keptRowSections[r] === "head") headerRowCount++;
    else break;
  }

  const colAlignments = computeColAlignments(matrix, newColCount);

  return {
    grid: {
      rows: matrix,
      rowCount: newRowCount,
      colCount: newColCount,
      headerRowCount,
      colAlignments,
      truncated
    },
    cellMap
  };
}

export function extractTable(element: Element, options?: ExtractOptions): TableGrid {
  return extractTableInternal(element, options).grid;
}

export function clipGrid(
  grid: TableGrid,
  minRow: number,
  maxRow: number,
  minCol: number,
  maxCol: number,
  includeHeaders = false
): TableGrid {
  const clampedMinCol = Math.max(0, minCol);
  const clampedMaxCol = Math.min(grid.colCount - 1, maxCol);
  const clampedMinRow = Math.max(0, minRow);
  const clampedMaxRow = Math.min(grid.rowCount - 1, maxRow);

  if (clampedMinCol > clampedMaxCol || clampedMinRow > clampedMaxRow) {
    return {
      rows: [],
      rowCount: 0,
      colCount: 0,
      headerRowCount: 0,
      colAlignments: [],
      truncated: grid.truncated
    };
  }

  const selectedIndices: number[] = [];
  if (includeHeaders && clampedMinRow >= grid.headerRowCount && grid.headerRowCount > 0) {
    for (let r = 0; r < grid.headerRowCount; r++) {
      selectedIndices.push(r);
    }
  }
  for (let r = clampedMinRow; r <= clampedMaxRow; r++) {
    selectedIndices.push(r);
  }

  const colCount = clampedMaxCol - clampedMinCol + 1;
  const rowCount = selectedIndices.length;
  const sourceIndexToNewRow = new Map<number, number>();
  for (let i = 0; i < selectedIndices.length; i++) {
    sourceIndexToNewRow.set(selectedIndices[i]!, i);
  }

  const outRows: GridCell[][] = [];
  const emittedOrigin = new Map<string, { row: number; col: number }>();

  for (let nr = 0; nr < rowCount; nr++) {
    const srcR = selectedIndices[nr]!;
    const srcRow = grid.rows[srcR]!;
    const outRow: GridCell[] = [];

    for (let nc = 0; nc < colCount; nc++) {
      const srcC = clampedMinCol + nc;
      const cell = srcRow[srcC]!;
      const originR = cell.spannedBy ? cell.spannedBy.row : srcR;
      const originC = cell.spannedBy ? cell.spannedBy.col : srcC;
      const originKey = `${originR}:${originC}`;
      const existing = emittedOrigin.get(originKey);

      if (existing) {
        outRow.push({
          text: cell.text,
          section: cell.section,
          isHeader: cell.isHeader,
          rowSpan: 1,
          colSpan: 1,
          valueType: cell.valueType,
          spannedBy: existing
        });
        continue;
      }

      const originCell = grid.rows[originR]![originC]!;
      const endSrcR = originR + originCell.rowSpan - 1;
      const endSrcC = originC + originCell.colSpan - 1;

      let spanR = 1;
      for (let probe = nr + 1; probe < rowCount; probe++) {
        const probeSrcR = selectedIndices[probe]!;
        if (probeSrcR <= endSrcR && sourceIndexToNewRow.has(probeSrcR)) {
          spanR++;
        } else {
          break;
        }
      }
      const spanC = Math.min(endSrcC, clampedMaxCol) - srcC + 1;

      const promoted: GridCell = {
        ...originCell,
        rowSpan: Math.max(1, spanR),
        colSpan: Math.max(1, spanC)
      };
      delete promoted.spannedBy;

      emittedOrigin.set(originKey, { row: nr, col: nc });
      outRow.push(promoted);
    }
    outRows.push(outRow);
  }

  let headerRowCount = 0;
  for (let nr = 0; nr < rowCount; nr++) {
    if (selectedIndices[nr]! < grid.headerRowCount) headerRowCount++;
    else break;
  }

  const colAlignments = computeColAlignments(outRows, colCount);

  return {
    rows: outRows,
    rowCount,
    colCount,
    headerRowCount,
    colAlignments,
    truncated: grid.truncated
  };
}
