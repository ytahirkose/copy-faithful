import type { BoundedOutput } from "../security";
import {
  countRowsWithin,
  DEFAULT_MAX_OUTPUT_CHARS,
  escapeHtml,
  needsTextPreservation,
  neutralizeFormulaForSpreadsheet
} from "../security";
import type { CellSection, GridCell, SerializeOptions, TableGrid } from "../types";
import { splitByLinks } from "./links";

// Without this style Excel starts a new row at every <br>, so the second line of a cell would
// overwrite the cell below, and could be read there as a formula.
const LINE_BREAK = '<br style="mso-data-placement:same-cell">';

const WRAPPER_CHARS = "<table><thead></thead><tbody></tbody><tfoot></tfoot></table>".length;

function escapeText(text: string): string {
  return escapeHtml(text).replace(/\n/g, LINE_BREAK);
}

function renderCellContent(text: string, cell: GridCell, includeLinks: boolean): string {
  if (!includeLinks) return escapeText(text);
  return splitByLinks(text, cell.links, text.length - cell.text.length)
    .map((part) =>
      part.href
        ? `<a href="${escapeHtml(part.href)}">${escapeText(part.text)}</a>`
        : escapeText(part.text)
    )
    .join("");
}

/** A minimal HTML table that keeps codes such as `00482` as text in Excel and Google Sheets. */
export function toExcelHtml(grid: TableGrid, options: SerializeOptions = {}): string {
  return toExcelHtmlBounded(grid, options).value;
}

export function toExcelHtmlBounded(grid: TableGrid, options: SerializeOptions): BoundedOutput {
  if (grid.rowCount === 0 || grid.colCount === 0) return { value: "", truncated: false };

  const formulaGuard = options.formulaGuard ?? "escape";
  const preserveLeadingZeros = options.preserveLeadingZeros !== false;
  const googleSheetsMeta = options.googleSheetsMeta !== false;
  const includeLinks = options.includeLinks === "markdown" || options.includeLinks === "all";
  const maxOutputChars = options.maxOutputChars ?? DEFAULT_MAX_OUTPUT_CHARS;

  const rows: string[] = [];
  const sections: CellSection[] = [];

  for (let r = 0; r < grid.rowCount; r++) {
    const row = grid.rows[r]!;
    const section = row[0]?.section ?? (r < grid.headerRowCount ? "head" : "body");
    const cellHtmlParts: string[] = [];

    for (let c = 0; c < grid.colCount; c++) {
      const cell = row[c]!;
      if (cell.spannedBy) continue;

      const tag = cell.isHeader ? "th" : "td";
      const attrs: string[] = [];

      if (cell.colSpan > 1) attrs.push(`colspan="${cell.colSpan}"`);
      if (cell.rowSpan > 1) attrs.push(`rowspan="${cell.rowSpan}"`);
      if (cell.align) attrs.push(`align="${cell.align}"`);

      const guarded = neutralizeFormulaForSpreadsheet(cell.text, formulaGuard);
      const forceText =
        guarded.forceText || needsTextPreservation(cell.text, cell.valueType, preserveLeadingZeros);

      if (forceText) {
        attrs.push(`style="mso-number-format:'\\@'"`);
        if (googleSheetsMeta) {
          const sheetsPayload = JSON.stringify({ "1": 2, "2": guarded.text });
          attrs.push(`data-sheets-value="${escapeHtml(sheetsPayload)}"`);
        }
      }

      const content = renderCellContent(guarded.text, cell, includeLinks);
      const attrString = attrs.length > 0 ? " " + attrs.join(" ") : "";
      cellHtmlParts.push(`<${tag}${attrString}>${content}</${tag}>`);
    }

    rows.push(`<tr>${cellHtmlParts.join("")}</tr>`);
    sections.push(section);
  }

  const count = countRowsWithin(rows, 0, maxOutputChars - WRAPPER_CHARS);
  if (count === 0) return { value: "", truncated: true };

  const parts: string[] = [];
  for (const section of ["head", "body", "foot"] as const) {
    const inSection = rows.filter((_, r) => r < count && sections[r] === section);
    if (inSection.length > 0) parts.push(`<t${section}>${inSection.join("")}</t${section}>`);
  }
  return { value: `<table>${parts.join("")}</table>`, truncated: count < rows.length };
}
