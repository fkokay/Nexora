import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../../erpApi";
import { setPageParams } from "../../pageNavigation";
import SupplierPaymentViewPage from "./SupplierPaymentViewPage";

vi.mock("../../erpApi", () => ({ api: vi.fn() }));
beforeEach(() => {
  vi.mocked(api).mockReset();
  setPageParams("supplier-payment-view", { id: "p-1" });
});
afterEach(cleanup);

it("renders the payment document from a single read request and does not expose write actions", async () => {
  vi.mocked(api).mockResolvedValue({ id: "p-1", code: "QA-PAY-01", supplierName: "Atlas Endüstri", paymentDate: "2026-12-17",
    amount: 2500, currencyCode: "TRY", paymentMethod: "Bank transfer", financialAccountName: "Ana banka", status: "Posted" });
  render(<SupplierPaymentViewPage token="test" />);
  await screen.findByRole("heading", { name: "Serbest Ödeme · QA-PAY-01" });
  expect(screen.getByText("2.500,00 TRY")).toBeTruthy();
  expect(screen.getByText("Havale / EFT")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Kaydet|İptal et/ })).toBeNull();
  expect(api).toHaveBeenCalledExactlyOnceWith("/api/purchasing/payments/p-1", "test", expect.objectContaining({ signal: expect.any(AbortSignal) }));
});

it("handles denied detail without exposing payment data", async () => {
  vi.mocked(api).mockRejectedValue({ status: 403 });
  render(<SupplierPaymentViewPage token="test" />);
  expect((await screen.findByRole("alert")).textContent).toMatch(/yetkiniz yok/);
  expect(screen.queryByText("QA-PAY-01")).toBeNull();
});
