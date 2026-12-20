import { expect, it, vi } from "vitest";
import { fitPrintLabels } from "./printLabelFit";
import { findPrintOverflow } from "./printPreflight";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";

it("accepts opt-in sizing on ordinary or bound labels, but not explicit false or arbitrary keys", () => {
  const position = { x: 5, y: 8, width: 30, height: 5 };
  const box = { id: "text-1", text: "Etiket", position };
  const check = (box: unknown) => isSalesOrderDesign({ ...newSalesOrderDesign(), textBoxes: [box] });
  expect(check(box)).toBe(true);
  expect(check({ ...box, fitText: true, binding: "customerName" })).toBe(true);
  expect(check({ ...box, fitText: false })).toBe(false);
  expect(check({ ...box, fitText: true, any: true })).toBe(false);
});

it("uses the largest quarter point that fits and flags an impossible label without changing saved geometry", () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  try {
    const doc = frame.contentDocument!;
    doc.body.innerHTML = `<main><div class="free-print-page">
      <div class="free-print-field" data-text-box="text-1" data-print-fit-text style="width:60px;height:24px"><p style="font-size:24px">A</p></div>
      <div class="free-print-field" data-text-box="text-2" data-print-fit-text><p style="font-size:24px">B</p></div>
      <div class="free-print-field" data-text-box="text-3"><p style="font-size:24px">C</p></div>
      </div></main>`;
    const elements = Array.from(doc.querySelectorAll<HTMLElement>("[data-text-box]"));
    for (const element of elements) {
      Object.defineProperties(element, { clientWidth: { value: 60 }, clientHeight: { value: 24 } });
      vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(0,0,60,24));
    }
    let source: HTMLElement;
    vi.spyOn(doc,"createRange").mockReturnValue({
      selectNodeContents(node: Node) { source = node.parentElement!; },
      getClientRects() {
        const size = parseFloat(source.style.fontSize) * (source.style.fontSize.endsWith("px") ? 0.75 : 1);
        return [new DOMRect(0,0,size * (source.textContent === "B" ? 20 : 5),15)];
      },
    } as unknown as Range);
    fitPrintLabels(doc);
    expect(elements.map(x => x.querySelector("p")!.style.fontSize)).toEqual(["12.25pt","24px","24px"]);
    expect(elements.map(x => x.getAttribute("data-print-fit-result"))).toEqual(["fit","unfit",null]);
    expect(elements[0]!.style.width).toBe("60px");
    expect(elements[0]!.style.height).toBe("24px");
    expect(findPrintOverflow(doc).map(x => x.id)).toEqual(["text-2","text-3"]);
  } finally { frame.remove(); vi.restoreAllMocks(); }
});
