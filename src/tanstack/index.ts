import { normalizeCellText } from "../core/clean";
import { copyGrid } from "../core/clipboard";
import { DEFAULT_MAX_CELLS, DEFAULT_MAX_COLS, DEFAULT_MAX_ROWS } from "../core/security";
import type {
  CellAlign,
  CellValueType,
  CopyFaithfulOptions,
  CopyResult,
  GridCell,
  TableGrid
} from "../core/types";

/** Column `meta` that controls the copy. Declare it as `columnMeta` (v9) or in `ColumnMeta` (v8). */
export interface TanStackColumnMeta<TData = unknown> {
  copyIgnore?: boolean;
  copyFormat?: CellValueType;
  copyAlign?: CellAlign;
  copyHeader?: string;
  copyValue?: (rowOriginal: TData, row: TanStackRowLike<TData>) => unknown;
}

export interface TanStackColumnDefLike<TData = unknown> {
  header?: unknown;
  meta?: TanStackColumnMeta<TData>;
}

export interface TanStackColumnLike<TData = unknown> {
  id: string;
  columnDef: TanStackColumnDefLike<TData>;
  getIsVisible?: () => boolean;
}

export interface TanStackHeaderLike<TData = unknown> {
  id: string;
  isPlaceholder: boolean;
  colSpan: number;
  rowSpan: number;
  column: TanStackColumnLike<TData>;
}

export interface TanStackHeaderGroupLike<TData = unknown> {
  id: string;
  headers: readonly TanStackHeaderLike<TData>[];
}

export interface TanStackCellLike<TData = unknown> {
  id: string;
  column: TanStackColumnLike<TData>;
  getValue: () => unknown;
}

export interface TanStackRowLike<TData = unknown> {
  id: string;
  original: TData;
  getVisibleCells: () => readonly TanStackCellLike<TData>[];
}

/** A row of a v9 table without `columnVisibilityFeature` has only `getAllCells()`. */
export interface TanStackCoreRowLike<TData = unknown> {
  id: string;
  original: TData;
  getAllCells: () => readonly TanStackCellLike<TData>[];
}

export interface TanStackRowModelLike<TData = unknown, TRow = TanStackRowLike<TData>> {
  rows: readonly TRow[];
  /** The rows together with their sub-rows. */
  flatRows?: readonly TRow[];
}

export interface TanStackTableLike<TData = unknown, TRow = TanStackRowLike<TData>> {
  getHeaderGroups: () => readonly TanStackHeaderGroupLike<TData>[];
  getRowModel: () => TanStackRowModelLike<TData, TRow>;
  getCoreRowModel?: () => TanStackRowModelLike<TData, TRow>;
  getFilteredRowModel?: () => TanStackRowModelLike<TData, TRow>;
  getSelectedRowModel?: () => TanStackRowModelLike<TData, TRow>;
  /** v8 name. */
  getPaginationRowModel?: () => TanStackRowModelLike<TData, TRow>;
  /** v8 name. */
  getPrePaginationRowModel?: () => TanStackRowModelLike<TData, TRow>;
  /** v9 name. */
  getPaginatedRowModel?: () => TanStackRowModelLike<TData, TRow>;
  /** v9 name. */
  getPrePaginatedRowModel?: () => TanStackRowModelLike<TData, TRow>;
}

type AnyRow<TData> = TanStackRowLike<TData> | TanStackCoreRowLike<TData>;
type AnyTable<TData> = TanStackTableLike<TData, AnyRow<TData>>;

/**
 * - `"filtered"`: the rows on all pages, filtered and sorted as on screen.
 * - `"page"`: the rows of the current page.
 * - `"selected"`: the selected rows and sub-rows, in the order on screen.
 * - `"all"`: every row and sub-row in the order of the data, whatever the filters are.
 */
export type TanStackCopyScope = "filtered" | "page" | "selected" | "all";

