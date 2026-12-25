import { expectTypeOf } from "vitest";
import type { CopyFaithfulHandle, CopyResult, SerializedPayload, TableGrid } from "../src/index";
import {
  attachCopyFaithful,
  clipGrid,
  copyGrid,
  copySelection,
  copyTable,
  extractTable,
  serializeGrid,
  toCsv,
  toExcelHtml,
  toMarkdown,
  toTsv,
  VERSION
} from "../src/index";
import { CopyFaithful, CopyTableButton, useCopyFaithful } from "../src/react/index";
import type { extractTanStackTable, TanStackTableLike } from "../src/tanstack/index";
import { copyTanStackTable } from "../src/tanstack/index";

expectTypeOf(VERSION).toBeString();
expectTypeOf(extractTable).returns.toEqualTypeOf<TableGrid>();
expectTypeOf(clipGrid).returns.toEqualTypeOf<TableGrid>();
expectTypeOf(toMarkdown).returns.toBeString();
expectTypeOf(toExcelHtml).returns.toBeString();
expectTypeOf(toTsv).returns.toBeString();
expectTypeOf(toCsv).returns.toBeString();
expectTypeOf(serializeGrid).returns.toEqualTypeOf<SerializedPayload>();
expectTypeOf(attachCopyFaithful).returns.toEqualTypeOf<CopyFaithfulHandle>();
expectTypeOf(copyTable).returns.toEqualTypeOf<Promise<CopyResult>>();
expectTypeOf(copyGrid).returns.toEqualTypeOf<Promise<CopyResult>>();
expectTypeOf(copySelection).returns.toEqualTypeOf<Promise<CopyResult | null>>();

expectTypeOf(useCopyFaithful).toBeFunction();
expectTypeOf(CopyFaithful).toBeFunction();
expectTypeOf(CopyTableButton).toBeFunction();

type Row = Record<string, unknown>;
expectTypeOf<TanStackTableLike<Row>>().toExtend<Parameters<typeof extractTanStackTable<Row>>[0]>();
expectTypeOf(copyTanStackTable).returns.toEqualTypeOf<Promise<CopyResult>>();
