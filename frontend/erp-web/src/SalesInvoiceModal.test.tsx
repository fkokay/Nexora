import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./erpApi";
import { pageParamsOf, setPageParams } from "./pageNavigation";
import { CommandProvider } from "./commands/CommandProvider";
import { SalesInvoiceModal } from "./SalesInvoiceModal";

vi.mock("./erpApi", () => ({ api: vi.fn(), localDateString: () => "2026-11-28" }));

const invoiceId = "11111111-1111-1111-1111-111111111111";
const orderId = "22222222-2222-2222-2222-222222222222";
const invoice = {
  id: invoiceId, code: "SI-1", orderId, orderCode: "SO-1", deliveryId: null, deliveryCode: null,
  customerId: "33333333-3333-3333-3333-333333333333", customerName: "Örnek Cari", invoiceDate: "2026-11-28",
  currencyCode: "TRY", status: "Posted", grandTotal: 0, lineCount: 0, createdAt: "2026-11-28",
  subtotal: 0, discountTotal: 0, taxTotal: 0, ledgerEntryId: null, lines: [], paidAmount: 0, returnedAmount: 0,
  outstandingAmount: 0, collections: [], returns: [], customFields: [], eDocumentScenario: null,
  eDocumentTypeCode: null, eDocumentRecipientAlias: null,
};

afterEach(() => { cleanup(); setPageParams("sales-order-document", {}); vi.clearAllMocks(); });

describe("legacy sales invoice card links", () => {
  it("opens its related order using the order document id", async () => {
    vi.mocked(api).mockImplementation(async (url: string) => {
      if (url === `/api/sales/invoices/${invoiceId}`) return invoice as never;
      if (url.startsWith("/api/screen-views/")) return { fields: [] } as never;
      return [] as never;
    });
    const onNavigate = vi.fn();
    render(<CommandProvider><SalesInvoiceModal invoiceId={invoiceId} token="token" role="Admin" warehouses={[]} onClose={() => {}} onSaved={async () => {}} onNavigate={onNavigate} /></CommandProvider>);
    await screen.findAllByText("SO-1");
    const orderLink = screen.getAllByText("SO-1").map((element) => element.closest("button")).find(Boolean);
    expect(orderLink).toBeTruthy();
    fireEvent.click(orderLink!);
    expect(pageParamsOf("sales-order-document")).toEqual({ id: orderId });
    expect(onNavigate).toHaveBeenCalledWith("sales-order-document");
  });
});

describe("sales invoice settlement dialogs", () => {
  it("keeps both forms closed until an explicit click and restores focus when cancelled", async () => {
    vi.mocked(api).mockImplementation(async (url: string) => {
      if (url === `/api/sales/invoices/${invoiceId}`) return {
        ...invoice, outstandingAmount: 120, grandTotal: 120,
        lines: [{ id: "l1", stockItemId: "s1", stockCode: "STK-1", stockName: "Dolum nozulu", quantity: 1, unitCode: "EA" }],
      } as never;
      if (url.startsWith("/api/screen-views/")) return { fields: [] } as never;
      if (url.endsWith("/units")) return { conversions: [] } as never;
      return [] as never;
    });
    render(<CommandProvider><SalesInvoiceModal invoiceId={invoiceId} token="token" role="Admin" warehouses={[]} onClose={() => {}} onSaved={async () => {}} initialTab="transactions" /></CommandProvider>);
    const take = await screen.findByRole("button", { name: "Tahsilat ekle" });
    const give = screen.getByRole("button", { name: "İade oluştur" });
    expect(screen.queryByRole("dialog", { name: /^(Tahsilat ekle|İade oluştur)$/ })).toBeNull();
    fireEvent.click(take);
    const collection = screen.getByRole("dialog", { name: "Tahsilat ekle" });
    expect(within(collection).getByLabelText("Tahsilat tarihi")).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "İade oluştur" })).toBeNull();
    fireEvent.click(within(collection).getByRole("button", { name: "Vazgeç" }));
    expect(document.activeElement).toBe(take);
    fireEvent.click(give);
    const returned = screen.getByRole("dialog", { name: "İade oluştur" });
    expect(within(returned).getByLabelText("İade tarihi")).toBeTruthy();
    const returnTable = within(returned).getByRole("table", { name: "Satış iadesi satırları" });
    expect(returnTable.classList.contains("advanced-grid-table")).toBe(true);
    const quantity = within(returnTable).getByRole<HTMLInputElement>("spinbutton", { name: "STK-1 iade miktarı" });
    fireEvent.change(quantity, { target: { value: "0.5" } });
    expect(quantity.value).toBe("0.5");
    expect(screen.queryByRole("dialog", { name: "Tahsilat ekle" })).toBeNull();
    fireEvent.keyDown(within(returned).getByLabelText("İade tarihi"), { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: /^(Tahsilat ekle|İade oluştur)$/ })).toBeNull();
    expect(document.activeElement).toBe(give);
    expect(vi.mocked(api).mock.calls.some(([, ,init]) => init?.method === "POST")).toBe(false);
  });

  it.each([["Posted", true], ["Voided", false]])("honors an explicit initial collection action only for an eligible %s invoice", async (status, eligible) => {
    vi.mocked(api).mockImplementation(async (url: string) => {
      if (url === `/api/sales/invoices/${invoiceId}`) return { ...invoice, status, outstandingAmount: 120, grandTotal: 120 } as never;
      if (url.startsWith("/api/screen-views/")) return { fields: [] } as never;
      return [] as never;
    });
    render(<CommandProvider><SalesInvoiceModal invoiceId={invoiceId} token="token" role="Admin" warehouses={[]} onClose={() => {}} onSaved={async () => {}} initialAction="collection" /></CommandProvider>);
    await screen.findAllByText(invoice.code);
    if (eligible) {
      const dialog = await screen.findByRole("dialog", { name: "Tahsilat ekle" });
      fireEvent.click(within(dialog).getByRole("button", { name: "Vazgeç" }));
    }
    expect(screen.queryByRole("dialog", { name: "Tahsilat ekle" })).toBeNull();
    expect(vi.mocked(api).mock.calls.some(([, ,init]) => init?.method === "POST")).toBe(false);
  });
});