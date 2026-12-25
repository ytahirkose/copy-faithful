import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const CORE_GZIP_BUDGET_BYTES = 10_752; // 10.5 kB total core (+ shared chunks) gzip budget
const distDir = new URL("../dist/", import.meta.url);
const jsFiles = readdirSync(distDir)
  .filter((f) => f.endsWith(".js"))
  .sort();

let coreTotalGzip = 0;
for (const file of jsFiles) {
  const buf = readFileSync(new URL(file, distDir));
  const gz = gzipSync(buf, { level: 9 }).length;
  console.log(
    `size: dist/${file} -> ${buf.length} B raw, ${gz} B gzip (${(gz / 1024).toFixed(2)} kB)`
  );
  if (file !== "react.js" && file !== "tanstack.js") {
    coreTotalGzip += gz;
  }
}

if (coreTotalGzip > CORE_GZIP_BUDGET_BYTES) {
  console.error(
    `size: FAIL - core gzip ${coreTotalGzip} B exceeds budget ${CORE_GZIP_BUDGET_BYTES} B`
  );
  process.exit(1);
}

console.log(
  `size: OK (core total ${(coreTotalGzip / 1024).toFixed(2)} kB <= ${(CORE_GZIP_BUDGET_BYTES / 1024).toFixed(2)} kB gzip)`
);
