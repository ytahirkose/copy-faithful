import { describe, expect, it } from "vitest";
import { toExcelHtml } from "../core/serialize/excel-html";
import { toMarkdown } from "../core/serialize/markdown";
import type { TanStackRowLike, TanStackTableLike } from "../tanstack/index";
import { extractTanStackTable } from "../tanstack/index";

interface Invoice {
  id: string;
  customer: string;
  amount: number;
  selected: boolean;
}

function makeMockTable(rows: Invoice[]): TanStackTableLike<Invoice> {
  const columns = [
    { id: "select", columnDef: { header: "Sel", meta: { copyIgnore: true } } },
    { id: "id", columnDef: { header: "ID", meta: { copyFormat: "text" as const } } },
    { id: "customer", columnDef: { header: "Customer" } },
    {
      id: "amount",
      columnDef: {
        header: "Amount",
        meta: {
          copyAlign: "right" as const,
          copyValue: (orig: Invoice) => orig.amount.toFixed(2)
        }
      }
    }
  ];

  const toRow = (orig: Invoice): TanStackRowLike<Invoice> => ({
    id: orig.id,
    original: orig,
    getVisibleCells: () =>
      columns.map((col) => ({
        id: `${orig.id}_${col.id}`,
        column: col,
        getValue: () => orig[col.id as keyof Invoice]
      }))
  });

  const all = rows.map(toRow);
  const selected = rows.filter((r) => r.selected).map(toRow);
  const page = all.slice(0, 1);

  return {
    getHeaderGroups: () => [
      {
        id: "h1",
        headers: columns.map((col) => ({
          id: col.id,
          isPlaceholder: false,
          colSpan: 1,
          rowSpan: 1,
          column: col
        }))
      }
    ],
    getRowModel: () => ({ rows: page }),
    getCoreRowModel: () => ({ rows: all }),
    getPrePaginationRowModel: () => ({ rows: all }),
    getSelectedRowModel: () => ({ rows: selected }),
    getPaginationRowModel: () => ({ rows: page })
  };
}

describe("extractTanStackTable", () => {
  const sample: Invoice[] = [
    { id: "00482", customer: "Acme", amount: 120.5, selected: false },
    { id: "00483", customer: "Globex", amount: -45, selected: true }
  ];

  it("ignores copyIgnore columns and exports filtered rows by default", () => {
    const table = makeMockTable(sample);
    const grid = extractTanStackTable(table);

    expect(grid.colCount).toBe(3);
    expect(grid.rowCount).toBe(3);
    expect(toMarkdown(grid)).toBe(
      "| ID | Customer | Amount |\n| --- | --- | ---: |\n| 00482 | Acme | 120.50 |\n| 00483 | Globex | -45.00 |"
    );
    expect(toExcelHtml(grid)).toContain(`mso-number-format:'\\@'`);
  });

  it("supports selected and page scopes", () => {
    const table = makeMockTable(sample);

    const sel = extractTanStackTable(table, { scope: "selected" });
    expect(sel.rowCount).toBe(2);
    expect(sel.rows[1]?.[0]?.text).toBe("00483");

    const page = extractTanStackTable(table, { scope: "page" });
    expect(page.rowCount).toBe(2);
    expect(page.rows[1]?.[0]?.text).toBe("00482");
  });
});
