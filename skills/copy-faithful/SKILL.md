---
name: copy-faithful
description: Add clean table copying to a web app with the copy-faithful npm package. Use when users copy HTML tables, data grids or TanStack tables into Excel, Google Sheets or AI chats and get buttons, lost leading zeros or broken cells, or when asked for a "copy table" button or for table to Markdown, CSV or TSV conversion in the browser.
---

# copy-faithful (v1.0.4)

1. Pick the function:

   | Need | Use |
   | --- | --- |
   | Better `Ctrl/Cmd+C` on tables | `attachCopyFaithful(element)`, in React `<CopyFaithful>` |
   | A copy button | `copyTable(element)`, in React `<CopyTableButton target={ref}>` |
   | All rows of a paginated or virtualised TanStack Table (v8, v9) | `copyTanStackTable(table)` from `copy-faithful/tanstack` |
   | A string, no clipboard | `toMarkdown(extractTable(element))`, also `toCsv`, `toTsv`, `toExcelHtml` |

2. Call the copy functions directly in a click handler and handle the rejection.
3. Mark cells that come out wrong:
   - `data-copy-value="Active"` on a status dot, an icon or a button that holds the value.
   - `data-copy-ignore` on helper content.
   - `data-copy-format="text"` on codes that spreadsheets would convert.
4. Keep the default options unless the user asks for a change. `formulaGuard: "off"` removes the protection against formula injection.
5. Check the result: copy the table and paste it into a text editor. Every column with data should be there.

All signatures and options are in `node_modules/copy-faithful/llms-full.txt`.
