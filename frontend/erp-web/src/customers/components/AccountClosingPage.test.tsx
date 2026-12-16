import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CommandProvider } from "../../commands/CommandProvider";
import { setPageParams } from "../../pageNavigation";
import AccountClosingPage, { ACCOUNT_CLOSING_PAGE } from "./AccountClosingPage";

const api = vi.hoisted(() => vi.fn());
vi.mock("../../erpApi", () => ({ api }));
const endpoint = "/api/account-closures";
const party = { id: "atlas", code: "320.01.042", name: "Atlas Makine Sanayi A.Ş.", currencyCode: "TRY" };
const refund = { id: "cash", kind: "SupplierRefund", code: "THS-2026-0042", date: "2026-01-16", amount: 18000, availableAmount: 18000, currencyCode: "TRY" };
const documents = [
  { id: "r1", kind: "SupplierReturn", code: "AI-2026-0014", date: "2026-01-12", amount: 12000, openAmount: 12000, currencyCode: "TRY" },
  { id: "r2", kind: "SupplierReturn", code: "AI-2026-0017", date: "2026-01-14", amount: 5000, openAmount: 5000, currencyCode: "TRY" },
  { id: "s1", kind: "SalesInvoice", code: "UNRELATED", date: "2026-01-14", amount: 5000, openAmount: 5000, currencyCode: "TRY" },
];
const anotherParty = { id: "etkin", code: "320.01.043", name: "Etkin Makine", currencyCode: "TRY" };
const token = "a." + btoa(JSON.stringify({ sub: "user" })) + ".b";
const mount = () => render(<CommandProvider>
  <AccountClosingPage token={token} tenantId="test" locale="tr" onDirty={() => undefined} />
</CommandProvider>);
const writes = () => api.mock.calls.filter((call) => call[2]?.method === "POST");
const submit = () => screen.getByRole("button", { name: "Eşleştirmeyi Kaydet" }) as HTMLButtonElement;
let failFirst = false; let conflictFirst = false; let sharedRefundCap: number | undefined;

beforeEach(() => {
  api.mockReset(); sessionStorage.clear(); failFirst = false; conflictFirst = false; sharedRefundCap = undefined;
  let voidedDate: string | null = null;
  const entry = () => ({ id: "match", sourceKind: refund.kind, sourceCode: refund.code, closingDate: refund.date, voidedDate, amount: 12000,
    lines: [{ documentId: "r1", documentCode: "AI-2026-0014", amount: 12000 }] });
  setPageParams(ACCOUNT_CLOSING_PAGE, { customerId: party.id });
  api.mockImplementation(async (path: string, _token: string, options?: RequestInit) => {
    if (path === "/api/customers/" + party.id) return party;
    if (path === "/api/customers/" + anotherParty.id) return anotherParty;
    if (path === "/api/customers/currency-options") return [{ code: "TRY", label: "TRY" }];
    if (path.startsWith("/api/customers?")) return { items: [party, anotherParty] };
    if (path.startsWith(endpoint + "/options?")) return { sources: [refund], documents: sharedRefundCap === undefined ? documents : documents.map(row => row.kind === "SupplierReturn" ? { ...row, invoiceId: "invoice-1", invoiceRefundAvailable: sharedRefundCap } : row) };
    if (path.startsWith(endpoint + "/history?")) return { items: [entry()] };
    if (path === endpoint + "/match/void" && options?.method === "POST") { voidedDate = "2026-01-17"; return entry(); }
    if (path === endpoint && options?.method === "POST") {
      const request = JSON.parse(String(options.body));
      if (conflictFirst) { conflictFirst = false; throw Object.assign(new Error("Allocation changed."), { status: 409 }); }
      if (failFirst) { failFirst = false; throw new TypeError("Unavailable"); }
      return { id: "match", requestId: request.requestId };
    }
    throw new Error("Unexpected route " + path);
  });
});
afterEach(() => { cleanup(); setPageParams(ACCOUNT_CLOSING_PAGE, {}); });

it("matches only relevant documents, permits partial amounts, and sends one allocation with no bank movement", async () => {
  mount();
  await screen.findByRole("heading", { name: "Açık alış iadeleri" });
  expect(screen.queryByText("UNRELATED")).toBeNull();
  expect(submit().disabled).toBe(true);
  fireEvent.click(screen.getByLabelText("AI-2026-0014 belgesini seç"));
  fireEvent.click(screen.getByLabelText("AI-2026-0017 belgesini seç"));
  fireEvent.change(screen.getByLabelText("AI-2026-0017 kapatılacak tutar"), { target: { value: "6.000,00" } });
  expect(submit().disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("AI-2026-0017 kapatılacak tutar"), { target: { value: "3.000,00" } });
  expect(within(screen.getByRole("table", { name: "Açık alış iadeleri" })).getByText("2.000,00 ₺")).toBeTruthy();
  expect(submit().disabled).toBe(false);
  fireEvent.click(submit());
  fireEvent.submit(screen.getByRole("form", { name: "Hesap Kapatma" }));
  await screen.findByText("Eşleştirme kaydedildi.");
  expect(writes()).toHaveLength(1);
  expect(writes()[0][0]).toBe(endpoint);
  expect(JSON.parse(writes()[0][2].body)).toEqual({
    requestId: expect.any(String), customerId: party.id, currencyCode: "TRY", closingDate: expect.any(String),
    sourceId: refund.id, sourceKind: refund.kind,
    lines: [{ documentKind: "SupplierReturn", documentId: "r1", amount: 12000 },
      { documentKind: "SupplierReturn", documentId: "r2", amount: 3000 }],
  });
});

