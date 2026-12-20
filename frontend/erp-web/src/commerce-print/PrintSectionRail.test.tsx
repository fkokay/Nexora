import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PrintSectionGuides, PrintSectionRail, readPrintSectionRail, sectionGuidePositions, sectionRailFills } from "./PrintSectionRail";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { defaultPrintPaper, newSalesOrderDesign } from "./salesOrderDesign";
import { newFreeRowBand, defaultRowsLayout } from "./printRowsLayout";

afterEach(cleanup);

it("paints unmeasured gaps without changing band heights or their hit areas", () => {
  const regions = [
    { section: "title" as const, top: 5, height: 10 },
    { section: "identity" as const, top: 22, height: 9 },
    { section: "pageFooter" as const, top: 93, height: 2 },
  ];
  expect(sectionRailFills(regions)).toContainEqual({ section: "title", top: 15, height: 7 });
  const onBandSelect = vi.fn(), onBandHeight = vi.fn();
  const paper = { widthMm: 210, heightMm: 297, margins: { topMm: 16, rightMm: 12, bottomMm: 18, leftMm: 12 } };
  render(<PrintSectionRail paper={paper} regions={regions} rowsSelected={false} onBandSelect={onBandSelect}
    selectedBand="pageFooter" onBandHeight={onBandHeight} bands={{ footer: { heightMm: 6, cells: { left: { source: "documentNo" } } } }} />);
  const button = screen.getByRole("button", { name: "Sayfa altlığı ayarlarını aç" });
  expect(button.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(button);
  expect(onBandSelect).toHaveBeenCalledWith("pageFooter");
  const grip = screen.getByRole("slider", { name: "Sayfa altlığı yüksekliği" });
  fireEvent.keyDown(grip, { key: "End" });
  expect(onBandHeight).toHaveBeenCalledWith("footer", 10);
});

it("reads real print elements, clips overflow to the printable area, and shows only existing regions", () => {
  const paper = { widthMm: 200, heightMm: 240, margins: { topMm: 12, rightMm: 16, bottomMm: 24, leftMm: 14 } };
  const doc = new DOMParser().parseFromString(`<main><header>Taslak</header><section class="identity">Müşteri</section>
    <table><thead data-editor-columns><tr><td>Satırlar</td></tr></thead></table><section class="totals">Genel toplam</section>
    <footer></footer></main>`, "text/html");
  const px = 96 / 25.4;
  const origin = 5;
  const place = (selector: string, top: number, height: number) => {
    doc.querySelector(selector)!.getBoundingClientRect = () => new DOMRect(0, origin + top * px, 50, height * px);
  };
  place("main", 0, 240);
  place("header", 12, 24);
  place(".identity", 45, 15);
  place("table", 65, 100);
  place(".totals", 170, 75);
  place("footer", 250, 8);
  const regions = readPrintSectionRail(doc, paper);
  expect(regions.map(r => r.section)).toEqual(["title", "identity", "defaultRows", "totals"]);
  expect(regions[0].top).toBeCloseTo(5);
  expect(regions[0].height).toBeCloseTo(10);
  expect(regions[3].top + regions[3].height).toBeCloseTo(90);
  const onRows = vi.fn();
  render(<PrintSectionRail paper={paper} regions={regions} onRows={onRows} rowsSelected={false} />);
  const rail = screen.getByRole("complementary", { name: "Sayfa bölümleri" });
  expect(within(rail).getByRole("listitem", { name: "Üst boşluk" }).style.height).toBe("5%");
  expect(within(rail).getByRole("listitem", { name: "Alt boşluk" }).style.top).toBe("90%");
  expect(within(rail).queryByRole("listitem", { name: "Alt bilgi" })).toBeNull();
  fireEvent.click(within(rail).getByRole("button", { name: "Standart satırlar ayarlarını aç" }));
  expect(onRows).toHaveBeenCalledOnce();
});

it("distinguishes the active free row section without including editor controls in print markup", () => {
  const record = preparePrintableDocument("sales-order", {
    id: "rail-fixture", code: "TEST-1", orderDate: "2026-12-19", status: "Open", customerName: "Örnek", currencyCode: "TRY",
    lines: [{ stockCode: "X", stockName: "Ürün", quantity: 1, unitCode: "AD", unitPrice: 5, lineTotal: 5 }],
  })!;
  const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: { ...newSalesOrderDesign(),
    rowsLayout: { ...defaultRowsLayout, freeBand: {
      ...newFreeRowBand(newSalesOrderDesign().lineColumns, defaultRowsLayout),
      headerFields: { item: { x: 0, y: 0, width: 35, height: 5 } },
    } },
  } };
  const doc = new DOMParser().parseFromString(buildCommercePrintHtml(record, template, false, true), "text/html");
  doc.querySelector("[data-editor-row-header-band]")!.getBoundingClientRect = () => new DOMRect(0, 200, 100, 24);
  doc.querySelector("[data-editor-row-band]")!.getBoundingClientRect = () => new DOMRect(0, 225, 100, 54);
  const regions = readPrintSectionRail(doc, defaultPrintPaper);
  expect(regions.map(r => r.section)).toEqual(["freeHeader", "freeRows"]);
  expect(regions[1]?.top).toBeCloseTo(225 / (297 * 96 / 25.4) * 100);
  expect(regions[1]?.actualMm).toBeCloseTo(54 * 25.4 / 96);
  render(<PrintSectionRail paper={defaultPrintPaper} regions={regions} onRows={() => {}} rowsSelected />);
  expect(screen.getByRole("button", { name: "Serbest satır bölümü ayarlarını aç" }).getAttribute("aria-pressed")).toBe("true");
  expect(buildCommercePrintHtml(record, template)).not.toContain("nx-print-section-rail");
});

it("deduplicates real band boundaries and keeps design guides outside the print/PDF document", () => {
  const paper = { widthMm: 200, heightMm: 240, margins: { topMm: 12, rightMm: 16, bottomMm: 24, leftMm: 14 } };
  const regions = [
    { section: "title" as const, top: 5.06, height: 16 },
    { section: "identity" as const, top: 21, height: 14 },
    { section: "freeRows" as const, top: 35, height: 18 },
    { section: "footer" as const, top: 75, height: 0 },
  ];
  expect(sectionGuidePositions(paper, regions)).toEqual([5, 21, 35, 53, 90]);
  const { container } = render(<PrintSectionGuides paper={paper} regions={regions} />);
  const guide = container.querySelector(".nx-print-section-guides");
  expect(guide?.getAttribute("aria-hidden")).toBe("true");
  expect(Array.from(guide?.querySelectorAll("span") ?? [], el => el.style.top)).toEqual(["5%", "21%", "35%", "53%", "90%"]);
});
