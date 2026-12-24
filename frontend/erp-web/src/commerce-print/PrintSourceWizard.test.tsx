import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PrintSourceWizard } from "./PrintSourceWizard";
import { previewApprovedSources, type ReportRequest } from "./approvedReportSources";

afterEach(cleanup);
const data: Record<string, Record<string, unknown>[]> = {
  salesOrders: [{ code: "SO-QA", customerCode: "C-QA", customerName: "Sentetik Cari", grandTotal: 48 }],
  salesOrderFulfillment: [{ orderCode: "SO-QA", stockCode: "ITEM-01", remainingQuantity: 2 }, { orderCode: "SO-QA", stockCode: "ITEM-02", remainingQuantity: 4 }],
  salesDeliveries: [{ orderCode: "SO-QA", warehouseName: "Sentetik Depo" }],
  customers: [{ code: "C-QA", name: "Sentetik Cari", paymentTermDays: 30 }],
};
function response(request: ReportRequest) {
  const rows = data[request.source].map(row => Object.fromEntries(request.columns.map(key => [key, row[key]])));
  return { source: request.source, columns: request.columns.map(code => ({ code })), rows, page: 1, pageSize: 50, totalCount: rows.length };
}
it("previews selected sources via exact document and customer relations without multiplying detail rows", async () => {
  const run = vi.fn(async (request: ReportRequest) => response(request));
  const result = await previewApprovedSources("SO-QA", { salesOrders: ["customerName"], salesOrderFulfillment: ["stockCode"], salesDeliveries: ["warehouseName"], customers: ["name"] }, run, new AbortController().signal);
  expect(result.map(item => item.rows.length)).toEqual([1, 2, 1, 1]);
  expect(result[0].rows).toEqual([{ customerName: "Sentetik Cari" }]);
  expect(run.mock.calls.map(([request]) => [request.source, request.filters])).toEqual([
    ["salesOrders", [{field:"code",operator:"equals",value:"SO-QA"}]],
    ["salesOrderFulfillment", [{field:"orderCode",operator:"equals",value:"SO-QA"}]],
    ["salesDeliveries", [{field:"orderCode",operator:"equals",value:"SO-QA"}]],
    ["customers", [{field:"code",operator:"equals",value:"C-QA"}]],
  ]);
});
it("rejects unapproved source and columns before making any request", async () => {
  const run = vi.fn(async (request: ReportRequest) => response(request));
  const signal = new AbortController().signal;
  await expect(previewApprovedSources("SO-QA", { salesOrders: ["password"] }, run, signal)).rejects.toThrow();
  await expect(previewApprovedSources("SO-QA", { customSql: ["password"] } as never, run, signal)).rejects.toThrow();
  expect(run).not.toHaveBeenCalled();
});
it("blocks all secondary sources when the anchor is missing or unrelated", async () => {
  const run = vi.fn(async (request: ReportRequest) => ({ ...response(request), rows: [], totalCount: 0 }));
  await expect(previewApprovedSources("SO-QA", { customers:["name"] }, run, new AbortController().signal)).rejects.toThrow();
  expect(run).toHaveBeenCalledTimes(1);
});
it("rejects a foreign order row without returning partial preview", async () => {
  const run = vi.fn(async (request: ReportRequest) => {
    const result=response(request);
    if(request.source==="salesDeliveries")result.rows[0].orderCode="OTHER";
    return result;
  });
  await expect(previewApprovedSources("SO-QA", { salesOrders:["customerName"], salesDeliveries:["warehouseName"] }, run, new AbortController().signal)).rejects.toThrow("Kaynak ilişkisi");
});
it("renders actual selectable wizard and removes stale data on field change", async () => {
  const run = vi.fn(async (request: ReportRequest) => response(request));
  render(<PrintSourceWizard token="synthetic" orderCode="SO-QA" disabled={false} run={run} />);
  fireEvent.click(screen.getByText("Veri kaynağı sihirbazı"));
  fireEvent.click(screen.getByText("Sipariş satırları ve karşılama (0)"));
  fireEvent.click(screen.getByText("Sipariş sevk irsaliyeleri (0)"));
  fireEvent.click(screen.getByRole("checkbox", { name:"Stok kodu" }));
  fireEvent.click(screen.getByRole("checkbox", { name:"Depo adı" }));
  fireEvent.click(screen.getByRole("button", { name:"Veri önizlemesi" }));
  await waitFor(()=>expect(screen.getByText("ITEM-01")).toBeTruthy());
  expect(screen.getByText("Sentetik Depo")).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox", { name:"Depo adı" }));
  expect(screen.queryByText("Sentetik Depo")).toBeNull();
  expect(screen.queryByText("ITEM-01")).toBeNull();
});