it("keeps the exact attempted allocation and idempotency id after an unknown response and remount", async () => {
  failFirst = true;
  const first = mount();
  await screen.findByText("AI-2026-0014");
  fireEvent.click(screen.getByLabelText("AI-2026-0014 belgesini seç"));
  fireEvent.click(submit());
  await screen.findByText(/Sonuç doğrulanamadı/);
  expect(sessionStorage.length).toBe(0);
  first.unmount();
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Aynı Eşleştirmeyi Yeniden Dene" }));
  await waitFor(() => expect(writes()).toHaveLength(2));
  expect(writes()[0][2].body).toBe(writes()[1][2].body);
  await screen.findByText("Eşleştirme kaydedildi.");
});



it("refreshes stale amounts and requires reselecting the documents after a definite conflict", async () => {
  conflictFirst = true;
  mount();
  const document = await screen.findByRole("checkbox", { name: /AI-2026-0014/ }) as HTMLInputElement;
  fireEvent.click(document);
  fireEvent.click(submit());
  await screen.findByText("Allocation changed.");
  await waitFor(() => expect(document.checked).toBe(false));
  expect(submit().disabled).toBe(true);
  expect(writes()).toHaveLength(1);
  expect(sessionStorage.length).toBe(0);
});


it("changes the account selected from the picker even when it was opened from a preselected account", async () => {
  mount();
  await screen.findByText("Atlas Makine Sanayi A.Ş.");
  fireEvent.click(document.getElementById("nx-closing-party")!);
  fireEvent.click(await screen.findByRole("option", { name: /Etkin Makine/ }));
  await waitFor(() => expect(api.mock.calls.some(([path]) => path === "/api/customers/etkin")).toBe(true));
  expect(document.getElementById("nx-closing-party")?.textContent).toContain("Etkin Makine");
});

it("opens history scoped to the account and reverses only the explicitly confirmed matching", async () => {
  mount();
  await screen.findByText("AI-2026-0014");
  const before = api.mock.calls.filter(([path]) => path.startsWith(endpoint + "/options?")).length;
  fireEvent.click(screen.getByRole("button", { name: "Geçmiş" }));
  const modal = await screen.findByRole("dialog", { name: "Eşleştirme Geçmişi" });
  const action = await within(modal).findByRole("button", { name: /THS-2026-0042.*Geri Al/ });
  expect(within(modal).getByText("AI-2026-0014")).toBeTruthy();
  expect(api.mock.calls.some(([path]) => path === endpoint + "/history?customerId=atlas&currencyCode=TRY")).toBe(true);
  fireEvent.click(action);
  expect(writes()).toHaveLength(0);
  fireEvent.click(within(modal).getByRole("button", { name: "Vazgeç" }));
  expect(writes()).toHaveLength(0);
  fireEvent.click(action);
  const confirm = within(modal).getByRole("button", { name: "Geri Almayı Onayla" });
  fireEvent.click(confirm); fireEvent.click(confirm);
  await within(modal).findByText("Eşleştirme geri alındı. Para hareketi değişmedi.");
  await within(modal).findByText("Geri alındı");
  expect(writes().map(([path]) => path)).toEqual([endpoint + "/match/void"]);
  await waitFor(() => expect(api.mock.calls.filter(([path]) => path.startsWith(endpoint + "/options?")).length).toBeGreaterThan(before));
});

it("prefills and validates the shared cap of two returns linked to the same invoice", async () => {
  sharedRefundCap = 15000;
  mount();
  await screen.findByText("AI-2026-0014");
  const first = screen.getByLabelText(/AI-2026-0014 kapat/) as HTMLInputElement;
  const second = screen.getByLabelText(/AI-2026-0017 kapat/) as HTMLInputElement;
  fireEvent.click(screen.getByRole("checkbox", { name: "Görünen belgeleri seç" }));
  expect(first.value).toBe("12.000,00");
  expect(second.value).toBe("3.000,00");
  expect(submit().disabled).toBe(false);
  fireEvent.change(second, { target: { value: "5.000,00" } });
  expect(submit().disabled).toBe(true);
  expect(screen.getByText(/Aynı faturaya bağlı iadelerin toplamı/)).toBeTruthy();
  expect(second.getAttribute("aria-invalid")).toBe("true");
  fireEvent.click(screen.getByRole("checkbox", { name: "Görünen belgeleri seç" }));
  fireEvent.click(screen.getByRole("checkbox", { name: /AI-2026-0014 belgesini/ }));
  fireEvent.click(screen.getByRole("checkbox", { name: /AI-2026-0017 belgesini/ }));
  expect(second.value).toBe("3.000,00");
  fireEvent.click(submit());
  await waitFor(() => expect(writes()).toHaveLength(1));
  expect(JSON.parse(writes()[0][2].body).lines.map((line: { amount: number }) => line.amount)).toEqual([12000, 3000]);
});