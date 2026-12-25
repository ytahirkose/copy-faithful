# copy-faithful

When people copy a table from a web page, the buttons, icons and hidden labels come along, and Excel turns `00482` into `482`. copy-faithful fixes the copy: `Ctrl/Cmd+C` gives spreadsheets clean cells and gives AI chats and editors a Markdown table.

[![npm](https://img.shields.io/npm/v/copy-faithful.svg)](https://www.npmjs.com/package/copy-faithful)
[![CI](https://github.com/ytahirkose/copy-faithful/actions/workflows/ci.yml/badge.svg)](https://github.com/ytahirkose/copy-faithful/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT-yellow.svg)](https://github.com/ytahirkose/copy-faithful/blob/main/LICENSE)

[Try the demo](https://ytahirkose.github.io/copy-faithful/) · [Guide](https://github.com/ytahirkose/copy-faithful/blob/main/docs/GUIDE.md)

![The demo: a table, its Excel preview and its Markdown preview](https://raw.githubusercontent.com/ytahirkose/copy-faithful/main/docs/demo-preview.png)

## Install

```bash
npm install copy-faithful
```

It has no runtime dependencies and is ESM only. React is needed only for `copy-faithful/react`.

## Use it

Attach it once, to the document or to any element around your tables:

```ts
import { attachCopyFaithful } from "copy-faithful";

const handle = attachCopyFaithful(document);

// When you no longer need it:
handle.detach();
```

From then on, copying two or more cells of a table inside that element writes the clean version. Everything else is copied by the browser as before: text inside one cell, text fields, and selections that include text outside the table.

In React, wrap the table. The button is optional:

```tsx
import { useRef } from "react";
import { CopyFaithful, CopyTableButton } from "copy-faithful/react";

export function OrdersTable({ children }: { children: React.ReactNode }) {
  const tableRef = useRef<HTMLTableElement>(null);
  return (
    <CopyFaithful>
      <CopyTableButton target={tableRef} />
      <table ref={tableRef}>{children}</table>
    </CopyFaithful>
  );
}
```

To copy from your own code, call `copyTable(element)` in a click handler. The browser only allows clipboard access after a user action.

For shadcn/ui there is a ready component:

```bash
npx shadcn@latest add https://raw.githubusercontent.com/ytahirkose/copy-faithful/main/registry/copy-table.json
```

## What lands on the clipboard

- **HTML** for Excel, Google Sheets and Numbers. Codes such as `00482`, `03/04` and long IDs are marked as text so that they stay as they are.
- **Markdown** as the plain text. Set `plainTextFormat` to `"tsv"` or `"csv"` if you prefer those.

Buttons, form fields, icons, tooltips and hidden elements are left out. A column or row that held nothing else goes too. Merged cells, header groups and ARIA grids (`role="grid"`) are supported.

## Correct a cell in the markup

| Attribute | Effect |
| --- | --- |
| `data-copy-value="Active"` | Copies this text instead of the content |
| `data-copy-ignore` | Leaves the element out |
| `data-copy-format="text"` | Tells spreadsheets not to convert the cell |
| `data-copy-faithful="off"` | On a table: the browser handles the copy |

## TanStack Table

A paginated or virtualised table has only some of its rows in the page. This copies from the table instance instead, so all filtered rows are included. It works with v8 and v9.

```ts
import { copyTanStackTable } from "copy-faithful/tanstack";

await copyTanStackTable(table, { scope: "filtered" });
```

## Limits

- Only rows that are in the page can be copied. For virtualised tables use the TanStack function above, or build the data yourself.
- Text inside a `<button>` in a body cell is left out. If it is data, add `data-copy-value`. Column names inside sort buttons are kept.
- A selection is widened to a rectangle. Dragging from the end of one row to the start of the next copies both rows in full.
- Table captions and images are not copied.
- Output stops at 5,000 rows, 200 columns or 100,000 cells. `result.truncated` tells you when that happened, and you can raise the limits.
- To create `.xlsx` files, use a library such as ExcelJS. To convert whole articles to Markdown, use Turndown.

## Security

Cell text that a spreadsheet would run as a formula (`=…`, `@…`, `+cmd…`) gets a leading `'`. Numbers such as `-149.90` are not touched. The copied HTML is built from escaped text, never from the page's own markup. [SECURITY.md](https://github.com/ytahirkose/copy-faithful/blob/main/SECURITY.md) has the details.

## More

[Guide with all options](https://github.com/ytahirkose/copy-faithful/blob/main/docs/GUIDE.md) · [Changelog](https://github.com/ytahirkose/copy-faithful/blob/main/CHANGELOG.md) · [Notes for coding agents](https://github.com/ytahirkose/copy-faithful/blob/main/AGENTS.md)

MIT © [Yaşar Tahir Köse](https://github.com/ytahirkose)
