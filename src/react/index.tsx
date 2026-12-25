import type { ComponentPropsWithoutRef, ReactElement, ReactNode, RefObject } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { attachCopyFaithful } from "../core/attach";
import { copyTable } from "../core/clipboard";
import type { AttachOptions, CopyFaithfulOptions, CopyResult } from "../core/types";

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

export function useCopyFaithful(ref: RefObject<Element | null>, options: AttachOptions = {}): void {
  const optionsRef = useRef<AttachOptions>(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-attach when primitive option fields change while keeping inline callbacks fresh via optionsRef
  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const handle = attachCopyFaithful(element, {
      ...optionsRef.current,
      onCopy: (result) => {
        optionsRef.current.onCopy?.(result);
      }
    });

    return () => {
      handle.detach();
    };
  }, [
    ref,
    options.selector,
    options.target,
    options.plainTextFormat,
    options.formulaGuard,
    options.preserveLeadingZeros,
    options.mergedCells,
    options.headerJoiner,
    options.multilineInMarkdown,
    options.includeLinks,
    options.includeHeaders,
    options.interceptSingleCell,
    options.pruneChromeOnlyColumns,
    options.pruneEmptyRows,
    options.stripVisuallyHidden,
    options.preferTimeDatetime,
    options.googleSheetsMeta,
    options.includeWebMarkdown
  ]);
}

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

  useEffect(() => {
    return () => {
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
        setCopied(true);
        if (timerRef.current !== null) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          setCopied(false);
          timerRef.current = null;
        }, copiedDurationMs);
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
