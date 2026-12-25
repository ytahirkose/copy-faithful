import { sanitizeUrl, stripInvisibleChars } from "./security";
import type { CellValueType, ExtractOptions, InlineLink } from "./types";

const IGNORED_TAGS = new Set([
  "BUTTON",
  "SVG",
  "INPUT",
  "SELECT",
  "TEXTAREA",
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEMPLATE",
  "AUDIO",
  "VIDEO",
  "CANVAS",
  "IFRAME",
  "OBJECT",
  "EMBED",
  "DIALOG",
  "METER",
  "PROGRESS"
]);

const IGNORED_ROLES = new Set([
  "tooltip",
  "menu",
  "menubar",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "progressbar",
  "toolbar",
  "dialog",
  "alertdialog",
  "listbox"
]);

const BLOCK_TAGS = new Set([
  "P",
  "DIV",
  "LI",
  "DT",
  "DD",
  "SECTION",
  "ARTICLE",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "BLOCKQUOTE",
  "PRE"
]);

const SR_ONLY_CLASSES = ["sr-only", "visually-hidden", "screen-reader-text", "screen-reader-only"];

export interface CleanedCellResult {
  text: string;
  links: InlineLink[];
  valueType: CellValueType;
  chromeOnly: boolean;
}

export function normalizeCellText(raw: string): string {
  const cleaned = stripInvisibleChars(raw)
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .replace(/\u00A0/g, " ");
  const lines = cleaned
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line) => line.length > 0);
  return lines.join("\n");
}

function parseCellValueType(raw: string | null): CellValueType {
  switch (raw?.toLowerCase()) {
    case "text":
      return "text";
    case "number":
      return "number";
    case "date":
      return "date";
    case "raw":
      return "raw";
    default:
      return "auto";
  }
}

function isVisuallyHidden(el: Element): boolean {
  for (const cls of SR_ONLY_CLASSES) {
    if (el.classList.contains(cls)) return true;
  }

  if (el.isConnected && typeof globalThis.getComputedStyle === "function") {
    try {
      const style = globalThis.getComputedStyle(el);
      if (style.display === "none") return true;
      // visibility is inherited: only the element that sets it is hidden within a visible table.
      if (style.visibility === "hidden" || style.visibility === "collapse") {
        const parent = el.parentElement;
        if (!parent || globalThis.getComputedStyle(parent).visibility !== style.visibility) {
          return true;
        }
      }
      if (style.clip === "rect(0px, 0px, 0px, 0px)" || style.clipPath === "inset(50%)") {
        return true;
      }
    } catch {
      // Ignore environments where getComputedStyle throws on detached/foreign nodes.
    }
  }
  return false;
}

/** Whether line breaks in the source of this element are shown, or are only code formatting. */
function preservesLineBreaks(el: Element): boolean {
  if (el.isConnected && typeof globalThis.getComputedStyle === "function") {
    try {
      const whiteSpace = globalThis.getComputedStyle(el).whiteSpace;
      if (whiteSpace) return /^(?:pre|break-spaces|preserve)/.test(whiteSpace);
    } catch {
      // Fall through to the tag check.
    }
  }
  return el.closest("pre") !== null;
}

/** A cell or row that is not rendered at all takes no place in the table. */
export function isNotRendered(el: Element, options: ExtractOptions): boolean {
  if (el.hasAttribute("hidden")) return true;
  if (options.stripVisuallyHidden === false || !el.isConnected) return false;
  try {
    return globalThis.getComputedStyle(el).display === "none";
  } catch {
    return false;
  }
}

export function isIgnored(el: Element, options: ExtractOptions): boolean {
  return shouldIgnoreElement(el, options.stripVisuallyHidden !== false, options.ignoreSelectors);
}

function shouldIgnoreElement(
  el: Element,
  stripHidden: boolean,
  ignoreSelectors: readonly string[] | undefined
): boolean {
  const ignoreAttr = el.getAttribute("data-copy-ignore");
  if (ignoreAttr !== null && ignoreAttr.toLowerCase() !== "false") return true;
  if (el.hasAttribute("hidden")) return true;
  if (el.getAttribute("aria-hidden")?.toLowerCase() === "true") return true;
  const tag = el.tagName.toUpperCase();
  if (IGNORED_TAGS.has(tag)) return true;

  const role = el.getAttribute("role")?.toLowerCase();
  if (role && IGNORED_ROLES.has(role)) return true;

  if (stripHidden && isVisuallyHidden(el)) return true;

  if (ignoreSelectors) {
    for (const sel of ignoreSelectors) {
      try {
        if (el.matches(sel)) return true;
      } catch {
        // Ignore invalid caller-supplied selectors gracefully.
      }
    }
  }
  return false;
}

