import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { changePrintRichRange, sanitizePrintRichInput, type PrintRichText } from "./printRichText";
import { samePrintToolbox } from "./printToolbox";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";

const item: PrintRichText = { type: "richText", id: "tool-1", position: { x: 10, y: 22, width: 65, height: 20 },
  runs: [{ text: "Başlık ", bold: true }, { text: "açıklama\n", italic: true, color: "#921f2c" }, { text: "<script>qa</script>&", underline: true }] };
const design = { ...newSalesOrderDesign(), toolbox: [item] };
const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: design };
const record = preparePrintableDocument("sales-order", { code: "QA-RICH", currencyCode: "TRY", grandTotal: 30, lines: [] })!;

it("prints separate styles and newlines without interpreting any HTML from text", () => {
  expect(isSalesOrderDesign(design)).toBe(true);
  for (const mode of [false, true]) {
    const doc = new DOMParser().parseFromString(buildCommercePrintHtml(record, template, false, mode), "text/html");
    const rich = doc.querySelector(".nx-print-rich-text")!;
    expect(rich.textContent).toBe("Başlık açıklama\n<script>qa</script>&");
    expect(rich.querySelector("b")?.textContent).toBe("Başlık ");
    expect(rich.querySelector("i")?.textContent).toBe("açıklama\n");
    expect(rich.querySelector("i")?.parentElement?.getAttribute("style")).toBe("color:#921f2c");
    expect(rich.querySelector("u")?.textContent).toBe("<script>qa</script>&");
    expect(rich.querySelector("script")).toBeNull();
    const baseline = new DOMParser().parseFromString(buildCommercePrintHtml(record, { ...template, salesOrderDesign: newSalesOrderDesign() }, false, mode), "text/html");
    expect(doc.querySelector(".totals")?.textContent).toBe(baseline.querySelector(".totals")?.textContent);
    if (!mode) expect(doc.querySelector(".totals")?.textContent).toContain("30 TRY");
  }
});

it("applies formatting to a selected range, preserving neighboring graphemes and styles", () => {
  const runs = [{ text: "A👩‍💻B", italic: true as const }];
  const result = changePrintRichRange(runs, 0, 2, 4, { toggle: "bold" })!;
  expect(result).toEqual({ active: 1, runs: [{ text: "A", italic: true }, { text: "👩‍💻", italic: true, bold: true }, { text: "B", italic: true }] });
  expect(changePrintRichRange(result.runs, 1, 0, 0, { color: "#b00020" })?.runs[1]).toEqual({ text: "👩‍💻", italic: true, bold: true, color: "#b00020" });
  expect(changePrintRichRange(runs, 0, 0, 0, { split: true })).toBeNull();
  expect(changePrintRichRange(Array.from({ length: 24 }, () => ({ text: "123" })), 0, 1, 2, { toggle: "bold" })).toBeNull();
  expect(sanitizePrintRichInput("a\r\nb\t\u2028c")).toBe("a\nbc");
});

it("rejects invalid styles and excessive content and compares preserved run formatting", () => {
  expect(samePrintToolbox([item], [JSON.parse(JSON.stringify(item))])).toBe(true);
  expect(samePrintToolbox([item], [{ ...item, runs: item.runs.map(run => ({ ...run, color: "#008800" })) }])).toBe(false);
  for (const runs of [[], [{ text: "HTML", html: "<b>x</b>" }], [{ text: "x", color: "#fff; width:1px" }],
    [{ text: "a\r\nb" }], [{ text: "X", italic: false }], [{ text: "x".repeat(241) }],
    Array.from({ length: 10 }, () => ({ text: "a".repeat(220) }))]) {
    expect(isSalesOrderDesign({ ...design, toolbox: [{ ...item, runs }] })).toBe(false);
  }
});
