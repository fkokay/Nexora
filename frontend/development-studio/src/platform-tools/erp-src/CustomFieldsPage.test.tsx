// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CustomFieldsPage } from "./CustomFieldsPage";

const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock("./authApi", () => ({ authenticatedFetch: (...args: unknown[]) => api.call(...args) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const entity = [{ entity: "customers", label: "Müşteriler", activeCount: 1, inactiveCount: 0 }];
const fields = [
  { id: "one", code: "segment", label: "Segment", dataType: "Text", maxLength: 80, version: 1, isRequired: false, isActive: true, sortOrder: 0, defaultValue: null, helpText: null, options: null },
  { id: "two", code: "region", label: "Bölge", dataType: "Choice", maxLength: 0, version: 1, isRequired: true, isActive: true, sortOrder: 1, defaultValue: null, helpText: null, options: ["Kuzey"] },
];
let root: Root | null = null;
let host: HTMLDivElement | null = null;
async function renderPage() { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); await act(async () => { root!.render(<CustomFieldsPage token="token" role="TenantAdmin" />); }); await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); }); return host; }
const click = async (selector: string, text: string) => { const element = [...host!.querySelectorAll(selector)].find((item) => item.textContent?.trim() === text) as HTMLElement; await act(async () => { element.click(); await new Promise((resolve) => setTimeout(resolve, 0)); }); };
const change = async (element: HTMLInputElement, value: string) => { await act(async () => { const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!; setter.call(element, value); element.dispatchEvent(new Event("input", { bubbles: true })); element.dispatchEvent(new Event("change", { bubbles: true })); }); };
function json(data: unknown, status = 200) { return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } }); }
function setup(overrides: (url: string, init?: RequestInit) => Response | undefined = () => undefined) {
  api.call.mockImplementation(async (url: string, _token: string, init?: RequestInit) => {
    const special = overrides(url as string, init); if (special) return special;
    if (String(url).endsWith("/entities")) return json(entity);
    if (String(url).includes("/usage")) return json([{ name: "Cari kartı", code: "cari-karti", isDraft: true }]);
    if (String(url).includes("/definitions") && init?.method === "POST") return json(fields[0], 201);
    if (String(url).endsWith("/order")) return json(["two", "one"]);
    if (String(url).includes("/deactivate")) return json({ ...fields[0], isActive: false });
    return json(fields);
  });
}

describe("CustomFieldsPage", () => {
  beforeEach(() => api.call.mockReset());
  afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; vi.restoreAllMocks(); });

  it("loads and lists the record types and field definitions", async () => {
    setup(); await renderPage();
    expect(host!.textContent).toContain("Segment"); expect(host!.textContent).toContain("Müşteriler"); expect(host!.textContent).toContain("Metin");
    await click("button", "1 sayfa"); expect(host!.textContent).toContain("Taslak");
  });

  it("creates a field through the ERP endpoint", async () => {
    setup(); await renderPage();
    await click("button", "Alan ekle"); await change(host!.querySelector('input[maxlength="200"]')!, "Müşteri grubu"); await click("button", "Kaydet");
    expect(api.call).toHaveBeenCalledWith(expect.stringContaining("/customers/definitions"), "token", expect.objectContaining({ method: "POST" }));
  });

  it("posts the new order and handles inactive state", async () => {
    setup(); await renderPage();
    await click("button", "↓");
    expect(api.call).toHaveBeenCalledWith(expect.stringContaining("/customers/order"), "token", expect.objectContaining({ method: "PUT" }));
    await click("button", "Pasifleştir"); expect(api.call).toHaveBeenCalledWith(expect.stringContaining("/one/deactivate"), "token", expect.objectContaining({ method: "POST" }));
  });

  it("shows the explicit forbidden state for a 403 response", async () => {
    setup((url) => String(url).endsWith("/entities") ? json(null, 403) : undefined); await renderPage();
    expect(host!.textContent).toContain("Bu özel alanları görüntüleme izniniz yok.");
  });
});
