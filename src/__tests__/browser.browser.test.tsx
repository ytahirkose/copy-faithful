import { render } from "@testing-library/react";
import { StrictMode, useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { attachCopyFaithful } from "../core/attach";
import { extractTable } from "../core/grid";
import { CopyFaithful, CopyTableButton, useCopyFaithful } from "../react/index";

function dispatchCopyEvent(target: EventTarget): {
  event: ClipboardEvent;
  html: string;
  text: string;
} {
  const dt = new DataTransfer();
  const event = new ClipboardEvent("copy", {
    bubbles: true,
    composed: true,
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
  const range = document.createRange();
  range.setStartBefore(start);
  range.setEndAfter(end);
  // WebKit ignores addRange() for nodes in a shadow root.
  sel.setBaseAndExtent(
    range.startContainer,
    range.startOffset,
    range.endContainer,
    range.endOffset
  );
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

  const TWO = `<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>one</td><td>two</td></tr></tbody></table>`;

  function copyWith(html: string, setBounds: (range: Range) => void): string | null {
    document.body.innerHTML = html;
    const handle = attachCopyFaithful(document);
    const range = document.createRange();
    setBounds(range);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    const { event, text } = dispatchCopyEvent(document.body);
    handle.detach();
    return event.defaultPrevented ? text : null;
  }
  const q = (selector: string): Node => document.querySelector(selector)!;

  it("leaves the copy alone when it would lose text around the table", () => {
    expect(copyWith(`<p>Intro</p>${TWO}`, (r) => r.selectNodeContents(document.body))).toBeNull();
    expect(copyWith(`${TWO}${TWO}`, (r) => r.selectNodeContents(document.body))).toBeNull();
    expect(
      copyWith(`<p>Intro</p>${TWO}`, (r) => {
        r.setStart(q("p").firstChild!, 2);
        r.setEnd(q("td:last-child").firstChild!, 3);
      })
    ).toBeNull();
  });

  it("ignores text around the table that is not copied anyway", () => {
    const around = `<p style="display:none">x</p><button>Copy</button><p style="user-select:none">x</p>`;
    expect(copyWith(`${around}${TWO}`, (r) => r.selectNodeContents(document.body))).toContain(
      "| one | two |"
    );
  });

  it("does not count a cell the selection only touches", () => {
    expect(
      copyWith(TWO, (r) => {
        r.setStart(q("td").firstChild!, 0);
        r.setEnd(q("td:last-child"), 0);
      })
    ).toBeNull();
    expect(
      copyWith(TWO, (r) => {
        r.setStart(q("td").firstChild!, 3);
        r.setEnd(q("td:last-child").firstChild!, 3);
      })
    ).toBeNull();
  });

  it("copies the outer table when the selection starts in a nested one", () => {
    const text = copyWith(
      `<table><tr><td><table><tr><td id="in">in</td><td>in2</td></tr></table></td><td id="out">out</td></tr></table>`,
      (r) => {
        r.setStart(q("#in").firstChild!, 0);
        r.setEnd(q("#out").firstChild!, 3);
      }
    );
    expect(text).toContain("| in \\| in2 | out |");
  });

  it("copies the selected rows below maxRows, with a rowspan from above in place", () => {
    const rows = Array.from({ length: 5100 }, (_, i) => `<tr><td>r${i}</td><td>x</td></tr>`);
    const select = (from: number, to: number) => (r: Range) => {
      const trs = document.querySelectorAll("tr");
      r.setStartBefore(trs[from]!);
      r.setEndAfter(trs[to]!);
    };
    expect(copyWith(`<table>${rows.join("")}</table>`, select(5050, 5051))).toBe(
      "|  |  |\n| --- | --- |\n| r5050 | x |\n| r5051 | x |"
    );
    expect(
      copyWith(
        `<table><tr><td rowspan="3">G</td><td>1</td><td>a</td></tr><tr><td>2</td><td>b</td></tr><tr><td>3</td><td>c</td></tr></table>`,
        select(1, 2)
      )
    ).toBe("|  |  |\n| --- | --- |\n| 2 | b |\n| 3 | c |");
  });

  it("selects the same cells as a cell by cell check, wherever the selection starts and ends", () => {
    const cells = Array.from({ length: 30 }, (_, i) => `c${i}`);
    const html = `<table>${Array.from(
      { length: 10 },
      (_, r) =>
        `<tr>${cells
          .slice(r * 3, r * 3 + 3)
          .map((c) => `<td>${c}</td>`)
          .join("")}</tr>`
    ).join("")}</table>`;
    for (let from = 0; from < 30; from += 1) {
      for (let to = from + 1; to < 30; to += 4) {
        const text = copyWith(html, (r) => {
          const tds = document.querySelectorAll("td");
          r.setStart(tds[from]!.firstChild!, 1);
          r.setEnd(tds[to]!.firstChild!, 1);
        })!;
        const rows = text.split("\n").slice(2);
        const sameRow = Math.floor(from / 3) === Math.floor(to / 3);
        expect(rows.length).toBe(Math.floor(to / 3) - Math.floor(from / 3) + 1);
        expect(rows[0]).toContain(sameRow ? `c${from} |` : `c${Math.floor(from / 3) * 3 + 2} |`);
        expect(text).toContain(`c${to} |`);
      }
    }
  });

  it("does not hijack a copy from a text field or one that is already handled", () => {
    document.body.innerHTML = `<div>${TWO}</div><input value="abc" />`;
    const onCopy = vi.fn();
    const inner = attachCopyFaithful(document.querySelector("div"), { onCopy });
    const outer = attachCopyFaithful(document, { onCopy });
    window.getSelection()!.selectAllChildren(q("div"));

    expect(dispatchCopyEvent(q("input")).event.defaultPrevented).toBe(false);
    expect(dispatchCopyEvent(q("td")).event.defaultPrevented).toBe(true);
    expect(onCopy).toHaveBeenCalledTimes(1);
    inner.detach();
    outer.detach();
  });

  it("follows a ref that changes element and options that change after mount", () => {
    function Demo({ step }: { step: number }): React.ReactElement {
      const ref = useRef<HTMLDivElement>(null);
      useCopyFaithful(ref, step === 2 ? { ignoreSelectors: [".b"] } : {});
      return step === 0 ? (
        <p>loading</p>
      ) : (
        <div ref={ref}>
          <table>
            <tbody>
              <tr>
                <td>1</td>
                <td>2</td>
                <td className="b">3</td>
              </tr>
            </tbody>
          </table>
        </div>
      );
    }
    const { container, rerender, unmount } = render(<Demo step={0} />, { wrapper: StrictMode });
    const copy = (): string => {
      const table = container.querySelector("table")!;
      selectNodes(table, table);
      return dispatchCopyEvent(table).text;
    };
    rerender(<Demo step={1} />);
    expect(copy()).toContain("| 1 | 2 | 3 |");
    rerender(<Demo step={2} />);
    expect(copy()).toContain("| 1 | 2 |");
    expect(copy()).not.toContain("3");

    const root = container.querySelector("div")!;
    unmount();
    document.body.appendChild(root);
    selectNodes(root, root);
    expect(dispatchCopyEvent(root).event.defaultPrevented).toBe(false);
  });

  const cellTexts = (cells: string, css = ""): string[] => {
    document.body.innerHTML = `<style>${css}</style><table><tr>${cells}</tr></table>`;
    return extractTable(document.querySelector("table")!).rows[0]!.map((cell) => cell.text);
  };

  it("keeps texts apart that CSS lays out apart", () => {
    expect(
      cellTexts(
        `<td><span class="b">Acme</span><a href="#" class="b">billing@acme.co</a></td>
        <td><div class="f g"><span>John</span><span>Doe</span></div></td>
        <td><div class="f"><span>$</span><span>12</span></div></td>
        <td><div class="f"><span>Paid</span><span style="margin-left:4px">3</span></div></td>
        <td><b>4</b><i>2</i></td>
        <td><span>Ac<svg style="display:block"></svg>me</span></td>`,
        ".b{display:block}.f{display:flex}.g{gap:8px}"
      )
    ).toEqual(["Acme\nbilling@acme.co", "John Doe", "$12", "Paid 3", "42", "Acme"]);
  });

  it("copies sr-only text that the current screen size shows", () => {
    const css = `.sr-only{position:absolute;clip-path:inset(50%)}.sm\\:not-sr-only{position:static;clip-path:none}`;
    expect(
      cellTexts(
        `<td><span class="sr-only sm:not-sr-only">Paid</span></td><td>x<span class="sr-only focus:not-sr-only">no</span></td>`,
        css
      )
    ).toEqual(["Paid", "x"]);
  });

  it("reads logical alignment in the direction of the table", () => {
    document.body.innerHTML = `<table dir="rtl"><tr><td style="text-align:end">1</td><td style="text-align:start">2</td></tr></table>`;
    expect(extractTable(document.querySelector("table")!).colAlignments).toEqual(["left", "right"]);
  });

  it("copies text rendered in shadow roots and slots inside a cell", () => {
    document.body.innerHTML = `<table><tr><td><x-time>later</x-time></td><td>2</td></tr></table>`;
    const time = document.querySelector("x-time")!;
    time.attachShadow({
      mode: "open"
    }).innerHTML = `<style>b{color:red}</style><b>5 min</b> <slot></slot>`;
    expect(extractTable(document.querySelector("table")!).rows[0]![0]!.text).toBe("5 min later");

    document.body.innerHTML = `<div><b slot="a">v1</b><b slot="b">v2</b></div>`;
    const shadow = document.querySelector("div")!.attachShadow({ mode: "open" });
    shadow.innerHTML = `<table><tr><td><slot name="a"></slot></td><td><slot name="b"></slot></td></tr></table>`;
    const grid = extractTable(shadow.querySelector("table")!);
    expect(grid.rows[0]!.map((cell) => cell.text)).toEqual(["v1", "v2"]);
  });

  it("finds the shadow root of its target, and a table in a shadow root below its target", () => {
    document.body.innerHTML = `<div><p></p></div>`;
    const shadow = document.querySelector("p")!.attachShadow({ mode: "open" });
    shadow.innerHTML = TWO;
    const cells = shadow.querySelectorAll("td");
    const select = (): void =>
      window.getSelection()!.setBaseAndExtent(cells[0]!.firstChild!, 0, cells[1]!.firstChild!, 3);
    for (const handle of [
      attachCopyFaithful(shadow),
      attachCopyFaithful(document.querySelector("div"), { shadowRoots: [shadow] })
    ]) {
      select();
      expect(dispatchCopyEvent(cells[0]!).event.defaultPrevented).toBe(true);
      handle.detach();
    }
  });

  it("reads the selection of the iframe it is attached to, not the one of the page", () => {
    document.body.innerHTML = `${TWO}<iframe></iframe>`;
    const frame = document.querySelector("iframe")!;
    const inner = frame.contentDocument!;
    inner.body.innerHTML = `<table><tr><td>in</td><td>frame</td></tr></table>`;
    const onCopy = vi.fn();
    const handle = attachCopyFaithful(inner, { onCopy });
    window.getSelection()!.selectAllChildren(q("tbody"));
    inner.getSelection()!.selectAllChildren(inner.querySelector("tr")!);
    dispatchCopyEvent(inner.body);
    expect(onCopy.mock.calls[0]![0].plainText).toContain("| in | frame |");
    handle.detach();
  });

  it("leaves layout tables to the browser, but not a data table around or inside one", () => {
    const layout = (content: string): string =>
      `<table role="presentation"><tr><td>${content}</td><td></td></tr></table>`;
    const all = (r: Range): void => r.selectNodeContents(document.body);
    expect(copyWith(layout("Menu</td><td>Article"), all)).toBeNull();
    expect(copyWith(layout(TWO), all)).toContain("| one | two |");
    expect(
      copyWith(
        `<table><tr><td>${layout("a")}</td><td>1</td></tr><tr><td>${layout("b")}</td><td>2</td></tr></table>`,
        all
      )
    ).toBe("|  |  |\n| --- | --- |\n| a | 1 |\n| b | 2 |");
  });

  it("copies a few rows of a large table without reading all of it", () => {
    const style = vi.spyOn(window, "getComputedStyle");
    const row = `<tr>${"<td><b>x</b></td>".repeat(10)}</tr>`;
    copyWith(`<table>${row.repeat(3000)}</table>`, (r) => {
      const trs = document.querySelectorAll("tr");
      r.setStartBefore(trs[1000]!);
      r.setEndAfter(trs[1002]!);
    });
    expect(style.mock.calls.length).toBeLessThan(500);
    style.mockRestore();
  });
});
