import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import type { PrintOrderItem } from "./printBlockOrder";
import { defaultPrintPaper, isSalesOrderDesign, newSalesOrderDesign, type SalesOrderDesign } from "./salesOrderDesign";
import { continuationHeaderLabel, runningDocumentLabel, runningHeaderCss, runningHeaderHtml, validPrintContinuationHeader } from "./printRunningHeader";
it("encodes dynamic document identity safely in both print and screen preview", () => {
  const label = runningDocumentLabel('NXR{"X"}</style><em>');
  const css = runningHeaderCss(label, undefined);
  expect(css).toContain("@page:first{@top-right{content:none}}");
  expect(css).not.toContain("</style>");
  expect(css).not.toContain("<em>");
  expect(new DOMParser().parseFromString(runningHeaderHtml(label), "text/html").body.textContent).toBe(label);
  expect(runningDocumentLabel(" \n\t")).toBe("");
});

it("aligns an editable heading on continuation pages only and validates the page margin", () => {
  const heading = { text: 'QA <style> başlığı', align: "center" } as const;
  const label = continuationHeaderLabel(heading, "NX-42");
  expect(label).toBe("QA <style> başlığı · Belge No: NX-42");
  expect(runningHeaderCss(label, undefined, heading.align)).toContain("@page:first{@top-center{content:none}}");
  expect(runningHeaderCss(label, undefined, heading.align)).not.toContain("<style>");
  expect(new DOMParser().parseFromString(runningHeaderHtml(label), "text/html").body.textContent).toBe(label);
  expect(continuationHeaderLabel({ text: "W".repeat(80), align: "right" }, "NX-42", { ...defaultPrintPaper, widthMm: 110 })).toMatch(/… · Belge No: NX-42$/);
  expect(validPrintContinuationHeader({ text: "a\nb", align: "left" })).toBe(false);
  expect(validPrintContinuationHeader({ text: "a", align: "justify" })).toBe(false);
  expect(isSalesOrderDesign({ ...newSalesOrderDesign(), continuationHeader: heading })).toBe(true);
  expect(isSalesOrderDesign({ ...newSalesOrderDesign(), continuationHeader: heading,
    paper: { ...defaultPrintPaper, margins: { topMm: 6, bottomMm: 12, leftMm: 12, rightMm: 12 } } })).toBe(false);
});

it("starts a flowing footer on its own page without manufacturing a blank footer page", () => {
  const record = preparePrintableDocument("sales-order", { code: "NX-42", grandTotal: 90, currencyCode: "TRY", notes: "QA NOTES",
    lines: [{ stockCode: "A", lineTotal: 90 }] })!;
  const base = standardPrintTemplate("sales-order");
  const design: SalesOrderDesign = { ...newSalesOrderDesign(), pageBreaks: ["footer"],
    continuationHeader: { text: "QA TITLE", align: "left" } };
  const render = (footer: string, changed = design, blockOrder: PrintOrderItem[] | null = null) => new DOMParser().parseFromString(
    buildCommercePrintHtml(record, { ...base, footer, showNotes: true, blockOrder, salesOrderDesign: changed }), "text/html");
  const footer = render("QA FOOTER").querySelector("main > .nx-print-footer-page[data-nx-print-break-before]");
  expect(footer?.querySelector("footer")?.textContent).toBe("QA FOOTER");
  expect(footer?.previousElementSibling?.textContent).toContain("QA NOTES");
  expect(footer?.textContent).not.toContain("QA NOTES");
  expect(render("").querySelector("[data-nx-print-break-before]")).toBeNull();
  expect(render(" ").querySelector("[data-nx-print-break-before]")).toBeNull();
  expect(render("QA FOOTER", { ...design, hiddenFields: ["footer"] }).querySelector("[data-nx-print-break-before]")).toBeNull();
  expect(render("QA FOOTER", { ...design, pagePositions: { footer: { x: 2, y: 10, width: 23, height: 4 } } }).querySelector("[data-nx-print-break-before]")).toBeNull();
  expect(render("QA FOOTER", design, ["company", "subtitle", "footer", "after-lines", "notes"]).querySelector("[data-nx-print-break-before]")).toBeNull();
  const custom = render("QA FOOTER", design, ["company", "after-lines", "subtitle", "notes", "footer"]);
  expect(custom.querySelector(".nx-print-footer-page")?.previousElementSibling?.textContent).toContain("QA NOTES");
});
