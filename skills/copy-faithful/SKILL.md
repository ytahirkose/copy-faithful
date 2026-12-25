---
name: copy-faithful
description: Wire dual-format table copy (clean Excel/Sheets HTML + clean GFM Markdown for AI chats) into web, React, or TanStack Table apps with zero runtime dependencies.
---

# `copy-faithful` Integration Skill (v1.0.0)

1. Choose the entrypoint:
   - Vanilla / DOM / SSR serializers: `copy-faithful` (`attachCopyFaithful`, `copyTable`, `extractTable`, `toMarkdown`, `toExcelHtml`, `toCsv`, `toTsv`).
   - React 18/19: `copy-faithful/react` (`<CopyFaithful>`, `<CopyTableButton>`, `useCopyFaithful`).
   - TanStack Table (v8/v9): `copy-faithful/tanstack` (`extractTanStackTable`, `copyTanStackTable`).
2. Annotate ambiguous or chrome elements declaratively:
   - `data-copy-ignore` on action menus, badges, or helper controls.
   - `data-copy-value="..."` on status dots, formatted numbers, or icons.
   - `data-copy-format="text"` on IDs/ZIPs/codes that must never convert to dates or scientific notation.
3. Keep defaults (`formulaGuard: "escape"`, `preserveLeadingZeros: true`, `pruneChromeOnlyColumns: true`, `interceptSingleCell: false`) unless the user explicitly asks to change them.
4. For Shadow DOM tables, pass `shadowRoots: [shadowRoot]` to `attachCopyFaithful`.
