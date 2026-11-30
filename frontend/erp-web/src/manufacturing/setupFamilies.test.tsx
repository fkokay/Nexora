import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SetupFamiliesPage from "../ManufacturingSetupFamiliesPage";
import { CommandProvider } from "../commands/CommandProvider";

const calls: { url: string; method: string; body: any }[] = [];
let rows: any[] = [];
vi.mock("../commands/PageCommandsSlot", () => ({ PageCommandsSlot: ({ commands }: any) => <div>
  <button onClick={() => commands.new.run()}>Yeni</button><button onClick={() => commands.save.run()} disabled={!!commands.save.disabledReason}>Kaydet komut</button>
  <button onClick={() => commands.delete.run()} disabled={!!commands.delete.disabledReason}>Sil komut</button>
</div> }));
vi.mock("../confirmDialog", () => ({ confirmDialog: vi.fn(async () => true) }));
vi.mock("../authApi", () => ({ authenticatedFetch: vi.fn(async (url: string, _token: string, init?: RequestInit) => {
  const method = init?.method ?? "GET", body = init?.body ? JSON.parse(String(init.body)) : null; calls.push({ url, method, body });
  if (method === "GET") return new Response(JSON.stringify(rows), { status: 200 });
  if (method === "POST") { const family = { id: "id-new", code: body.code, name: body.name, isActive: true, rowVersion: "AQIDBAUGBwg=", recipeOperationCount: 0, ruleCount: 0 }; rows = [...rows, family]; return new Response(JSON.stringify(family), { status: 201 }); }
  if (method === "DELETE") { rows = rows.filter(x => !url.endsWith(x.id)); return new Response(null, { status: 204 }); }
  return new Response("{}", { status: 200 });
}) }));
afterEach(() => { cleanup(); calls.length = 0; rows = []; });
const renderPage = () => render(<CommandProvider><SetupFamiliesPage token="token" /></CommandProvider>);

describe("manufacturing setup family definition", () => {
  it("shows an in-list empty action and creates with the API body shape", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Kurulum ailesi ekle" }));
    fireEvent.change(await screen.findByLabelText("Kod"), { target: { value: "BOYA" } });
    fireEvent.change(screen.getByLabelText("Ad"), { target: { value: "Boya grubu" } });
    fireEvent.click(screen.getByRole("button", { name: "Kaydet", exact: true }));
    await waitFor(() => expect(calls.some(x => x.method === "POST")).toBe(true));
    expect(calls.find(x => x.method === "POST")?.body).toEqual({ code: "BOYA", name: "Boya grubu" });
  });
  it("disables delete for a family used by a recipe", async () => {
    rows = [{ id: "used", code: "BOYA", name: "Boya", isActive: true, rowVersion: "AQIDBAUGBwg=", recipeOperationCount: 1, ruleCount: 0 }];
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /BOYA/ }));
    expect((screen.getByRole("button", { name: "Sil komut" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
