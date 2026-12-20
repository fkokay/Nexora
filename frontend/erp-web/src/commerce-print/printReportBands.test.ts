import { expect, it } from "vitest";
import { renderReportBands, reportSubBandVisible, sameReportBands, validReportBands, type PrintReportBands, type PrintReportSubBand } from "./printReportBands";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";

const bands: PrintReportBands = {
  header: { heightMm: 28, cells: { left: { source:"text", text:"<A>&" }, right:{ source:"documentNo" } } },
  footer: { heightMm: 4, newPage: true, cells: { center: { source:"customer" } } },
};
it("validates flow bands independently of margins and only accepts a footer page break", () => {
  expect(isSalesOrderDesign({ ...newSalesOrderDesign(), reportBands: bands })).toBe(true);
  expect(sameReportBands(bands, { footer: bands.footer, header: bands.header })).toBe(true);
  expect(sameReportBands(bands, { ...bands, footer: { heightMm: 4, cells: bands.footer!.cells } })).toBe(false);
  for (const value of [null, [], {}, { header: { ...bands.header, newPage:true } }, { footer:{ ...bands.footer, newPage:false } },
    { header:{ ...bands.header, heightMm: 29 } }, { footer: { ...bands.footer, cells: { middle: { source:"company" } } } },
    { footer: { ...bands.footer, cells: { left: { source:"text", text:" x " } } } }])
    expect(validReportBands(value)).toBe(false);
  expect(renderReportBands({ footer: bands.footer }, () => "").footer).toBe("");
});

it("resolves conditional children and transfers page breaks to the atomic parent stack", () => {
  const child: PrintReportSubBand = { heightMm:6, cells:{ left:{ source:"text", text:"<KALAN>" } }, when:"outstanding" };
  const configured: PrintReportBands = { footer:{ ...bands.footer!, subBand:child } };
  const open = [{ number:1, code:"QA", unit:"EA", ordered:4, delivered:3, remaining:1 }];
  const closed = [{ ...open[0]!, delivered:4, remaining:0 }];
  expect(validReportBands(configured)).toBe(true);
  expect(reportSubBandVisible(child, undefined)).toBe(false);
  expect(reportSubBandVisible(child, [])).toBe(false);
  expect(reportSubBandVisible({ ...child, when:"fulfilled" }, closed)).toBe(true);
  expect(reportSubBandVisible({ ...child, when:"fulfilled" }, open)).toBe(false);
  expect(renderReportBands(configured, () => "Firma", closed).footer).not.toContain("data-nx-report-sub-band");
  const shown = new DOMParser().parseFromString(renderReportBands(configured, () => "Firma", open).footer, "text/html");
  const parent = shown.querySelector('[data-nx-report-stack="footer"]')!;
  expect(parent.hasAttribute("data-nx-print-break-before")).toBe(true);
  expect(parent.firstElementChild?.hasAttribute("data-nx-print-break-before")).toBe(false);
  expect(parent.lastElementChild?.textContent).toBe("<KALAN>");
  expect(parent.querySelector("kalan")).toBeNull();
  expect(renderReportBands(configured, () => "Firma", closed, true).footer).toContain("data-sub-band-inactive");
  expect(sameReportBands(configured, { footer:{ ...configured.footer!, subBand:{ ...child, when:"fulfilled" } } })).toBe(false);
  expect(validReportBands({ footer:{ ...configured.footer!, subBand:{ ...child, newPage:true } } })).toBe(false);
  expect(validReportBands({ footer:{ ...configured.footer!, subBand:null } })).toBe(false);
});

it("accepts bottom placement only on a report footer and marks the entire footer stack", () => {
  const footer = { ...bands.footer!, printAtBottom: true as const };
  const settings = { footer };
  expect(validReportBands(settings)).toBe(true);
  expect(validReportBands({ header: footer })).toBe(false);
  expect(validReportBands({ footer: { ...footer, printAtBottom: false } })).toBe(false);
  expect(sameReportBands(settings, { footer: bands.footer })).toBe(false);
  const combined = { footer: { ...footer, subBand: { heightMm: 6, cells:{ left:{source:"text",text:"Alt"} }, when: "always" } } } satisfies PrintReportBands;
  const doc = new DOMParser().parseFromString(renderReportBands(combined, () => "Cari").footer, "text/html");
  expect(doc.body.firstElementChild?.matches('[data-nx-report-stack="footer"][data-nx-report-at-bottom]')).toBe(true);
  expect(doc.querySelectorAll("[data-nx-report-at-bottom]")).toHaveLength(1);
});

it("emits literal, escaped header data before the document, and a single closing band after totals", () => {
  const record = preparePrintableDocument("sales-order", { code:"QA-DO-13", customerName:"QA Cari", currencyCode:"TRY",
    lines: [{ stockCode:"QA-1", quantity:1, price:10 }], grandTotal:12 })!;
  const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: { ...newSalesOrderDesign(), reportBands: bands } };
  const doc = new DOMParser().parseFromString(buildCommercePrintHtml(record, template), "text/html");
  const main = doc.querySelector("main")!;
  const header = main.querySelector('[data-nx-report-band="header"]')!;
  const footer = main.querySelector('[data-nx-report-band="footer"]')!;
  expect(header.nextElementSibling?.tagName).toBe("HEADER");
  expect(header.textContent).toBe("<A>&QA-DO-13");
  expect(header.querySelector("a")).toBeNull();
  expect(main.lastElementChild).toBe(footer);
  expect(footer.textContent).toBe("QA Cari");
  expect(footer.hasAttribute("data-nx-print-break-before")).toBe(true);
});
