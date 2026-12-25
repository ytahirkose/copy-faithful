# copy-faithful

Make copying web tables faithful to the data: one `Ctrl/Cmd+C` puts clean, typed cells on the clipboard for Excel and Google Sheets, and clean GFM Markdown for AI chats and editors. Buttons, icons, checkboxes, tooltips, and hidden UI chrome are stripped automatically. Zero runtime dependencies, ESM-only (`copy-faithful` v1.0, Node `>=22.12`).

[![npm](https://img.shields.io/npm/v/copy-faithful.svg)](https://www.npmjs.com/package/copy-faithful)
[![CI](https://github.com/ytahirkose/copy-faithful/actions/workflows/ci.yml/badge.svg)](https://github.com/ytahirkose/copy-faithful/actions/workflows/ci.yml)
[![Demo](https://img.shields.io/badge/demo-live-0EA5E9.svg)](https://ytahirkose.github.io/copy-faithful/)
[![License](https://img.shields.io/badge/license-MIT-yellow.svg)](https://github.com/ytahirkose/copy-faithful/blob/main/LICENSE)

[Demo](https://ytahirkose.github.io/copy-faithful/) · [Guide](https://github.com/ytahirkose/copy-faithful/blob/main/docs/GUIDE.md) · [Security](https://github.com/ytahirkose/copy-faithful/blob/main/SECURITY.md) · [Changelog](https://github.com/ytahirkose/copy-faithful/blob/main/CHANGELOG.md)

![copy-faithful demo: Excel HTML and GFM Markdown preview](https://raw.githubusercontent.com/ytahirkose/copy-faithful/main/docs/demo-preview.png)

## Install

```bash
npm install copy-faithful
# Or add the shadcn/ui block:
npx shadcn@latest add https://raw.githubusercontent.com/ytahirkose/copy-faithful/main/registry/copy-table.json
```

Want to try it on any existing SaaS table right now? Drag the **1-click bookmarklet** from the [live demo](https://ytahirkose.github.io/copy-faithful/) to your bookmarks bar.

## Quick Start

```ts
import { attachCopyFaithful } from "copy-faithful";

const handle = attachCopyFaithful(document.querySelector(".data-table-wrap"), {
  onCopy: ({ rows, cols }) => console.log(`Copied ${rows}×${cols}`),
});

// Clean up when unmounting:
handle.detach();
```

In React 18/19:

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

## What It Does

- **Dual-format clipboard:** writes clean `<table>` HTML (`text/html`) for Excel/Sheets/Numbers and GFM Markdown (`text/plain` + `web text/markdown` where `ClipboardItem.supports()` allows it) for ChatGPT, Claude, Cursor, Slack, and GitHub.
- **UI chrome stripping:** removes `<button>`, `<svg>`, `<input>`, `<select>`, `[aria-hidden="true"]`, `[hidden]`, `[role="tooltip"|"menu"|"progressbar"]`, `.sr-only`, and `[data-copy-ignore]`, and drops columns/rows that become empty because they held only chrome.
- **Data fidelity:** preserves leading zeros (`00482`), short dates (`03/04`), and long numeric IDs using `mso-number-format:'\@'` and `data-sheets-value`; handles `rowspan`/`colspan`, multi-row `<thead>` headers, partial selections, Shadow DOM (`getComposedRanges`), and ARIA `role="grid"` tables.
- **Smart pass-through:** leaves single-cell text selections and edits inside `<input>`, `<textarea>`, or `contenteditable` untouched, as well as selections that include text outside the table.

## Declarative HTML Attributes

- `data-copy-ignore` — exclude an element or subtree.
- `data-copy-value="..."` — override cell text (works on status dots, badges, or checkboxes).
- `data-copy-format="text" | "number" | "date" | "raw"` — hint spreadsheet cell typing.
- `data-copy-faithful="off"` — disable interception on a specific table.

## Entrypoints

- `copy-faithful`: `attachCopyFaithful`, `copyTable`, `copySelection`, `extractTable`, `clipGrid`, `serializeGrid`, `toMarkdown`, `toExcelHtml`, `toTsv`, `toCsv`.
- `copy-faithful/react`: `<CopyFaithful>`, `<CopyTableButton>`, `useCopyFaithful`.
- `copy-faithful/tanstack`: `extractTanStackTable`, `copyTanStackTable` (structural adapter with zero dependency on `@tanstack/table-core`).

## Security

Neutralizes OWASP CWE-1236 spreadsheet formulas (`=`, `+`, `@`, `\t`, `\r`, non-numeric `-`) by default while keeping valid negative numbers (`-149.90`, `-$45.00`) intact. Strips zero-width and bidi override characters, allowlists `http:`/`https:`/`mailto:` links, rebuilds clipboard HTML from escaped text only, and enforces row/col/cell/output bounds. Details: [SECURITY.md](https://github.com/ytahirkose/copy-faithful/blob/main/SECURITY.md).

## When to use

Use `exceljs` or `sheetjs` when generating downloadable `.xlsx` files, and `turndown` for general article HTML to Markdown. Pick `copy-faithful` when you want native `Ctrl/Cmd+C` on web tables and grids to stay clean across spreadsheets and AI tools with zero runtime dependencies.

## Docs

- [Guide](https://github.com/ytahirkose/copy-faithful/blob/main/docs/GUIDE.md) · [Changelog](https://github.com/ytahirkose/copy-faithful/blob/main/CHANGELOG.md) · [SECURITY.md](https://github.com/ytahirkose/copy-faithful/blob/main/SECURITY.md)
- [AGENTS.md](https://github.com/ytahirkose/copy-faithful/blob/main/AGENTS.md) · [llms.txt](https://github.com/ytahirkose/copy-faithful/blob/main/llms.txt) · [llms-full.txt](https://github.com/ytahirkose/copy-faithful/blob/main/llms-full.txt)

MIT © [Yasar Tahir Kose](https://github.com/ytahirkose)
