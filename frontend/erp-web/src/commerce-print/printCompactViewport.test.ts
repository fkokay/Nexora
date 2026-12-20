import { describe, expect, it, vi } from "vitest";
import { compactPrintViewport, measureCompactPrintViewport } from "./printCompactViewport";
import { filterPrintExplorer } from "./PrintReportExplorer";
import { readPrintSectionRail } from "./PrintSectionRail";

const paper = { widthMm: 210, heightMm: 297 };

describe("print editor view", () => {
  it("trims only the unused tail and retains physical paper and bottom margin", () => {
    expect(compactPrintViewport(135, paper)).toEqual({ paperWidthMm: 210, paperHeightMm: 297, contentMm: 135, heightMm: 147, hiddenMm: 150 });
    expect(compactPrintViewport(284, paper)).toBeNull();
  });

  it("includes positioned fields but does not count the running footer as body content", () => {
    const doc = document.implementation.createHTMLDocument();
    doc.body.innerHTML = '<main><header></header><div class="free-print-page"><span></span></div><div data-nx-page-band="footer"></div></main>';
    for (const [selector, end] of [["main", 0], ["header", 80], [".free-print-page", 297], ["span", 125], ["[data-nx-page-band]", 290]] as const) {
      vi.spyOn(doc.querySelector(selector)!, "getBoundingClientRect").mockReturnValue({ top: 0, height: 10, width: 10, bottom: end * 96 / 25.4 } as DOMRect);
    }
    expect(measureCompactPrintViewport(doc, paper)?.heightMm).toBeCloseTo(137, 0);
  });

  it("includes the copy stamp in the heading band while preserving the measured header size", () => {
    const doc = document.implementation.createHTMLDocument();
    doc.body.innerHTML = '<main><header>Satış siparişi</header><p class="flag">Bilgi amaçlı nüsha</p><section class="identity">Müşteri</section></main>';
    for (const [selector, start, end] of [["main", 0, 297], ["header", 12, 26], [".flag", 27, 33], [".identity", 34, 66]] as const) {
      const px = (mm: number) => mm * 96 / 25.4;
      vi.spyOn(doc.querySelector(selector)!, "getBoundingClientRect").mockReturnValue({
        top: px(start), bottom: px(end), height: px(end - start), width: 100,
      } as DOMRect);
    }
    const bands = readPrintSectionRail(doc, paper);
    const title = bands.find(band => band.section === "title")!;
    expect((title.top + title.height) * paper.heightMm / 100).toBeCloseTo(33);
    expect(title.actualMm).toBeCloseTo(14);
    expect(bands.find(band => band.section === "identity")!.top).toBeGreaterThan(title.top + title.height);
  });

  it("keeps ancestors of matching report cells without showing nonmatching siblings", () => {
    const stock = { id: "code", label: "Stok" };
    const row = { id: "row", label: "Satır", children: [stock, { id: "amount", label: "Tutar" }] };
    const report = { id: "report", label: "Rapor", children: [row, { id: "footer", label: "Alt bilgi" }] };
    expect(filterPrintExplorer([report], value => value === "Stok")).toEqual([{ ...report, children: [{ ...row, children: [stock] }] }]);
  });
});
