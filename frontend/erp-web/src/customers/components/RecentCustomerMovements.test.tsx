import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecentCustomerMovements } from "./RecentCustomerMovements";
import { api } from "../../erpApi";
import { OPEN_PAGE_EVENT } from "../../pageNavigation";

vi.mock("../../erpApi", () => ({ api: vi.fn() }));
const mocked = vi.mocked(api);
const customerId = "a0000000-0000-0000-0000-000000000001";
const rows = Array.from({ length: 6 }, (_, i) => ({
  id: "row-" + i, entryDate: "2026-12-" + (16 - i), direction: i % 2 ? "Credit" : "Debit",
  amount: 2500 + i, currencyCode: i === 2 ? "EUR" : "TRY", description: "Belge " + i, isReversal: i === 2,
  sourceType: null, sourceCode: null, sourceOpenId: null,
}));
function renderPanel() {
  const open = vi.fn();
  render(<RecentCustomerMovements customerId={customerId} token="fixture" onOpen={open} />);
  return open;
}
afterEach(() => { cleanup(); mocked.mockReset(); });

describe("Cari kartın son hareketleri", () => {
  it("sunucu sırasındaki ilk beş kaydı kendi dövizleriyle gösterir", async () => {
    mocked.mockResolvedValueOnce({ items: rows });
    const open = renderPanel();
    await screen.findByText("Belge 0");
    expect(mocked).toHaveBeenCalledWith("/api/customers/" + customerId + "/ledger?page=1&pageSize=5&includeSources=true", "fixture", expect.anything());
    const tableRows = within(screen.getByRole("table")).getAllByRole("row");
    expect(tableRows).toHaveLength(6);
    expect(tableRows.slice(1).map((r) => r.textContent)).toEqual(rows.slice(0, 5).map((row, i) =>
      expect.stringContaining(row.description + (i === 2 ? " Ters kayıt" : " "))));
    expect(screen.queryByText("Belge 5")).toBeNull();
    expect(screen.getByText(/2\.502,00 EUR/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hareketler" }));
    expect(open).toHaveBeenCalledOnce();
  });
  it("belge numarasını yalnız açılabilir kayıt için bağlantı yapar ve tam belge kimliğini açar", async () => {
    const invoiceId = "b0000000-0000-0000-0000-000000000002";
    mocked.mockResolvedValueOnce({ items: [
      { ...rows[0], sourceCode: "FAT-2026-42", sourceType: "SalesInvoice", sourceOpenId: invoiceId },
      { ...rows[1], sourceCode: "FAT-2026-43", sourceType: "SalesInvoice", sourceOpenId: null },
      { ...rows[2], sourceCode: "BELGE-3", sourceType: "Unknown", sourceOpenId: invoiceId },
      rows[3],
    ] });
    const navigate = vi.fn();
    window.addEventListener(OPEN_PAGE_EVENT, navigate);
    try {
      renderPanel();
      await screen.findByRole("columnheader", { name: "Belge No" });
      const open = screen.getByRole("button", { name: "FAT-2026-42 belge detayını aç" });
      expect(screen.getByText("FAT-2026-43").tagName).toBe("TD");
      expect(screen.getByText("BELGE-3").tagName).toBe("TD");
      expect(screen.getByRole("cell", { name: "—" })).toBeTruthy();
      expect(mocked).toHaveBeenCalledTimes(1);
      fireEvent.click(open);
      expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ detail: {
        page: "sales-invoices", params: { invoiceId }, replace: false, legacy: true,
      } }));
    } finally {
      window.removeEventListener(OPEN_PAGE_EVENT, navigate);
    }
  });
  it("eski API'de yalnız gösterilen günleri tekilleştirir ve belgeyi hareketin tam kimliğiyle eşler", async () => {
    const oldRow = (index: number) => {
      const { sourceType: _type, sourceCode: _code, sourceOpenId: _open, ...row } = rows[index];
      return { ...row, entryDate: rows[0].entryDate };
    };
    const invoiceId = "b0000000-0000-0000-0000-000000000002";
    const payment = { ...oldRow(0), description: "Açıklamadaki yanlış numara" };
    const invoice = oldRow(1);
    const modernDenied = { ...rows[2], entryDate: rows[0].entryDate, sourceType: "SalesInvoice", sourceCode: "KISITLI-03" };
    mocked.mockResolvedValueOnce({ items: [payment, invoice, modernDenied] }).mockResolvedValueOnce({ items: [
      { ...oldRow(4), description: payment.description, sourceCode: "FARKLI-HAREKET" },
      { ...invoice, sourceType: "SalesInvoice", sourceCode: "APM-2026-0187", sourceOpenId: invoiceId },
      { ...payment, sourceType: "SupplierPayment", sourceCode: "PAY-2026-000001", sourceOpenId: invoiceId },
      { ...modernDenied, sourceCode: "KISITLI-ÜZERİNE-YAZILMAMALI", sourceOpenId: invoiceId },
    ] });
    renderPanel();
    const invoiceLink = await screen.findByRole("button", { name: "APM-2026-0187 belge detayını aç" });
    const paymentLink = screen.getByRole("button", { name: "PAY-2026-000001 belge detayını aç" });
    expect(invoiceLink.closest("tr")?.textContent).toContain(invoice.description);
    expect(paymentLink.closest("tr")?.textContent).toContain(payment.description);
    expect(screen.getByText("KISITLI-03").tagName).toBe("TD");
    expect(screen.queryByText("FARKLI-HAREKET")).toBeNull();
    expect(screen.queryByText("KISITLI-ÜZERİNE-YAZILMAMALI")).toBeNull();
    expect(mocked).toHaveBeenCalledTimes(2);
    expect(mocked).toHaveBeenNthCalledWith(2,
      "/api/customers/" + customerId + "/statement?from=2026-12-16&to=2026-12-16", "fixture", expect.anything());
  });
  it("eski hesap ekstresi reddedilse de hareketi ve tutarı korur", async () => {
    const { sourceType: _type, sourceCode: _code, sourceOpenId: _open, ...old } = rows[0];
    mocked.mockResolvedValueOnce({ items: [old] }).mockRejectedValueOnce(Object.assign(new Error("403"), { status: 403 }));
    renderPanel();
    expect(await screen.findByText(old.description)).toBeTruthy();
    expect(screen.getByRole("cell", { name: "—" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("boş hesap ile yetkisiz hesabı ayırır", async () => {
    mocked.mockResolvedValueOnce({ items: [] });
    renderPanel();
    await screen.findByText("Bu hesaba ait kayıtlı hareket yok.");
    cleanup();
    mocked.mockRejectedValueOnce(Object.assign(new Error("403"), { status: 403 }));
    renderPanel();
    await screen.findByText("Hareketleri görüntüleme yetkiniz yok.");
    expect(screen.queryByRole("button", { name: "Hareketler" })).toBeNull();
  });
  it("geçici hatada yeniden okumaya izin verir", async () => {
    mocked.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce({ items: rows });
    renderPanel();
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Tekrar dene" }));
    await screen.findByText("Belge 0");
    expect(mocked).toHaveBeenCalledTimes(2);
  });
});
