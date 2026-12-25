# Security policy

## Supported versions

Fixes are released for the latest `1.x` version only.

| Version | Supported |
| :--- | :--- |
| `1.0.x` | Yes |

## What the package protects against

- **Spreadsheet Formula Injection (OWASP CWE-1236):** By default (`formulaGuard: "escape"`), cells starting with `=`, `@` (also full-width), `\t`, `\r`, or non-numeric `+`/`-` are prefixed with `'` in HTML, TSV and CSV, and marked as text in the HTML. Markdown is not changed, because it is not meant for spreadsheets. `"text-format"` marks cells as text in the HTML only, so TSV and CSV are then unprotected. Plain signed numbers, percentages, and currency figures (such as `-149.90`, `-$45.00`, `-12.5%`, `($45.00)`) are preserved as numbers.
- **HTML:** `toExcelHtml()` never copies raw `innerHTML`, `style`, `class`, or inline event attributes. The table is built again from escaped text. The package never writes to the page, so it needs no Trusted Types policy.
- **Links:** Only `http:`, `https:`, and `mailto:` links are retained when `includeLinks` is `"markdown"` or `"all"`. `javascript:`, `data:`, and `vbscript:` URLs are dropped.
- **Invisible characters:** C0 control characters (except `\t` and `\n`), soft hyphens, zero-width characters (`U+200B`, `U+2060–U+206F`, `U+FEFF`), bidi marks, overrides and isolates, Unicode tag characters (`U+E0000–U+E007F`) and runs of variation selectors are removed, because they can disguise text or carry a hidden prompt into an AI chat. Joiners (`U+200C`, `U+200D`) stay only where emoji and Arabic, Mongolian or Indic scripts need them, and tag characters only in the flags of England, Scotland and Wales.
- **Markdown:** Tags, links and images written in cell text are escaped. A bare URL stays as it is, and some Markdown viewers turn it into a link.
- **Hidden content:** Rows and cells that are not rendered, `aria-hidden` or `data-copy-ignore` are not copied. `stripVisuallyHidden: false` turns off the checks that need computed styles. Text that is hidden in other ways, such as white on white, is copied.
- **Size limits:** `maxRows` (5,000), `maxCols` (200), `maxCells` (100,000), and `maxOutputChars` (2,000,000) keep very large tables from freezing the page.
- **Not covered:** Copies that the browser handles itself, such as text inside one cell. Cell text can still contain a prompt in plain words. Apps that import pasted data must check it themselves.

The package has no install scripts, sends no network requests and collects no data.

## Reporting a vulnerability

Please do not open a public issue. Use a [private GitHub advisory](https://github.com/ytahirkose/copy-faithful/security/advisories/new) or write to ytahirkose@gmail.com. This project has one maintainer. Expect a first answer within a week.

## Releases

`.github/workflows/release.yml` builds each release and publishes it with npm trusted publishing (OIDC) and provenance. Run `npm audit signatures` to check the package you installed.
