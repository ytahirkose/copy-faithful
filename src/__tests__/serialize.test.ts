import { describe, expect, it } from "vitest";
import { extractTable } from "../core/grid";
import { toCsv, toTsv } from "../core/serialize/delimited";
import { toExcelHtml } from "../core/serialize/excel-html";
import { toMarkdown } from "../core/serialize/markdown";

describe("serializers", () => {
  it("preserves leading zeros, short dates, and long IDs in Excel HTML + Google Sheets meta", () => {
    const table = document.createElement("table");
    table.innerHTML = `
      <thead><tr><th>Code</th><th>Date</th><th>Long ID</th><th>Amount</th></tr></thead>
      <tbody>
        <tr><td>00482</td><td>03/04</td><td>123456789012345</td><td align="right">-149.90</td></tr>
      </tbody>
    `;
    const grid = extractTable(table);
    const html = toExcelHtml(grid);

    expect(html).toContain(`mso-number-format:'\\@'`);
    expect(html).toContain(`data-sheets-value=`);
    expect(html).toContain(`00482`);
    expect(html).toContain(`03/04`);
    expect(html).toContain(`123456789012345`);
    expect(html).toContain(`<td align="right">-149.90</td>`);
  });

  it("neutralizes CWE-1236 formulas without mangling valid negative numbers", () => {
    const table = document.createElement("table");
    table.innerHTML = `
      <thead><tr><th>Input</th></tr></thead>
      <tbody>
        <tr><td>=SUM(A1)</td></tr>
        <tr><td>+cmd|' /C calc'!A0</td></tr>
        <tr><td>@SUM(1+1)</td></tr>
        <tr><td>-2+3</td></tr>
        <tr><td>-149.90</td></tr>
        <tr><td>-$45.00</td></tr>
      </tbody>
    `;
    const grid = extractTable(table);
    const html = toExcelHtml(grid, { formulaGuard: "escape" });
    expect(html).toContain(`&#39;=SUM(A1)`);
    expect(html).toContain(`&#39;+cmd|&#39; /C calc&#39;!A0`);
    expect(html).toContain(`&#39;@SUM(1+1)`);
    expect(html).toContain(`&#39;-2+3`);
    expect(html).toContain(`<td>-149.90</td>`);
    expect(html).toContain(`<td>-$45.00</td>`);

    const tsv = toTsv(grid, { formulaGuard: "escape" });
    expect(tsv).toContain(`'=SUM(A1)`);
    expect(tsv).toContain(`\n-149.90\n`);

    const off = toExcelHtml(grid, { formulaGuard: "off" });
    expect(off).toContain(`<td>=SUM(A1)</td>`);
  });

  it("flattens multi-row thead headers and respects alignment in GFM Markdown", () => {
    const table = document.createElement("table");
    table.innerHTML = `
      <thead>
        <tr><th rowspan="2" align="left">Team</th><th colspan="2">Q1</th></tr>
        <tr><th align="right">Revenue</th><th align="center">Margin</th></tr>
      </thead>
      <tbody>
        <tr><td>Core</td><td align="right">1200</td><td align="center">42%</td></tr>
      </tbody>
    `;
    const grid = extractTable(table);
    const md = toMarkdown(grid);
    expect(md).toBe(
      "| Team | Q1 / Revenue | Q1 / Margin |\n| :--- | ---: | :---: |\n| Core | 1200 | 42% |"
    );
  });

  it("escapes pipes, preserves multiline as <br> or space, and supports mergedCells repeat", () => {
    const table = document.createElement("table");
    table.innerHTML = `
      <thead><tr><th>Group</th><th>Detail</th></tr></thead>
      <tbody>
        <tr><td rowspan="2">A</td><td>foo|bar<br>baz</td></tr>
        <tr><td>line2</td></tr>
      </tbody>
    `;
    const grid = extractTable(table);

    const mdEmpty = toMarkdown(grid);
    expect(mdEmpty).toBe(
      "| Group | Detail |\n| --- | --- |\n| A | foo\\|bar<br>baz |\n|  | line2 |"
    );

    const mdRepeat = toMarkdown(grid, { mergedCells: "repeat", multilineInMarkdown: "space" });
    expect(mdRepeat).toBe(
      "| Group | Detail |\n| --- | --- |\n| A | foo\\|bar baz |\n| A | line2 |"
    );
  });

  it("renders safe Markdown links when includeLinks is enabled", () => {
    const table = document.createElement("table");
    table.innerHTML = `
      <thead><tr><th>Doc</th></tr></thead>
      <tbody>
        <tr><td><a href="https://example.com/guide">Guide</a></td></tr>
      </tbody>
    `;
    const grid = extractTable(table, { includeLinks: "markdown" });
    expect(toMarkdown(grid, { includeLinks: "markdown" })).toContain(
      "[Guide](https://example.com/guide)"
    );
    expect(toExcelHtml(grid, { includeLinks: "markdown" })).toContain(
      `<a href="https://example.com/guide">Guide</a>`
    );
  });

  it("produces RFC 4180 CSV and handles maxOutputChars truncation", () => {
    const table = document.createElement("table");
    table.innerHTML = `
      <thead><tr><th>Name</th><th>Quote</th></tr></thead>
      <tbody>
        <tr><td>Ada, Lovelace</td><td>Said "hello"</td></tr>
      </tbody>
    `;
    const grid = extractTable(table);
    expect(toCsv(grid)).toBe('Name,Quote\r\n"Ada, Lovelace","Said ""hello"""');
    // Whole rows only: half a row is an open quote or a broken tag.
    expect(toCsv(grid, { maxOutputChars: 20 })).toBe("Name,Quote");
    expect(toMarkdown(grid, { maxOutputChars: 10 })).toBe("");
  });
});
