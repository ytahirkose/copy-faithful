import { describe, expect, it } from "vitest";
import { cleanCellElement } from "../core/clean";
import {
  isFormulaLike,
  isSafeSignedNumber,
  sanitizeUrl,
  stripInvisibleChars
} from "../core/security";

describe("cleanCellElement", () => {
  it("strips UI chrome tags, roles, aria-hidden, hidden, sr-only, and data-copy-ignore", () => {
    const td = document.createElement("td");
    td.innerHTML = `
      <span>Revenue</span>
      <button type="button">Sort</button>
      <svg viewBox="0 0 10 10"><title>arrow</title></svg>
      <input type="checkbox" checked />
      <select><option>USD</option></select>
      <span aria-hidden="true">▲</span>
      <span hidden>secret</span>
      <span class="sr-only">Sort descending</span>
      <span role="tooltip">Monthly total</span>
      <span role="menu">Edit Delete</span>
      <span data-copy-ignore>Badge</span>
    `;

    const result = cleanCellElement(td);
    expect(result.text).toBe("Revenue");
    expect(result.chromeOnly).toBe(false);
  });

  it("marks cell as chromeOnly when stripping leaves nothing", () => {
    const td = document.createElement("td");
    td.innerHTML = `<button>Edit</button><button>Delete</button>`;

    const result = cleanCellElement(td);
    expect(result.text).toBe("");
    expect(result.chromeOnly).toBe(true);
  });

  it("respects data-copy-value on cells and chrome descendants", () => {
    const td = document.createElement("td");
    td.setAttribute("data-copy-value", "1240.50");
    td.setAttribute("data-copy-format", "number");
    td.innerHTML = `<span class="badge">$1,240.50 ↑</span>`;

    const direct = cleanCellElement(td);
    expect(direct.text).toBe("1240.50");
    expect(direct.valueType).toBe("number");

    const td2 = document.createElement("td");
    td2.innerHTML = `<input type="checkbox" checked data-copy-value="Yes" />`;
    const childOverride = cleanCellElement(td2);
    expect(childOverride.text).toBe("Yes");
    expect(childOverride.chromeOnly).toBe(false);
  });

  it("handles <time datetime> and safe links", () => {
    const td = document.createElement("td");
    td.innerHTML = `<time datetime="2026-12-25">Dec 25</time> - <a href="https://example.com/inv/1">View</a> <a href="javascript:alert(1)">Trap</a>`;

    const result = cleanCellElement(td, { preferTimeDatetime: true, includeLinks: "markdown" });
    expect(result.text).toBe("2026-12-25 - View Trap");
    expect(result.links).toEqual([{ text: "View", href: "https://example.com/inv/1" }]);
  });

  it("supports custom ignoreSelectors", () => {
    const td = document.createElement("td");
    td.innerHTML = `Acme Corp <span class="pill-tag">Enterprise</span>`;

    const result = cleanCellElement(td, { ignoreSelectors: [".pill-tag"] });
    expect(result.text).toBe("Acme Corp");
  });
});

describe("security helpers", () => {
  it("strips zero-width, bidi override, and C0 control chars", () => {
    const dirty = "Safe\u200B\u202E\u2066\u0007\uFEFFText\nLine2";
    expect(stripInvisibleChars(dirty)).toBe("SafeText\nLine2");
  });

  it("allows only safe URL schemes", () => {
    expect(sanitizeUrl("https://example.com/doc")).toBe("https://example.com/doc");
    expect(sanitizeUrl("http://example.com")).toBe("http://example.com");
    expect(sanitizeUrl("mailto:team@example.com")).toBe("mailto:team@example.com");
    expect(sanitizeUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(sanitizeUrl("vbscript:msgbox(1)")).toBeNull();
    expect(sanitizeUrl(" java\tscript:alert(1)")).toBeNull();
  });

  it("distinguishes valid negative numbers from formula injection", () => {
    expect(isSafeSignedNumber("-149.90")).toBe(true);
    expect(isSafeSignedNumber("-1,234.56")).toBe(true);
    expect(isSafeSignedNumber("-$45.00")).toBe(true);
    expect(isSafeSignedNumber("-12.5%")).toBe(true);
    expect(isSafeSignedNumber("($45.00)")).toBe(true);
    expect(isSafeSignedNumber("-2+3")).toBe(false);

    expect(isFormulaLike("=SUM(A1)")).toBe(true);
    expect(isFormulaLike("+cmd|' /C calc'!A0")).toBe(true);
    expect(isFormulaLike("@SUM(1+1)")).toBe(true);
    expect(isFormulaLike("-2+3")).toBe(true);
    expect(isFormulaLike("-149.90")).toBe(false);
    expect(isFormulaLike("-$45.00")).toBe(false);
  });
});
