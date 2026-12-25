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
    current = current.parentNode;
  }
  return false;
}

function getRangesFromSelection(
  selection: Selection,
  shadowRoots: readonly ShadowRoot[] | undefined
): ComposedRangeLike[] {
  const extended = selection as SelectionWithComposedRanges;
  if (typeof extended.getComposedRanges === "function") {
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

function rangeIntersectsNode(range: ComposedRangeLike, node: Element): boolean {
  const live = toLiveRangeIfSameRoot(range);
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
  ranges: readonly ComposedRangeLike[],
  shadowRoots: readonly ShadowRoot[] | undefined
): Element | null {
  const roots: ParentNode[] = [];
  if (shadowRoots) {
    for (const sr of shadowRoots) roots.push(sr);
  }
  if (typeof document !== "undefined") roots.push(document);

  const selector = 'table, [role="table"], [role="grid"], [role="treegrid"]';
  for (const root of roots) {
    const candidates = Array.from(root.querySelectorAll(selector));
    for (const candidate of candidates) {
      if (ranges.some((r) => rangeIntersectsNode(r, candidate))) {
        return candidate;
      }
    }
  }
  return null;
}

export function extractSelectionGrid(options: ExtractOptions = {}): SelectionExtraction | null {
  if (typeof window === "undefined" || typeof window.getSelection !== "function") {
    return null;
  }

  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) return null;

  if (isEditableContext(selection.anchorNode) || isEditableContext(selection.focusNode)) {
    return null;
  }

  const ranges = getRangesFromSelection(selection, options.shadowRoots);
  if (ranges.length === 0) return null;

  const firstRange = ranges[0]!;
  const startTable = findClosestTable(firstRange.startContainer);
  const endTable = findClosestTable(firstRange.endContainer);

  const targetTable =
    startTable ??
    endTable ??
    findDirectTableAtBoundary(firstRange) ??
    findCandidateTable(ranges, options.shadowRoots);

  if (!targetTable) return null;
  if (targetTable.getAttribute("data-copy-faithful")?.toLowerCase() === "off") return null;

  const { grid, cellMap } = extractTableInternal(targetTable, options);
  if (grid.rowCount === 0 || grid.colCount === 0) return null;

  let minRow = Number.POSITIVE_INFINITY;
  let maxRow = -1;
  let minCol = Number.POSITIVE_INFINITY;
  let maxCol = -1;
  let cellCount = 0;

  for (const [cellEl, coord] of cellMap.entries()) {
    const intersects = ranges.some((range) => rangeIntersectsNode(range, cellEl));
    if (!intersects) continue;

    cellCount++;
    if (coord.row < minRow) minRow = coord.row;
    if (coord.row + coord.rowSpan - 1 > maxRow) maxRow = coord.row + coord.rowSpan - 1;
    if (coord.col < minCol) minCol = coord.col;
    if (coord.col + coord.colSpan - 1 > maxCol) maxCol = coord.col + coord.colSpan - 1;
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
