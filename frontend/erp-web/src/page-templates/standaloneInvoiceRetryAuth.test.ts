import { afterEach, expect, it, vi } from "vitest";
import { authenticatedFetch } from "../authApi";
import { invoiceRetryScope } from "./standaloneInvoiceRetry";

const token = (tenant: string) => "test." + btoa(JSON.stringify({ sub: "same-user", tenant_id: tenant })).replace(/=+$/, "") + ".test";
const initial = token("first");
const switched = token("other");
const sameScope = (jwt: string | undefined) => invoiceRetryScope(jwt) === invoiceRetryScope(initial);
const init = { method: "POST", body: JSON.stringify({ requestId: "invoice-only" }) };

afterEach(() => { localStorage.removeItem("aierp.accessToken"); vi.unstubAllGlobals(); });

it("does not send an invoice with a newer token for a different company", async () => {
  localStorage.setItem("aierp.accessToken", switched);
  const network = vi.fn();
  vi.stubGlobal("fetch", network);
  await expect(authenticatedFetch("/api/sales/invoices", initial, init, sameScope)).rejects.toThrow("Firma veya oturum değişti");
  expect(network).not.toHaveBeenCalled();
});

it("does not replay an invoice after a 401 with a different company token", async () => {
  localStorage.setItem("aierp.accessToken", initial);
  const network = vi.fn(async () => {
    localStorage.setItem("aierp.accessToken", switched);
    return new Response(null, { status: 401 });
  });
  vi.stubGlobal("fetch", network);
  await expect(authenticatedFetch("/api/sales/invoices", initial, init, sameScope)).rejects.toThrow("Firma veya oturum değişti");
  expect(network).toHaveBeenCalledTimes(1);
});
