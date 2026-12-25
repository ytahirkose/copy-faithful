declare const __COPY_FAITHFUL_VERSION__: string;

export const VERSION: string =
  typeof __COPY_FAITHFUL_VERSION__ === "string" ? __COPY_FAITHFUL_VERSION__ : "0.0.0-dev";

export type CellValueType = "auto" | "text" | "number" | "date" | "raw";
export type CellAlign = "left" | "center" | "right";
export type CellSection = "head" | "body" | "foot";
export type CopyTarget = "dual" | "excel" | "markdown" | "tsv" | "csv";
export type PlainTextFormat = "markdown" | "tsv" | "csv";
export type FormulaGuardMode = "escape" | "text-format" | "off";
export type MergedCellStrategy = "empty" | "repeat";
export type IncludeLinksMode = "text" | "markdown" | "all";
export type MultilineMarkdownMode = "br" | "space";

export interface InlineLink {
  text: string;
  href: string;
  /** Where the link starts in the cell text. Set only when the same text also appears before it. */
  start?: number;
}

export interface GridCell {
  text: string;
  links?: readonly InlineLink[];
  section: CellSection;
  isHeader: boolean;
  rowSpan: number;
  colSpan: number;
  align?: CellAlign;
  valueType: CellValueType;
  /** True when the cell contained only UI chrome elements that were stripped to empty text. */
  chromeOnly?: boolean;
  /** When set, this coordinate is covered by an earlier spanning origin cell. */
  spannedBy?: { row: number; col: number };
}

export interface TableGrid {
  rows: readonly (readonly GridCell[])[];
  rowCount: number;
  colCount: number;
  headerRowCount: number;
  colAlignments: readonly (CellAlign | undefined)[];
  truncated: boolean;
}

export interface ExtractOptions {
  /** Additional CSS selectors to strip as UI chrome. */
  ignoreSelectors?: readonly string[];
  /** Strip visually hidden elements (.sr-only, clip: rect(0...), display:none). Default: true. */
  stripVisuallyHidden?: boolean;
  /** Drop columns whose body/foot cells are all chrome-only (e.g. checkboxes, action menus). Default: true. */
  pruneChromeOnlyColumns?: boolean;
  /** Drop rows whose cells are all chrome-only (e.g. filter input rows). Default: true. */
  pruneEmptyRows?: boolean;
  /** Prefer `<time datetime="...">` value over text content. Default: false. */
  preferTimeDatetime?: boolean;
  /** Retain safe inline links (`http:`, `https:`, `mailto:`). Default: "text". */
  includeLinks?: IncludeLinksMode;
  /** Shadow roots to pass to `Selection.getComposedRanges({ shadowRoots })`. */
  shadowRoots?: readonly ShadowRoot[];
  /** Intercept even when selection is contained within a single cell. Default: false. */
  interceptSingleCell?: boolean;
  /** Include table header rows when copying a partial body selection. Default: false. */
  includeHeaders?: boolean;
  /** Safety cap for maximum extracted rows. Default: 5000. */
  maxRows?: number;
  /** Safety cap for maximum extracted columns. Default: 200. */
  maxCols?: number;
  /** Safety cap for maximum total cells. Default: 100000. */
  maxCells?: number;
}

export interface SerializeOptions {
  /** Protect spreadsheet apps against OWASP CWE-1236 formula injection. Default: "escape". */
  formulaGuard?: FormulaGuardMode;
  /** Add text-format hints in Excel HTML / Google Sheets for leading-zero codes and long IDs. Default: true. */
  preserveLeadingZeros?: boolean;
  /** Strategy for spanned cells in flat formats (Markdown / TSV / CSV). Default: "empty". */
  mergedCells?: MergedCellStrategy;
  /** Separator used when flattening multi-row `<thead>` headers for Markdown. Default: " / ". */
  headerJoiner?: string;
  /** How to serialize inline newlines inside Markdown cells. Default: "br". */
  multilineInMarkdown?: MultilineMarkdownMode;
  /** Render safe inline links in output. Default: "text". */
  includeLinks?: IncludeLinksMode;
  /** Emit `data-sheets-value` hints alongside `mso-number-format` in Excel HTML. Default: true. */
  googleSheetsMeta?: boolean;
  /** Safety cap for serialized output string length. Default: 2000000. */
  maxOutputChars?: number;
}

export interface CopyFaithfulOptions extends ExtractOptions, SerializeOptions {
  /** Clipboard format mode. Default: "dual". */
  target?: CopyTarget;
  /** Plain-text clipboard format used in `"dual"` mode. Default: "markdown". */
  plainTextFormat?: PlainTextFormat;
  /** Also write `"web text/markdown"` when `ClipboardItem.supports()` allows it. Default: true. */
  includeWebMarkdown?: boolean;
}

export interface CopyResult {
  rows: number;
  cols: number;
  target: CopyTarget;
  plainTextFormat: PlainTextFormat;
  truncated: boolean;
  source: "selection" | "table" | "grid" | "tanstack";
  html: string;
  plainText: string;
  webMarkdown: boolean;
  grid: TableGrid;
}

export interface AttachOptions extends CopyFaithfulOptions {
  /** Only intercept tables matching this CSS selector. */
  selector?: string;
  /** AbortSignal to detach the copy event listener automatically. */
  signal?: AbortSignal;
  /** Called after a copy operation is intercepted and written to the clipboard. */
  onCopy?: (result: CopyResult) => void;
}

export interface CopyFaithfulHandle {
  detach: () => void;
}

export interface SerializedPayload {
  html: string;
  plainText: string;
  markdown?: string;
  target: CopyTarget;
  plainTextFormat: PlainTextFormat;
  truncated: boolean;
}

export interface CellCoord {
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
}

export interface ExtractedTableInternal {
  grid: TableGrid;
  cellMap: Map<Element, CellCoord>;
}
