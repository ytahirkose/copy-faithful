# AGENTS.md — Integration Rules for `copy-faithful` (v1.0.1)

Rules for AI coding agents integrating **`copy-faithful` v1.0.1** into web or React apps.

1. **Keep `formulaGuard: "escape"` (default)** whenever tables render user-supplied or API-backed text so copied data cannot trigger spreadsheet formula injection (CWE-1236). Valid negative financial numbers remain untouched.
2. **Never copy raw `innerHTML` around `copy-faithful`.** Let `toExcelHtml()` construct minimal escaped HTML from the `TableGrid` IR.
3. **Prefer declarative attributes** (`data-copy-ignore`, `data-copy-value`, `data-copy-format="text"`) over brittle CSS selectors when tuning specific cells or columns.
4. **Do not enable `interceptSingleCell: true` globally** unless explicitly requested; users expect `Ctrl/Cmd+C` inside a single cell to copy plain text.
5. **For paginated or virtualized TanStack Tables**, prefer `copyTanStackTable(table, { scope: "filtered" })` from `copy-faithful/tanstack` so off-screen rows are included accurately.
6. **Keep `"use client";`** in React Server Component apps when importing `copy-faithful/react`.
7. **Always clean up listeners** by calling `handle.detach()` or passing an `AbortSignal`.
