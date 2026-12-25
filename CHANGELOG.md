# Changelog

## [1.0.3] - 2026-12-25

- Add shadcn v4 custom registry component block (`registry/copy-table.json`) wrapping `<CopyFaithful>` and `<CopyTableButton>` with `@/components/ui/button`.
- Add 1-click browser bookmarklet to the live demo so users can try `copy-faithful` on any web page without installing a package.

## [1.0.2] - 2026-12-25

### Security

- With `includeLinks`, a cell with two links could write an attribute such as `onmouseover` into the copied HTML. Links are now placed by position, never by searching the generated markup.
- Rows, row groups and cells that are hidden (`hidden`, `display: none`, `aria-hidden`) or marked `data-copy-ignore` were copied. They are now left out.
- Strip Unicode tag characters, bidi marks, soft hyphens and runs of variation selectors, which can carry a hidden prompt.
- Cell text can no longer become a live tag, link or image in Markdown, and full-width `＝＋－＠` are guarded as formulas.
- A multi-line cell stays one cell in Excel, so its second line is not read as a cell (or a formula) of its own.
- Large `rowspan`/`colspan` values can no longer exceed `maxCells`.

### Fixed

- Copying a selection that also covers text outside the table replaced all of it with the table. The browser now handles that copy.
- A copy from a text field is no longer replaced by a table that is still selected behind it, and a copy event that is already handled is left alone.
- `copyTable()`, `copyGrid()` and `<CopyTableButton>` reported success when the browser gave no clipboard access. They now reject and call `onError`.
- Line breaks in the HTML source of a cell are spaces, not `<br>`.
- A table without `<thead>` uses its leading `<th>` row as the header.
- A `rowspan` ends with its row group; output cut at `maxCells` has no blank rows; output cut at `maxOutputChars` ends at a whole row and sets `truncated`.
- Selections: rows below `maxRows` can be copied, a cell that is only touched is not included, a selection that starts in a nested table copies the outer one, and Firefox multi-cell selections are read in full.
- Links with parentheses, `$` patterns, equal texts or a relative URL are correct.
- `-`, `-1.234,56` and `-149,90 ₺` are no longer escaped as formulas; `+905551234567` and `1E5` stay text; a leading `"` no longer swallows the next TSV cells.
- Emoji such as 👨‍👩‍👧 and Persian or Indic words keep their joiners.
- TanStack group headers stay aligned when a column below them has `copyIgnore`; `maxCells` applies there too.
- `useCopyFaithful` follows a ref that changes element, and every option change.

### Performance

- Copying a few rows no longer reads the whole table (4,900 × 10 cells, 3 rows: about 1,570 ms to 6 ms in Chrome), and copying all of it is about 10 times faster.

## [1.0.1] - 2026-12-25

- Fix chrome-only column pruning when `<tfoot>` contains plain empty spacer cells (`<td></td>`), so checkbox and `Actions` columns are pruned cleanly while preserving footer totals.
- Polish interactive demo: remove redundant `data-copy-value` from decorative status dots alongside visible text, and widen the desktop grid layout so action buttons never clip at `1280px`.
- Add demo preview screenshot to `README.md`.

## [1.0.0] - 2026-12-25

- Initial release of `copy-faithful` with zero runtime dependencies and ESM-only exports.
- Dual-format clipboard support: Excel/Google Sheets `text/html` (`mso-number-format:'\@'`, `data-sheets-value`) and AI-ready GFM Markdown `text/plain` (plus feature-detected `"web text/markdown"`).
- Native `<table>` and ARIA `[role="table" | "grid" | "treegrid"]` extraction with virtual 2D `rowspan`/`colspan` resolution, multi-row `<thead>` flattening, and chrome-only row/column pruning.
- Partial selection clipping with `Selection.getComposedRanges()` Shadow DOM support and automatic single-cell / editable pass-through.
- Security defaults: OWASP CWE-1236 formula guard preserving valid negative numbers, invisible/bidi char stripping, safe URL allowlist, and extraction/output bounds.
- Framework adapters: `copy-faithful/react` (`<CopyFaithful>`, `<CopyTableButton>`, `useCopyFaithful`) and `copy-faithful/tanstack` (`extractTanStackTable`, `copyTanStackTable`).
