import { expect, it } from "vitest";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";
import { printDocumentFieldStyleCss } from "./printDocumentFieldStyle";
import { deleteNamedPrintStyle, resolvedPrintFieldStyles, setLocalPrintStyle } from "./printNamedStyles";

it("shares fractional appearance, retains overrides and detaches without changing the output", () => {
  const design = { ...newSalesOrderDesign(),
    namedStyles: [{ id: "style-1", name: "Ortak", style: { fontPt: 9.75, paddingLeftMm: 1.25, paddingRightMm: 3.5, color: "#194760" } }],
    styleLinks: { customerName: "style-1", documentDate: "style-1" },
    fieldStyles: { documentDate: { color: "#880000" }, currency: { color: "#123456" } },
  };
  expect(isSalesOrderDesign(design)).toBe(true);
  const resolved = resolvedPrintFieldStyles(design);
  expect(resolved?.customerName).toMatchObject({ fontPt: 9.75, color: "#194760" });
  expect(resolved?.documentDate).toMatchObject({ fontPt: 9.75, color: "#880000" });
  expect(resolved?.currency).toEqual({ color: "#123456" });
  expect(printDocumentFieldStyleCss(resolved).match(/padding-right:3\.5mm;padding-left:1\.25mm/g)).toHaveLength(2);
  expect(resolvedPrintFieldStyles(setLocalPrintStyle(design, "documentDate"))?.documentDate.color).toBe("#194760");
  const detached = deleteNamedPrintStyle(design, "style-1");
  expect(detached.namedStyles).toBeUndefined();
  expect(detached.styleLinks).toBeUndefined();
  expect(detached.fieldStyles).toEqual(resolved);
  for (const bad of [
    { ...design, namedStyles: [...design.namedStyles, ...design.namedStyles] },
    { ...design, styleLinks: { copyStatus: "style-1" } },
    { ...design, styleLinks: { documentDate: "style-2" } },
    { ...design, fieldStyles: { documentDate: { fontPt: 9.7 } } },
    { ...design, fieldStyles: { documentDate: { paddingLeftMm: 11.1 } } },
  ]) expect(isSalesOrderDesign(bad)).toBe(false);
});