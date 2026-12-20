import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { defaultRowsLayout, newFreeRowBand } from "./printRowsLayout";
import { isPrintGroupField, isPrintSummary, printGroups, printSummaryValue } from "./printRowGrouping";
import { isSalesOrderDesign, newSalesOrderDesign, type SalesOrderDesign } from "./salesOrderDesign";

it("computes exact group summaries from raw gross amounts, includes zero and distinguishes missing data", () => {
  const rows = [{ item: "A", unit: "EA", groupAmount: 2250.50 },
    { item: " A ", unit: "EA", groupAmount: 49.75 }, { item: "B", unit: "EA", groupAmount: 0 }];
  expect(printSummaryValue({ field: "gross", operation: "sum" }, rows, "TRY")).toBe("2.300,25 TRY");
  expect(printSummaryValue({ field: "gross", operation: "average" }, rows, "TRY")).toBe("766,75 TRY");
  expect(printSummaryValue({ field: "rows", operation: "count" }, rows, "TRY")).toBe("3");
  expect(printSummaryValue({ field: "stockCode", operation: "distinctCount" }, rows, "TRY")).toBe("2");
  expect(printSummaryValue({ field: "gross", operation: "average" },
    [...rows, { item: "", unit: "EA" }], "TRY")).toBe("—");
  expect(printSummaryValue({ field: "gross", operation: "average" },
    [{ item: "A", unit: "EA", groupAmount: -0.0001 }, { item: "B", unit: "EA", groupAmount: 0 }], "TRY")).toBe("-0,0001 TRY");
  expect(isPrintSummary({ field: "rows", operation: "sum" })).toBe(false);
  expect(isPrintSummary({ field: "stockCode", operation: "distinctCount", scope: "page" })).toBe(false);
  expect(isSalesOrderDesign({ ...newSalesOrderDesign(), groupSummary: { field: "rows", operation: "count" } })).toBe(false);
});

it("renders each configured group summary once in all row layouts, independent of document totals", () => {
  const base = newSalesOrderDesign();
  const data = preparePrintableDocument("sales-order", { code: "QA-SUM", currencyCode: "TRY", grandTotal: 2390.25,
    lines: [
      { stockCode: "A", unitCode: "EA", lineTotal: 2250.5 }, { stockCode: "A", unitCode: "EA", lineTotal: 49.75 },
      { stockCode: "B", unitCode: "EA", lineTotal: 0 }, { stockCode: "C", unitCode: "BOX", lineTotal: 90 },
    ],
  })!;
  for (const layout of [undefined, defaultRowsLayout, { ...defaultRowsLayout, freeBand: newFreeRowBand(base.lineColumns, defaultRowsLayout) }]) {
    const design: SalesOrderDesign = { ...base, rowGrouping: "unit", startGroupsOnNewPage: true, ...(layout ? { rowsLayout: layout } : {}),
      groupSummary: { field: "gross", operation: "average" } };
    const html = buildCommercePrintHtml(data, { ...standardPrintTemplate("sales-order"), salesOrderDesign: design });
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect([...doc.querySelectorAll('[data-print-group-row="foot"] [data-print-summary] strong')].map(x => x.textContent))
      .toEqual(["766,75 TRY", "90 TRY"]);
    expect(doc.querySelector(".totals")?.textContent).toContain("2.390,25");
  }
});

it("can print group headings without a group footer while preserving total and legacy output", () => {
  const base = newSalesOrderDesign();
  const record = preparePrintableDocument("sales-order", { code: "QA-HIDE-FOOT", currencyCode: "TRY", grandTotal: 15,
    lines: [{ stockCode: "A", unitCode: "EA", lineTotal: 10 }, { stockCode: "B", unitCode: "BOX", lineTotal: 5 }] })!;
  const grouped = { ...base, rowGrouping: "unit" as const, repeatGroupHeader: true as const,
    rowsLayout: { ...defaultRowsLayout, freeBand: newFreeRowBand(base.lineColumns, defaultRowsLayout) } };
  const hidden = { ...grouped, groupFooterHidden: true as const };
  expect(isSalesOrderDesign(hidden)).toBe(true);
  expect(isSalesOrderDesign({ ...base, groupFooterHidden: true })).toBe(false);
  expect(isSalesOrderDesign({ ...grouped, groupFooterHidden: false })).toBe(false);
  for (const [design, footerCount] of [[grouped, 2], [hidden, 0]] as const) {
    const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: design };
    const printed = new DOMParser().parseFromString(buildCommercePrintHtml(record, template), "text/html");
    expect(printed.querySelectorAll('thead [data-print-group-row="head"]')).toHaveLength(2);
    expect(printed.querySelectorAll("thead .nx-free-row-field")).toHaveLength(0);
    expect(printed.querySelectorAll('[data-print-group-row="foot"]')).toHaveLength(footerCount);
    expect(printed.querySelector(".totals")?.textContent).toContain("15");
    const editor = new DOMParser().parseFromString(buildCommercePrintHtml(record, template, false, true), "text/html");
    expect(editor.querySelectorAll("[data-editor-group-header]")).toHaveLength(1);
    expect(editor.querySelectorAll("[data-editor-group-footer]")).toHaveLength(footerCount ? 1 : 0);
    expect(editor.querySelectorAll("[data-editor-row-band]")).toHaveLength(1);
  }
});

