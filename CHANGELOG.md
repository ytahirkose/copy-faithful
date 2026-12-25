# Changelog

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
