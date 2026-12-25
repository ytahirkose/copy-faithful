import { extractTable } from "./grid";
import { extractSelectionGrid } from "./selection";
import { toCsv, toTsv } from "./serialize/delimited";
import { toExcelHtml } from "./serialize/excel-html";
import { toMarkdown } from "./serialize/markdown";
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
  return configured ?? "markdown";
}

function serializePlainText(
  grid: TableGrid,
  format: PlainTextFormat,
  options: CopyFaithfulOptions
): string {
  switch (format) {
    case "tsv":
      return toTsv(grid, options);
    case "csv":
      return toCsv(grid, options);
    default:
      return toMarkdown(grid, options);
  }
}

export function serializeGrid(
  grid: TableGrid,
  options: CopyFaithfulOptions = {}
): SerializedPayload {
  const target: CopyTarget = options.target ?? "dual";
  const plainTextFormat = resolvePlainTextFormat(target, options.plainTextFormat);
  const includeWebMarkdown = options.includeWebMarkdown !== false;

  const html = target === "dual" || target === "excel" ? toExcelHtml(grid, options) : "";
  const plainText =
    target === "excel" ? toTsv(grid, options) : serializePlainText(grid, plainTextFormat, options);
  const markdown =
    includeWebMarkdown && (target === "dual" || target === "markdown")
      ? plainTextFormat === "markdown"
        ? plainText
        : toMarkdown(grid, options)
      : undefined;

  return {
    html,
    plainText,
    markdown,
    target,
    plainTextFormat,
    truncated: grid.truncated
  };
}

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
  const onCopy = (event: ClipboardEvent): void => {
    writeToClipboardEvent(event, payload);
  };
  document.addEventListener("copy", onCopy, { once: true });
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.removeEventListener("copy", onCopy);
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
  }

  return { webMarkdown: false };
}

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

export async function copyTable(
  element: Element,
  options: CopyFaithfulOptions = {}
): Promise<CopyResult> {
  const grid = extractTable(element, options);
  return copyGrid(grid, options, "table");
}

export async function copySelection(options: CopyFaithfulOptions = {}): Promise<CopyResult | null> {
  const extracted = extractSelectionGrid(options);
  if (!extracted) return null;
  return copyGrid(extracted.grid, options, "selection");
}
