import { isIgnored } from "./clean";
import { clipGrid, extractTableInternal, findClosestTable, isTableLikeElement } from "./grid";
import type { ExtractOptions, TableGrid } from "./types";

interface ComposedRangeLike {
  startContainer: Node;
  startOffset: number;
  endContainer: Node;
  endOffset: number;
  collapsed?: boolean;
}

type SelectionWithComposedRanges = Selection & {
  getComposedRanges?: (options?: { shadowRoots?: readonly ShadowRoot[] }) => StaticRange[];
};

export interface SelectionExtraction {
  grid: TableGrid;
  table: Element;
  cellCount: number;
}

export function isEditableContext(node: Node | null): boolean {
  let current: Node | null = node;
  while (current) {
    if (current.nodeType === 1 /* ELEMENT_NODE */) {
      const el = current as HTMLElement;
      const tag = el.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
      if (el.isContentEditable) return true;
    }
    current = parentAcrossShadow(current);
  }
  return false;
}

export function parentAcrossShadow(node: Node): Node | null {
  return node.parentNode ?? (node as Partial<ShadowRoot>).host ?? null;
}

function getRangesFromSelection(
  selection: Selection,
  shadowRoots: readonly ShadowRoot[] | undefined
): ComposedRangeLike[] {
  const extended = selection as SelectionWithComposedRanges;
  // getComposedRanges() returns one range only. Firefox has one per cell for Ctrl+click selections.
  if (selection.rangeCount < 2 && typeof extended.getComposedRanges === "function") {
    try {
      const composed = extended.getComposedRanges({ shadowRoots: shadowRoots ?? [] });
      if (composed.length > 0) {
        return composed.filter((r) => !r.collapsed);
      }
    } catch {
      // Fallback to getRangeAt for older or partially implemented engines.
    }
  }

  const ranges: ComposedRangeLike[] = [];
  for (let i = 0; i < selection.rangeCount; i++) {
    const r = selection.getRangeAt(i);
    if (!r.collapsed) ranges.push(r);
  }
  return ranges;
}

function toLiveRangeIfSameRoot(range: ComposedRangeLike): Range | null {
  if ("intersectsNode" in range && typeof (range as Range).intersectsNode === "function") {
    return range as Range;
  }
  if (typeof document === "undefined" || typeof document.createRange !== "function") {
    return null;
  }
  try {
    if (range.startContainer.getRootNode() === range.endContainer.getRootNode()) {
      const live = document.createRange();
      live.setStart(range.startContainer, range.startOffset);
      live.setEnd(range.endContainer, range.endOffset);
      return live;
    }
  } catch {
    return null;
  }
  return null;
}

interface ResolvedRange extends ComposedRangeLike {
  /** Created once: browsers update every live range on each DOM change. */
  live: Range | null;
}

function resolveRange(range: ComposedRangeLike): ResolvedRange {
  const { startContainer, startOffset, endContainer, endOffset } = range;
  return {
    startContainer,
    startOffset,
    endContainer,
    endOffset,
    live: toLiveRangeIfSameRoot(range)
  };
}

