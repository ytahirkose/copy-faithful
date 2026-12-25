import {
  DEFAULT_MAX_OUTPUT_CHARS,
  neutralizeFormulaForSpreadsheet,
  truncateOutput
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

export function toTsv(grid: TableGrid, options: SerializeOptions = {}): string {
  if (grid.rowCount === 0 || grid.colCount === 0) return "";

  const formulaGuard = options.formulaGuard ?? "escape";
  const repeatMerged = options.mergedCells === "repeat";
  const maxOutputChars = options.maxOutputChars ?? DEFAULT_MAX_OUTPUT_CHARS;

  const lines: string[] = [];
  for (let r = 0; r < grid.rowCount; r++) {
    const cols: string[] = [];
    for (let c = 0; c < grid.colCount; c++) {
      const value = resolveText(grid, r, c, repeatMerged, formulaGuard);
      cols.push(value.replace(/[\t\r\n]+/g, " "));
    }
    lines.push(cols.join("\t"));
  }

  return truncateOutput(lines.join("\n"), maxOutputChars).value;
}

function escapeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function toCsv(grid: TableGrid, options: SerializeOptions = {}): string {
  if (grid.rowCount === 0 || grid.colCount === 0) return "";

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

  return truncateOutput(lines.join("\r\n"), maxOutputChars).value;
}
