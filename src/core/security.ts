import type { CellValueType, FormulaGuardMode } from "./types";

export const DEFAULT_MAX_ROWS: number = 5_000;
export const DEFAULT_MAX_COLS: number = 200;
export const DEFAULT_MAX_CELLS: number = 100_000;
export const DEFAULT_MAX_OUTPUT_CHARS: number = 2_000_000;

// Characters nobody can see but an AI chat or a spreadsheet still reads: C0 controls (except \t and
// \n), DEL, soft hyphen, zero-width chars, bidi marks/overrides/isolates and Unicode tag characters
// (which can spell out a whole hidden prompt). The flags of England, Scotland and Wales are the only
// emoji made of tag characters, so group 1 keeps them.
const INVISIBLE_CHARS_RE =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: intentionally strips C0 controls, bidi overrides, and zero-width chars
  /(\u{1F3F4}\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F})|[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\u061C\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF\uFFF9-\uFFFB\u{E0000}-\u{E007F}]/gu;

// ZWNJ/ZWJ are part of the spelling in Persian, Arabic and Indic text and of emoji such as families,
// so they stay behind those characters and go everywhere else. Bengali and Kannada also put one
// between a letter and the sign that follows it.
const STRAY_JOINER_RE =
  /(?<![\p{Extended_Pictographic}\p{Emoji_Modifier}\p{M}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Mongolian}])[\u200C\u200D](?!\p{M})/gu;

// The Mongolian vowel separator is spelling behind a Mongolian letter and invisible elsewhere.
const STRAY_VOWEL_SEPARATOR_RE = /(?<![\u1820-\u18AA])\u180E/g;

// One variation selector picks a glyph; a run of them only carries hidden data.
const EXTRA_VARIATION_SELECTOR_RE =
  /(?<=[\uFE00-\uFE0F\u{E0100}-\u{E01EF}])[\uFE00-\uFE0F\u{E0100}-\u{E01EF}]+/gu;

// Valid signed numeric / currency / percentage values (including accounting parens like ($45.00)).
// Kept strict so payloads like "+cmd|' /C calc'!A0" or "-2+3" are still flagged as formula-like.
// Both 1,234.56 and 1.234,56 are numbers, with the currency sign on either side.
const NUMBER_SRC =
  "(?:[$€£¥₺₹]\\s*)?(?:\\d{1,3}(?:[,\\s]\\d{3})+(?:\\.\\d+)?|\\d{1,3}(?:[.\\s]\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?(?:[eE][-+]?\\d+)?)\\s*[%$€£¥₺₹]?";
const SAFE_SIGNED_NUMBER_RE = new RegExp(
  `^(?:[-+]?\\s*${NUMBER_SRC}|\\(\\s*${NUMBER_SRC}\\s*\\))$`
);

// A lone "-" or "--" is how tables show "no value".
const DASH_PLACEHOLDER_RE = /^[-+]+$/;

const LEADING_ZERO_CODE_RE = /^-?0\d+$/;
const AMBIGUOUS_SHORT_DATE_RE = /^\d{1,2}[-/]\d{1,2}$/;
const LONG_NUMERIC_ID_RE = /^[-+]?\d{12,}$/;
// "1E5" is a product code until a spreadsheet turns it into 100000.
const EXPONENT_LIKE_CODE_RE = /^\d+[eE]\d+$/;
const SAFE_SCHEME_RE = /^(?:https?|mailto):/i;
const HAS_SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;

export function stripInvisibleChars(value: string): string {
  return value
    .replace(INVISIBLE_CHARS_RE, "$1")
    .replace(STRAY_JOINER_RE, "")
    .replace(STRAY_VOWEL_SEPARATOR_RE, "")
    .replace(EXTRA_VARIATION_SELECTOR_RE, "");
}

export function sanitizeUrl(rawHref: string): string | null {
  const cleaned = stripInvisibleChars(rawHref).trim();
  if (!cleaned) return null;

  // Reject protocol-relative obfuscations and whitespace-injected schemes.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: strips whitespace and control chars before scheme check
  const compact = cleaned.replace(/[\s\u0000-\u001F]+/g, "");
  if (SAFE_SCHEME_RE.test(compact)) {
    try {
      const parsed = new URL(cleaned);
      if (
        parsed.protocol === "http:" ||
        parsed.protocol === "https:" ||
        parsed.protocol === "mailto:"
      ) {
        return cleaned;
      }
      return null;
    } catch {
      return null;
    }
  }

  if (HAS_SCHEME_RE.test(compact)) {
    return null;
  }

  // Relative URL: resolve the way the page does, if there is a page.
  const base = globalThis.document?.baseURI ?? globalThis.location?.href;
  if (!base) return null;
  try {
    const resolved = new URL(cleaned, base);
    if (resolved.protocol === "http:" || resolved.protocol === "https:") {
      return resolved.href;
    }
  } catch {
    // Not a URL.
  }
  return null;
}

export function isSafeSignedNumber(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  return SAFE_SIGNED_NUMBER_RE.test(trimmed);
}

export function isFormulaLike(value: string): boolean {
  if (!value) return false;
  if (value[0] === "\t" || value[0] === "\r") return true;
  const trimmed = value.trim();
  // Japanese and Chinese Excel read the full-width signs as formulas too.
  if (/^[=@＝＠]/.test(trimmed)) return true;
  if (/^[-+＋－]/.test(trimmed)) {
    return !DASH_PLACEHOLDER_RE.test(trimmed) && !isSafeSignedNumber(trimmed);
  }
  return false;
}

export function needsTextPreservation(
  value: string,
  valueType: CellValueType,
  preserveLeadingZeros: boolean
): boolean {
  if (valueType === "text") return true;
  if (valueType === "number" || valueType === "date" || valueType === "raw") return false;
  if (!preserveLeadingZeros) return false;

  const trimmed = value.trim();
  if (!trimmed) return false;
  return (
    LEADING_ZERO_CODE_RE.test(trimmed) ||
    AMBIGUOUS_SHORT_DATE_RE.test(trimmed) ||
    LONG_NUMERIC_ID_RE.test(trimmed) ||
    EXPONENT_LIKE_CODE_RE.test(trimmed)
  );
}

export function neutralizeFormulaForSpreadsheet(
  value: string,
  mode: FormulaGuardMode
): { text: string; forceText: boolean } {
  if (mode === "off" || !isFormulaLike(value)) {
    return { text: value, forceText: false };
  }
  if (mode === "text-format") {
    return { text: value, forceText: true };
  }
  return { text: "'" + value, forceText: true };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface BoundedOutput {
  value: string;
  truncated: boolean;
}

/**
 * How many whole rows fit. Cutting in the middle of a row would leave a broken tag or an open quote
 * that swallows whatever is pasted next.
 */
export function countRowsWithin(
  rows: readonly string[],
  separatorLength: number,
  maxOutputChars: number
): number {
  let length = 0;
  for (let i = 0; i < rows.length; i++) {
    length += rows[i]!.length + (i > 0 ? separatorLength : 0);
    if (length > maxOutputChars) return i;
  }
  return rows.length;
}

export function joinRowsWithin(
  rows: readonly string[],
  separator: string,
  maxOutputChars: number
): BoundedOutput {
  const count = countRowsWithin(rows, separator.length, maxOutputChars);
  return { value: rows.slice(0, count).join(separator), truncated: count < rows.length };
}
