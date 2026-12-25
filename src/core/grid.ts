import {
  cleanCellElement,
  hasWord,
  isIgnored,
  isNotRendered,
  readHeaderButtonLabel
} from "./clean";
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
  /** The row group a rowspan cannot leave. */
  group: Element;
  /** Takes its place in the layout, where a rowspan can cross it, but is not copied. */
  ignored: boolean;
  /** Read on demand: a table can have far more rows than are copied. */
  cells: () => Element[];
}

interface PlacedOrigin {
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
  cell: GridCell;
  element: Element;
}

/** A `<table role="presentation">` only positions things on the page: it holds no data. */
export function isTableLikeElement(el: Element): boolean {
  const role = el.getAttribute("role")?.toLowerCase();
  if (el.tagName === "TABLE") return role !== "presentation" && role !== "none";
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

function parseAlign(value: string | null | undefined, isRtl: () => boolean): CellAlign | undefined {
  switch (value?.toLowerCase().trim()) {
    case "left":
      return "left";
    case "center":
      return "center";
    case "right":
      return "right";
    case "start":
      return isRtl() ? "right" : "left";
    case "end":
      return isRtl() ? "left" : "right";
    default:
      return undefined;
  }
}

function detectCellAlign(cellEl: Element): CellAlign | undefined {
  const isRtl = (): boolean =>
    cellEl.isConnected && globalThis.getComputedStyle?.(cellEl).direction === "rtl";
  const attrAlign = parseAlign(cellEl.getAttribute("align"), isRtl);
  if (attrAlign) return attrAlign;

  const htmlEl = cellEl as HTMLElement;
  const inlineAlign = parseAlign(htmlEl.style?.textAlign, isRtl);
  if (inlineAlign) return inlineAlign;

  if (cellEl.isConnected && typeof globalThis.getComputedStyle === "function") {
    try {
      const computed = globalThis.getComputedStyle(cellEl).textAlign;
      if (computed === "right" || computed === "end") return parseAlign(computed, isRtl);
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

/** Rows and row groups the user cannot see (filtered out, collapsed) or that opted out. */
function isRowSkipped(row: Element, options: ExtractOptions): boolean {
  return isNotRendered(row, options) || isIgnored(row, options);
}

/** A leading row of column labels, as most tables without a <thead> have. */
function isLabelRow(row: RawRowInfo): boolean {
  const cells = row.cells();
  return (
    cells.length > 0 &&
    cells.every((cell) => cell.tagName === "TH" && !/^row/i.test(cell.getAttribute("scope") ?? ""))
  );
}

/**
 * Virtualised grids reuse their elements, so after scrolling the DOM order is not the order on
 * screen. The ARIA index is.
 */
function sortByAriaIndex<T>(items: T[], elementOf: (item: T) => Element, attribute: string): T[] {
  const indexed = items.map((item) => ({
    item,
    index: Number.parseInt(elementOf(item).getAttribute(attribute) ?? "", 10)
  }));
  if (indexed.some(({ index }) => Number.isNaN(index))) return items;
  return indexed.sort((a, b) => a.index - b.index).map(({ item }) => item);
}

function collectNativeRows(
  table: Element,
  options: ExtractOptions,
  isRowWanted?: (row: Element) => boolean
): RawRowInfo[] {
  // Without a rowspan no row moves the cells of another, so unwanted rows need no look at all.
  const canDrop = isRowWanted !== undefined && table.querySelector("[rowspan]") === null;
  let labelRowsOver = false;
  const leadingRows = new Set<Element>();
  const rows: Record<CellSection, RawRowInfo[]> = { head: [], body: [], foot: [] };

  const pushRow = (tr: Element, section: CellSection, group: Element): void => {
    if (canDrop && section !== "head" && labelRowsOver && !isRowWanted?.(tr)) return;
    if (isNotRendered(tr, options)) return;
    const ignored = isIgnored(tr, options);
    if (!ignored && section === "body" && tr.querySelector(":scope > td")) labelRowsOver = true;
    if (!labelRowsOver) leadingRows.add(tr);
    const cells = (): Element[] =>
      Array.from(tr.children).filter(
        (child) =>
          (child.tagName === "TD" || child.tagName === "TH") && !isNotRendered(child, options)
      );
    rows[section].push({ element: tr, section, group, ignored, cells });
  };

  for (const child of Array.from(table.children)) {
    const tag = child.tagName;
    if (tag === "THEAD" || tag === "TBODY" || tag === "TFOOT") {
      if (isRowSkipped(child, options)) continue;
      const section: CellSection = tag === "THEAD" ? "head" : tag === "TFOOT" ? "foot" : "body";
      for (const rowChild of Array.from(child.children)) {
        if (rowChild.tagName === "TR") pushRow(rowChild, section, child);
      }
    } else if (tag === "TR") {
      pushRow(child, "body", table);
    }
  }

  if (rows.head.length === 0) {
    const labelRows = rows.body.findIndex(
      (row) => !row.ignored && (!isLabelRow(row) || !leadingRows.has(row.element))
    );
    for (let r = 0; r < labelRows; r++) rows.body[r]!.section = "head";
  }

  return [...rows.head, ...rows.body, ...rows.foot];
}

function collectAriaRows(gridEl: Element, options: ExtractOptions): RawRowInfo[] {
  const rows: RawRowInfo[] = [];
  const skippedParents = new Map<Element, boolean>();
  const isInsideSkipped = (el: Element | null): boolean => {
    if (!el || el === gridEl) return false;
    let skipped = skippedParents.get(el);
    if (skipped === undefined) {
      skipped = isRowSkipped(el, options) || isInsideSkipped(el.parentElement);
      skippedParents.set(el, skipped);
    }
    return skipped;
  };

  for (const rowEl of Array.from(gridEl.querySelectorAll('[role="row"]'))) {
    if (getClosestAriaTable(rowEl) !== gridEl) continue;
    if (isNotRendered(rowEl, options) || isInsideSkipped(rowEl.parentElement)) continue;

    const cells = Array.from(
      rowEl.querySelectorAll(
        '[role="columnheader"],[role="rowheader"],[role="cell"],[role="gridcell"]'
      )
    ).filter((cell) => cell.closest('[role="row"]') === rowEl && !isNotRendered(cell, options));
    if (cells.length === 0) continue;

    const allColumnHeaders = cells.every(
      (cell) => cell.getAttribute("role")?.toLowerCase() === "columnheader"
    );
    rows.push({
      element: rowEl,
      section: allColumnHeaders ? "head" : "body",
      group: gridEl,
      ignored: isIgnored(rowEl, options),
      cells: () => sortByAriaIndex(cells, (cell) => cell, "aria-colindex")
    });
  }
  return sortByAriaIndex(rows, (row) => row.element, "aria-rowindex");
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

/**
 * With `isRowWanted`, only the matching rows and the header rows are read. The rest still take part
 * in the layout, because a rowspan above moves the cells of the rows below.
 */
export function extractTableInternal(
  element: Element,
  options: ExtractOptions = {},
  isRowWanted?: (row: Element) => boolean
): ExtractedTableInternal {
  const maxRows = options.maxRows ?? DEFAULT_MAX_ROWS;
  const maxCells = options.maxCells ?? DEFAULT_MAX_CELLS;
  const maxCols = Math.min(options.maxCols ?? DEFAULT_MAX_COLS, maxCells);
  const pruneEmptyRows = options.pruneEmptyRows !== false;
  const pruneChromeOnlyColumns = options.pruneChromeOnlyColumns !== false;

  const isNative = element.tagName === "TABLE";
  const rawRows = isNative
    ? collectNativeRows(element, options, isRowWanted)
    : collectAriaRows(element, options);

  let truncated = false;
  let rowLimit = 0;
  let wantedCount = 0;
  const wanted: boolean[] = [];
  const groupEnd = new Map<Element, number>();
  for (let r = 0; r < rawRows.length; r++) {
    const row = rawRows[r]!;
    groupEnd.set(row.group, r);
    wanted[r] =
      !row.ignored && (!isRowWanted || row.section === "head" || isRowWanted(row.element));
    if (!wanted[r]) continue;
    if (wantedCount >= maxRows) {
      wanted[r] = false;
      truncated = true;
      continue;
    }
    wantedCount++;
    rowLimit = r + 1;
  }

  // busyUntil[c]: the first row in which column c is free again after a rowspan.
  const busyUntil: number[] = [];
  const placed: Omit<PlacedOrigin, "cell">[] = [];
  let maxColUsed = 0;
  let wantedPlaced = 0;

  for (let r = 0; r < rowLimit; r++) {
    const rawRow = rawRows[r]!;
    const placedBefore = placed.length;
    const colsBefore = maxColUsed;
    let c = 0;

    for (const cellEl of rawRow.cells()) {
      while ((busyUntil[c] ?? 0) > r) c++;
      if (c >= maxCols) {
        truncated = true;
        break;
      }

      const prefix = isNative ? "" : "aria-";
      const rawRowSpan = parseSpanAttr(cellEl.getAttribute(`${prefix}rowspan`), 1);
      const rawColSpan = parseSpanAttr(cellEl.getAttribute(`${prefix}colspan`), 1) || 1;
      if (c + rawColSpan > maxCols) truncated = true;

      const rowsLeft = Math.min(rowLimit, (groupEnd.get(rawRow.group) ?? r) + 1) - r;
      const rowSpan = Math.max(1, rawRowSpan === 0 ? rowsLeft : Math.min(rawRowSpan, rowsLeft));
      const colSpan = Math.min(rawColSpan, maxCols - c);

      for (let dc = 0; dc < colSpan; dc++) {
        busyUntil[c + dc] = Math.max(busyUntil[c + dc] ?? 0, r + rowSpan);
      }
      maxColUsed = Math.max(maxColUsed, c + colSpan);

      if (wanted.slice(r, r + rowSpan).includes(true)) {
        placed.push({ row: r, col: c, rowSpan, colSpan, element: cellEl });
      }
      c += colSpan;
    }

    if (!wanted[r]) continue;
    // Stop at a whole row, so that what is left is a smaller table and not one full of holes.
    if (wantedPlaced > 0 && (wantedPlaced + 1) * maxColUsed > maxCells) {
      truncated = true;
      placed.length = placedBefore;
      maxColUsed = colsBefore;
      rowLimit = r;
      break;
    }
    wantedPlaced++;
  }

  const origins: PlacedOrigin[] = placed.map((origin) => {
    const { element: cellEl } = origin;
    const { section, ignored } = rawRows[origin.row]!;
    const cleaned = ignored
      ? { text: "", links: [], valueType: "auto" as const, chromeOnly: true }
      : cleanCellElement(cellEl, options);
    const role = cellEl.getAttribute("role")?.toLowerCase();
    const align = detectCellAlign(cellEl);

    const cell: GridCell = {
      text: cleaned.text,
      section,
      isHeader:
        section === "head" ||
        cellEl.tagName === "TH" ||
        role === "columnheader" ||
        role === "rowheader",
      rowSpan: origin.rowSpan,
      colSpan: origin.colSpan,
      valueType: cleaned.valueType
    };
    if (cleaned.links.length > 0) cell.links = cleaned.links;
    if (align) cell.align = align;
    if (cleaned.chromeOnly) cell.chromeOnly = true;
    return { ...origin, rowSpan: Math.min(origin.rowSpan, rowLimit - origin.row), cell };
  });

  // A column without any other name is named by the button in its header.
  const namedCols = new Set<number>();
  const namedByButton = new Set<GridCell>();
  const isNamed = (o: PlacedOrigin): boolean => o.colSpan === 1 && namedCols.has(o.col);
  for (const o of origins) {
    if (o.cell.section === "head" && o.colSpan === 1 && hasWord(o.cell.text)) namedCols.add(o.col);
  }
  for (const o of origins) {
    if (o.cell.section !== "head" || hasWord(o.cell.text) || isNamed(o)) continue;
    if (rawRows[o.row]!.ignored || isIgnored(o.element, options)) continue;
    const label = readHeaderButtonLabel(o.element, options);
    if (!label) continue;
    o.cell.text = label;
    delete o.cell.chromeOnly;
    namedByButton.add(o.cell);
    if (o.colSpan === 1) namedCols.add(o.col);
  }

  // Decide which rows and columns to keep (pruning chrome-only rows and columns).
  const keepRows = wanted.slice(0, rowLimit);
  if (pruneEmptyRows) {
    const chromeOnlyRows = new Map<number, boolean>();
    for (const o of origins) {
      chromeOnlyRows.set(o.row, o.cell.chromeOnly === true && chromeOnlyRows.get(o.row) !== false);
    }
    for (const [r, chromeOnly] of chromeOnlyRows) {
      if (chromeOnly) keepRows[r] = false;
    }
    // Virtual lists reserve space with an empty <tr>.
    const covered = new Set<number>();
    for (const o of origins) {
      for (let r = o.row; r < o.row + o.rowSpan; r++) covered.add(r);
    }
    for (let r = 0; r < rowLimit; r++) {
      if (!covered.has(r)) keepRows[r] = false;
    }
  }

  const keepCols = new Array<boolean>(maxColUsed).fill(true);
  if (pruneChromeOnlyColumns) {
    const hasKeptBodyOrFoot = rawRows
      .slice(0, rowLimit)
      .some((row, idx) => keepRows[idx] && row.section !== "head");

    const originsByCol = new Map<number, PlacedOrigin[]>();
    for (const o of origins) {
      if (!keepRows[o.row] || o.colSpan !== 1) continue;
      const list = originsByCol.get(o.col);
      if (list) list.push(o);
      else originsByCol.set(o.col, [o]);
    }

    for (const [col, colOrigins] of originsByCol) {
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
                namedByButton.has(o.cell) ||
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

/** Reads a `<table>` or an element with `role="table"`, `"grid"` or `"treegrid"`. */
export function extractTable(element: Element, options?: ExtractOptions): TableGrid {
  return extractTableInternal(element, options).grid;
}

/** Cuts out a part of a grid. The indexes start at 0 and include both ends. */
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
