import {
  DEFAULT_MAX_OUTPUT_CHARS,
  escapeHtml,
  needsTextPreservation,
  neutralizeFormulaForSpreadsheet,
  sanitizeUrl,
  truncateOutput
} from "../security";
import type { GridCell, SerializeOptions, TableGrid } from "../types";

function renderCellContent(text: string, cell: GridCell, includeLinks: boolean): string {
  if (!includeLinks || !cell.links || cell.links.length === 0) {
    return escapeHtml(text).replace(/\n/g, "<br>");
  }

  let html = escapeHtml(text);
  for (const link of cell.links) {
    const safeHref = sanitizeUrl(link.href);
    if (!safeHref) continue;
    const escapedText = escapeHtml(link.text);
    const anchor = `<a href="${escapeHtml(safeHref)}">${escapedText}</a>`;
    if (escapedText && html.includes(escapedText)) {
      html = html.replace(escapedText, anchor);
    }
  }
  return html.replace(/\n/g, "<br>");
}

export function toExcelHtml(grid: TableGrid, options: SerializeOptions = {}): string {
  if (grid.rowCount === 0 || grid.colCount === 0) return "";

  const formulaGuard = options.formulaGuard ?? "escape";
  const preserveLeadingZeros = options.preserveLeadingZeros !== false;
  const googleSheetsMeta = options.googleSheetsMeta !== false;
  const includeLinks = options.includeLinks === "markdown" || options.includeLinks === "all";
  const maxOutputChars = options.maxOutputChars ?? DEFAULT_MAX_OUTPUT_CHARS;

  const headRows: string[] = [];
  const bodyRows: string[] = [];
  const footRows: string[] = [];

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

    const tr = `<tr>${cellHtmlParts.join("")}</tr>`;
    if (section === "head") headRows.push(tr);
    else if (section === "foot") footRows.push(tr);
    else bodyRows.push(tr);
  }

  const sections: string[] = [];
  if (headRows.length > 0) sections.push(`<thead>${headRows.join("")}</thead>`);
  if (bodyRows.length > 0) sections.push(`<tbody>${bodyRows.join("")}</tbody>`);
  if (footRows.length > 0) sections.push(`<tfoot>${footRows.join("")}</tfoot>`);

  const html = `<table>${sections.join("")}</table>`;
  return truncateOutput(html, maxOutputChars).value;
}
