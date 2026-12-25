import { serializeGrid, writeToClipboardEvent } from "./clipboard";
import { extractSelectionGrid, isEditableContext, parentAcrossShadow } from "./selection";
import type { AttachOptions, CopyFaithfulHandle, CopyResult } from "./types";

function isTableInsideTarget(table: Element, target: Document | Element | ShadowRoot): boolean {
  let current: Node | null = table;
  while (current && current !== target) current = parentAcrossShadow(current);
  return current !== null;
}

/** The shadow roots around the target: the browser only reports selections in roots it is given. */
function shadowRootsAround(target: Node): ShadowRoot[] {
  const roots: ShadowRoot[] = [];
  let root = target.getRootNode();
  while ("host" in root) {
    roots.push(root as ShadowRoot);
    root = (root as ShadowRoot).host.getRootNode();
  }
  return roots;
}

/**
 * Makes `Ctrl/Cmd+C` on two or more table cells inside `target` write clean HTML and Markdown.
 * All other copies stay with the browser. Does nothing on a server.
 *
 * @param target A document, element or shadow root. Default: `document`.
 * @returns A handle whose `detach()` removes the listener.
 */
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
    const accepts = (table: Element): boolean => {
      if (!isTableInsideTarget(table, resolvedTarget)) return false;
      try {
        return !options.selector || table.matches(options.selector);
      } catch {
        return false;
      }
    };
    const extracted = extractSelectionGrid(
      { ...options, shadowRoots: options.shadowRoots ?? shadowRootsAround(resolvedTarget) },
      accepts,
      // An iframe or a popup window has a selection of its own.
      (resolvedTarget.ownerDocument ?? (resolvedTarget as Document)).defaultView
    );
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
