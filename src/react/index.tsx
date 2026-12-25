import type { ComponentPropsWithoutRef, ReactElement, ReactNode, RefObject } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { attachWithOptions } from "../core/attach";
import { copyTable } from "../core/clipboard";
import type {
  AttachOptions,
  CopyFaithfulHandle,
  CopyFaithfulOptions,
  CopyResult
} from "../core/types";

export interface CopyFaithfulProps extends Omit<ComponentPropsWithoutRef<"div">, "onCopy"> {
  children: ReactNode;
  options?: AttachOptions;
  onCopy?: (result: CopyResult) => void;
}

export interface CopyTableButtonProps
  extends Omit<ComponentPropsWithoutRef<"button">, "onCopy" | "onError"> {
  target: RefObject<Element | null> | (() => Element | null);
  options?: CopyFaithfulOptions;
  onCopy?: (result: CopyResult) => void;
  onError?: (error: unknown) => void;
  copiedLabel?: ReactNode;
  copiedDurationMs?: number;
  children?: ReactNode;
}

/** `attachCopyFaithful()` for the element behind `ref`, as long as the component is mounted. */
export function useCopyFaithful(ref: RefObject<Element | null>, options: AttachOptions = {}): void {
  const optionsRef = useRef<AttachOptions>(options);
  const attachedRef = useRef<{
    element: Element;
    signal: AbortSignal | undefined;
    handle: CopyFaithfulHandle;
  } | null>(null);

  // Runs on every commit: the element behind the ref can appear or be replaced at any render.
  useEffect(() => {
    optionsRef.current = options;
    const element = ref.current;
    const attached = attachedRef.current;
    if (attached?.element === element && attached?.signal === options.signal) return;

    attached?.handle.detach();
    attachedRef.current = element && {
      element,
      signal: options.signal,
      handle: attachWithOptions(element, () => optionsRef.current)
    };
  });

  useEffect(
    () => () => {
      attachedRef.current?.handle.detach();
      attachedRef.current = null;
    },
    []
  );
}

/** A `<div>` in which copied tables are clean. */
export function CopyFaithful(props: CopyFaithfulProps): ReactElement {
  const { children, options, onCopy, ...rest } = props;
  const containerRef = useRef<HTMLDivElement>(null);

  const mergedOptions: AttachOptions = {
    ...options,
    onCopy: onCopy ?? options?.onCopy
  };

  useCopyFaithful(containerRef, mergedOptions);

  return (
    <div ref={containerRef} {...rest}>
      {children}
    </div>
  );
}

/** A button that copies the table behind `target`. Failures go to `onError`. */
export function CopyTableButton(props: CopyTableButtonProps): ReactElement {
  const {
    target,
    options,
    onCopy,
    onError,
    copiedLabel = "Copied",
    copiedDurationMs = 1800,
    children = "Copy table",
    onClick,
    type = "button",
    ...rest
  } = props;

  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleClick = useCallback(
    async (event: React.MouseEvent<HTMLButtonElement>): Promise<void> => {
      onClick?.(event);
      if (event.defaultPrevented) return;

      const element = typeof target === "function" ? target() : target.current;
      if (!element) return;

      try {
        const result = await copyTable(element, options);
        if (mountedRef.current) {
          setCopied(true);
          if (timerRef.current !== null) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => {
            setCopied(false);
            timerRef.current = null;
          }, copiedDurationMs);
        }
        onCopy?.(result);
      } catch (err) {
        onError?.(err);
      }
    },
    [target, options, onCopy, onError, copiedDurationMs, onClick]
  );

  return (
    <button
      type={type}
      data-copied={copied ? "true" : "false"}
      onClick={(event) => {
        void handleClick(event);
      }}
      {...rest}
    >
      {copied ? copiedLabel : children}
    </button>
  );
}
