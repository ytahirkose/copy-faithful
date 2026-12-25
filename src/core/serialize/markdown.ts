import type { BoundedOutput } from "../security";
import { DEFAULT_MAX_OUTPUT_CHARS, joinRowsWithin } from "../security";
import type { CellAlign, GridCell, SerializeOptions, TableGrid } from "../types";
import { splitByLinks } from "./links";

function escapeMarkdownCell(text: string, multiline: "br" | "space"): string {
  return (
    text
      .replace(/\\/g, "\\\\")
      .replace(/\|/g, "\\|")
      // Cell text must stay text: no live tags, links or images that load when the answer renders.
      .replace(/<(?=[a-z/!?])/gi, "\\<")
      .replace(/\](?=\()/g, "\\]")
      .replace(/(?:\r\n?|\n)+/g, (run) =>
        multiline === "space" ? " " : "<br>".repeat(run.replace(/\r\n/g, "\n").length)
      )
  );
}

function escapeMarkdownUrl(href: string): string {
  return href.replace(/[\s()<>|\\]/g, (ch) => `%${ch.charCodeAt(0).toString(16).padStart(2, "0")}`);
}

function formatCellWithLinks(
  cell: GridCell,
  includeLinks: boolean,
  multiline: "br" | "space"
): string {
  if (!includeLinks) return escapeMarkdownCell(cell.text, multiline);
  return splitByLinks(cell.text, cell.links)
    .map((part) => {
      if (!part.href) return escapeMarkdownCell(part.text, multiline);
      const label = escapeMarkdownCell(part.text.replace(/[[\]]/g, "\0$&"), multiline);
      return `[${label.replace(/\0/g, "\\")}](${escapeMarkdownUrl(part.href)})`;
    })
    .join("");
}

function alignmentDivider(align: CellAlign | undefined): string {
  switch (align) {
    case "left":
      return ":---";
    case "center":
      return ":---:";
    case "right":
      return "---:";
    default:
      return "---";
  }
}

function resolveCellForFlat(
  grid: TableGrid,
  row: number,
  col: number,
  repeatMerged: boolean
): GridCell {
  const cell = grid.rows[row]![col]!;
  if (!cell.spannedBy) return cell;
  if (repeatMerged) {
    return grid.rows[cell.spannedBy.row]![cell.spannedBy.col]!;
  }
  return { ...cell, text: "", links: undefined };
}

function buildHeaderRow(
  grid: TableGrid,
  headerJoiner: string,
  includeLinks: boolean,
  multiline: "br" | "space",
  repeatMerged: boolean
): string[] {
  if (grid.headerRowCount === 0) {
    return new Array<string>(grid.colCount).fill("");
  }

  if (grid.headerRowCount === 1) {
    const headers: string[] = [];
    for (let c = 0; c < grid.colCount; c++) {
      const cell = resolveCellForFlat(grid, 0, c, repeatMerged);
      headers.push(formatCellWithLinks(cell, includeLinks, multiline));
    }
    return headers;
  }

  // Multi-row thead: flatten column labels cleanly while deduplicating vertical/horizontal repeats.
  const headers: string[] = [];
  for (let c = 0; c < grid.colCount; c++) {
    const parts: string[] = [];
    for (let r = 0; r < grid.headerRowCount; r++) {
      const rawCell = grid.rows[r]![c]!;
      const origin = rawCell.spannedBy
        ? grid.rows[rawCell.spannedBy.row]![rawCell.spannedBy.col]!
        : rawCell;
      const formatted = formatCellWithLinks(origin, includeLinks, "space").trim();
      if (!formatted) continue;
      if (parts[parts.length - 1] !== formatted) {
        parts.push(formatted);
      }
    }
    headers.push(parts.join(headerJoiner));
  }
  return headers;
}

/** A GitHub-flavoured Markdown table. */
export function toMarkdown(grid: TableGrid, options: SerializeOptions = {}): string {
  return toMarkdownBounded(grid, options).value;
}

export function toMarkdownBounded(grid: TableGrid, options: SerializeOptions): BoundedOutput {
  if (grid.rowCount === 0 || grid.colCount === 0) return { value: "", truncated: false };

  const headerJoiner = options.headerJoiner ?? " / ";
  const multiline = options.multilineInMarkdown ?? "br";
  const includeLinks = options.includeLinks === "markdown" || options.includeLinks === "all";
  const repeatMerged = options.mergedCells === "repeat";
  const maxOutputChars = options.maxOutputChars ?? DEFAULT_MAX_OUTPUT_CHARS;

  const lines: string[] = [];
  const headers = buildHeaderRow(grid, headerJoiner, includeLinks, multiline, repeatMerged);
  lines.push(`| ${headers.join(" | ")} |`);

  const dividers: string[] = [];
  for (let c = 0; c < grid.colCount; c++) {
    dividers.push(alignmentDivider(grid.colAlignments[c]));
  }
  lines.push(`| ${dividers.join(" | ")} |`);

  const bodyStart = grid.headerRowCount;
  for (let r = bodyStart; r < grid.rowCount; r++) {
    const cells: string[] = [];
    for (let c = 0; c < grid.colCount; c++) {
      const cell = resolveCellForFlat(grid, r, c, repeatMerged);
      cells.push(formatCellWithLinks(cell, includeLinks, multiline));
    }
    lines.push(`| ${cells.join(" | ")} |`);
  }

  return joinRowsWithin(lines, "\n", maxOutputChars);
}
