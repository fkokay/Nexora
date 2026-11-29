// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import CustomMenusPage from "./CustomMenusPage";

const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock("./authApi", () => ({ authenticatedFetch: (...args: unknown[]) => api.call(...args) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const items = [
  { page: "inventory-stock", defaultLabel: "Stok Kartları", group: "Stok", label: null, hidden: false, defaultPosition: 0 },
  { page: "inventory-cost", defaultLabel: "Stok Değerleme", group: "Stok", label: null, hidden: false, defaultPosition: 1 },
];
let root: Root | null = null;
let host: HTMLDivElement | null = null;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
async function renderPage(role = "TenantAdmin") {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root!.render(<CustomMenusPage token="t" role={role} />); }); await flush();
}
const puts = () => api.call.mock.calls.filter((c) => c[0] === "/api/custom-menus/standard/" && (c[2] as RequestInit | undefined)?.method === "PUT");
function setup(standardStatus = 200) {
  api.call.mockImplementation(async (url: string, _t: string, init?: RequestInit) => {
    if (url === "/api/custom-menus/standard/" && init?.method === "PUT") return json({ revision: 2 });
    if (url === "/api/custom-menus/standard/") return standardStatus === 200 ? json({ revision: 1, items }) : json({}, standardStatus);
    if (url === "/api/custom-menus/targets") return json([{ page: "custom-page:rapor", label: "Aylık rapor" }]);
    return json([]);
  });
}

describe("CustomMenusPage", () => {
  beforeEach(() => api.call.mockReset());
  afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; });

  it("shows a single H1 and the tree with the live preview", async () => {
    setup(); await renderPage();
    expect(host!.querySelectorAll("h1")).toHaveLength(1);
    expect(host!.querySelector("h1")!.textContent).toBe("Menüler");
    expect(host!.textContent).not.toContain("TENANT UYARLAMA");
    expect(host!.querySelector('[aria-label="Alt menü"]')!.textContent).toContain("Stok Kartları");
  });

  it("hiding a page saves immediately with the hidden flag and drops it from the preview", async () => {
    setup(); await renderPage();
    const eye = host!.querySelector('button[aria-label="Stok Kartları sayfasını gizle"]') as HTMLButtonElement;
    await act(async () => { eye.click(); }); await flush();
    expect(puts()).toHaveLength(1);
    const body = JSON.parse((puts()[0][2] as RequestInit).body as string);
    expect(body.expectedRevision).toBe(1);
    expect(body.items[0]).toEqual({ page: "inventory-stock", label: null, hidden: true });
    expect(host!.querySelector('[aria-label="Alt menü"]')!.textContent).not.toContain("Stok Kartları");
    expect(host!.textContent).toContain("Gizli");
  });

  it("reorders with the keyboard-friendly arrow buttons", async () => {
    setup(); await renderPage();
    await act(async () => { (host!.querySelector('button[aria-label="Stok Kartları aşağı taşı"]') as HTMLButtonElement).click(); }); await flush();
    const body = JSON.parse((puts()[0][2] as RequestInit).body as string);
    expect(body.items.map((x: { page: string }) => x.page)).toEqual(["inventory-cost", "inventory-stock"]);
  });

  it("renders the permission state on 403 and no write actions", async () => {
    setup(403); await renderPage();
    expect(host!.textContent).toContain("Menü düzenleme izniniz yok");
    expect(host!.textContent).not.toContain("Standarda sıfırla");
  });

  it("renders an error state with retry", async () => {
    setup(500); await renderPage();
    expect(host!.textContent).toContain("Menüler yüklenemedi");
    expect([...host!.querySelectorAll("button")].some((b) => b.textContent === "Yeniden dene")).toBe(true);
  });

  it("read-only users get no hide or reset controls enabled", async () => {
    setup(); await renderPage("TenantUser");
    expect((host!.querySelector('button[aria-label="Stok Kartları sayfasını gizle"]') as HTMLButtonElement).disabled).toBe(true);
    expect(host!.textContent).not.toContain("Özel sayfa ekle");
  });
});
