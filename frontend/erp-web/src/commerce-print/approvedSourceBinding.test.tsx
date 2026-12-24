import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PrintSourceWizard } from "./PrintSourceWizard";
import { completeApprovedSourceData, isApprovedSourceSelection, renderApprovedSources, sameApprovedSources, type ReportRequest } from "./approvedReportSources";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";

afterEach(cleanup);
const selection = { salesDeliveries: ["code", "warehouseName"], customers: ["name"] };
const sources = [
  { source: "salesDeliveries" as const, columns: selection.salesDeliveries, rows: [{ code: "D-QA", warehouseName: "<img src=x>" }], totalCount: 1, truncated: false },
  { source: "customers" as const, columns: selection.customers, rows: [{ name: "QA customer" }], totalCount: 1, truncated: false },
];
it("stores only approved source and field IDs; rejects raw SQL, data, duplicate fields and empty sources", () => {
  expect(isApprovedSourceSelection(selection)).toBe(true);
  for (const invalid of [{}, { customers: [] }, { customers: ["name", "name"] }, { customers: ["password"] }, { customSql: ["select"] }, { customers: { name: "raw row" } }]) {
    expect(isApprovedSourceSelection(invalid)).toBe(false);
    expect(isSalesOrderDesign({ ...newSalesOrderDesign(), approvedSources: invalid })).toBe(false);
  }
  const saved=JSON.parse(JSON.stringify({ ...newSalesOrderDesign(), approvedSources: selection }));
  expect(isSalesOrderDesign(saved)).toBe(true);
  expect(sameApprovedSources(saved.approvedSources, { customers: ["name"], salesDeliveries: ["code", "warehouseName"] })).toBe(true);
});
it("requires complete fresh data, escapes source cells and prints independent tables", () => {
  const record=preparePrintableDocument("sales-order",{code:"SO-QA", orderDate:"2026-12-24", currencyCode:"TRY", lines:[]})!;
  const template={ ...standardPrintTemplate("sales-order"), salesOrderDesign:{...newSalesOrderDesign(),approvedSources:selection} };
  const data=completeApprovedSourceData("SO-QA",selection,sources);
  const html=buildCommercePrintHtml({...record,approvedSourceData:data},template);
  expect(html.match(/<table data-nx-approved-source>/g)).toHaveLength(2);
  expect(html).toContain("D-QA");expect(html).toContain("&lt;img src=x&gt;");expect(html).not.toContain("<img src=x>");
  expect(html).toContain("QA customer");
  expect(buildCommercePrintHtml({...record,code:"OTHER",approvedSourceData:data},template)).toContain("Baskı engellendi");
  expect(buildCommercePrintHtml(record,template)).not.toContain("D-QA");
  expect(()=>completeApprovedSourceData("SO-QA",selection,[{...sources[0],truncated:true,totalCount:51},sources[1]])).toThrow();
  expect(renderApprovedSources("SO-QA",selection,{...data,sources:[{...sources[0],columns:["name"]},sources[1]]},false)).toContain("Baskı engellendi");
});
it("wizard binds only after successful complete preview and can remove a saved selection", async () => {
  const onBind=vi.fn();
  const run=vi.fn(async (request:ReportRequest)=>({source:request.source,columns:request.columns.map(code=>({code})),rows:request.source==="salesOrders"?[{code:"SO-QA",customerCode:"C-QA"}]:[{orderCode:"SO-QA",warehouseName:"QA depot"}],page:1,pageSize:50,totalCount:1}));
  const {rerender}=render(<PrintSourceWizard token="synthetic" orderCode="SO-QA" disabled={false} run={run} onBind={onBind}/>);
  fireEvent.click(screen.getByText("Veri kaynağı sihirbazı"));fireEvent.click(screen.getByText("Sipariş sevk irsaliyeleri (0)"));
  fireEvent.click(screen.getByRole("checkbox",{name:"Depo adı"}));
  expect(screen.queryByRole("button",{name:"Rapor sonuna bağla"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Veri önizlemesi"}));
  await waitFor(()=>expect(screen.getByText("QA depot")).toBeTruthy());
  fireEvent.click(screen.getByRole("button",{name:"Rapor sonuna bağla"}));
  expect(onBind).toHaveBeenCalledWith({salesDeliveries:["warehouseName"]});
  rerender(<PrintSourceWizard token="synthetic" orderCode="SO-QA" disabled={false} run={run} value={{salesDeliveries:["warehouseName"]}} onBind={onBind}/>);
  fireEvent.click(screen.getByRole("button",{name:"Kaynak bağını kaldır"}));
  expect(onBind).toHaveBeenLastCalledWith(undefined);
});
