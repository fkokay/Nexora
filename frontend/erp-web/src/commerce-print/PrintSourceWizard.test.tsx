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
  salesInvoices: [{ orderCode: "SO-QA", customerCode: "C-QA", code: "INV-1", grandTotal: 30 }, { orderCode: "SO-QA", customerCode: "C-QA", code: "INV-2", grandTotal: 18 }],
  salesQuotes: [{ orderCode: "SO-QA", customerCode: "C-QA", code: "QUOTE-QA", grandTotal: 48 }],
};
function response(request: ReportRequest) {
  const rows = data[request.source].map(row => Object.fromEntries(request.columns.map(key => [key, row[key]])));
  return { source: request.source, columns: request.columns.map(code => ({ code })), rows, page: 1, pageSize: 50, totalCount: rows.length };
}
it("previews selected sources via exact document and customer relations without multiplying detail rows", async () => {
  const run = vi.fn(async (request: ReportRequest) => response(request));
  const result = await previewApprovedSources("SO-QA", { salesOrders: ["customerName"], salesOrderFulfillment: ["stockCode"], salesDeliveries: ["warehouseName"], customers: ["name"], salesQuotes: ["code", "grandTotal"] }, run, new AbortController().signal);
  expect(result.map(item => item.rows.length)).toEqual([1, 2, 1, 1, 1]);
  expect(result[4].rows).toEqual([{ code: "QUOTE-QA", grandTotal: 48 }]);
  expect(result[0].rows).toEqual([{ customerName: "Sentetik Cari" }]);
  expect(run.mock.calls.map(([request]) => [request.source, request.filters])).toEqual([
    ["salesOrders", [{field:"code",operator:"equals",value:"SO-QA"}]],
    ["salesOrderFulfillment", [{field:"orderCode",operator:"equals",value:"SO-QA"}]],
    ["salesDeliveries", [{field:"orderCode",operator:"equals",value:"SO-QA"}]],
    ["customers", [{field:"code",operator:"equals",value:"C-QA"}]],
    ["salesQuotes", [{field:"orderCode",operator:"equals",value:"SO-QA"}]],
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

it.each(["order", "customer", "multiple"])("blocks quote source when %s relation is inconsistent", async reason => {
  const run = vi.fn(async (request: ReportRequest) => {
    const result = response(request);
    if (request.source === "salesQuotes") {
      if (reason === "order") result.rows[0].orderCode = "OTHER";
      if (reason === "customer") result.rows[0].customerCode = "OTHER";
      if (reason === "multiple") { result.rows.push({ ...result.rows[0], code: "OTHER-QUOTE" }); result.totalCount = 2; }
    }
    return result;
  });
  await expect(previewApprovedSources("SO-QA", {salesQuotes:["code"]}, run, new AbortController().signal)).rejects.toThrow();
});
it("allows a genuinely absent linked quote but never reads a broad customer quote list", async () => {
  const run = vi.fn(async (request: ReportRequest) => request.source === "salesQuotes"
    ? {...response(request), rows: [], totalCount: 0}
    : response(request));
  const result = await previewApprovedSources("SO-QA", {salesQuotes:["code"]}, run, new AbortController().signal);
  expect(result[0]).toEqual({source:"salesQuotes", columns:["code"], rows:[], totalCount:0, truncated:false});
  expect(run.mock.calls[1][0].filters).toEqual([{field:"orderCode",operator:"equals",value:"SO-QA"}]);
  expect(run.mock.calls[1][0].columns).toEqual(["orderCode","code","customerCode"]);
});

it("binds multiple directly linked invoices without exposing relation keys", async () => {
  const run = vi.fn(async (request: ReportRequest) => response(request));
  const result = await previewApprovedSources("SO-QA", {salesInvoices:["code","grandTotal"]}, run, new AbortController().signal);
  expect(result[0].rows).toEqual([{code:"INV-1",grandTotal:30},{code:"INV-2",grandTotal:18}]);
  expect(run.mock.calls[1][0].columns).toEqual(["orderCode","code","grandTotal","customerCode"]);
});
it.each(["orderCode","customerCode"])("rejects invoice with mismatched %s", async key => {
  const run = vi.fn(async (request: ReportRequest) => {
    const result = response(request);
    if(request.source === "salesInvoices") result.rows[1][key] = "OTHER";
    return result;
  });
  await expect(previewApprovedSources("SO-QA", {salesInvoices:["code"]}, run, new AbortController().signal)).rejects.toThrow();
});

it("scopes searchable fields to the selected relation yet retains selections from other relations", async () => {
  const run = vi.fn(async (request: ReportRequest) => response(request));
  const bind = vi.fn();
  render(<PrintSourceWizard token="synthetic" orderCode="SO-QA" disabled={false} run={run} onBind={bind} />);
  fireEvent.click(screen.getByText("Veri kaynağı sihirbazı"));
  fireEvent.change(screen.getByLabelText("Kaynak kapsamı"), { target: { value: "salesInvoices" } });
  expect(screen.getByText("İlişki: Sipariş numarası → doğrudan fatura belge bağlantısı")).toBeTruthy();
  expect(screen.getByText("0–çok kayıt · Cari eşleşmesi doğrulanır")).toBeTruthy();
  expect(screen.queryByText("Siparişin satış teklifi (0)")).toBeNull();
  fireEvent.change(screen.getByLabelText("Alan ara"), { target: { value: "FATURA NUMARASI" } });
  expect(screen.queryByRole("checkbox", { name: "Fatura genel toplamı" })).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: "Fatura numarası" }));
  fireEvent.change(screen.getByLabelText("Kaynak kapsamı"), { target: { value: "salesQuotes" } });
  expect(screen.getByText("Bu kaynak kapsamında eşleşen alan bulunamadı.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Alan ara"), { target: { value: "" } });
  expect(screen.getByText("0–1 kayıt · Cari eşleşmesi doğrulanır")).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox", { name: "Teklif numarası" }));
  expect(screen.getByText(/2 alan seçili/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Veri önizlemesi" }));
  await waitFor(() => expect(screen.getByText("INV-2")).toBeTruthy());
  expect(screen.getByText("QUOTE-QA")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Rapor sonuna bağla" }));
  expect(bind).toHaveBeenCalledWith({ salesInvoices: ["code"], salesQuotes: ["code"] });
  expect(run.mock.calls.map(([request]) => request.source)).toEqual(["salesOrders", "salesQuotes", "salesInvoices"]);
});

it("rejects nonunique optional customer relation using declared cardinality", async () => {
  const run = vi.fn(async (request: ReportRequest) => {
    const result = response(request);
    if (request.source === "customers") {
      result.rows.push({ ...result.rows[0] });
      result.totalCount = 2;
    }
    return result;
  });
  await expect(previewApprovedSources("SO-QA", { customers: ["name"] }, run, new AbortController().signal)).rejects.toThrow("ilişki tekil değil");
});

it("previews, binds and invalidates source-specific filter and sorting", async () => {
  const run = vi.fn(async (request: ReportRequest) => response(request));
  const bind = vi.fn();
  render(<PrintSourceWizard token="synthetic" orderCode="SO-QA" disabled={false} run={run} onBind={bind} />);
  fireEvent.click(screen.getByText("Veri kaynağı sihirbazı"));
  fireEvent.change(screen.getByLabelText("Kaynak kapsamı"), { target: { value: "salesInvoices" } });
  fireEvent.click(screen.getByRole("checkbox", { name:"Fatura numarası" }));
  fireEvent.click(screen.getByRole("checkbox", { name:"Fatura genel toplamı" }));
  fireEvent.change(screen.getByLabelText("Filtre alanı"), { target: { value:"grandTotal" } });
  fireEvent.change(screen.getByLabelText("Karşılaştırma"), { target: { value:"greaterThan" } });
  fireEvent.change(screen.getByLabelText("Filtre değeri"), { target: { value:"20" } });
  fireEvent.change(screen.getByLabelText("Sıralama alanı"), { target: { value:"code" } });
  fireEvent.change(screen.getByLabelText("Sıralama yönü"), { target: { value:"desc" } });
  fireEvent.click(screen.getByRole("button", { name:"Veri önizlemesi" }));
  await waitFor(() => expect(screen.getByText("INV-1")).toBeTruthy());
  expect(screen.queryByText("INV-2")).toBeNull();
  expect(run.mock.calls[1][0].filters).toEqual([{field:"orderCode",operator:"equals",value:"SO-QA"}]);
  fireEvent.click(screen.getByRole("button", { name:"Rapor sonuna bağla" }));
  expect(bind).toHaveBeenCalledWith({salesInvoices:["code","grandTotal"]}, {salesInvoices:{filter:{field:"grandTotal",operator:"greaterThan",value:20},sort:{field:"code",direction:"desc"}}});
  fireEvent.click(screen.getByRole("checkbox", { name:"Fatura genel toplamı" }));
  expect(screen.getByLabelText("Filtre alanı")).toHaveProperty("value", "");
  expect(screen.queryByRole("button", { name:"Rapor sonuna bağla" })).toBeNull();
});