export interface TanStackExtractOptions {
  /** Which rows to extract from the table instance. Default: "filtered". */
  scope?: TanStackCopyScope;
  /** Maximum rows to extract. Default: 5000. */
  maxRows?: number;
  /** Maximum columns to extract. Default: 200. */
  maxCols?: number;
  /** Maximum cells to extract, headers included. Default: 100000. */
  maxCells?: number;
}

export interface TanStackCopyOptions extends TanStackExtractOptions, CopyFaithfulOptions {}

function formatScalarValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  }
  if (typeof value === "string") return normalizeCellText(value);
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value);
  }
  if (Array.isArray(value)) {
    return normalizeCellText(
      value
        .map((item) => formatScalarValue(item))
        .filter(Boolean)
        .join(", ")
    );
  }
  return normalizeCellText(String(value));
}

function resolveHeaderLabel<TData>(column: TanStackColumnLike<TData>): string {
  const metaHeader = column.columnDef.meta?.copyHeader;
  if (typeof metaHeader === "string") return normalizeCellText(metaHeader);
  const raw = column.columnDef.header;
  if (typeof raw === "string" || typeof raw === "number") return normalizeCellText(String(raw));
  return normalizeCellText(column.id);
}

function cellsOf<TData>(row: AnyRow<TData>): readonly TanStackCellLike<TData>[] {
  return "getVisibleCells" in row ? row.getVisibleCells() : row.getAllCells();
}

/** The filtered and sorted rows of all pages. */
function getRowsOnAllPages<TData>(
  table: AnyTable<TData>
): TanStackRowModelLike<TData, AnyRow<TData>> {
  return (
    table.getPrePaginatedRowModel?.() ??
    table.getPrePaginationRowModel?.() ??
    // Without pagination the current rows are all rows.
    (table.getPaginationRowModel ? table.getFilteredRowModel?.() : undefined) ??
    table.getRowModel()
  );
}

function selectRows<TData>(
  table: AnyTable<TData>,
  scope: TanStackCopyScope
): readonly AnyRow<TData>[] {
  switch (scope) {
    case "all": {
      const model = table.getCoreRowModel?.() ?? table.getRowModel();
      return model.flatRows ?? model.rows;
    }
    case "selected": {
      const model = table.getSelectedRowModel?.();
      const selected = model?.flatRows ?? model?.rows ?? [];
      const onScreen = getRowsOnAllPages(table);
      const order = new Map((onScreen.flatRows ?? onScreen.rows).map((row, i) => [row.id, i]));
      const positionOf = (row: AnyRow<TData>): number => order.get(row.id) ?? order.size;
      return [...selected].sort((a, b) => positionOf(a) - positionOf(b));
    }
    case "page":
      return (
        table.getPaginatedRowModel?.() ??
        table.getPaginationRowModel?.() ??
        table.getRowModel()
      ).rows;
    default:
      return getRowsOnAllPages(table).rows;
  }
}

