import { readFileSync } from "node:fs";
import { defineConfig } from "tsdown";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as {
  version: string;
};

const define = { __COPY_FAITHFUL_VERSION__: JSON.stringify(pkg.version) };

export default defineConfig({
  name: "library",
  entry: {
    index: "src/index.ts",
    react: "src/react/index.tsx",
    tanstack: "src/tanstack/index.ts"
  },
  format: "esm",
  platform: "neutral",
  target: "es2022",
  fixedExtension: false,
  tsconfig: "tsconfig.build.json",
  dts: true,
  sourcemap: "hidden",
  minify: {
    codegen: true,
    compress: { keepNames: { function: true, class: false } },
    mangle: { keepNames: { function: true, class: false } }
  },
  clean: true,
  define,
  deps: { neverBundle: ["react", "react-dom", "react/jsx-runtime"] },
  outputOptions: {
    banner: (chunk) => (chunk.isEntry && chunk.name === "react" ? '"use client";' : "")
  }
});
