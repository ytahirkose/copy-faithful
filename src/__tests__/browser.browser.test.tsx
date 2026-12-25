import { render } from "@testing-library/react";
import { StrictMode, useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { attachCopyFaithful } from "../core/attach";
import { CopyFaithful, CopyTableButton } from "../react/index";

function dispatchCopyEvent(target: EventTarget): {
  event: ClipboardEvent;
  html: string;
  text: string;
} {
  const dt = new DataTransfer();
  const event = new ClipboardEvent("copy", {
    bubbles: true,
    cancelable: true,
    clipboardData: dt
  });
  target.dispatchEvent(event);
  return {
    event,
    html: dt.getData("text/html"),
    text: dt.getData("text/plain")
  };
}

function selectNodes(start: Node, end: Node): void {
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  const range = document.createRange();
  range.setStartBefore(start);
  range.setEndAfter(end);
  sel.addRange(range);
}

describe("copy-faithful real Chromium browser tests", () => {
  afterEach(() => {
    window.getSelection()?.removeAllRanges();
    document.body.innerHTML = "";
  });

  it("intercepts multi-cell copy and writes clean Excel HTML and GFM Markdown", () => {
    const container = document.createElement("div");
    container.innerHTML = `
      <table>
        <thead>
          <tr>
            <th><input type="checkbox" /></th>
            <th>Order <button>Sort</button><svg><title>up</title></svg></th>
            <th align="right">Total</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><input type="checkbox" /></td>
            <td>00482</td>
            <td align="right">-149.90</td>
            <td><button>Edit</button></td>
          </tr>
          <tr>
            <td><input type="checkbox" /></td>
            <td>=SUM(A1)</td>
            <td align="right">250.00</td>
            <td><button>Delete</button></td>
          </tr>
        </tbody>
      </table>
    `;
    document.body.appendChild(container);

    const onCopy = vi.fn();
    const handle = attachCopyFaithful(container, { onCopy });

    const table = container.querySelector("table")!;
    selectNodes(table, table);
    const { event, html, text } = dispatchCopyEvent(table);

    expect(event.defaultPrevented).toBe(true);
    expect(text).toBe(
      "| Order | Total |\n| --- | ---: |\n| 00482 | -149.90 |\n| =SUM(A1) | 250.00 |"
    );
    expect(html).toContain(`mso-number-format:'\\@'`);
    expect(html).toContain(`&#39;=SUM(A1)`);
    expect(html).not.toContain("<button>");
    expect(html).not.toContain("<svg>");
    expect(onCopy).toHaveBeenCalledTimes(1);

    handle.detach();
  });

  it("passes through single-cell text selection untouched", () => {
    const container = document.createElement("div");
    container.innerHTML = `
      <table>
        <tbody><tr><td id="c1">Invoice-00482</td><td>Other</td></tr></tbody>
      </table>
    `;
    document.body.appendChild(container);
    const handle = attachCopyFaithful(container);

    const cellText = container.querySelector("#c1")!.firstChild!;
    const sel = window.getSelection()!;
    const range = document.createRange();
    range.setStart(cellText, 0);
    range.setEnd(cellText, 7);
    sel.removeAllRanges();
    sel.addRange(range);

    const { event } = dispatchCopyEvent(container.querySelector("#c1")!);
    expect(event.defaultPrevented).toBe(false);
    handle.detach();
  });

  it("passes through selections inside inputs and contenteditable", () => {
    const container = document.createElement("div");
    container.innerHTML = `<table><tr><td><div id="ed" contenteditable="true">Hello world</div></td><td>B</td></tr></table>`;
    document.body.appendChild(container);
    const handle = attachCopyFaithful(container);

    const ed = container.querySelector("#ed")!;
    const sel = window.getSelection()!;
    const range = document.createRange();
    range.selectNodeContents(ed);
    sel.removeAllRanges();
    sel.addRange(range);

    const { event } = dispatchCopyEvent(ed);
    expect(event.defaultPrevented).toBe(false);
    handle.detach();
  });

  it("supports ARIA role=grid selections", () => {
    const container = document.createElement("div");
    container.innerHTML = `
      <div role="grid">
        <div role="row">
          <div role="columnheader">Name</div>
          <div role="columnheader">Score</div>
        </div>
        <div role="row">
          <div role="gridcell">Ada <button>Pin</button></div>
          <div role="gridcell">99</div>
        </div>
      </div>
    `;
    document.body.appendChild(container);
    const handle = attachCopyFaithful(container);

    const grid = container.querySelector('[role="grid"]')!;
    selectNodes(grid, grid);
    const { event, text } = dispatchCopyEvent(grid);

    expect(event.defaultPrevented).toBe(true);
    expect(text).toBe("| Name | Score |\n| --- | --- |\n| Ada | 99 |");
    handle.detach();
  });

  it("works across Shadow DOM boundaries via getComposedRanges", () => {
    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <table>
        <thead><tr><th>Key</th><th>Val</th></tr></thead>
        <tbody><tr><td>k1</td><td>v1 <svg><title>i</title></svg></td></tr></tbody>
      </table>
    `;
    document.body.appendChild(host);

    const handle = attachCopyFaithful(shadow, { shadowRoots: [shadow] });
    const table = shadow.querySelector("table")!;
    selectNodes(table, table);
    const { event, text } = dispatchCopyEvent(table);

    expect(event.defaultPrevented).toBe(true);
    expect(text).toBe("| Key | Val |\n| --- | --- |\n| k1 | v1 |");
    handle.detach();
  });

  it("integrates cleanly with React CopyFaithful & CopyTableButton under StrictMode", () => {
    const onCopy = vi.fn();

    function Demo(): React.ReactElement {
      const ref = useRef<HTMLTableElement>(null);
      return (
        <StrictMode>
          <CopyFaithful onCopy={onCopy}>
            <table ref={ref}>
              <thead>
                <tr>
                  <th>Col A</th>
                  <th>Col B</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>1</td>
                  <td>2</td>
                </tr>
              </tbody>
            </table>
          </CopyFaithful>
          <CopyTableButton target={ref} />
        </StrictMode>
      );
    }

    const { container, unmount } = render(<Demo />);
    const table = container.querySelector("table")!;
    selectNodes(table, table);
    const { event, text } = dispatchCopyEvent(table);

    expect(event.defaultPrevented).toBe(true);
    expect(text).toBe("| Col A | Col B |\n| --- | --- |\n| 1 | 2 |");
    expect(onCopy).toHaveBeenCalledTimes(1);

    unmount();
  });
});
