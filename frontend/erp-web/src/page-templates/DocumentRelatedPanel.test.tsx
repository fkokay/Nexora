import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../erpApi";
import { bindingOf, normalizeDocument, type RawDocument } from "./documentApi";
import { DocumentRelatedPanel } from "./DocumentRelatedPanel";

vi.mock("../erpApi", () => ({ api: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
const record = (code: string, entityName: string, entity: object, givenId = "doc-1") => normalizeDocument(bindingOf(code)!, {
  [entityName]: { id: givenId, code: "NXR-001", currencyCode: "TRY", lines: [], ...entity },
  activity: [], activityStartedLate: false, allowedTransitions: [], amounts: { currencyCode: "TRY", subtotal: 0, discountTotal: 0, taxTotal: 0, grandTotal: 0, vat: [] },
} as RawDocument);

describe("record related documents", () => {
  it("keeps source request, derived order and prior quote revisions as real links with compact TL", async () => {
    vi.mocked(api).mockResolvedValue([{ id: "revision-1", code: "TF-044", revisionNumber: 1, status: "Accepted", quoteDate: "2026-12-17", grandTotal: 4200, currencyCode: "TRY" }]);
    const open = vi.fn();
    render(<DocumentRelatedPanel documentCode="satis.teklif" token="sandbox" onOpenDocument={open} document={record("satis.teklif", "quote", {
      salesRequestId: "request-1", salesRequestCode: "TP-011", salesOrderId: "order-1", salesOrderCode: "SP-022",
    })} />);
    const grid = await screen.findByRole("table", { name: "İlgili belgeler" });
    expect(grid.classList.contains("advanced-grid-table")).toBe(true);
    fireEvent.click(within(grid).getByRole("button", { name: "TP-011" }));
    fireEvent.click(within(grid).getByRole("button", { name: "SP-022" }));
    fireEvent.click(await within(grid).findByRole("button", { name: "TF-044" }));
    expect(open.mock.calls).toEqual([["sales-customer-requests", "request-1"], ["sales-order-document", "order-1"], ["sales-quote-document", "revision-1"]]);
    expect(within(grid).getByText("4.200,00₺")).toBeTruthy();
    expect(api).toHaveBeenCalledExactlyOnceWith("/api/sales/quotes/doc-1/revisions", "sandbox");
  });

  it("shows only true related order shipments, with a deduplicated invoice link", async () => {
    const one = { id: "delivery-1", code: "IR-101", orderId: "doc-1", deliveryDate: "2026-12-17", status: "Posted", invoiceId: "invoice-1", invoiceCode: "FT-003" };
    vi.mocked(api).mockResolvedValue({ items: [one, { ...one, id: "delivery-2", code: "IR-102" }, { ...one, id: "delivery-3", code: "IR-103", orderId: "other-order" }], totalCount: 3 });
    const open = vi.fn();
    render(<DocumentRelatedPanel documentCode="satis.siparis" token="sandbox" onOpenDocument={open}
      document={record("satis.siparis", "order", { quoteCode: "Bağımsız" })} />);
    const grid = await screen.findByRole("table", { name: "İlgili belgeler" });
    expect(within(grid).getAllByRole("button", { name: "FT-003" })).toHaveLength(1);
    fireEvent.click(within(grid).getByRole("button", { name: "IR-101" }));
    expect(open).toHaveBeenCalledWith("sales-delivery-document", "delivery-1");
    expect(within(grid).queryByText("IR-103")).toBeNull();
    expect(within(grid).queryByText("Bağımsız")).toBeNull();
  });

  it("distinguishes a delivery with no related records from a read failure", async () => {
    vi.mocked(api).mockResolvedValueOnce({ orderCode: null, invoiceCode: null }).mockRejectedValueOnce(new Error());
    const first = render(<DocumentRelatedPanel documentCode="satis.irsaliye" token="sandbox" document={record("satis.irsaliye", "delivery", {})} />);
    expect(await screen.findByText("Bu kayda bağlı belge yok.")).toBeTruthy();
    first.unmount();
    render(<DocumentRelatedPanel documentCode="satis.irsaliye" token="sandbox" document={record("satis.irsaliye", "delivery", {})} />);
    expect((await screen.findByRole("alert")).textContent).toContain("yüklenemedi");
    expect(screen.queryByText("Bu kayda bağlı belge yok.")).toBeNull();
  });
});
