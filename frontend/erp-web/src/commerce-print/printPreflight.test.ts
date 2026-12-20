
import { expect, it, vi } from "vitest";
import { findPrintOverflow, findPrintShapeOverlaps, findPrintTextCollisions, measurePrintFit } from "./printPreflight";
it("measures displayed text against the actual bounds and ignores the protected copy notice", () => {
  const doc = new DOMParser().parseFromString(`<main><div class="free-print-page">
    <div class="free-print-field" data-field="customerName"><p>Long party</p></div>
    <div class="free-print-field" data-text-box="text-1"><p>Fits</p></div>
    <div class="free-print-field" data-field="copyStatus"><p>Notice</p></div>
    </div></main>`, "text/html");
  for (const element of doc.querySelectorAll(".free-print-field")) {
    Object.defineProperties(element,{clientLeft:{value:0},clientTop:{value:0},clientWidth:{value:50},clientHeight:{value:20}});
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(0,0,50,20));
  }
  let text = "";
  vi.spyOn(doc, "createRange").mockReturnValue({
    selectNodeContents(node: Node) { text = node.textContent ?? ""; },
    getClientRects() { return [new DOMRect(0, 0, text === "Fits" ? 49 : 66, text === "Fits" ? 20 : 30)]; },
  } as unknown as Range);
  expect(findPrintOverflow(doc)).toEqual([{ id: "customerName", horizontal: true, vertical: true }]);
});

it("aggregates recurring fields with bounded row numbers and leaves standard tables out", () => {
  const repeated=Array.from({length:8},(_,index)=>`<tr><td><div data-preflight-row-field="item">${index===1 ? "Fits" : "Overflow"}</div></td></tr>`).join("");
  const doc = new DOMParser().parseFromString(`<main><table class="nx-free-rows"><tbody>${repeated}</tbody></table>
    <table><tbody><tr><td>Standard</td></tr></tbody></table></main>`, "text/html");
  for (const element of doc.querySelectorAll("[data-preflight-row-field]")) {
    Object.defineProperties(element,{clientLeft:{value:0},clientTop:{value:0},clientWidth:{value:50},clientHeight:{value:20}});
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(0,0,50,20));
  }
  let text = "";
  vi.spyOn(doc, "createRange").mockReturnValue({
    selectNodeContents(node: Node) { text = node.textContent ?? ""; },
    getClientRects() { return [new DOMRect(0, 0, text === "Fits" ? 49 : 66, 20)]; },
  } as unknown as Range);
  expect(findPrintOverflow(doc)).toEqual([{ id: "item", horizontal: true, vertical: false,
    row: { field: "item", count: 7, samples: [1,3,4,5,6] } }]);
});

it("groups standard table headers and body findings separately by column", () => {
  const doc = new DOMParser().parseFromString(`<main><table class="nx-designed-rows">
    <thead><tr><th data-preflight-table-column="item">Long heading</th></tr></thead><tbody>
    <tr><td data-preflight-table-column="item">Wide</td></tr>
    <tr><td data-preflight-table-column="item">Fits</td></tr>
    <tr><td data-preflight-table-column="item">Wide</td></tr>
    </tbody></table></main>`, "text/html");
  for (const element of doc.querySelectorAll("[data-preflight-table-column]")) {
    Object.defineProperties(element,{clientLeft:{value:0},clientTop:{value:0},clientWidth:{value:50},clientHeight:{value:20}});
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(0,0,50,20));
  }
  let text = "";
  vi.spyOn(doc, "createRange").mockReturnValue({
    selectNodeContents(node: Node) { text = node.textContent ?? ""; },
    getClientRects() { return [new DOMRect(0, 0, text === "Fits" ? 49 : 70, 20)]; },
  } as unknown as Range);
  expect(findPrintOverflow(doc)).toEqual([
    { id: "item", horizontal: true, vertical: false, column: { field: "item", part: "header", count: 1, samples: [] } },
    { id: "item", horizontal: true, vertical: false, column: { field: "item", part: "body", count: 2, samples: [1,3] } },
  ]);
});

it("offers the smallest larger size, restores the probe, and refuses a new collision", () => {
  const doc = new DOMParser().parseFromString(`<main><div class="free-print-page">
    <div class="free-print-field" data-text-box="text-1" style="left:5%;top:10%;width:10%;height:5%">Wide</div>
    <div class="free-print-field" data-text-box="text-2" style="left:50%;top:10%;width:10%;height:10%">Other</div>
    </div></main>`, "text/html");
  const target = doc.querySelector<HTMLElement>('[data-text-box="text-1"]')!;
  const other = doc.querySelector<HTMLElement>('[data-text-box="text-2"]')!;
  Object.defineProperties(target,{clientLeft:{value:0},clientTop:{value:0},
    clientWidth:{get:()=>parseInt(target.style.width)},clientHeight:{get:()=>parseInt(target.style.height)}});
  vi.spyOn(target, "getBoundingClientRect").mockImplementation(() =>
    new DOMRect(5,10,parseInt(target.style.width),parseInt(target.style.height)));
  vi.spyOn(doc, "createRange").mockReturnValue({
    selectNodeContents() {},
    getClientRects() { return [new DOMRect(5,10,32,9)]; },
  } as unknown as Range);
  expect(measurePrintFit(doc, "text-1")).toEqual({ width: 31, height: 8 });
  expect(target.style.width).toBe("10%");
  expect(target.style.height).toBe("5%");
  other.style.left = "28%";
  expect(measurePrintFit(doc, "text-1")).toBeNull();
  expect(target.style.width).toBe("10%");
});