function rangeIntersectsNode(range: ResolvedRange, node: Element): boolean {
  const { live } = range;
  if (live) {
    try {
      return live.intersectsNode(node);
    } catch {
      // Fall through to boundary check.
    }
  }

  // Fallback for cross-root StaticRanges (e.g. start in light DOM, end inside ShadowRoot).
  const start = range.startContainer;
  const end = range.endContainer;
  if (start === node || end === node) return true;
  if (node.contains(start) || node.contains(end)) return true;

  try {
    const startChild =
      start.nodeType === 1 && range.startOffset < start.childNodes.length
        ? start.childNodes[range.startOffset]!
        : start;
    const endChild =
      end.nodeType === 1 && range.endOffset > 0
        ? end.childNodes[Math.min(range.endOffset - 1, end.childNodes.length - 1)]!
        : end;

    if (node.contains(startChild) || node.contains(endChild)) return true;

    const afterStart =
      startChild === node ||
      (startChild.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const beforeEnd =
      endChild === node ||
      (node.compareDocumentPosition(endChild) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    if (afterStart && beforeEnd) return true;
  } catch {
    return false;
  }

  return false;
}

function rowOf(cell: Element): Element | null {
  return cell.closest('tr,[role="row"]');
}

/**
 * The rows a range touches. They follow each other, so two binary searches find them. Asking every
 * row instead is quadratic: the browser counts the siblings before the row each time.
 */
function rowsInRange(range: ResolvedRange, rows: readonly Element[]): Set<Element> {
  const { live } = range;
  if (!live) return new Set(rows.filter((row) => rangeIntersectsNode(range, row)));

  const firstIndex = (matches: (row: Element) => boolean): number => {
    let low = 0;
    let high = rows.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (matches(rows[middle]!)) high = middle;
      else low = middle + 1;
    }
    return low;
  };
  const first = firstIndex((row) => live.comparePoint(row, row.childNodes.length) >= 0);
  const end = firstIndex((row) => live.comparePoint(row, 0) > 0);
  return new Set(rows.slice(first, end));
}

function hasText(setBounds: (range: Range) => void): boolean {
  const range = document.createRange();
  setBounds(range);
  return range.toString().trim() !== "";
}

/**
 * A selection that ends right before the first character of a cell, or starts right after the last
 * one, touches that cell without selecting anything in it.
 */
function selectsCell(range: ResolvedRange, cell: Element): boolean {
  if (!rangeIntersectsNode(range, cell)) return false;
  const startsHere = cell.contains(range.startContainer);
  const endsHere = cell.contains(range.endContainer);
  if (!range.live || startsHere === endsHere) return true;

  const before = (r: Range): void => r.setStart(cell, 0);
  if (endsHere) {
    return hasText((r) => {
      before(r);
      r.setEnd(range.endContainer, range.endOffset);
    });
  }
  const selected = hasText((r) => {
    r.setStart(range.startContainer, range.startOffset);
    r.setEnd(cell, cell.childNodes.length);
  });
  return (
    selected ||
    !hasText((r) => {
      before(r);
      r.setEnd(range.startContainer, range.startOffset);
    })
  );
}

function hasVisibleText(range: Range, options: ExtractOptions): boolean {
  // Walking is slow when many elements come before the range, so skip it when there is no text.
  if (range.collapsed || range.toString().trim() === "") return false;
  const root = range.commonAncestorContainer;
  if (root.nodeType === 3) return true;

  const walker = document.createTreeWalker(root, 5 /* SHOW_ELEMENT | SHOW_TEXT */, (node) => {
    if (!range.intersectsNode(node)) return 2; /* FILTER_REJECT */
    if (node.nodeType === 3) return 1; /* FILTER_ACCEPT */
    const el = node as Element;
    if (isIgnored(el, options) || globalThis.getComputedStyle(el).userSelect === "none") return 2;
    return 3; /* FILTER_SKIP */
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue ?? "";
    const from = node === range.startContainer ? range.startOffset : 0;
    const to = node === range.endContainer ? range.endOffset : text.length;
    if (text.slice(from, to).trim() !== "") return true;
  }
  return false;
}

/** Whether replacing the copy with the table alone would lose text the user selected around it. */
function selectsTextOutside(
  range: ResolvedRange,
  table: Element,
  options: ExtractOptions
): boolean {
  const check = (container: Node, offset: number, isStart: boolean): boolean => {
    let anchor: Node | null = table;
    while (anchor) {
      const root = anchor.getRootNode();
      const reached = root === container.getRootNode();
      const outside = document.createRange();
      if (isStart) {
        outside.setStart(reached ? container : root, reached ? offset : 0);
        // Setting an end before the start collapses the range: the selection starts inside.
        if (outside.comparePoint(anchor.parentNode ?? root, indexOf(anchor)) >= 0) {
          outside.setEndBefore(anchor);
        }
      } else {
        outside.setStartAfter(anchor);
        const end = reached ? container : root;
        const endOffset = reached ? offset : root.childNodes.length;
        if (outside.comparePoint(end, endOffset) >= 0) outside.setEnd(end, endOffset);
      }
      if (hasVisibleText(outside, options)) return true;
      if (reached) return false;
      anchor = (root as Partial<ShadowRoot>).host ?? null;
    }
    return true;
  };
  return (
    check(range.startContainer, range.startOffset, true) ||
    check(range.endContainer, range.endOffset, false)
  );
}

function indexOf(node: Node): number {
  return node.parentNode ? Array.prototype.indexOf.call(node.parentNode.childNodes, node) : 0;
}

function enclosingTables(node: Node): Element[] {
  const tables: Element[] = [];
  let table = findClosestTable(node);
  while (table) {
    tables.push(table);
    const parent = parentAcrossShadow(table);
    table = parent && findClosestTable(parent);
  }
  return tables;
}

/** The innermost table around the whole selection, or else the outermost one at either end. */
function findTargetTable(
  ranges: readonly ResolvedRange[],
  shadowRoots: readonly ShadowRoot[] | undefined,
  page: Document
): Element | null {
  const first = ranges[0]!;
  const last = ranges[ranges.length - 1]!;
  const atStart = enclosingTables(first.startContainer);
  const atEnd = enclosingTables(last.endContainer);
  return (
    atStart.find((table) => atEnd.includes(table)) ??
    atStart[atStart.length - 1] ??
    atEnd[atEnd.length - 1] ??
    findDirectTableAtBoundary(first) ??
    findCandidateTable(ranges, [...(shadowRoots ?? []), page])
  );
}

function findDirectTableAtBoundary(range: ComposedRangeLike): Element | null {
  const { startContainer, startOffset } = range;
  if (startContainer.nodeType === 1 || startContainer.nodeType === 11 /* DOCUMENT_FRAGMENT */) {
    const child = startContainer.childNodes[startOffset];
    if (child && child.nodeType === 1 && isTableLikeElement(child as Element)) {
      return child as Element;
    }
  }
  return null;
}

function findCandidateTable(
  ranges: readonly ResolvedRange[],
  roots: readonly ParentNode[]
): Element | null {
  const selector = 'table, [role="table"], [role="grid"], [role="treegrid"]';
  for (const root of roots) {
    const candidates = Array.from(root.querySelectorAll(selector)).filter(isTableLikeElement);
    for (const candidate of candidates) {
      if (ranges.some((r) => rangeIntersectsNode(r, candidate))) {
        return candidate;
      }
    }
  }
  return null;
}

export function extractSelectionGrid(
  options: ExtractOptions = {},
  accepts: (table: Element) => boolean = () => true,
  view: Window | null = typeof window === "undefined" ? null : window
): SelectionExtraction | null {
  const selection = view?.getSelection?.();
  if (!view || !selection) return null;

  if (isEditableContext(selection.anchorNode) || isEditableContext(selection.focusNode)) {
    return null;
  }

  const ranges = getRangesFromSelection(selection, options.shadowRoots).map(resolveRange);
  if (ranges.length === 0) return null;
  if (
    ranges.some((r) => isEditableContext(r.startContainer) || isEditableContext(r.endContainer))
  ) {
    return null;
  }

  const targetTable = findTargetTable(ranges, options.shadowRoots, view.document);
  if (!targetTable || !accepts(targetTable)) return null;
  if (targetTable.getAttribute("data-copy-faithful")?.toLowerCase() === "off") return null;
  if (ranges.some((range) => selectsTextOutside(range, targetTable, options))) return null;

  // Without the rows of nested tables, also of layout tables, the rows follow each other.
  const tableRows =
    targetTable.tagName === "TABLE"
      ? Array.from(targetTable.querySelectorAll("tr")).filter(
          (row) => row.closest("table") === targetTable
        )
      : Array.from(targetTable.querySelectorAll('[role="row"]')).filter(
          (row) => findClosestTable(row) === targetTable
        );
  const selected = ranges.map((range) => ({ range, rows: rowsInRange(range, tableRows) }));

  const { grid, cellMap } = extractTableInternal(targetTable, options, (row) =>
    selected.some(({ rows }) => rows.has(row))
  );
  if (grid.rowCount === 0 || grid.colCount === 0) return null;

  let minRow = Number.POSITIVE_INFINITY;
  let maxRow = -1;
  let minCol = Number.POSITIVE_INFINITY;
  let maxCol = -1;
  let cellCount = 0;

  for (const [cellEl, coord] of cellMap) {
    const row = rowOf(cellEl);
    const isSelected = selected.some(
      ({ range, rows }) =>
        row !== null &&
        rows.has(row) &&
        // Only a row the selection starts or ends in can be selected in part.
        ((range.live !== null &&
          !row.contains(range.startContainer) &&
          !row.contains(range.endContainer)) ||
          selectsCell(range, cellEl))
    );
    if (!isSelected) continue;

    cellCount++;
    minRow = Math.min(minRow, coord.row);
    maxRow = Math.max(maxRow, coord.row + coord.rowSpan - 1);
    minCol = Math.min(minCol, coord.col);
    maxCol = Math.max(maxCol, coord.col + coord.colSpan - 1);
  }

  if (cellCount === 0) return null;
  // Single-cell pass-through: keep native browser copy when user selects text inside one cell.
  if (cellCount < 2 && !options.interceptSingleCell) return null;

  const clipped = clipGrid(grid, minRow, maxRow, minCol, maxCol, options.includeHeaders === true);
  if (clipped.rowCount === 0 || clipped.colCount === 0) return null;

  return {
    grid: clipped,
    table: targetTable,
    cellCount
  };
}
