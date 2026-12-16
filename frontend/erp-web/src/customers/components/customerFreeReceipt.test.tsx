import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CustomerFreeReceiptPage, { FREE_PAYMENT_PAGE, FREE_RECEIPT_PAGE } from "./CustomerFreeReceiptPage";
import { CommandProvider } from "../../commands/CommandProvider";
import { OPEN_PAGE_EVENT, setPageParams, type WorkspaceOpenRequest } from "../../pageNavigation";

const api = vi.hoisted(() => vi.fn());
vi.mock("../../erpApi", () => ({ api }));
const token = "a." + btoa(JSON.stringify({ sub: "user" })) + ".b";
const customer = { id: "customer-a", code: "120.41", name: "Çınar Endüstri", currencyCode: "TRY", isActive: true, type: "Customer" };
const cash = { id: "cash", code: "K-01", name: "Merkez Kasa", isActive: true, currencyCode: "TRY", type: "Cash" };
const bank = { id: "bank", code: "B-01", name: "Merkez Banka", isActive: true, currencyCode: "TRY", type: "Bank" };
const inactive = { ...cash, id: "inactive", name: "Eski Kasa", isActive: false };
const fx = { ...cash, id: "fx", name: "EUR Kasa", currencyCode: "EUR" };
const success = { id: "receipt", code: "THS-001", customerId: customer.id };
const endpoint = "/api/customer-collections/standalone";
const writes = () => api.mock.calls.filter((call) => call[2]?.method === "POST");
const mount = () => render(<CommandProvider><CustomerFreeReceiptPage token={token} tenantId="tenant" locale="tr" onDirty={() => undefined}/></CommandProvider>);
const populate = async () => {
  await screen.findByText(/Çınar Endüstri/);
  fireEvent.change(screen.getByLabelText(/Tutar/), { target: { value: "235,40" } });
  fireEvent.change(screen.getByLabelText(/Kasa/), { target: { value: cash.id } });
  fireEvent.change(screen.getByLabelText(/Referans/), { target: { value: "Örnek tahsilat" } });
};
const submit = (button = "Kaydet") => fireEvent.click(screen.getByRole("button", { name: button }));

beforeEach(() => {
  api.mockReset();
  sessionStorage.clear();
  setPageParams(FREE_RECEIPT_PAGE, { customerId: customer.id });
  api.mockImplementation(async (path: string) => {
    if (path === "/api/customers/" + customer.id) return customer;
    if (path === "/api/finance/accounts/") return [cash, bank, inactive, fx];
    if (path === endpoint) return success;
    throw new Error("Unknown request: " + path);
  });
});
afterEach(cleanup);

