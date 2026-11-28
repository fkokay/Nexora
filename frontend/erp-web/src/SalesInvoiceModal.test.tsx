import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
