import { afterEach, describe, expect, it, vi } from "vitest";
import { copyGrid, serializeGrid } from "../core/clipboard";
import { extractTable } from "../core/grid";
import { isFormulaLike, sanitizeUrl, stripInvisibleChars } from "../core/security";
import { toTsv } from "../core/serialize/delimited";
import { toExcelHtml } from "../core/serialize/excel-html";
import { toMarkdown } from "../core/serialize/markdown";
import type { ExtractOptions, TableGrid } from "../core/types";
import type { TanStackColumnLike, TanStackTableLike } from "../tanstack/index";
import { extractTanStackTable } from "../tanstack/index";

function grid(html: string, options?: ExtractOptions): TableGrid {
  const holder = document.createElement("div");
  holder.innerHTML = html;
  document.body.appendChild(holder);
  return extractTable(holder.firstElementChild!, options);
}
const texts = (g: TableGrid): string[][] => g.rows.map((row) => row.map((cell) => cell.text));
const cell = (content: string): string => `<table><tr><td>${content}</td><td>x</td></tr></table>`;

function textGrid(...cells: string[]): TableGrid {
  const holder = document.createElement("table");
  const row = holder.insertRow();
  for (const text of cells) row.insertCell().setAttribute("data-copy-value", text);
  return extractTable(holder);
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("what the user cannot see is not copied", () => {
  it("skips hidden, display:none, aria-hidden and data-copy-ignore rows", () => {
    const g = grid(`<table><tbody>
      <tr><td>1</td><td>2</td></tr>
      <tr hidden><td>secret</td><td>s</td></tr>
      <tr style="display:none"><td>secret</td><td>s</td></tr>
      <tr aria-hidden="true"><td>secret</td><td>s</td></tr>
      <tr data-copy-ignore><td>secret</td><td>s</td></tr>
    </tbody><tbody style="display:none"><tr><td>secret</td><td>s</td></tr></tbody></table>`);
    expect(texts(g)).toEqual([["1", "2"]]);
  });

  it("gives a hidden cell no column and an ignored column no content", () => {
    expect(texts(grid(`<table><tr><td hidden>secret</td><td>1</td></tr></table>`))).toEqual([
      ["1"]
    ]);
    const g = grid(`<table>
      <thead><tr><th>A</th><th data-copy-ignore>Note</th></tr></thead>
      <tbody><tr><td>1</td><td data-copy-ignore>secret</td></tr></tbody></table>`);
    expect(texts(g)).toEqual([["A"], ["1"]]);
  });

  it("skips hidden rows and row groups in ARIA grids", () => {
    const row = (text: string, attrs = ""): string =>
      `<div role="row" ${attrs}><div role="gridcell">${text}</div><div role="gridcell">x</div></div>`;
    const g = grid(
      `<div role="grid">${row("1")}${row("s", "hidden")}<div role="rowgroup" style="display:none">${row("s")}</div></div>`
    );
    expect(texts(g)).toEqual([["1", "x"]]);
  });

  it("removes hidden prompts written in tag characters, but not real joiners and flags", () => {
    expect(stripInvisibleChars("a\u{E0049}\u{E0047}b\u200E\u00AD\u200D")).toBe("ab");
    expect(stripInvisibleChars("a\uFE0F\uFE01\uFE02")).toBe("a\uFE0F");
    const england = "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}";
    for (const text of ["👨‍👩‍👧", "❤️‍🔥", "می‌خواهم", "क्‍ष", england]) {
      expect(stripInvisibleChars(text)).toBe(text);
    }
  });
});

describe("table structure", () => {
  it("reads line breaks in the source as spaces, except in preformatted text", () => {
    expect(texts(grid(cell("Acme\n      Corp <b>Ltd</b>\n")))[0]![0]).toBe("Acme Corp Ltd");
    expect(texts(grid(cell("<pre>a\nb</pre>")))[0]![0]).toBe("a\nb");
  });

  it("uses a leading row of <th> as the header when there is no <thead>", () => {
    const g = grid(`<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>`);
    expect(toMarkdown(g)).toBe("| A | B |\n| --- | --- |\n| 1 | 2 |");
    const rowHeaders = grid(`<table><tr><th scope="row">A</th></tr><tr><td>1</td></tr></table>`);
    expect(rowHeaders.headerRowCount).toBe(0);
  });

  it("does not let a rowspan leave its row group", () => {
    const g = grid(`<table><thead><tr><th rowspan="3">A</th><th>B</th></tr></thead>
      <tbody><tr><td>1</td><td>2</td></tr></tbody></table>`);
    expect(texts(g)).toEqual([
      ["A", "B"],
      ["1", "2"]
    ]);
  });

  it("stops at maxCells without blank rows, however large the spans are", () => {
    const rows = "<tr><td>1</td><td>2</td></tr>".repeat(50);
    const g = grid(`<table>${rows}</table>`, { maxCells: 10 });
    expect([g.rowCount, g.truncated]).toEqual([5, true]);
    expect(g.rows.every((row) => row[0]!.text === "1")).toBe(true);

    const huge = grid(
      `<table><tr><td colspan="200" rowspan="5000">x</td></tr>${"<tr></tr>".repeat(4999)}</table>`
    );
    expect(huge.rowCount * huge.colCount).toBeLessThanOrEqual(100_000);
    expect(huge.truncated).toBe(true);
  });

  it("aligns TanStack group headers when a column under them is ignored, and honours maxCells", () => {
    const column = (id: string, copyIgnore = false): TanStackColumnLike => ({
      id,
      columnDef: { header: id, meta: { copyIgnore } }
    });
    const header = (col: TanStackColumnLike, colSpan = 1) => ({
      id: col.id,
      isPlaceholder: false,
      colSpan,
      rowSpan: 1,
      column: col
    });
    const leaves = [column("select", true), column("name"), column("amount")];
    const row = {
      id: "1",
      original: {},
      getVisibleCells: () => leaves.map((c) => ({ id: c.id, column: c, getValue: () => "v" }))
    };
    const table: TanStackTableLike = {
      getHeaderGroups: () => [
        { id: "0", headers: [header(column("Info"), 2), header(column("Money"))] },
        { id: "1", headers: leaves.map((c) => header(c)) }
      ],
      getRowModel: () => ({ rows: Array.from({ length: 50 }, () => row) })
    };
    expect(texts(extractTanStackTable(table))[0]).toEqual(["Info", "Money"]);
    const capped = extractTanStackTable(table, { maxCells: 20 });
    expect([capped.rowCount, capped.truncated]).toEqual([10, true]);
  });
});

describe("headers and rows of real-world tables", () => {
  it("reads a column name inside a sort button, but not a filter or an action", () => {
    const sortable = grid(`<table><thead>
      <tr><th><input type="checkbox" /></th><th><button aria-haspopup="menu">Email<svg></svg></button></th>
        <th><button>Amount</button> ▲</th><th><button>Actions</button></th></tr>
      <tr><th></th><th><button>Any</button></th><th><button role="combobox">All</button></th><th></th></tr></thead>
      <tbody><tr><td><input type="checkbox" /></td><td>a@b.co</td><td>1</td><td><button>Edit</button></td></tr></tbody>
    </table>`);
    expect(texts(sortable)[0]).toEqual(["Email", "Amount"]);
    expect(texts(sortable).flat()).not.toContain("Any");
    expect(texts(sortable).flat()).not.toContain("All");
    const labelled = grid(
      `<table><thead><tr><th>Order <button>Sort</button></th></tr></thead></table>`
    );
    expect(texts(labelled)).toEqual([["Order"]]);
  });

  it("keeps the columns in place when a rowspan crosses an ignored row", () => {
    const g = grid(`<table><tr><td rowspan="2">A</td><td>1</td></tr>
      <tr data-copy-ignore><td>2</td></tr><tr><td>B</td><td>3</td></tr></table>`);
    expect(texts(g)).toEqual([
      ["A", "1"],
      ["B", "3"]
    ]);
    const leaving = grid(`<table><tr data-copy-ignore><td rowspan="2">secret</td><td>x</td></tr>
      <tr><td>1</td></tr></table>`);
    expect(JSON.stringify(leaving)).not.toContain("secret");
  });

  it("orders the reused elements of a virtual grid by their ARIA index", () => {
    const row = (index: number, ...cells: number[]): string =>
      `<div role="row" aria-rowindex="${index}">${cells
        .map((c) => `<div role="gridcell" aria-colindex="${c}">${index}.${c}</div>`)
        .join("")}</div>`;
    const g = grid(
      `<div role="grid">${row(3, 1, 2)}${row(4, 2, 1)}${row(1, 1, 2)}${row(2, 1, 2)}</div>`
    );
    expect(texts(g)).toEqual([1, 2, 3, 4].map((r) => [`${r}.1`, `${r}.2`]));
  });

  it("drops the empty rows of a virtual list", () => {
    const spacer = `<tr style="height:900px"></tr>`;
    const g = grid(`<table>${spacer}<tr><td>1</td><td></td></tr>${spacer}</table>`);
    expect(texts(g)).toEqual([["1", ""]]);
  });

  it("falls back to the screen reader text when the visible text is aria-hidden", () => {
    const g = grid(`<table><tr>
      <td><span aria-hidden="true">$5.00</span><span class="sr-only">5 dollars</span></td>
      <td><i aria-hidden="true"></i><span class="sr-only">Open</span>x</td>
      <td><a href="/e"><i aria-hidden="true">edit</i><span class="sr-only">Edit</span></a></td></tr></table>`);
    expect(texts(g)).toEqual([["5 dollars", "x"]]);
    const optedOut = grid(`<table><tr><td>1</td>
      <td><b aria-hidden="true">a</b><i class="sr-only" data-copy-ignore>secret</i></td>
      <td><b aria-hidden="true">a</b><i class="sr-only">b<u data-copy-ignore>secret</u></i></td></tr></table>`);
    expect(JSON.stringify(optedOut)).not.toContain("secret");
  });

  it("keeps joiners between a letter and its sign, and the Mongolian vowel separator", () => {
    for (const text of ["র\u200D্যাব", "ರ\u200D್ಕ", "ᠬᠠᠷ\u180Eᠠ"]) {
      expect(stripInvisibleChars(text)).toBe(text);
    }
    expect(stripInvisibleChars("a\u180E\u180Eb\u200Dc")).toBe("abc");
  });
});

describe("links", () => {
  const all = { includeLinks: "all" } as const;
  const parse = (html: string): HTMLAnchorElement[] => {
    const holder = document.createElement("div");
    holder.innerHTML = html;
    return Array.from(holder.querySelectorAll("a"));
  };

  it("never lets one link write into the markup of another", () => {
    const g = grid(
      cell(
        `<a href="https://q.co/zz">first</a> <a href="https://x/ onmouseover=alert(1) y=">zz</a>`
      ),
      all
    );
    const links = parse(toExcelHtml(g, all));
    expect(links.map((a) => a.textContent)).toEqual(["first", "zz"]);
    expect(links.flatMap((a) => a.getAttributeNames())).toEqual(["href", "href"]);
  });

  it("keeps equal link texts, plain text before them and $ patterns apart", () => {
    const g = grid(
      cell(`View: <a href="https://a.co/1">View</a> <a href="https://a.co/$&/2">View</a> $$5`),
      all
    );
    const html = toExcelHtml(g, all);
    expect(parse(html).map((a) => a.getAttribute("href"))).toEqual([
      "https://a.co/1",
      "https://a.co/$&/2"
    ]);
    expect(html).toContain("<td>View: <a");
    expect(html).toContain("$$5");
    expect(toMarkdown(g, all)).toContain(
      "| View: [View](https://a.co/1) [View](https://a.co/$&/2) $$5 |"
    );
  });

  it("keeps parentheses, brackets and spaces from breaking a Markdown link", () => {
    const g = grid(cell(`<a href="https://en.wikipedia.org/wiki/A_(b) c">[a|b]</a>`), all);
    expect(toMarkdown(g, all)).toContain(
      "[\\[a\\|b\\]](https://en.wikipedia.org/wiki/A_%28b%29%20c)"
    );
  });

  it("resolves relative links the way the page does", () => {
    vi.stubGlobal("document", { baseURI: "https://app.co/orders/" });
    expect(sanitizeUrl("invoices/1")).toBe("https://app.co/orders/invoices/1");
  });
});

describe("spreadsheet and Markdown output", () => {
  it.each(["-", "--", "-1.234,56", "-149,90 ₺", "-1.5e-7", "-1,234.56"])("keeps %s", (value) => {
    expect(isFormulaLike(value)).toBe(false);
  });
  it.each(["＝1+1", "＠SUM(1)", "－2+3", " =1+1", "-1+cmd|x", "-1.234,56+A1"])(
    "guards %s",
    (value) => {
      expect(isFormulaLike(value)).toBe(true);
    }
  );

  it("keeps phone numbers and codes with an E as text", () => {
    for (const value of ["+905551234567", "1E5"]) {
      expect(toExcelHtml(textGrid(value))).toContain("mso-number-format");
    }
  });

  it("keeps a multi-line cell in one Excel cell and a leading quote in one TSV cell", () => {
    expect(toExcelHtml(grid(cell("a<br>=1+1")))).toContain(
      `a<br style="mso-data-placement:same-cell">=1+1`
    );
    expect(toTsv(textGrid('"abc', 'say "hi"'))).toBe('"""abc"\tsay "hi"');
  });

  it("does not turn cell text into live HTML, links or images", () => {
    const g = grid(cell("&lt;img src=x&gt; ![a](https://evil.co/p.png) 1 &lt; 2"));
    expect(toMarkdown(g)).toContain("\\<img src=x> ![a\\](https://evil.co/p.png) 1 < 2");
  });

  it("reports a cut output and ends it at a whole row", () => {
    const g = grid(`<table>${"<tr><td>1</td><td>2</td></tr>".repeat(20)}</table>`);
    const payload = serializeGrid(g, { maxOutputChars: 200 });
    expect(payload.truncated).toBe(true);
    expect(payload.html).toMatch(
      /^<table><tbody>(<tr><td>1<\/td><td>2<\/td><\/tr>)+<\/tbody><\/table>$/
    );
    expect(serializeGrid(g).truncated).toBe(false);
    expect(serializeGrid(g, { target: "excel" }).plainTextFormat).toBe("tsv");
  });

  it("rejects instead of reporting success when nothing could be written", async () => {
    vi.stubGlobal("navigator", {});
    await expect(copyGrid(textGrid("1"))).rejects.toThrow(/clipboard/);
  });
});
