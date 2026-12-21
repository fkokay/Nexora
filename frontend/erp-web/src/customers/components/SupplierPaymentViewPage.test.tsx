import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../../erpApi";
import { CLOSE_PAGE_EVENT, setPageParams } from "../../pageNavigation";
import SupplierPaymentViewPage from "./SupplierPaymentViewPage";

vi.mock("../../erpApi", () => ({ api: vi.fn() }));
const page = "supplier-payment-view";
const fixture = { id: "p-1", code: "QA-PAY-01", supplierName: "Atlas Endüstri", paymentDate: "2026-12-17",
  amount: 2500, currencyCode: "TRY", paymentMethod: "Bank transfer", financialAccountName: "Ana banka", status: "Posted" };

beforeEach(() => {
  vi.mocked(api).mockReset();
  setPageParams(page, { id: "p-1" });
});
afterEach(cleanup);

it("presents the read-only payment summary and both detail sections from one read", async () => {
  vi.mocked(api).mockResolvedValue(fixture);
  render(<SupplierPaymentViewPage token="test" />);

  await screen.findByRole("heading", { name: "Serbest Ödeme" });
  const summary = await screen.findByRole("group", { name: "Ödeme özeti" });
  expect(within(summary).getByText("Atlas Endüstri")).toBeTruthy();
  expect(within(summary).getByText("2.500,00 TRY")).toBeTruthy();
  expect(within(summary).getByText("Kaydedildi")).toBeTruthy();

  const document = screen.getByRole("region", { name: "Belge bilgileri" });
  expect(within(document).getByText("QA-PAY-01")).toBeTruthy();
  expect(within(document).getByText("17.12.2026").getAttribute("datetime")).toBe("2026-12-17");
  const payment = screen.getByRole("region", { name: "Ödeme bilgileri" });
  expect(within(payment).getByText("Havale / EFT")).toBeTruthy();
  expect(within(payment).getByText("Ana banka")).toBeTruthy();
  expect(within(payment).getByText("—")).toBeTruthy();
  expect(screen.getAllByRole("button").map(button => button.textContent)).toEqual(["Kapat"]);
  expect(api).toHaveBeenCalledExactlyOnceWith("/api/purchasing/payments/p-1", "test", expect.objectContaining({ signal: expect.any(AbortSignal) }));
});

it("retains cancellation state, cash label, a nonempty reference and the normal tab-close action", async () => {
  vi.mocked(api).mockResolvedValue({ ...fixture, paymentMethod: "Cash", status: "Voided", reference: "QA-REF" });
  const onClose = vi.fn();
  window.addEventListener(CLOSE_PAGE_EVENT, onClose);
  try {
    render(<SupplierPaymentViewPage token="test" />);
    expect((await screen.findByText("İptal edildi")).dataset.state).toBe("voided");
    expect(screen.getByText("Nakit")).toBeTruthy();
    expect(screen.getByText("QA-REF")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Kapat" }));
    expect(onClose).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: { page } }));
    expect(api).toHaveBeenCalledTimes(1);
  } finally {
    window.removeEventListener(CLOSE_PAGE_EVENT, onClose);
  }
});

it("handles denied detail without exposing payment data", async () => {
  vi.mocked(api).mockRejectedValue({ status: 403 });
  render(<SupplierPaymentViewPage token="test" />);
  expect((await screen.findByRole("alert")).textContent).toMatch(/yetkiniz yok/);
  expect(screen.queryByText("QA-PAY-01")).toBeNull();
});

it("does not keep the previous record visible across a token change", async () => {
  vi.mocked(api).mockResolvedValueOnce(fixture).mockRejectedValueOnce({ status: 403 });
  const { rerender } = render(<SupplierPaymentViewPage token="before" />);
  await screen.findByText("Atlas Endüstri");
  rerender(<SupplierPaymentViewPage token="after" />);
  expect(screen.queryByText("Atlas Endüstri")).toBeNull();
  await screen.findByRole("alert");
});
