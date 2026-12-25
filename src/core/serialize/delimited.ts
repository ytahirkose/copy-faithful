import type { BoundedOutput } from "../security";
import {
  DEFAULT_MAX_OUTPUT_CHARS,
  joinRowsWithin,
  neutralizeFormulaForSpreadsheet
} from "../security";
import type { FormulaGuardMode, SerializeOptions, TableGrid } from "../types";

function resolveText(
  grid: TableGrid,
  row: number,
  col: number,
  repeatMerged: boolean,
  formulaGuard: FormulaGuardMode
): string {
  const cell = grid.rows[row]![col]!;
  let text = cell.text;
  if (cell.spannedBy) {
    text = repeatMerged ? grid.rows[cell.spannedBy.row]![cell.spannedBy.col]!.text : "";
  }
  return neutralizeFormulaForSpreadsheet(text, formulaGuard).text;
}

function escapeTsvField(value: string): string {
  const flat = value.replace(/[\t\r\n]+/g, " ");
  // Spreadsheets read a leading quote as the start of a quoted field that runs over the next cells.
  return flat.startsWith('"') ? `"${flat.replace(/"/g, '""')}"` : flat;
}

/** Tab-separated values, with formulas escaped as `formulaGuard` says. */
export function toTsv(grid: TableGrid, options: SerializeOptions = {}): string {
  return toTsvBounded(grid, options).value;
}

export function toTsvBounded(grid: TableGrid, options: SerializeOptions): BoundedOutput {
  if (grid.rowCount === 0 || grid.colCount === 0) return { value: "", truncated: false };

  const formulaGuard = options.formulaGuard ?? "escape";
  const repeatMerged = options.mergedCells === "repeat";
  const maxOutputChars = options.maxOutputChars ?? DEFAULT_MAX_OUTPUT_CHARS;

  const lines: string[] = [];
  for (let r = 0; r < grid.rowCount; r++) {
    const cols: string[] = [];
    for (let c = 0; c < grid.colCount; c++) {
      const value = resolveText(grid, r, c, repeatMerged, formulaGuard);
      cols.push(escapeTsvField(value));
    }
    lines.push(cols.join("\t"));
  }

  return joinRowsWithin(lines, "\n", maxOutputChars);
}

function escapeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** Comma-separated values with CRLF line ends, with formulas escaped as `formulaGuard` says. */
export function toCsv(grid: TableGrid, options: SerializeOptions = {}): string {
  return toCsvBounded(grid, options).value;
}

export function toCsvBounded(grid: TableGrid, options: SerializeOptions): BoundedOutput {
  if (grid.rowCount === 0 || grid.colCount === 0) return { value: "", truncated: false };

  const formulaGuard = options.formulaGuard ?? "escape";
  const repeatMerged = options.mergedCells === "repeat";
  const maxOutputChars = options.maxOutputChars ?? DEFAULT_MAX_OUTPUT_CHARS;

  const lines: string[] = [];
  for (let r = 0; r < grid.rowCount; r++) {
    const cols: string[] = [];
    for (let c = 0; c < grid.colCount; c++) {
      const value = resolveText(grid, r, c, repeatMerged, formulaGuard);
      cols.push(escapeCsvField(value));
    }
    lines.push(cols.join(","));
  }

  return joinRowsWithin(lines, "\r\n", maxOutputChars);
}