function flattenNestedTable(tableEl: Element, options: ExtractOptions): string {
  const rows = Array.from(tableEl.querySelectorAll("tr")).filter(
    (tr) => tr.closest("table") === tableEl
  );
  const parts: string[] = [];
  for (const tr of rows) {
    const cells = Array.from(tr.children).filter(
      (child) => child.tagName === "TD" || child.tagName === "TH"
    );
    const values = cells
      .map((cell) => cleanCellElement(cell, options).text.replace(/\n+/g, " "))
      .filter((v) => v.length > 0);
    if (values.length > 0) parts.push(values.join(" | "));
  }
  return parts.join("; ");
}

export function cleanCellElement(cellEl: Element, options: ExtractOptions = {}): CleanedCellResult {
  const valueType = parseCellValueType(cellEl.getAttribute("data-copy-format"));
  const directValue = cellEl.getAttribute("data-copy-value");
  if (directValue !== null) {
    return {
      text: normalizeCellText(directValue),
      links: [],
      valueType,
      chromeOnly: false
    };
  }

  if (isIgnored(cellEl, options)) return { text: "", links: [], valueType, chromeOnly: true };

  const stripHidden = options.stripVisuallyHidden !== false;
  const retainLinks = options.includeLinks === "markdown" || options.includeLinks === "all";
  const preferTime = options.preferTimeDatetime === true;
  const ignoreSelectors = options.ignoreSelectors;

  let buffer = "";
  let hadChrome = false;
  const links: InlineLink[] = [];

  const appendBreak = (): void => {
    if (buffer.length > 0 && !buffer.endsWith("\n")) {
      buffer += "\n";
    }
  };

  const walk = (node: Node): void => {
    if (node.nodeType === 3 /* TEXT_NODE */) {
      const value = node.nodeValue ?? "";
      buffer +=
        /[\r\n]/.test(value) && !preservesLineBreaks(node.parentElement ?? cellEl)
          ? value.replace(/[\r\n]+/g, " ")
          : value;
      return;
    }
    if (node.nodeType !== 1 /* ELEMENT_NODE */) {
      return;
    }

    const el = node as Element;

    // Explicit data-copy-value on a descendant wins BEFORE chrome-tag filtering
    // (allows status dots, icons, or checkboxes to opt into a clean text value).
    const override = el.getAttribute("data-copy-value");
    if (override !== null) {
      const normalized = normalizeCellText(override);
      if (normalized) buffer += normalized;
      return;
    }

    if (shouldIgnoreElement(el, stripHidden, ignoreSelectors)) {
      hadChrome = true;
      return;
    }

    const tag = el.tagName.toUpperCase();

    if (tag === "BR") {
      buffer += "\n";
      return;
    }

    if (tag === "TABLE") {
      appendBreak();
      const flat = flattenNestedTable(el, options);
      if (flat) buffer += flat;
      appendBreak();
      return;
    }

    if (preferTime && tag === "TIME") {
      const datetime = el.getAttribute("datetime");
      if (datetime) {
        buffer += datetime;
        return;
      }
    }

    if (tag === "A") {
      const rawHref = el.getAttribute("href");
      const startLen = buffer.length;
      for (const child of Array.from(el.childNodes)) {
        walk(child);
      }
      if (retainLinks && rawHref) {
        const safeHref = sanitizeUrl(rawHref);
        const linkText = normalizeCellText(buffer.slice(startLen));
        if (safeHref && linkText) {
          const before = normalizeCellText(buffer.slice(0, startLen));
          links.push(
            before.includes(linkText)
              ? { text: linkText, href: safeHref, start: before.length }
              : { text: linkText, href: safeHref }
          );
        }
      }
      return;
    }

    const isBlock = BLOCK_TAGS.has(tag);
    if (isBlock) appendBreak();

    for (const child of Array.from(el.childNodes)) {
      walk(child);
    }

    if (isBlock) appendBreak();
  };

  for (const child of Array.from(cellEl.childNodes)) {
    walk(child);
  }

  const text = normalizeCellText(buffer);
  return {
    text,
    links,
    valueType,
    chromeOnly: text.length === 0 && hadChrome
  };
}