it("flags intersecting visible text, not merely overlapping layout boxes or decorative shapes", () => {
  const doc = new DOMParser().parseFromString(`<main><div class="free-print-page">
    <div class="free-print-field" data-text-box="a">First</div>
    <div class="free-print-field" data-field="documentNo">Second</div>
    <div class="free-print-field" data-text-box="c">Separate</div>
    <div class="free-print-field" data-text-box="d" style="overflow:hidden">Clipped</div>
    <div class="free-print-field" data-text-box="empty"> </div>
    <div class="free-print-field" data-shape="shape">Decoration</div>
    </div></main>`, "text/html");
  for (const element of doc.querySelectorAll(".free-print-field")) {
    Object.defineProperties(element,{clientLeft:{value:0},clientTop:{value:0},
      clientWidth:{value:element.textContent === "Clipped" ? 5 : 100},clientHeight:{value:100}});
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(0,0,100,100));
  }
  const boxes: Record<string, DOMRect[]> = {
    First: [new DOMRect(10,10,20,12), new DOMRect(10,42,20,12)],
    Second: [new DOMRect(20,14,20,12), new DOMRect(20,44,20,12)],
    Separate: [new DOMRect(0,27,30,12)],
    Clipped: [new DOMRect(10,10,20,12)],
  };
  let text = "";
  vi.spyOn(doc, "createRange").mockReturnValue({
    selectNodeContents(node: Node) { text = node.textContent ?? ""; },
    getClientRects() { return boxes[text] ?? [new DOMRect(10,10,20,12)]; },
  } as unknown as Range);
  expect(findPrintTextCollisions(doc)).toEqual([["a", "documentNo"]]);
  doc.querySelector<HTMLElement>('[data-text-box="d"]')!.style.overflow = "visible";
  expect(findPrintTextCollisions(doc)).toEqual([["a", "documentNo"], ["a", "d"], ["documentNo", "d"]]);
});
it("finds fractional fit without shrinking an axis or changing the anchor", () => {
  const doc = new DOMParser().parseFromString(`<main><div class="free-print-page">
    <div class="free-print-field" data-text-box="text-1" style="left:55.25%;top:50%;width:3.625%;height:2.25%">Wide</div>
    </div></main>`, "text/html");
  const target = doc.querySelector<HTMLElement>('[data-text-box="text-1"]')!;
  const clientWidth = () => Math.floor(10 * parseFloat(target.style.width));
  const clientHeight = () => Math.floor(10 * parseFloat(target.style.height));
  Object.defineProperties(target, { clientWidth: { get: clientWidth }, clientHeight: { get: clientHeight } });
  vi.spyOn(target, "getBoundingClientRect").mockImplementation(() => new DOMRect(552.5, 500, clientWidth(), clientHeight()));
  vi.spyOn(doc, "createRange").mockReturnValue({
    selectNodeContents() {}, getClientRects() { return [new DOMRect(552.5, 500, 50, 40)]; },
  } as unknown as Range);
  expect(measurePrintFit(doc, "text-1")).toEqual({ width: 4.9, height: 3.9 });
  expect([target.style.left, target.style.top, target.style.width, target.style.height])
    .toEqual(["55.25%", "50%", "3.625%", "2.25%"]);
});

it("reports crossing graphic boxes but ignores contained decorations, invisible shapes and touching edges", () => {
  const doc = new DOMParser().parseFromString(`<main><div class="free-print-page">
    <div class="nx-free-print-shape" data-print-shape="shape-1"></div>
    <div class="nx-free-print-shape" data-print-shape="shape-2"></div>
    <div class="nx-free-print-shape" data-print-shape="shape-3"></div>
    <div class="nx-free-print-shape" data-print-shape="shape-4"></div>
    <div class="nx-free-print-shape" data-print-shape="shape-5" style="visibility:hidden"></div>
    <div class="nx-free-print-shape is-line" data-print-shape="shape-6"></div>
    </div></main>`, "text/html");
  const boxes = [new DOMRect(0,0,60,60), new DOMRect(40,40,50,50), new DOMRect(5,5,10,10),
    new DOMRect(60,0,20,35), new DOMRect(15,15,35,70), new DOMRect(15,15,35,70)];
  doc.querySelectorAll("[data-print-shape]").forEach((el, index) => vi.spyOn(el, "getBoundingClientRect").mockReturnValue(boxes[index]!));
  expect(findPrintShapeOverlaps(doc)).toEqual([["shape-1", "shape-2"]]);
});
