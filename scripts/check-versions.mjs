import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
const { version } = pkg;
const [major, minor] = version.split(".");

const checks = [
  ["docs/GUIDE.md", [`v${version}`]],
  ["llms.txt", [`v${version}`]],
  ["llms-full.txt", [`v${version}`]],
  ["AGENTS.md", [`v${version}`]],
  ["skills/copy-faithful/SKILL.md", [`v${version}`]],
  ["README.md", [`v${major}.${minor}`]],
  ["SECURITY.md", [`${major}.${minor}.x`]],
  ["demo/index.html", [`copy-faithful v${version}`]],
  ["CHANGELOG.md", [`## [${version}]`]]
];

const stalePin = /(?:copy-faithful@|copy-faithful` v|copy-faithful v|\(v)(\d+\.\d+\.\d+)/g;

const problems = [];
for (const [file, required] of checks) {
  const text = readFileSync(new URL(file, root), "utf8");
  for (const needle of required) {
    if (!text.includes(needle)) problems.push(`${file}: missing "${needle}"`);
  }
  if (file !== "CHANGELOG.md") {
    for (const match of text.matchAll(stalePin)) {
      if (match[1] !== version) problems.push(`${file}: stale version ${match[0]}`);
    }
  }
}

if (problems.length > 0) {
  console.error(`check-versions: FAIL (package.json is ${version})\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(`check-versions: OK (${version})`);
