import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { defaultPrintPaper, isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";
import { runningFooterCss, runningFooterLayout, runningFooterMarkup, validRunningFooter } from "./printRunningFooter";

it("keeps a literal one-line footer separate from the page counter", () => {
  const text = 'İç kullanım <QA> "X"';
  const right = runningFooterLayout(text, defaultPrintPaper, "left")!;
  const left = runningFooterLayout(text, defaultPrintPaper, "center")!;
  expect(right.side).toBe("right");
  expect(left.side).toBe("left");
  expect(right.label).toBe(text);
  expect(runningFooterCss(right)).toContain("@bottom-right");
  expect(runningFooterCss(right)).not.toContain(text);
  expect(new DOMParser().parseFromString(runningFooterMarkup(text), "text/html").body.textContent).toBe(text);
  expect(runningFooterLayout("X".repeat(80), defaultPrintPaper, "center")!.label).toMatch(/…$/);
  for (const invalid of ["", " A", "A ", "A\nB", "A\u202eB", "A".repeat(81), { text }]) expect(validRunningFooter(invalid)).toBe(false);
});

it("does not change legacy HTML and requires a minimum bottom margin", () => {
  const base = newSalesOrderDesign();
  const record = preparePrintableDocument("sales-order", { code: "QA-FOOT-1", lines: [] })!;
  const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: base };
  const design = { ...base, runningFooter: "İç kullanım", pageNumbering: "left" as const };
  expect(buildCommercePrintHtml(record, template)).not.toContain("data-nx-preview-running-footer");
  const printable = buildCommercePrintHtml(record, { ...template, salesOrderDesign: design });
  expect(printable).toContain("@bottom-left");
  expect(printable).toContain("@bottom-right");
  expect(isSalesOrderDesign(design)).toBe(true);
  const narrow = { ...defaultPrintPaper, margins: { topMm: 12, rightMm: 12, leftMm: 12, bottomMm: 6 } };
  expect(isSalesOrderDesign({ ...base, runningFooter: "QA", paper: narrow })).toBe(false);
  expect(runningFooterLayout("QA", narrow)).toBeUndefined();
});