describe("Serbest Tahsilat", () => {
  it("filters matching active accounts and posts one invoice-free receipt for the selected customer", async () => {
    mount(); await populate();
    const options = within(screen.getByLabelText(/Kasa/));
    expect(options.getByRole("option", { name: /Merkez Kasa/ })).toBeTruthy();
    expect(options.queryByRole("option", { name: /Eski Kasa|EUR Kasa|Merkez Banka/ })).toBeNull();
    fireEvent.change(screen.getByLabelText(/Ödeme yöntemi/), { target: { value: "Bank transfer" } });
    expect((screen.getByLabelText(/Banka hesabı/) as HTMLSelectElement).value).toBe("");
    fireEvent.change(screen.getByLabelText(/Banka hesabı/), { target: { value: bank.id } });
    submit(); fireEvent.submit(screen.getByRole("form", { name: "Serbest Tahsilat" }));
    await screen.findByText(/THS-001 numaralı tahsilat/);
    expect(writes()).toHaveLength(1);
    expect(writes()[0][0]).toBe(endpoint);
    expect(JSON.parse(writes()[0][2].body)).toEqual({ requestId: expect.any(String), customerId: customer.id,
      collectionDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), amount: 235.40, currencyCode: "TRY",
      paymentMethod: "Bank transfer", financialAccountId: bank.id, counterpartySide: "Customer", reference: "Örnek tahsilat" });
  });

  it("allows a supplier-only account as a supplier-side incoming refund", async () => {
    const supplier = { ...customer, type: "Supplier" };
    const underlying = api.getMockImplementation()!;
    api.mockImplementation(async (...args) => args[0] === "/api/customers/" + customer.id ? supplier : underlying(...args));
    mount(); await populate(); submit();
    await screen.findByText(/THS-001 numaralı tahsilat/);
    expect(writes()).toHaveLength(1);
    expect(JSON.parse(writes()[0][2].body)).toMatchObject({ customerId: supplier.id, counterpartySide: "Supplier" });
  });

  it("reuses the same payload and requestId after an unknown result and remount", async () => {
    const mock = api.getMockImplementation()!;
    let calls = 0;
    api.mockImplementation(async (...args) => args[0] === endpoint && calls++ === 0
      ? Promise.reject(new TypeError("network interrupted")) : mock(...args));
    const page = mount(); await populate(); submit();
    await screen.findByText(/Sonuç doğrulanamadı/);
    page.unmount();
    mount();
    await screen.findByRole("button", { name: "Aynı isteği doğrula" });
    expect((screen.getByLabelText(/Tutar/) as HTMLInputElement).value).toBe("235,40");
    submit("Aynı isteği doğrula");
    await screen.findByText(/THS-001 numaralı tahsilat/);
    expect(writes()).toHaveLength(2);
    expect(writes()[0][2].body).toBe(writes()[1][2].body);
  });

  it("reports an already voided replay instead of calling it an active receipt", async () => {
    const underlying = api.getMockImplementation()!;
    api.mockImplementation(async (...args) => args[0] === endpoint ? { ...success, status: "Voided" } : underlying(...args));
    mount(); await populate(); submit();
    await screen.findByText(/THS-001 numaralı tahsilat daha önce iptal edilmiş/);
    expect(screen.queryByText(/tahsilat kaydedildi/)).toBeNull();
  });

  it("rejects amounts with more than two decimals without writing", async () => {
    mount(); await populate();
    fireEvent.change(screen.getByLabelText(/Tutar/), { target: { value: "100,001" } });
    submit();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("pozitif tutar"));
    expect(writes()).toEqual([]);
  });
});


