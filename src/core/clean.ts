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
/** `sr-only sm:not-sr-only`: hidden on small screens only. */
const UNDO_SR_ONLY_RE = /(?:^|[\s:])not-(?:sr-only|visually-hidden)(?:\s|$)/;

const HAS_WORD_RE = /[\p{L}\p{N}]/u;
/** Buttons that show a value or a state, not the name of the column. */
const CONTROL_BUTTON_ROLES = new Set(["combobox", "checkbox", "switch", "radio"]);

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

function computedStyleOf(el: Element | null): CSSStyleDeclaration | null {
  if (!el?.isConnected || typeof globalThis.getComputedStyle !== "function") return null;
  try {
    return globalThis.getComputedStyle(el);
  } catch {
    return null;
  }
}

function hasSrOnlyClass(el: Element): boolean {
  if (!SR_ONLY_CLASSES.some((cls) => el.classList.contains(cls))) return false;
  const undone = UNDO_SR_ONLY_RE.test(el.getAttribute("class") ?? "");
  return !undone || computedStyleOf(el)?.position !== "static";
}

/** The nodes as they are rendered: slotted content, and the inside of open shadow roots. */
function renderedChildren(el: Element): Node[] {
  if (el.shadowRoot) return Array.from(el.shadowRoot.childNodes);
  if (el.tagName === "SLOT") {
    const assigned = (el as HTMLSlotElement).assignedNodes?.({ flatten: true });
    if (assigned && assigned.length > 0) return assigned;
  }
  return Array.from(el.childNodes);
}

/** What keeps the text of this element apart from its neighbours on screen. */
function separatorOf(el: Element): "" | " " | "\n" {
  if (BLOCK_TAGS.has(el.tagName.toUpperCase())) return "\n";
  const style = computedStyleOf(el);
  if (!style?.display || /^(?:inline|contents|none|table-|ruby)/.test(style.display)) return "";

  const parent = computedStyleOf(el.assignedSlot ?? el.parentElement);
  if (parent && /flex$/.test(parent.display) && !parent.flexDirection.startsWith("column")) {
    const isApart =
      parent.justifyContent.startsWith("space-") ||
      [parent.columnGap, style.marginLeft, style.marginRight].some((v) => Number.parseFloat(v) > 0);
    return isApart ? " " : "";
  }
  return "\n";
}

function isVisuallyHidden(el: Element): boolean {
  if (hasSrOnlyClass(el)) return true;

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
  ignoreSelectors: readonly string[] | undefined,
  allowButton = false
): boolean {
  const ignoreAttr = el.getAttribute("data-copy-ignore");
  if (ignoreAttr !== null && ignoreAttr.toLowerCase() !== "false") return true;
  if (el.hasAttribute("hidden")) return true;
  if (el.getAttribute("aria-hidden")?.toLowerCase() === "true") return true;
  const tag = el.tagName.toUpperCase();
  if (IGNORED_TAGS.has(tag) && !(allowButton && tag === "BUTTON")) return true;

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

/** The text for screen readers, unless it names a link or button such as "Edit". */
function screenReaderText(el: Element, ignoreSelectors: readonly string[] | undefined): string {
  if (el.closest("a,button") || shouldIgnoreElement(el, false, ignoreSelectors)) return "";
  if (el.querySelector("[data-copy-ignore],[hidden],[aria-hidden]")) return "";
  const style = computedStyleOf(el);
  if (style?.display === "none" || style?.visibility === "hidden") return "";
  return isVisuallyHidden(el) ? (el.textContent ?? "") : "";
}

function isLabelButton(el: Element): boolean {
  return (
    el.tagName === "BUTTON" &&
    !CONTROL_BUTTON_ROLES.has(el.getAttribute("role")?.toLowerCase() ?? "") &&
    el.getAttribute("aria-haspopup")?.toLowerCase() !== "listbox"
  );
}

/** Sortable headers keep the column name inside a button: `<th><button>Email</button></th>`. */
export function readHeaderButtonLabel(cellEl: Element, options: ExtractOptions): string {
  const isHiddenByParent = (el: Element): boolean => {
    for (let up = el.parentElement; up && up !== cellEl; up = up.parentElement) {
      if (isIgnored(up, options)) return true;
    }
    return false;
  };
  for (const button of Array.from(cellEl.querySelectorAll("button"))) {
    if (!isLabelButton(button) || isHiddenByParent(button)) continue;
    const { text } = cleanCellElement(button, options, true);
    if (HAS_WORD_RE.test(text)) return text;
  }
  return "";
}

export function hasWord(text: string): boolean {
  return HAS_WORD_RE.test(text);
}

export function cleanCellElement(
  cellEl: Element,
  options: ExtractOptions = {},
  isLabel = false
): CleanedCellResult {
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

  if (
    shouldIgnoreElement(
      cellEl,
      options.stripVisuallyHidden !== false,
      options.ignoreSelectors,
      isLabel
    )
  )
    return { text: "", links: [], valueType, chromeOnly: true };

  const stripHidden = options.stripVisuallyHidden !== false;
  const retainLinks = options.includeLinks === "markdown" || options.includeLinks === "all";
  const preferTime = options.preferTimeDatetime === true;
  const ignoreSelectors = options.ignoreSelectors;

  let buffer = "";
  let hadChrome = false;
  let hidesWords = false;
  let alternative = "";
  const links: InlineLink[] = [];

  const separate = (separator: string): void => {
    if (separator && buffer.length > 0 && !buffer.endsWith("\n") && !buffer.endsWith(separator)) {
      buffer += separator;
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
    const separator = separatorOf(el);
    const before = buffer;
    separate(separator);
    if (walkElement(el)) separate(separator);
    else buffer = before;
  };

  /** Returns false for an element that is left out. */
  const walkElement = (el: Element): boolean => {
    // Explicit data-copy-value on a descendant wins BEFORE chrome-tag filtering
    // (allows status dots, icons, or checkboxes to opt into a clean text value).
    const override = el.getAttribute("data-copy-value");
    if (override !== null) {
      const normalized = normalizeCellText(override);
      if (normalized) buffer += normalized;
      return true;
    }

    if (shouldIgnoreElement(el, stripHidden, ignoreSelectors)) {
      hadChrome = true;
      if (el.getAttribute("aria-hidden")?.toLowerCase() === "true") {
        hidesWords ||= hasWord(el.textContent ?? "");
      } else if (stripHidden) {
        alternative += ` ${screenReaderText(el, ignoreSelectors)}`;
      }
      return false;
    }

    const tag = el.tagName.toUpperCase();

    if (tag === "BR") {
      buffer += "\n";
      return true;
    }

    if (tag === "TABLE") {
      separate("\n");
      buffer += flattenNestedTable(el, options);
      separate("\n");
      return true;
    }

    if (preferTime && tag === "TIME") {
      const datetime = el.getAttribute("datetime");
      if (datetime) {
        buffer += datetime;
        return true;
      }
    }

    if (tag === "A") {
      const rawHref = el.getAttribute("href");
      const startLen = buffer.length;
      for (const child of renderedChildren(el)) {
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
      return true;
    }

    for (const child of renderedChildren(el)) {
      walk(child);
    }
    return true;
  };

  for (const child of renderedChildren(cellEl)) {
    walk(child);
  }

  let text = normalizeCellText(buffer);
  // `<span aria-hidden="true">$5</span><span class="sr-only">5 dollars</span>`: with the first part
  // gone, the second is the only text of the cell.
  if (text === "" && hidesWords) text = normalizeCellText(alternative);
  return {
    text,
    links,
    valueType,
    chromeOnly: text.length === 0 && hadChrome
  };
}
