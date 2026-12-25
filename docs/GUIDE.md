# copy-faithful Guide (v1.0.4)

## What is written to the clipboard

A copy writes two formats at once:

- `text/html`, which Excel, Google Sheets, Numbers, Word and Notion read.
- `text/plain`, which chats and code editors read. It is a Markdown table unless you change `plainTextFormat`.

`copyTable()`, `copySelection()`, `copyGrid()` and `copyTanStackTable()` also write `web text/markdown` in browsers that support it.

## Functions

### `attachCopyFaithful(target?, options?)`

Listens for `copy` events on `target`, which is a document, an element or a shadow root. The default is `document`. On a server it does nothing.

It returns `{ detach() }`. You can also pass an `AbortSignal` as `options.signal`. `options.onCopy` receives the result of each copy.

The browser keeps handling copies from text fields, from inside one cell, and of selections that include text outside the table.

A `<table role="presentation">` is treated as page layout, not as data.

### `copyTable(element, options?)`, `copySelection(options?)`, `copyGrid(grid, options?)`

These write to the clipboard from your own code. Call them directly in a click or key handler, because browsers require a user action.

They return a promise with the result. It rejects when the browser gives no clipboard access. `copySelection()` resolves to `null` when no table cells are selected.

```ts
import { copyTable } from "copy-faithful";

button.addEventListener("click", async () => {
  try {
    const { rows, truncated } = await copyTable(tableElement, { plainTextFormat: "tsv" });
    status.textContent = truncated ? `Copied the first ${rows} rows` : "Copied";
  } catch {
    status.textContent = "The browser blocked the copy";
  }
});
```

### Without the clipboard

- `extractTable(element, options?)` reads a `<table>` or an ARIA table into a plain `TableGrid` object.
- `clipGrid(grid, minRow, maxRow, minCol, maxCol, includeHeaders?)` cuts out a part. The indexes start at 0 and include both ends.
- `toMarkdown(grid, options?)`, `toExcelHtml(grid, options?)`, `toTsv(grid, options?)` and `toCsv(grid, options?)` return strings.
- `serializeGrid(grid, options?)` returns everything a copy would write.

```ts
import { extractTable, toCsv } from "copy-faithful";

const csv = toCsv(extractTable(tableElement));
```

## Options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `target` | `"dual" \| "excel" \| "markdown" \| "tsv" \| "csv"` | `"dual"` | `"dual"` writes HTML and plain text. `"excel"` writes HTML and TSV. The others write plain text only |
| `plainTextFormat` | `"markdown" \| "tsv" \| "csv"` | `"markdown"` | Plain text format when `target` is `"dual"` |
| `formulaGuard` | `"escape" \| "text-format" \| "off"` | `"escape"` | `"escape"` puts `'` before formulas. `"text-format"` only marks the cell as text in the HTML and leaves CSV and TSV unprotected |
| `preserveLeadingZeros` | `boolean` | `true` | Keep `00482`, `03/04`, `1E5` and numbers of 12 or more digits as text |
| `googleSheetsMeta` | `boolean` | `true` | Add `data-sheets-value` to cells kept as text |
| `mergedCells` | `"empty" \| "repeat"` | `"empty"` | What the covered cells of a merged cell hold in Markdown, TSV and CSV |
| `headerJoiner` | `string` | `" / "` | Joins header rows into one in Markdown |
| `multilineInMarkdown` | `"br" \| "space"` | `"br"` | Line breaks inside Markdown cells |
| `includeLinks` | `"text" \| "markdown" \| "all"` | `"text"` | `"markdown"` and `"all"` both keep `http`, `https` and `mailto` links, in HTML and Markdown |
| `includeWebMarkdown` | `boolean` | `true` | Also write `web text/markdown` where supported |
| `pruneChromeOnlyColumns` | `boolean` | `true` | Drop columns that hold only controls and icons |
| `pruneEmptyRows` | `boolean` | `true` | Drop rows that hold only controls and icons, and rows without cells |
| `stripVisuallyHidden` | `boolean` | `true` | Leave out `.sr-only` and other elements hidden with CSS |
| `preferTimeDatetime` | `boolean` | `false` | Copy the `datetime` of `<time>` instead of its text |
| `includeHeaders` | `boolean` | `false` | Add the header rows when only body cells are selected |
| `interceptSingleCell` | `boolean` | `false` | Also handle a selection inside one cell |
| `ignoreSelectors` | `readonly string[]` | `[]` | More elements to leave out |
| `shadowRoots` | `readonly ShadowRoot[]` | the roots around `target` | Shadow roots in which selections are read |
| `selector` | `string` | none | Only handle tables that match (`attachCopyFaithful` only) |
| `maxRows` / `maxCols` / `maxCells` | `number` | `5000` / `200` / `100000` | Size limits for reading |
| `maxOutputChars` | `number` | `2000000` | Size limit of each output |

