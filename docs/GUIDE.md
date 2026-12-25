# copy-faithful Guide (v1.0.3)

Complete configuration reference, recipes, and edge-case behavior for `copy-faithful` v1.0.3.

## Why Dual-Format Clipboard?

- **Excel, Google Sheets, Apple Numbers, Notion, Word** prioritize `text/html` when present on the clipboard and parse `<table>`, `<thead>`, `<tbody>`, `<tfoot>`, `colspan`, `rowspan`, `align`, `mso-number-format`, and `data-sheets-value`.
- **ChatGPT, Claude, Cursor, VS Code, Slack, GitHub** paste `text/plain` (and select modern browsers support `"web text/markdown"` via `ClipboardItem.supports("web text/markdown")`).

`copy-faithful` writes both representations from a single `TableGrid` IR on every multi-cell `Ctrl/Cmd+C` or programmatic copy call.

## Core API (`copy-faithful`)

### `attachCopyFaithful(target?, options?)`

Attaches a `copy` event listener to `target` (defaults to `document`; safe no-op in SSR). Returns `{ detach() }` (idempotent). The browser keeps handling copies from text fields, from inside one cell, and of selections that include text outside the table. Also supports `options.signal` (`AbortSignal`).

### `copyTable(element, options?)` / `copySelection(options?)` / `copyGrid(grid, options?)`

Programmatic clipboard writes using `navigator.clipboard.write([new ClipboardItem(...)])` with feature-detected `"web text/markdown"`, falling back to hidden `execCommand("copy")` and `navigator.clipboard.writeText()`. They reject when none of these works.

### Pure Pipeline & Serializers

- `extractTable(element, options?)`: returns `TableGrid` for native `<table>` or ARIA `[role="table" | "grid" | "treegrid"]`.
- `clipGrid(grid, minRow, maxRow, minCol, maxCol, includeHeaders?)`: extracts a clean sub-rectangle with clamped `rowSpan`/`colSpan`.
- `serializeGrid(grid, options?)`: produces `{ html, plainText, markdown, target, plainTextFormat, truncated }`.
- `toExcelHtml(grid, options?)`, `toMarkdown(grid, options?)`, `toTsv(grid, options?)`, `toCsv(grid, options?)`.

## Options Reference

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `target` | `"dual" \| "excel" \| "markdown" \| "tsv" \| "csv"` | `"dual"` | Clipboard output mode |
| `plainTextFormat` | `"markdown" \| "tsv" \| "csv"` | `"markdown"` | Plain-text format when `target === "dual"` |
| `formulaGuard` | `"escape" \| "text-format" \| "off"` | `"escape"` | OWASP CWE-1236 formula protection |
| `preserveLeadingZeros` | `boolean` | `true` | Protect `00482`, `03/04`, 12+ digit numeric IDs |
| `googleSheetsMeta` | `boolean` | `true` | Emit `data-sheets-value` hints in HTML |
| `mergedCells` | `"empty" \| "repeat"` | `"empty"` | Spanned cell strategy in flat formats |
| `headerJoiner` | `string` | `" / "` | Separator for flattened multi-row `<thead>` headers |
| `multilineInMarkdown` | `"br" \| "space"` | `"br"` | Inline newline handling in Markdown cells |
| `includeLinks` | `"text" \| "markdown" \| "all"` | `"text"` | Render safe `http`/`https`/`mailto` links |
| `includeWebMarkdown` | `boolean` | `true` | Include `"web text/markdown"` when supported |
| `pruneChromeOnlyColumns` | `boolean` | `true` | Drop columns containing only UI chrome |
| `pruneEmptyRows` | `boolean` | `true` | Drop rows containing only UI chrome |
| `stripVisuallyHidden` | `boolean` | `true` | Strip `.sr-only` / `clip: rect(0...)` / `display: none` |
| `preferTimeDatetime` | `boolean` | `false` | Prefer `<time datetime="...">` over visible text |
| `includeHeaders` | `boolean` | `false` | Prepend header rows on partial body selection |
| `interceptSingleCell` | `boolean` | `false` | Pass through single-cell text selection by default |
| `ignoreSelectors` | `readonly string[]` | `[]` | Extra CSS selectors to strip |
| `shadowRoots` | `readonly ShadowRoot[]` | `[]` | Shadow roots for `Selection.getComposedRanges()` |
| `selector` | `string` | `undefined` | Only intercept tables matching this selector |
| `maxRows` / `maxCols` / `maxCells` | `number` | `5000 / 200 / 100000` | Extraction safety bounds |
| `maxOutputChars` | `number` | `2000000` | Output length safety bound |

## TanStack Table Recipe (`copy-faithful/tanstack`)

```ts
import { copyTanStackTable } from "copy-faithful/tanstack";

// Copy all filtered rows even when paginated or virtualized:
await copyTanStackTable(table, { scope: "filtered" });

// Column metadata (optional):
const columns = [
  { id: "select", meta: { copyIgnore: true } },
  { id: "invoiceId", accessorKey: "invoiceId", meta: { copyFormat: "text" } },
  {
    id: "amount",
    accessorKey: "amount",
    meta: { copyAlign: "right", copyValue: (row) => row.amount.toFixed(2) },
  },
];
```

## Shadow DOM

Pass `shadowRoots: [shadowRoot]` to `attachCopyFaithful(shadowRoot, { shadowRoots: [shadowRoot] })`. On browsers supporting `Selection.getComposedRanges()`, selections inside the shadow root are extracted accurately; older engines fall back to `selection.getRangeAt()`.
