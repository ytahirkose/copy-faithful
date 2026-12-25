import * as v9 from "@tanstack/table-core";
import { storeReactivityBindings } from "@tanstack/table-core/store-reactivity-bindings";
import * as v8 from "table-core-v8";
import { describe, expect, it } from "vitest";
import type { TanStackColumnMeta, TanStackCopyScope } from "../tanstack/index";
import { extractTanStackTable } from "../tanstack/index";

// Runs against the real packages: v9 renamed or removed several methods that v8 always has.
interface Item {
  name: string;
  amount: number;
  parts?: Item[];
}

const data: Item[] = [
  { name: "b", amount: 2 },
  {
    name: "a",
    amount: 1,
    parts: [
      { name: "a1", amount: 9 },
      { name: "a2", amount: 8 }
    ]
  },
  { name: "d", amount: 4 },
  { name: "c", amount: 3 }
];
const meta: TanStackColumnMeta<Item> = { copyValue: (item) => item.amount.toFixed(1) };
const state = {
  sorting: [{ id: "name", desc: true }],
  pagination: { pageIndex: 0, pageSize: 2 },
  rowSelection: { "0": true, "1.0": true, "2": true } as Record<string, true>
};

function v8Table(): v8.Table<Item> {
  const table = v8.createTable<Item>({
    data,
    columns: [
      { accessorKey: "name", header: "Name" },
      { accessorKey: "amount", header: "Amount", meta }
    ],
    state: {},
    onStateChange: () => undefined,
    renderFallbackValue: null,
    getSubRows: (item) => item.parts,
    getCoreRowModel: v8.getCoreRowModel(),
    getSortedRowModel: v8.getSortedRowModel(),
    getPaginationRowModel: v8.getPaginationRowModel()
  });
  table.setOptions((old) => ({ ...old, state: { ...table.initialState, ...state } }));
  return table;
}

function v9Table() {
  const features = v9.tableFeatures({
    ...v9.stockFeatures,
    coreReactivityFeature: storeReactivityBindings(),
    sortedRowModel: v9.createSortedRowModel(),
    paginatedRowModel: v9.createPaginatedRowModel(),
    sortFns: v9.sortFns,
    columnMeta: {} as TanStackColumnMeta<Item>
  });
  return v9.constructTable({
    features,
    data,
    columns: [
      { accessorKey: "name", header: "Name" },
      { accessorKey: "amount", header: "Amount", meta }
    ],
    getSubRows: (item: Item) => item.parts,
    initialState: state
  });
}

describe.each([
  ["v8", (scope?: TanStackCopyScope) => extractTanStackTable(v8Table(), { scope })],
  ["v9", (scope?: TanStackCopyScope) => extractTanStackTable(v9Table(), { scope })]
])("TanStack Table %s", (_, extract) => {
  const names = (scope?: TanStackCopyScope): string[] =>
    extract(scope)
      .rows.slice(1)
      .map((row) => row[0]!.text);

  it("copies the rows of all pages in the order on screen", () => {
    expect(names()).toEqual(["d", "c", "b", "a"]);
    expect(names("page")).toEqual(["d", "c"]);
    expect(extract().rows[1]![1]!.text).toBe("4.0");
  });

  it("includes selected sub-rows, and all of them with scope all", () => {
    expect(names("selected")).toEqual(["d", "b", "a1"]);
    expect(names("all")).toEqual(["b", "a", "a1", "a2", "d", "c"]);
  });
});

it("copies a v9 table that registers no features", () => {
  const table = v9.constructTable({
    features: v9.tableFeatures({ coreReactivityFeature: storeReactivityBindings() }),
    data,
    columns: [{ accessorKey: "name", header: "Name" }]
  });
  expect(extractTanStackTable(table).rows.map((row) => row[0]!.text)).toEqual([
    "Name",
    "b",
    "a",
    "d",
    "c"
  ]);
});
