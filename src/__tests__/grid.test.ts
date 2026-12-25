import { describe, expect, it } from "vitest";
import { clipGrid, extractTable } from "../core/grid";
import { toMarkdown } from "../core/serialize/markdown";

describe("extractTable", () => {
  it("prunes checkbox and Actions chrome-only columns while keeping empty data columns", () => {
    const table = document.createElement("table");
    table.innerHTML = `
      <thead>
        <tr>
          <th><input type="checkbox" aria-label="Select all" /></th>
          <th>Invoice</th>
          <th>Notes</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><input type="checkbox" /></td>
          <td>00482</td>
          <td></td>
          <td><button>Edit</button><button>Delete</button></td>
        </tr>
        <tr>
          <td><input type="checkbox" /></td>
          <td>00483</td>
          <td></td>
          <td><button>Edit</button></td>
        </tr>
      </tbody>
    `;

    const grid = extractTable(table);
    expect(grid.colCount).toBe(2);
    expect(grid.rows[0]?.map((c) => c.text)).toEqual(["Invoice", "Notes"]);
    expect(grid.rows[1]?.map((c) => c.text)).toEqual(["00482", ""]);
  });

  it("prunes checkbox and Actions columns even when tfoot has plain empty spacer cells", () => {
    const table = document.createElement("table");
    table.innerHTML = `
      <thead>
        <tr>
          <th><input type="checkbox" aria-label="Select all" /></th>
          <th>Invoice</th>
          <th>Amount</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><input type="checkbox" /></td>
          <td>00482</td>
          <td>100.00</td>
          <td><button>Edit</button><button>Delete</button></td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <td></td>
          <td>Net Total</td>
          <td>100.00</td>
          <td></td>
        </tr>
      </tfoot>
    `;

    const grid = extractTable(table);
    expect(grid.colCount).toBe(2);
    expect(grid.rows[0]?.map((c) => c.text)).toEqual(["Invoice", "Amount"]);
    expect(grid.rows[2]?.map((c) => c.text)).toEqual(["Net Total", "100.00"]);
  });

  it("prunes chrome-only header filter rows", () => {
    const table = document.createElement("table");
    table.innerHTML = `
      <thead>
        <tr><th>Name</th><th>Role</th></tr>
        <tr><th><input placeholder="Filter..." /></th><th><select><option>All</option></select></th></tr>
      </thead>
      <tbody>
        <tr><td>Ada</td><td>Admin</td></tr>
      </tbody>
    `;

    const grid = extractTable(table);
    expect(grid.headerRowCount).toBe(1);
    expect(grid.rowCount).toBe(2);
    expect(grid.rows[0]?.map((c) => c.text)).toEqual(["Name", "Role"]);
    expect(grid.rows[1]?.map((c) => c.text)).toEqual(["Ada", "Admin"]);
  });

  it("orders thead, tbody, tfoot properly even when tfoot appears first in DOM", () => {
    const table = document.createElement("table");
    table.innerHTML = `
      <tfoot><tr><td>Total</td><td>100</td></tr></tfoot>
      <tbody><tr><td>Item A</td><td>100</td></tr></tbody>
      <thead><tr><th>Item</th><th>Amount</th></tr></thead>
    `;

    const grid = extractTable(table);
    expect(grid.rows.map((r) => r[0]?.text)).toEqual(["Item", "Item A", "Total"]);
    expect(grid.rows[0]?.[0]?.section).toBe("head");
    expect(grid.rows[1]?.[0]?.section).toBe("body");
    expect(grid.rows[2]?.[0]?.section).toBe("foot");
  });

  it("resolves colspan, rowspan, and rowspan=0 cleanly", () => {
    const table = document.createElement("table");
    table.innerHTML = `
      <thead>
        <tr><th rowspan="2">Region</th><th colspan="2">Q1</th></tr>
        <tr><th>Rev</th><th>Cost</th></tr>
      </thead>
      <tbody>
        <tr><td rowspan="0">EMEA</td><td>100</td><td>40</td></tr>
        <tr><td>120</td><td>50</td></tr>
      </tbody>
    `;

    const grid = extractTable(table);
    expect(grid.headerRowCount).toBe(2);
    expect(grid.rowCount).toBe(4);
    expect(grid.colCount).toBe(3);
    expect(grid.rows[2]?.[0]?.rowSpan).toBe(2);
    expect(grid.rows[3]?.[0]?.spannedBy).toEqual({ row: 2, col: 0 });
  });

  it("shrinks spanning header when a child chrome-only column is pruned", () => {
    const table = document.createElement("table");
    table.innerHTML = `
      <thead>
        <tr><th colspan="2">Controls</th><th>Name</th></tr>
        <tr><th>Sel</th><th>Act</th><th>Name</th></tr>
      </thead>
      <tbody>
        <tr><td><input type="checkbox" /></td><td><button>Edit</button></td><td>Ada</td></tr>
      </tbody>
    `;

    const grid = extractTable(table);
    // "Sel" and "Act" headers are plain text without blank/Actions keyword, so keep them unless chrome-only.
    // Test with blank/Actions headers:
    const table2 = document.createElement("table");
    table2.innerHTML = `
      <thead>
        <tr><th colspan="2">Meta</th><th>Name</th></tr>
        <tr><th></th><th>Actions</th><th>Name</th></tr>
      </thead>
      <tbody>
        <tr><td><input type="checkbox" /></td><td><button>Edit</button></td><td>Ada</td></tr>
      </tbody>
    `;
    const grid2 = extractTable(table2);
    expect(grid.colCount).toBe(3);
    expect(grid2.colCount).toBe(1);
    expect(grid2.rows[0]?.[0]?.text).toBe("Name");
  });

  it("keeps nested table content flat without corrupting outer matrix", () => {
    const table = document.createElement("table");
    table.innerHTML = `
      <thead><tr><th>Order</th><th>Items</th></tr></thead>
      <tbody>
        <tr>
          <td>1001</td>
          <td><table><tr><td>SKU-1</td><td>2</td></tr></table></td>
        </tr>
      </tbody>
    `;

    const grid = extractTable(table);
    expect(grid.rowCount).toBe(2);
    expect(grid.colCount).toBe(2);
    expect(grid.rows[1]?.[1]?.text).toBe("SKU-1 | 2");
  });

  it("supports ARIA role=grid tables with aria-colspan and aria-rowspan", () => {
    const gridEl = document.createElement("div");
    gridEl.setAttribute("role", "grid");
    gridEl.innerHTML = `
      <div role="rowgroup">
        <div role="row">
          <div role="columnheader">Name</div>
          <div role="columnheader" aria-colspan="2">Score</div>
        </div>
      </div>
      <div role="rowgroup">
        <div role="row">
          <div role="gridcell">Ada</div>
          <div role="gridcell">98</div>
          <div role="gridcell">A+</div>
        </div>
      </div>
    `;

    const grid = extractTable(gridEl);
    expect(grid.headerRowCount).toBe(1);
    expect(grid.colCount).toBe(3);
    expect(grid.rows[0]?.[1]?.colSpan).toBe(2);
    expect(grid.rows[1]?.[2]?.text).toBe("A+");
  });

  it("clips partial selection cleanly and supports includeHeaders", () => {
    const table = document.createElement("table");
    table.innerHTML = `
      <thead><tr><th>A</th><th>B</th><th>C</th></tr></thead>
      <tbody>
        <tr><td colspan="2">AB1</td><td>C1</td></tr>
        <tr><td>A2</td><td>B2</td><td>C2</td></tr>
      </tbody>
    `;

    const full = extractTable(table);
    const sliced = clipGrid(full, 1, 2, 1, 2, true);
    expect(sliced.headerRowCount).toBe(1);
    expect(sliced.colCount).toBe(2);
    expect(sliced.rows[1]?.[0]?.text).toBe("AB1");
    expect(sliced.rows[1]?.[0]?.colSpan).toBe(1);
    expect(toMarkdown(sliced)).toBe("| B | C |\n| --- | --- |\n| AB1 | C1 |\n| B2 | C2 |");
  });
});
