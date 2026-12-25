import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const fail = (msg) => {
  console.error(`smoke: FAIL - ${msg}`);
  process.exit(1);
};

// 1. Verify ESM import and Node 22+ require() for all entrypoints.
const esm = await import("copy-faithful");
const cjs = require("copy-faithful");
for (const name of [
  "attachCopyFaithful",
  "copyTable",
  "copySelection",
  "copyGrid",
  "extractTable",
  "clipGrid",
  "serializeGrid",
  "toMarkdown",
  "toExcelHtml",
  "toTsv",
  "toCsv"
]) {
  if (typeof esm[name] !== "function") fail(`ESM export ${name} missing`);
  if (typeof cjs[name] !== "function") fail(`require() export ${name} missing`);
}
if (esm.VERSION !== pkg.version) fail(`VERSION mismatch: ${esm.VERSION} !== ${pkg.version}`);
if (esm.toMarkdown !== cjs.toMarkdown) fail("import and require() loaded two copies");

const esmReact = await import("copy-faithful/react");
const cjsReact = require("copy-faithful/react");
for (const name of ["CopyFaithful", "CopyTableButton", "useCopyFaithful"]) {
  if (typeof esmReact[name] !== "function") fail(`react ESM export ${name} missing`);
  if (typeof cjsReact[name] !== "function") fail(`react require() export ${name} missing`);
}
if (esmReact.CopyFaithful.name !== "CopyFaithful") fail("CopyFaithful function name lost");
if (esmReact.CopyTableButton.name !== "CopyTableButton") fail("CopyTableButton function name lost");

const esmTan = await import("copy-faithful/tanstack");
const cjsTan = require("copy-faithful/tanstack");
for (const name of ["extractTanStackTable", "copyTanStackTable"]) {
  if (typeof esmTan[name] !== "function") fail(`tanstack ESM export ${name} missing`);
  if (typeof cjsTan[name] !== "function") fail(`tanstack require() export ${name} missing`);
}

// 2. Verify SSR safety without DOM.
const handle = esm.attachCopyFaithful();
handle.detach();
handle.detach();

const sampleGrid = {
  rows: [
    [
      { text: "Order", section: "head", isHeader: true, rowSpan: 1, colSpan: 1, valueType: "auto" },
      {
        text: "Total",
        section: "head",
        isHeader: true,
        rowSpan: 1,
        colSpan: 1,
        align: "right",
        valueType: "auto"
      }
    ],
    [
      {
        text: "00482",
        section: "body",
        isHeader: false,
        rowSpan: 1,
        colSpan: 1,
        valueType: "auto"
      },
      {
        text: "-149.90",
        section: "body",
        isHeader: false,
        rowSpan: 1,
        colSpan: 1,
        align: "right",
        valueType: "auto"
      }
    ]
  ],
  rowCount: 2,
  colCount: 2,
  headerRowCount: 1,
  colAlignments: [undefined, "right"],
  truncated: false
};

const md = esm.toMarkdown(sampleGrid);
if (md !== "| Order | Total |\n| --- | ---: |\n| 00482 | -149.90 |") {
  fail(`Unexpected markdown output: ${md}`);
}

const html = esm.toExcelHtml(sampleGrid);
if (!html.includes("mso-number-format:'\\@'") || !html.includes("-149.90")) {
  fail(`Unexpected HTML output: ${html}`);
}

const csv = esm.toCsv(sampleGrid);
if (csv !== "Order,Total\r\n00482,-149.90") fail(`Unexpected CSV output: ${csv}`);

const tsv = esm.toTsv(sampleGrid);
if (tsv !== "Order\tTotal\n00482\t-149.90") fail(`Unexpected TSV output: ${tsv}`);

console.log(`smoke: OK (node ${process.version}, copy-faithful ${pkg.version})`);
