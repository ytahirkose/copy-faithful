import type { CellValueType, FormulaGuardMode } from "./types";

export const DEFAULT_MAX_ROWS: number = 5_000;
export const DEFAULT_MAX_COLS: number = 200;
export const DEFAULT_MAX_CELLS: number = 100_000;
export const DEFAULT_MAX_OUTPUT_CHARS: number = 2_000_000;

// C0 controls (except \t and \n), DEL, zero-width chars, and bidi overrides/isolates.
const INVISIBLE_CHARS_RE =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: intentionally strips C0 controls, bidi overrides, and zero-width chars
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200D\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g;

// Valid signed numeric / currency / percentage values (including accounting parens like ($45.00)).
// Kept strict so payloads like "+cmd|' /C calc'!A0" or "-2+3" are still flagged as formula-like.
const SAFE_SIGNED_NUMBER_RE =
  /^(?:[-+]?\s*(?:[$€£¥₺₹]\s*)?(?:\d{1,3}(?:[,\s]\d{3})+|\d+)(?:[.,]\d+)?\s*%?|\(\s*(?:[$€£¥₺₹]\s*)?(?:\d{1,3}(?:[,\s]\d{3})+|\d+)(?:[.,]\d+)?\s*%?\s*\))$/;

const LEADING_ZERO_CODE_RE = /^-?0\d+$/;
const AMBIGUOUS_SHORT_DATE_RE = /^\d{1,2}[-/]\d{1,2}$/;
const LONG_NUMERIC_ID_RE = /^\d{12,}$/;
const SAFE_SCHEME_RE = /^(?:https?|mailto):/i;
const HAS_SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;

export function stripInvisibleChars(value: string): string {
  return value.replace(INVISIBLE_CHARS_RE, "");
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

  // Relative URL: resolve against current page origin if available.
  if (
    cleaned.startsWith("/") ||
    cleaned.startsWith("./") ||
    cleaned.startsWith("../") ||
    cleaned.startsWith("#")
  ) {
    const base = typeof globalThis.location?.href === "string" ? globalThis.location.href : null;
    if (!base) return null;
    try {
      const resolved = new URL(cleaned, base);
      if (resolved.protocol === "http:" || resolved.protocol === "https:") {
        return resolved.href;
      }
    } catch {
      return null;
    }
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
  const first = value[0];
  if (first === "=" || first === "@" || first === "\t" || first === "\r") {
    return true;
  }
  if (first === "+" || first === "-") {
    return !isSafeSignedNumber(value);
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
    LONG_NUMERIC_ID_RE.test(trimmed)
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

export function truncateOutput(
  output: string,
  maxOutputChars: number
): { value: string; truncated: boolean } {
  if (output.length <= maxOutputChars) {
    return { value: output, truncated: false };
  }
  return { value: output.slice(0, maxOutputChars), truncated: true };
}