/** Reads a TanStack Table v8 or v9 instance into a `TableGrid`, with rows that are not rendered. */
export function extractTanStackTable<TData>(
  table: AnyTable<TData>,
  options: TanStackExtractOptions = {}
): TableGrid {
  const scope = options.scope ?? "filtered";
  const maxRows = options.maxRows ?? DEFAULT_MAX_ROWS;
  const maxCols = options.maxCols ?? DEFAULT_MAX_COLS;

  const headerGroups = table.getHeaderGroups();
  const rawRows = selectRows(table, scope);

  const visibleColumns =
    (rawRows[0] && cellsOf(rawRows[0]).map((c) => c.column)) ??
    headerGroups[headerGroups.length - 1]?.headers.map((h) => h.column) ??
    [];

  const ignoredIds = new Set<string>();
  const keptColumnIds: string[] = [];
  for (const col of visibleColumns) {
    if (col.columnDef.meta?.copyIgnore === true) {
      ignoredIds.add(col.id);
      continue;
    }
    if (keptColumnIds.length < maxCols) {
      keptColumnIds.push(col.id);
    }
  }

  const colCount = keptColumnIds.length;
  const colIndex = new Map<string, number>();
  for (let i = 0; i < keptColumnIds.length; i++) {
    colIndex.set(keptColumnIds[i]!, i);
  }

  let truncated = visibleColumns.length - ignoredIds.size > maxCols;
  const outRows: GridCell[][] = [];
  const colAlignments: (CellAlign | undefined)[] = Array.from(
    { length: colCount },
    () => undefined
  );

  // Build header rows from getHeaderGroups() while filtering ignored columns.
  let headerRowCount = 0;
  for (const group of headerGroups) {
    if (colCount === 0) break;

    const row: GridCell[] = Array.from({ length: colCount }, () => ({
      text: "",
      section: "head",
      isHeader: true,
      rowSpan: 1,
      colSpan: 1,
      valueType: "auto"
    }));

    // colSpan counts every visible leaf column, also the ignored ones, so walk over all of them.
    let leaf = 0;
    for (const header of group.headers) {
      const leaves = visibleColumns.slice(leaf, leaf + (header.colSpan || 1));
      leaf += header.colSpan || 1;
      const kept = leaves.flatMap((column) => colIndex.get(column.id) ?? []);
      const cursor = kept[0];
      if (cursor === undefined) continue;

      const span = kept.length;
      const label = header.isPlaceholder ? "" : resolveHeaderLabel(header.column);
      const align = header.column.columnDef.meta?.copyAlign;
      if (align && !colAlignments[cursor]) {
        colAlignments[cursor] = align;
      }

      row[cursor] = {
        text: label,
        section: "head",
        isHeader: true,
        rowSpan: 1,
        colSpan: span,
        align,
        valueType: "auto"
      };

      for (let dc = 1; dc < span; dc++) {
        row[cursor + dc] = {
          text: label,
          section: "head",
          isHeader: true,
          rowSpan: 1,
          colSpan: 1,
          valueType: "auto",
          spannedBy: { row: headerRowCount, col: cursor }
        };
      }
    }

    outRows.push(row);
    headerRowCount++;
  }

  const maxCells = options.maxCells ?? DEFAULT_MAX_CELLS;
  const rowsInCells = Math.max(0, Math.floor(maxCells / Math.max(1, colCount)) - headerRowCount);
  const rowLimit = Math.min(rawRows.length, maxRows, rowsInCells);
  if (rawRows.length > rowLimit) truncated = true;

  for (let r = 0; r < rowLimit; r++) {
    const tanRow = rawRows[r]!;
    const outRow: GridCell[] = Array.from({ length: colCount }, () => ({
      text: "",
      section: "body",
      isHeader: false,
      rowSpan: 1,
      colSpan: 1,
      valueType: "auto"
    }));

    for (const cell of cellsOf(tanRow)) {
      const colPos = colIndex.get(cell.column.id);
      if (colPos === undefined) continue;

      const meta = cell.column.columnDef.meta;
      const rawValue = meta?.copyValue
        ? meta.copyValue(tanRow.original, tanRow as TanStackRowLike<TData>)
        : cell.getValue();
      const align = meta?.copyAlign;
      if (align && !colAlignments[colPos]) {
        colAlignments[colPos] = align;
      }

      outRow[colPos] = {
        text: formatScalarValue(rawValue),
        section: "body",
        isHeader: false,
        rowSpan: 1,
        colSpan: 1,
        align,
        valueType: meta?.copyFormat ?? "auto"
      };
    }

    outRows.push(outRow);
  }

  return {
    rows: outRows,
    rowCount: outRows.length,
    colCount,
    headerRowCount,
    colAlignments,
    truncated
  };
}

/**
 * Copies the rows of a TanStack Table v8 or v9 instance, with rows that are not rendered.
 * Call it in a click or key handler. Rejects when the browser gives no clipboard access.
 */
export async function copyTanStackTable<TData>(
  table: AnyTable<TData>,
  options: TanStackCopyOptions = {}
): Promise<CopyResult> {
  const grid = extractTanStackTable(table, options);
  return copyGrid(grid, options, "tanstack");
}