it("groups by first appearance, preserves row indices and sums rounded amounts without floating point drift", () => {
  const lines = [
    { item: "A", unit: "EA", groupAmount: 0.1 },
    { item: "B", unit: "BOX", groupAmount: -2.025 },
    { item: "A", unit: "EA", groupAmount: 0.2 },
    { item: "C", unit: "", groupAmount: undefined },
    { item: "D", unit: "BOX", groupAmount: 2.025 },
  ];
  expect(printGroups(lines, "unit").map(group => [group.label, group.lines.map(row => row.index + 1), group.subtotal])).toEqual([
    ["EA", [1, 3], "0,3"], ["BOX", [2, 5], "0"], ["", [4], null],
  ]);
  expect(printGroups(lines, "stockCode").map(group => group.label)).toEqual(["A", "B", "C", "D"]);
  expect(isPrintGroupField("__proto__")).toBe(false);
});

it("uses the same grouped document data in standard, designed and serbest rows", () => {
  const base = newSalesOrderDesign();
  const design: SalesOrderDesign = { ...base, rowGrouping: "unit" };
  expect(isSalesOrderDesign(design)).toBe(true);
  expect(isSalesOrderDesign({ ...base, rowGrouping: "unknown" })).toBe(false);
  const record = preparePrintableDocument("sales-order", { code: "QA-17", currencyCode: "TRY", grandTotal: 13.34,
    lines: [
      { stockCode: "ST-1", unitCode: "EA", lineTotal: 2.2 },
      { stockCode: "ST-2", unitCode: "<BOX>", lineTotal: 1.14 },
      { stockCode: "ST-3", unitCode: "EA", lineTotal: 10 },
    ],
  })!;
  for (const layout of [undefined, defaultRowsLayout, { ...defaultRowsLayout, freeBand: newFreeRowBand(base.lineColumns, defaultRowsLayout) }]) {
    const active = layout ? { ...design, rowsLayout: layout } : design;
    const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: active };
    const html = buildCommercePrintHtml(record, template, false, false, true);
    expect(html).toContain("data-print-grouped");
    expect(html).toContain("12,2 TRY");
    expect(html).toContain("1,14 TRY");
    expect(html).toContain("Birim: &lt;BOX&gt;");
    expect([...html.matchAll(/data-preflight-line-number="(\d+)"/g)].map(match => match[1])).toEqual(["1", "3", "2"]);
    expect(html.indexOf("ST-1")).toBeLessThan(html.indexOf("ST-3"));
    expect(html.indexOf("ST-3")).toBeLessThan(html.indexOf("ST-2"));
    expect(buildCommercePrintHtml(record, template, false, true)).not.toContain("data-print-grouped");
    expect(buildCommercePrintHtml({ ...record, lines: [] }, template)).not.toContain("data-print-grouped");
  }
});