describe("Serbest Ödeme", () => {
  const paymentEndpoint = "/api/purchasing/payments/standalone";
  const supplier = { ...customer, id: "supplier-a", code: "320.41", name: "Kıyı / Teknik", type: "Both" };
  const result = { id: "payment", code: "ODM-001", supplierId: supplier.id, status: "Posted" };
  const setupPayment = (party = supplier, submitResult: () => unknown = () => result) => {
    setPageParams(FREE_PAYMENT_PAGE, { supplierId: party.id });
    api.mockImplementation(async (path: string) => {
      if (path === "/api/customers/" + party.id) return party;
      if (path === "/api/finance/accounts/") return [cash, bank, inactive, fx];
      if (path === paymentEndpoint) return submitResult();
      throw new Error("Unexpected request: " + path);
    });
  };
  const mountPayment = () => render(<CommandProvider><CustomerFreeReceiptPage outgoing token={token} tenantId="tenant" locale="tr" onDirty={() => undefined}/></CommandProvider>);
  const fillPayment = async () => {
    await screen.findByText("320.41 · Kıyı / Teknik");
    expect((screen.getByRole("button", { name: "Kaydet" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Tutar/), { target: { value: "70,25" } });
    const options = within(screen.getByLabelText(/Kasa/));
    expect(options.queryByRole("option", { name: /Eski Kasa|EUR Kasa|Merkez Banka/ })).toBeNull();
    fireEvent.change(screen.getByLabelText(/Kasa/), { target: { value: cash.id } });
    expect((screen.getByRole("button", { name: "Kaydet" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Cari işlem türü/), { target: { value: "Supplier" } });
  };

  it("posts a standalone supplier payment without an invoice and blocks simultaneous submission", async () => {
    setupPayment(); mountPayment(); await fillPayment(); submit();
    fireEvent.submit(screen.getByRole("form", { name: "Serbest Ödeme" }));
    await screen.findByText(/ODM-001 numaralı ödeme kaydedildi/);
    expect(writes()).toHaveLength(1);
    expect(writes()[0][0]).toBe(paymentEndpoint);
    expect(JSON.parse(writes()[0][2].body)).toEqual({
      requestId: expect.any(String), supplierId: supplier.id, paymentDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      amount: 70.25, currencyCode: "TRY", paymentMethod: "Cash", financialAccountId: cash.id, counterpartySide: "Supplier",
    });
  });

  it("allows a customer-only account as a customer-side outgoing refund", async () => {
    setupPayment(customer, () => ({ ...result, supplierId: customer.id }));
    mountPayment(); await populate(); submit();
    await screen.findByText(/ODM-001 numaralı ödeme kaydedildi/);
    expect(writes()).toHaveLength(1);
    expect(JSON.parse(writes()[0][2].body)).toMatchObject({ supplierId: customer.id, counterpartySide: "Customer" });
  });
  it("keeps inactive accounts blocked", async () => {
    setupPayment({ ...customer, isActive: false }); mountPayment();
    await screen.findByText(/Bu cari ödeme için uygun değil/);
    expect((screen.getByRole("button", { name: "Kaydet" }) as HTMLButtonElement).disabled).toBe(true);
    expect(writes()).toEqual([]);
  });

  it("replays the same pending payment, never routing it to collections", async () => {
    let failed = false;
    setupPayment(supplier, () => {
      if (!failed) { failed = true; throw new Error("connection interrupted"); }
      return result;
    });
    const first = mountPayment(); await fillPayment(); submit();
    await screen.findByText(/Sonuç doğrulanamadı/);
    first.unmount(); mountPayment(); submit("Aynı isteği doğrula");
    await screen.findByText(/ODM-001 numaralı ödeme kaydedildi/);
    expect(writes().map(write => write[0])).toEqual([paymentEndpoint, paymentEndpoint]);
    expect(writes()[0][2].body).toBe(writes()[1][2].body);
  });
});
describe("Cari toplamları ve hareket bağlantısı", () => {
  const totalsPath = "/api/customers/" + customer.id + "/balance?includeLedgerTotals=true";

  it("reads the selected customer's totals again only after successful submission; movements preserves the draft", async () => {
    const underlying = api.getMockImplementation()!;
    let requests = 0;
    api.mockImplementation(async (...args) => args[0] === totalsPath
      ? { customerId: customer.id, currencyCode: "TRY", debitTotal: 900, creditTotal: requests++ === 0 ? 50 : 285.4, balance: requests === 1 ? 850 : 614.6 }
      : underlying(...args));
    mount(); await populate();
    const area = screen.getByRole("region", { name: "Cari borç, alacak ve bakiye" });
    await within(area).findByText("850,00 TRY");
    const listener = vi.fn();
    window.addEventListener(OPEN_PAGE_EVENT, listener);
    try {
      fireEvent.click(screen.getByRole("button", { name: "Hareketler" }));
      const event = listener.mock.calls[0][0] as CustomEvent<WorkspaceOpenRequest>;
      expect(event.detail).toMatchObject({ page: "customer-ledger", params: { customerId: customer.id }, replace: false, from: FREE_RECEIPT_PAGE });
      expect((screen.getByLabelText(/Tutar/) as HTMLInputElement).value).toBe("235,40");
      expect(requests).toBe(1);
      expect(writes()).toHaveLength(0);
      submit();
      await within(area).findByText("614,60 TRY");
      expect(requests).toBe(2);
      expect(writes()).toHaveLength(1);
    } finally { window.removeEventListener(OPEN_PAGE_EVENT, listener); }
  });

  it.each([
    { currencyCode: "TRY", balance: 145, balanceSide: "Debit" },
    { customerId: customer.id, currencyCode: "EUR", debitTotal: 200, creditTotal: 55, balance: 145 },
    { customerId: "another", currencyCode: "TRY", debitTotal: 200, creditTotal: 55, balance: 145 },
  ])("never displays missing legacy data or totals from another party or currency", async (response) => {
    const underlying = api.getMockImplementation()!;
    api.mockImplementation(async (...args) => args[0] === totalsPath ? response : underlying(...args));
    mount();
    const area = await screen.findByRole("region", { name: "Cari borç, alacak ve bakiye" });
    await within(area).findByText("Cari toplamları alınamadı.");
    expect(within(area).getAllByText("—")).toHaveLength(3);
    expect(within(area).queryByText(/145,00|0,00/)).toBeNull();
    expect(writes()).toHaveLength(0);
  });
});