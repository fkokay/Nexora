import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PrintSectionRail } from "./PrintSectionRail";
import { PrintSectionHeightControls } from "./PrintSectionHeightControls";
import { buildCommercePrintHtml, standardPrintTemplate, preparePrintableDocument } from "./commercePrint";
import { defaultPrintPaper, isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";
import { printSectionHeightCss, validPrintSectionHeights } from "./printSectionHeights";

afterEach(cleanup);

it("validates the optional minima and emits canonical min-height CSS only for sales orders", () => {
  const base = newSalesOrderDesign();
  const heights = { footer: 34, totals: 40, title: 30, identity: 22 };
  const supported = { ...base, sectionHeightsMm: heights };
  expect(isSalesOrderDesign(supported)).toBe(true);
  for (const invalid of [{}, { title: 0 }, { footer: 101 }, { title: 2.5 }, { totals: "56" }, { title: "8;display:none" }, { row: 12 }, null, []]) {
    expect(validPrintSectionHeights(invalid)).toBe(false);
    expect(isSalesOrderDesign({ ...base, sectionHeightsMm: invalid })).toBe(false);
  }
  const record = preparePrintableDocument("sales-order", {
    id: "fixture", code: "HEIGHT-1", orderDate: "2026-12-19", status: "Open", customerName: "Örnek Müşteri", currencyCode: "TRY",
    lines: [{ stockCode: "X", stockName: "Ürün", quantity: 1, unitCode: "AD", unitPrice: 5, lineTotal: 5 }],
  })!;
  const template = { ...standardPrintTemplate("sales-order"), footer: "Saklanacak alt bilgi", salesOrderDesign: base };
  const previous = buildCommercePrintHtml(record, template);
  const changedTemplate = { ...template, salesOrderDesign: supported };
  const modified = buildCommercePrintHtml(record, changedTemplate);
  const css = printSectionHeightCss(heights);
  expect(css).toBe("main>header:has(>div:not(:empty)){min-height:30mm}main>.identity:not(:empty){min-height:22mm;align-content:start}main>.totals{min-height:40mm}main footer{min-height:34mm}");
  expect(modified.replace(css, "")).toBe(previous);
  expect(buildCommercePrintHtml(record, changedTemplate, false, true)).toContain(css);
  expect(buildCommercePrintHtml({ ...record, kind: "sales-invoice" }, changedTemplate)).not.toContain(css);
  const absentFooter = buildCommercePrintHtml(record, { ...changedTemplate, footer: "" });
  expect(new DOMParser().parseFromString(absentFooter, "text/html").querySelector("footer")).toBeNull();
});

it("exposes one resize grip for present resizable sections, not for row and margin strips", () => {
  const onChange = vi.fn(), onSelect = vi.fn();
  render(<PrintSectionRail paper={defaultPrintPaper} rowsSelected={false} onRows={vi.fn()}
    regions={[{ section: "title", top: 4, height: 6, actualMm: 18 }, { section: "defaultRows", top: 11, height: 12 }]}
    heightSettings={{ heights: {}, disabled: false, onChange, onSelect }} />);
  const grip = screen.getByRole("slider", { name: "Belge başlığı yüksekliği" });
  expect(screen.getAllByRole("slider")).toHaveLength(1);
  expect(grip.getAttribute("aria-valuetext")).toBe("Otomatik");
  fireEvent.keyDown(grip, { key: "ArrowUp" });
  fireEvent.keyDown(grip, { key: "Home" });
  expect(onChange.mock.calls).toEqual([["title", 19], ["title", 0]]);
  fireEvent.click(screen.getByRole("button", { name: "Belge başlığı ayarlarını aç" }));
  expect(onSelect).toHaveBeenCalledExactlyOnceWith("title");
});

it("edits numeric minima with explicit limits and automatic reset", () => {
  const onChange = vi.fn();
  render(<PrintSectionHeightControls sections={["title", "totals"]} heights={{ totals: 35 }}
    onChange={onChange} disabled={false} detailsRef={{ current: null }} />);
  const input = screen.getByLabelText("Toplamlar asgari yükseklik (mm)");
  fireEvent.change(input, { target: { value: "125" } }); fireEvent.blur(input);
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "27" } }); fireEvent.blur(input);
  fireEvent.change(input, { target: { value: "" } }); fireEvent.blur(input);
  expect(onChange.mock.calls).toEqual([["totals", 27], ["totals", 0]]);
});