it("marks only subsequent groups for page breaks independently from header repeat and document breaks", () => {
  const base = newSalesOrderDesign();
  const record = preparePrintableDocument("sales-order", { code: "QA-19", grandTotal: 6, lines: [
    { stockCode: "A", unitCode: "EA", lineTotal: 1 },
    { stockCode: "B", unitCode: "BOX", lineTotal: 2 },
    { stockCode: "C", unitCode: "SET", lineTotal: 3 },
  ] })!;
  expect(isSalesOrderDesign({ ...base, repeatGroupFooter: true })).toBe(false);
  expect(isSalesOrderDesign({ ...base, rowGrouping: "unit", groupFooterHidden: true, repeatGroupFooter: true })).toBe(false);
  expect(isSalesOrderDesign({ ...base, rowGrouping: "unit", repeatGroupFooter: false })).toBe(false);
  expect(isSalesOrderDesign({ ...base, rowGrouping: "unit", repeatGroupFooter: true })).toBe(true);
  expect(isSalesOrderDesign({ ...base, keepGroupsTogether: true })).toBe(false);
  expect(isSalesOrderDesign({ ...base, rowGrouping: "unit", keepGroupsTogether: false })).toBe(false);
  expect(isSalesOrderDesign({ ...base, rowGrouping: "unit", keepGroupsTogether: true })).toBe(true);
  expect(isSalesOrderDesign({ ...base, startGroupsOnNewPage: true })).toBe(false);
  expect(isSalesOrderDesign({ ...base, rowGrouping: "unit", startGroupsOnNewPage: false })).toBe(false);
  for (const repeatGroupHeader of [undefined, true] as const) {
    const design: SalesOrderDesign = { ...base, rowGrouping: "unit", startGroupsOnNewPage: true,
      ...(repeatGroupHeader ? { repeatGroupHeader } : {}) };
    expect(isSalesOrderDesign(design)).toBe(true);
    for (const pageBreaks of [undefined, ["rows", "totals"]] as const) {
      const html = buildCommercePrintHtml(record, { ...standardPrintTemplate("sales-order"),
        salesOrderDesign: pageBreaks ? { ...design, pageBreaks: [...pageBreaks] } : design });
      const doc = new DOMParser().parseFromString(html, "text/html");
      const tables = [...doc.querySelectorAll("main > table")];
      expect(tables.map(table => table.hasAttribute("data-nx-print-break-before"))).toEqual([!!pageBreaks, true, true]);
      expect(html).toContain("main>[data-nx-print-break-before]{break-before:page}");
      expect(doc.querySelectorAll("main > [data-nx-print-break-before]")).toHaveLength(pageBreaks ? 4 : 2);
      expect(tables.map(table => table.querySelector('thead [data-print-group-row="head"]') !== null))
        .toEqual([!!repeatGroupHeader, !!repeatGroupHeader, !!repeatGroupHeader]);
      expect(doc.querySelectorAll('[data-print-group-row="foot"]')).toHaveLength(3);
    }
  }
});

it("makes each group a repeatable table header without forcing column-header repetition", () => {
  const base = newSalesOrderDesign();
  const orders = preparePrintableDocument("sales-order", { code: "QA-18", currencyCode: "TRY", grandTotal: 10, lines: [
    { stockCode: "A", unitCode: "EA", lineTotal: 2 },
    { stockCode: "B", unitCode: "BOX", lineTotal: 8 },
  ] })!;
  const plain = { ...standardPrintTemplate("sales-order"), salesOrderDesign: { ...base, rowGrouping: "unit" as const } };
  const repeating = { ...plain, salesOrderDesign: { ...plain.salesOrderDesign, repeatGroupHeader: true as const } };
  expect(isSalesOrderDesign({ ...base, repeatGroupHeader: true })).toBe(false);
  const doc = (html: string) => new DOMParser().parseFromString(html, "text/html");
  expect(doc(buildCommercePrintHtml(orders, plain)).querySelectorAll("main > table")).toHaveLength(1);
  const grouped = doc(buildCommercePrintHtml(orders, repeating));
  expect(grouped.querySelectorAll("table[data-print-repeat-group]")).toHaveLength(2);
  expect([...grouped.querySelectorAll('thead [data-print-group-row="head"]')].map(row => row.textContent)).toEqual(["Birim: EA", "Birim: BOX"]);
  expect(grouped.querySelectorAll('tbody [data-print-group-row="foot"]')).toHaveLength(2);
  expect(doc(buildCommercePrintHtml(orders, repeating, false, true)).querySelector("table[data-print-repeat-group]")).toBeNull();
  const free = { ...repeating, salesOrderDesign: { ...repeating.salesOrderDesign, rowsLayout: {
    ...defaultRowsLayout, repeatHeader: false, freeBand: {
      ...newFreeRowBand(base.lineColumns, defaultRowsLayout),
      headerFields: { item: { x: 0, y: 0, width: 35, height: 5 } },
    },
  } } };
  const noRepeatedColumns = doc(buildCommercePrintHtml(orders, free));
  expect(noRepeatedColumns.querySelectorAll("thead tr")).toHaveLength(2);
  expect(noRepeatedColumns.querySelectorAll('tbody [data-print-group-row="columns"]')).toHaveLength(2);
});