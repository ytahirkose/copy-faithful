import { extractTable } from "./grid";
import type { BoundedOutput } from "./security";
import { extractSelectionGrid } from "./selection";
import { toCsvBounded, toTsvBounded } from "./serialize/delimited";
import { toExcelHtmlBounded } from "./serialize/excel-html";
import { toMarkdownBounded } from "./serialize/markdown";
import type {
  CopyFaithfulOptions,
  CopyResult,
  CopyTarget,
  PlainTextFormat,
  SerializedPayload,
  TableGrid
} from "./types";

type ClipboardItemWithSupports = typeof ClipboardItem & {
  supports?: (type: string) => boolean;
};

function resolvePlainTextFormat(target: CopyTarget, configured?: PlainTextFormat): PlainTextFormat {
  if (target === "markdown" || target === "tsv" || target === "csv") return target;
  return target === "excel" ? "tsv" : (configured ?? "markdown");
}

function serializePlainText(
  grid: TableGrid,
  format: PlainTextFormat,
  options: CopyFaithfulOptions
): BoundedOutput {
  switch (format) {
    case "tsv":
      return toTsvBounded(grid, options);
    case "csv":
      return toCsvBounded(grid, options);
    default:
      return toMarkdownBounded(grid, options);
  }
}

/** Returns the strings that a copy with these options writes, without touching the clipboard. */
export function serializeGrid(
  grid: TableGrid,
  options: CopyFaithfulOptions = {}
): SerializedPayload {
  const target: CopyTarget = options.target ?? "dual";
  const plainTextFormat = resolvePlainTextFormat(target, options.plainTextFormat);
  const includeWebMarkdown = options.includeWebMarkdown !== false;

  const html = target === "dual" || target === "excel" ? toExcelHtmlBounded(grid, options) : null;
  const plain = serializePlainText(grid, plainTextFormat, options);
  const markdown =
    includeWebMarkdown && (target === "dual" || target === "markdown")
      ? plainTextFormat === "markdown"
        ? plain
        : toMarkdownBounded(grid, options)
      : undefined;

  return {
    html: html?.value ?? "",
    plainText: plain.value,
    markdown: markdown?.value,
    target,
    plainTextFormat,
    truncated:
      grid.truncated || plain.truncated || html?.truncated === true || markdown?.truncated === true
  };
}

/**
 * Writes a payload in your own `copy` event handler and cancels the browser's copy.
 * Returns false when the event has no clipboard data.
 */
export function writeToClipboardEvent(event: ClipboardEvent, payload: SerializedPayload): boolean {
  const data = event.clipboardData;
  if (!data) return false;

  event.preventDefault();
  data.clearData();
  if (payload.html) {
    data.setData("text/html", payload.html);
  }
  data.setData("text/plain", payload.plainText);
  return true;
}

function supportsWebMarkdown(): boolean {
  if (typeof ClipboardItem === "undefined") return false;
  const ctor = ClipboardItem as ClipboardItemWithSupports;
  if (typeof ctor.supports !== "function") return false;
  try {
    return ctor.supports("web text/markdown");
  } catch {
    return false;
  }
}

function fallbackExecCopy(payload: SerializedPayload): boolean {
  if (typeof document === "undefined" || typeof document.execCommand !== "function") {
    return false;
  }
  // Capture on document runs before any page listener, which could otherwise replace the payload.
  // execCommand() may also return true without firing the event, so only the listener knows.
  let wrote = false;
  const onCopy = (event: ClipboardEvent): void => {
    wrote = writeToClipboardEvent(event, payload);
    if (wrote) event.stopImmediatePropagation();
  };
  document.addEventListener("copy", onCopy, { capture: true, once: true });
  try {
    return document.execCommand("copy") && wrote;
  } catch {
    return false;
  } finally {
    document.removeEventListener("copy", onCopy, { capture: true });
  }
}

async function writePayloadAsync(payload: SerializedPayload): Promise<{ webMarkdown: boolean }> {
  let wroteWebMarkdown = false;

  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === "function" &&
    typeof ClipboardItem !== "undefined" &&
    typeof Blob !== "undefined"
  ) {
    const items: Record<string, Blob> = {
      "text/plain": new Blob([payload.plainText], { type: "text/plain" })
    };
    if (payload.html) {
      items["text/html"] = new Blob([payload.html], { type: "text/html" });
    }
    if (payload.markdown && supportsWebMarkdown()) {
      items["web text/markdown"] = new Blob([payload.markdown], { type: "web text/markdown" });
      wroteWebMarkdown = true;
    }
    try {
      await navigator.clipboard.write([new ClipboardItem(items)]);
      return { webMarkdown: wroteWebMarkdown };
    } catch {
      // Fall through to execCommand / writeText fallbacks.
    }
  }

  if (fallbackExecCopy(payload)) {
    return { webMarkdown: false };
  }

  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    await navigator.clipboard.writeText(payload.plainText);
    return { webMarkdown: false };
  }

  throw new Error("copy-faithful: the browser gave no access to the clipboard");
}

/**
 * Copies a `TableGrid`, for example one from `extractTable()` that you changed.
 * Call it in a click or key handler. Rejects when the browser gives no clipboard access.
 */
export async function copyGrid(
  grid: TableGrid,
  options: CopyFaithfulOptions = {},
  source: CopyResult["source"] = "grid"
): Promise<CopyResult> {
  const payload = serializeGrid(grid, options);
  const { webMarkdown } = await writePayloadAsync(payload);

  return {
    rows: grid.rowCount,
    cols: grid.colCount,
    target: payload.target,
    plainTextFormat: payload.plainTextFormat,
    truncated: payload.truncated,
    source,
    html: payload.html,
    plainText: payload.plainText,
    webMarkdown,
    grid
  };
}

/**
 * Copies a whole `<table>` or ARIA table.
 * Call it in a click or key handler. Rejects when the browser gives no clipboard access.
 */
export async function copyTable(
  element: Element,
  options: CopyFaithfulOptions = {}
): Promise<CopyResult> {
  const grid = extractTable(element, options);
  return copyGrid(grid, options, "table");
}

/** Copies the selected cells. Resolves to `null` when fewer than two table cells are selected. */
export async function copySelection(options: CopyFaithfulOptions = {}): Promise<CopyResult | null> {
  const extracted = extractSelectionGrid(options);
  if (!extracted) return null;
  return copyGrid(extracted.grid, options, "selection");
}
