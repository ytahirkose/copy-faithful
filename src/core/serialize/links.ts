import { sanitizeUrl } from "../security";
import type { InlineLink } from "../types";

export interface TextSegment {
  text: string;
  href?: string;
}

/**
 * Splits cell text at its links, walking forward once. Searching the already rendered output instead
 * would match inside the markup of an earlier link and let one href break out of another's attribute.
 */
export function splitByLinks(
  text: string,
  links: readonly InlineLink[] | undefined,
  offset = 0
): TextSegment[] {
  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const link of links ?? []) {
    const href = link.text ? sanitizeUrl(link.href) : null;
    if (!href) continue;
    const at = text.indexOf(link.text, Math.max(cursor, (link.start ?? 0) + offset));
    if (at < 0) continue;
    if (at > cursor) segments.push({ text: text.slice(cursor, at) });
    segments.push({ text: link.text, href });
    cursor = at + link.text.length;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) });
  return segments;
}
