import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import catalog from "./inventoryUnitsOperations.fixture.json";
import { createHarness, T } from "./purchasingStandardHarness";

vi.mock("../erpApi", () => ({ api: vi.fn() }));

const id = "aaaaaaaa-4444-0000-0000-000000000001";
const unit = { id, code: "EA", name: "Adet", eInvoiceCode: "C62", decimalPlaces: 0, isActive: true, usageCount: 12 };
const endpoint = "/api/stock/units";
const h = createHarness("inventory-units", catalog);
const field = (name: string, role = "textbox") => screen.getByRole(role, { name });
const add = async () => { fireEvent.click(await screen.findByRole("button", { name: "Yeni" }, T)); await screen.findByRole("textbox", { name: "Birim adı" }, T); };
const save = () => fireEvent.click(screen.getByRole("button", { name: "Satırı kaydet" }));
const edit = async () => {
  const row = await h.row("Adet");
  fireEvent.click(within(row).getByRole("button", { name: "Satır işlemleri" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Düzenle" }));
};

describe("stock definition opt-in inline editing", { timeout: 60000 }, () => {
  beforeEach(() => h.before());
  afterEach(() => h.after());

  it("keeps the draft out of row counts and sends exactly one explicit insert", async () => {
    let rows = [unit];
    h.setup((path, method, _url, body) => {
      if (path !== endpoint) return undefined;
      if (method === "GET") return rows;
      if (method === "POST") {
        const result = { ...unit, ...(body as Partial<typeof unit>), id: "aaaaaaaa-4444-0000-0000-000000000002", usageCount: 0 };
        rows = [...rows, result];
        return result;
      }
    });
    await h.cell("Adet");
    await add();
    const row = field("Birim adı").closest("tr")!;
    expect(row.classList.contains("nx-inline-row")).toBe(true);
    expect(screen.getByText(/Toplam 1/)).toBeTruthy();
    h.type(field("Kod") as HTMLInputElement, "pkt");
    h.type(field("Birim adı") as HTMLInputElement, "Paket");
    h.type(field("Ondalık basamak", "spinbutton") as HTMLInputElement, "7");
    save();
    expect(screen.getByRole("alert").textContent).toMatch(/0–6/);
    expect(h.writes()).toHaveLength(0);
    h.type(field("Ondalık basamak", "spinbutton") as HTMLInputElement, "2");
    fireEvent.click(within(row).getByRole("button", { name: "Satırı kaydet" }));
    await h.cell("Paket");
    expect(h.writes()).toHaveLength(1);
    expect(h.writes()[0].method).toBe("POST");
    expect(h.bodyOf(h.writes()[0])).toMatchObject({ code: "PKT", name: "Paket", decimalPlaces: 2 });
    expect(screen.queryByRole("textbox", { name: "Birim adı" })).toBeNull();
  });

  it("cancels without a write, then edits only the chosen title and preserves status and used code", async () => {
    let row = unit;
    h.setup((path, method, _url, body) => {
      if (path === endpoint && method === "GET") return [row];
      if (path === endpoint + "/" + unit.id && method === "PUT") { row = { ...row, ...(body as Partial<typeof unit>) }; return row; }
    });
    await h.select("Adet");
    expect(screen.queryByRole("group", { name: "Satırda düzenleme" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Aç" })).toBeNull();
    await edit();
    expect((field("Kod") as HTMLInputElement).readOnly).toBe(true);
    h.type(field("Birim adı") as HTMLInputElement, "Saklanmayan taslak");
    fireEvent.keyDown(field("Birim adı"), { key: "Escape" });
    expect(h.writes()).toHaveLength(0);
    await h.cell("Adet");
    await edit();
    h.type(field("Birim adı") as HTMLInputElement, "Güncel Adet");
    save();
    await h.cell("Güncel Adet");
    expect(h.writes()).toHaveLength(1);
    expect(h.writes()[0].url).toBe(endpoint + "/" + unit.id);
    expect(h.bodyOf(h.writes()[0])).toEqual({ code: "EA", name: "Güncel Adet", eInvoiceCode: "C62", decimalPlaces: 0, isActive: true });
  });

  it("opens the edit row via keyboard and double click without opening the popup", async () => {
    h.setup((path, method) => path === endpoint && method === "GET" ? [unit] : undefined);
    fireEvent.keyDown(await h.row("Adet"), { key: "Enter" });
    expect(field("Birim adı")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(field("Birim adı"), { key: "Escape" });
    fireEvent.doubleClick(await h.row("Adet"));
    expect(field("Birim adı")).toBeTruthy();
    expect(h.writes()).toHaveLength(0);
  });

  it("keeps a rejected draft visible without inventing a successful write", async () => {
    h.setup((path, method) => {
      if (path === endpoint && method === "GET") return [unit];
      if (path === endpoint && method === "POST") throw new Error("Bu birim kodu firmada zaten kullanılıyor.");
    });
    await h.cell("Adet");
    await add();
    h.type(field("Kod") as HTMLInputElement, "ea");
    h.type(field("Birim adı") as HTMLInputElement, "Elenen kayıt");
    save();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/zaten kullanılıyor/), T);
    expect((field("Birim adı") as HTMLInputElement).value).toBe("Elenen kayıt");
    expect(screen.queryByText("Satır eklendi.")).toBeNull();
  });

  it("re-reads an edited record and refuses to overwrite another change", async () => {
    let current = unit;
    h.setup((path, method) => path === endpoint && method === "GET" ? [current] : undefined);
    await h.select("Adet");
    await edit();
    h.type(field("Birim adı") as HTMLInputElement, "Benim taslağım");
    current = { ...unit, name: "Başka oturumun kaydı" };
    save();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/Kayıt değişti/), T);
    expect(h.writes()).toHaveLength(0);
    expect((field("Birim adı") as HTMLInputElement).value).toBe("Benim taslağım");
  });

  it.each(["non-admin", "published override"])("does not opt into inline editing for %s", async (source) => {
    h.setup((path, method) => path === endpoint && method === "GET" ? [unit] : undefined, source === "non-admin"
      ? { role: "TenantMember" } : { publishedOverride: h.standard.definition });
    await h.cell("Adet");
    expect(screen.queryByRole("group", { name: "Satırda düzenleme" })).toBeNull();
  });
});
