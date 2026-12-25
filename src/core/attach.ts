import { serializeGrid, writeToClipboardEvent } from "./clipboard";
import { extractSelectionGrid } from "./selection";
import type { AttachOptions, CopyFaithfulHandle, CopyResult } from "./types";

function isTableInsideTarget(table: Element, target: Document | Element | ShadowRoot): boolean {
  if (target.nodeType === 9 /* DOCUMENT_NODE */) return true;
  if ("contains" in target && typeof target.contains === "function") {
    return target.contains(table);
  }
  return false;
}

export function attachCopyFaithful(
  target?: Document | Element | ShadowRoot | null,
  options: AttachOptions = {}
): CopyFaithfulHandle {
  const resolvedTarget = target ?? (typeof document !== "undefined" ? document : null);
  if (!resolvedTarget) {
    return { detach: () => undefined };
  }

  let detached = false;

  const handleCopy = (rawEvent: Event): void => {
    if (detached) return;
    const event = rawEvent as ClipboardEvent;
    const extracted = extractSelectionGrid(options);
    if (!extracted) return;

    if (!isTableInsideTarget(extracted.table, resolvedTarget)) return;

    if (options.selector) {
      try {
        if (!extracted.table.matches(options.selector)) return;
      } catch {
        return;
      }
    }

    const payload = serializeGrid(extracted.grid, options);
    const wrote = writeToClipboardEvent(event, payload);
    if (!wrote) return;

    if (options.onCopy) {
      const result: CopyResult = {
        rows: extracted.grid.rowCount,
        cols: extracted.grid.colCount,
        target: payload.target,
        plainTextFormat: payload.plainTextFormat,
        truncated: payload.truncated,
        source: "selection",
        html: payload.html,
        plainText: payload.plainText,
        webMarkdown: false,
        grid: extracted.grid
      };
      options.onCopy(result);
    }
  };

  resolvedTarget.addEventListener("copy", handleCopy);

  const detach = (): void => {
    if (detached) return;
    detached = true;
    resolvedTarget.removeEventListener("copy", handleCopy);
    options.signal?.removeEventListener("abort", detach);
  };

  if (options.signal) {
    if (options.signal.aborted) {
      detach();
    } else {
      options.signal.addEventListener("abort", detach, { once: true });
    }
  }

  return { detach };
}
