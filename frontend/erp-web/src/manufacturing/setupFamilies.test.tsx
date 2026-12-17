import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SetupFamiliesPage from "../ManufacturingSetupFamiliesPage";
import { CommandProvider } from "../commands/CommandProvider";

const calls: { url: string; method: string; body: any }[] = [];
let rows: any[] = [];
vi.mock("../authApi", () => ({ authenticatedFetch: vi.fn(async (url: string, _token: string, init?: RequestInit) => {
  const method = init?.method ?? "GET", body = init?.body ? JSON.parse(String(init.body)) : null; calls.push({ url, method, body });
  if (method === "GET") return new Response(JSON.stringify(rows), { status: 200 });
  if (method === "POST") { const family = { id: "id-new", code: body.code, name: body.name, isActive: true, rowVersion: "AQIDBAUGBwg=", recipeOperationCount: 0, ruleCount: 0 }; rows = [...rows, family]; return new Response(JSON.stringify(family), { status: 201 }); }
  if (method === "DELETE") { rows = rows.filter(x => !url.endsWith(x.id)); return new Response(null, { status: 204 }); }
  return new Response("{}", { status: 200 });
}) }));
beforeEach(() => {
  // jsdom does not implement native dialog methods; keep the real popup and its ARIA association.
  if (!HTMLDialogElement.prototype.showModal) HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  if (!HTMLDialogElement.prototype.close) HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
afterEach(() => { cleanup(); calls.length = 0; rows = []; });
const renderPage = () => render(<CommandProvider><SetupFamiliesPage token="token" /></CommandProvider>);

describe("manufacturing setup family definition", () => {
  it("uses the sole grid-toolbar action on an empty list and creates with the API body shape", async () => {
    renderPage();
    const toolbar = within(await screen.findByRole("toolbar", { name: "Kurulum aileleri işlemleri" }));
    expect(await screen.findByText("Henüz kurulum ailesi yok.")).toBeTruthy();
    const create = toolbar.getByRole<HTMLButtonElement>("button", { name: "Yeni" });
    await waitFor(() => expect(create.disabled).toBe(false));
    expect(screen.getAllByRole("button", { name: "Yeni" })).toHaveLength(1);
    fireEvent.click(create);
    const dialog = await screen.findByRole("dialog", { name: "Yeni kurulum ailesi" });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Kod" }), { target: { value: "BOYA" } });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Ad" }), { target: { value: "Boya grubu" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(calls.some(x => x.method === "POST")).toBe(true));
    expect(calls.find(x => x.method === "POST")).toEqual({
      url: "/api/manufacturing/setup-families", method: "POST", body: { code: "BOYA", name: "Boya grubu" },
    });
    expect(await screen.findByRole("button", { name: "BOYA düzenle" })).toBeTruthy();
  });
  it("disables delete for a family used by a recipe", async () => {
    rows = [{ id: "used", code: "BOYA", name: "Boya", isActive: true, rowVersion: "AQIDBAUGBwg=", recipeOperationCount: 1, ruleCount: 0 }];
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "BOYA düzenle" }));
    const dialog = await screen.findByRole("dialog", { name: "Kurulum ailesini düzenle" });
    const remove = within(dialog).getByRole("button", { name: "Sil" }) as HTMLButtonElement;
    expect(remove.disabled).toBe(true);
    fireEvent.click(remove);
    expect(calls.some(x => x.method === "DELETE")).toBe(false);
  });
});
