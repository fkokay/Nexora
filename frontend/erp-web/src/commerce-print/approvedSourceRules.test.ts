import { expect, it } from "vitest";
import { applySourceRules, validSourceRules } from "./approvedSourceRules";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";
import type { SourcePreview, SourceSelection } from "./approvedReportSources";
const selection: SourceSelection = { salesInvoices: ["code", "grandTotal"] };
const source: SourcePreview = { source: "salesInvoices", columns: ["code", "grandTotal"], rows: [{ code: "A", grandTotal: 25 }, { code: "B", grandTotal: 125 }, { code: "C", grandTotal: 75 }], totalCount: 3, truncated: false };
it("filters numerically and sorts selected verified rows without mutation", () => {
  const result = applySourceRules(source, { filter: { field: "grandTotal", operator: "greaterThan", value: 25 }, sort: { field: "grandTotal", direction: "desc" } });
  expect(result.rows.map(row => row.code)).toEqual(["B", "C"]);
  expect(result.totalCount).toBe(2);
  expect(source.rows).toHaveLength(3);
});
it("keeps truncated sources unfiltered and rejects mismatched runtime types", () => {
  const partial = { ...source, truncated: true, totalCount: 51 };
  expect(applySourceRules(partial, { filter: { field: "grandTotal", operator: "equals", value: 25 } })).toBe(partial);
  expect(() => applySourceRules({ ...source, rows: [{ code: "A", grandTotal: "25" }], totalCount: 1 }, { sort: {field:"grandTotal", direction:"asc"} })).toThrow("veri türü");
});
it.each([
  { salesInvoices: { filter: { field: "customerCode", operator: "equals", value: "X" } } },
  { salesInvoices: { filter: { field: "grandTotal", operator: "equals", value: "25" } } },
  { salesInvoices: { filter: { field: "grandTotal", operator: ["equals"], value: 25 } } },
  { salesInvoices: { filter: { field: "code", operator: "greaterThan", value: "A" } } },
  { salesInvoices: { sort: { field: "customerCode", direction: "asc" } } },
  { customers: { sort: { field: "name", direction: "asc" } } },
  { salesInvoices: { sort: { field: "code", direction: "asc" }, query: "SELECT *" } },
])("rejects unsafe source rule %j", rules => {
  expect(validSourceRules(rules, selection)).toBe(false);
  expect(isSalesOrderDesign({ ...newSalesOrderDesign(), approvedSources: selection, approvedSourceRules: rules })).toBe(false);
});
it("retains legacy templates and validates exact persisted rules", () => {
  const design = { ...newSalesOrderDesign(), approvedSources: selection };
  expect(isSalesOrderDesign(design)).toBe(true);
  expect(isSalesOrderDesign({ ...design, approvedSourceRules: { salesInvoices: { filter: { field: "grandTotal", operator: "greaterThan", value: 25 } } } })).toBe(true);
});
