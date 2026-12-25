import { serializeGrid, writeToClipboardEvent } from "./clipboard";
import { extractSelectionGrid, isEditableContext } from "./selection";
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
  return attachWithOptions(target, () => options);
}

/** Reads the options at each copy, so that a framework can change them without attaching again. */
export function attachWithOptions(
  target: Document | Element | ShadowRoot | null | undefined,
  getOptions: () => AttachOptions
): CopyFaithfulHandle {
  const resolvedTarget = target ?? (typeof document !== "undefined" ? document : null);
  if (!resolvedTarget) {
    return { detach: () => undefined };
  }

  let detached = false;

  const handleCopy = (rawEvent: Event): void => {
    const event = rawEvent as ClipboardEvent;
    // Another handler wrote the clipboard already, or the copy comes from a text field while a table
    // is still selected behind it.
    if (detached || event.defaultPrevented) return;
    if (isEditableContext((event.composedPath()[0] ?? event.target) as Node | null)) return;

    const options = getOptions();
    const extracted = extractSelectionGrid(options, (table) => {
      if (!isTableInsideTarget(table, resolvedTarget)) return false;
      try {
        return !options.selector || table.matches(options.selector);
      } catch {
        return false;
      }
    });
    if (!extracted) return;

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

  const { signal } = getOptions();
  const detach = (): void => {
    if (detached) return;
    detached = true;
    resolvedTarget.removeEventListener("copy", handleCopy);
    signal?.removeEventListener("abort", detach);
  };

  if (signal) {
    if (signal.aborted) {
      detach();
    } else {
      signal.addEventListener("abort", detach, { once: true });
    }
  }

  return { detach };
}