## How a cell is read

- `data-copy-value` wins over everything else.
- Buttons, form fields, SVG, media, menus, tooltips and `aria-hidden` elements are left out.
- A column name inside a sort button is kept.
- When the visible text is `aria-hidden` and nothing else is left, the screen reader text of the cell is used.
- Text that CSS puts on separate lines gets a line break. Items of a flex row get a space if there is a gap between them.
- Open shadow roots and slots are read as they are rendered.
- Rows and cells of an ARIA grid are ordered by `aria-rowindex` and `aria-colindex` when all of them have one.

## TanStack Table

`copyTanStackTable(table, options?)` works with v8 and v9. `extractTanStackTable(table, options?)` returns the `TableGrid` without copying. Both read values from the table instance, not from your rendered cells.

| `scope` | Rows |
| --- | --- |
| `"filtered"` (default) | All pages, filtered and sorted as on screen |
| `"page"` | The current page |
| `"selected"` | Selected rows and sub-rows, in the order on screen |
| `"all"` | Every row and sub-row, in the order of your data |

Column `meta` controls the output: `copyIgnore`, `copyFormat`, `copyAlign`, `copyHeader` and `copyValue(original, row)`. In v9, declare its type with the features:

```tsx
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { copyTanStackTable, type TanStackColumnMeta } from "copy-faithful/tanstack";

type Invoice = { id: string; amount: number };

const features = tableFeatures({ columnMeta: {} as TanStackColumnMeta<Invoice> });
const helper = createColumnHelper<typeof features, Invoice>();
const columns = helper.columns([
  helper.display({ id: "select", meta: { copyIgnore: true } }),
  helper.accessor("id", { header: "Invoice", meta: { copyFormat: "text" } }),
  helper.accessor("amount", {
    header: "Amount",
    meta: { copyAlign: "right", copyValue: (invoice) => invoice.amount.toFixed(2) },
  }),
]);

export function CopyInvoices({ data }: { data: Invoice[] }) {
  const table = useTable({ features, columns, data });
  return <button onClick={() => copyTanStackTable(table)}>Copy invoices</button>;
}
```

In v8, extend its `ColumnMeta` once in your project:

```ts
import type { RowData } from "@tanstack/react-table";
import type { TanStackColumnMeta } from "copy-faithful/tanstack";

declare module "@tanstack/react-table" {
  interface ColumnMeta<TData extends RowData, TValue> extends TanStackColumnMeta<TData> {}
}
```

## Shadow DOM

Attach to the shadow root or to an element inside it. Nothing else is needed.

If you attach outside, for example to `document`, name the shadow roots. Browsers do not report selections inside them otherwise:

```ts
import { attachCopyFaithful } from "copy-faithful";

attachCopyFaithful(document, { shadowRoots: [shadowRoot] });
```

## Iframes and popups

Attach to the document of the frame: `attachCopyFaithful(frame.contentDocument)`. A listener on the page does not see copies inside a frame.
