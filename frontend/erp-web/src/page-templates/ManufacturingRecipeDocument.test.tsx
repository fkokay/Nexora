import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { api, loadAllPages } from "../erpApi";
import { ManufacturingRecipeDocument } from "./ManufacturingRecipeDocument";

vi.mock("../erpApi", () => ({ api: vi.fn(), loadAllPages: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const showModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const close = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value(this: HTMLDialogElement) { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value(this: HTMLDialogElement) { this.open = false; } });
});
afterAll(() => {
  if (showModal) Object.defineProperty(HTMLDialogElement.prototype, "showModal", showModal); else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  if (close) Object.defineProperty(HTMLDialogElement.prototype, "close", close); else Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
});

describe("ManufacturingRecipeDocument", () => {
  it("draws both editable line groups and sends both with save", async () => {
    vi.mocked(loadAllPages).mockResolvedValue([
      { id: "product-1", code: "MM-1", name: "Dolum Makinesi", isActive: true },
      { id: "component-1", code: "HM-1", name: "Hammadde", isActive: true },
      { id: "inactive-1", code: "HM-ESKİ", name: "Kullanım dışı", isActive: false },
    ]);
    vi.mocked(api).mockImplementation(async (url) => {
      if (url === "/api/manufacturing/work-centers/") return [
        { id: "center-1", code: "IM-1", name: "Montaj", isActive: true },
        { id: "center-2", code: "IM-2", name: "Yedek montaj", isActive: true },
      ] as never;
      return { id: "new-recipe", code: "R-1", name: "Test", productStockItemId: "p", outputQuantity: 1,
        isActive: true, rowVersion: "", lines: [], operations: [] } as never;
    });
    render(<ManufacturingRecipeDocument id={null} token="tok" />);
    const header = screen.getByRole("banner");
    expect(within(header).getByRole("heading", { name: "Yeni üretim reçetesi", level: 1 })).toBeTruthy();
    expect(within(header).getByText("Aktif")).toBeTruthy();
    expect(within(header).getByRole("button", { name: "Kaydet" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pasife al" })).toBeNull();
    expect(screen.getByRole("region", { name: "Bileşenler" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Rota" })).toBeTruthy();
    expect(document.querySelectorAll(".advanced-grid-document-editor")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: "Satır ekle" })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: "Satır ekle" })[1]);
    await screen.findAllByRole("option", { name: "IM-1 · Montaj" });
    const route = screen.getByRole("region", { name: "Rota" });
    expect(within(route).getAllByRole("button", { name: /^Alternatif iş merkezleri 1/ })).toHaveLength(1);
    const alt = within(route).getByRole("button", { name: /^Alternatif iş merkezleri 1:/ });
    expect(alt.getAttribute("aria-haspopup")).toBe("dialog");
    const product = screen.getByRole("button", { name: "Mamul stok kartı" });
    fireEvent.click(product);
    const productDialog = screen.getByRole("dialog", { name: "Mamul stok kartı" });
    expect(within(productDialog).queryByRole("option", { name: /Kullanım dışı/ })).toBeNull();
    fireEvent.click(within(productDialog).getByRole("option", { name: /MM-1/ }));
    await waitFor(() => expect(document.activeElement).toBe(product));
    const component = screen.getByRole("button", { name: "Stok kartı 1" });
    fireEvent.click(component);
    const componentDialog = screen.getByRole("dialog", { name: "Stok kartı 1" });
    fireEvent.change(within(componentDialog).getByRole("searchbox"), { target: { value: "HM-1" } });
    expect(within(componentDialog).getAllByRole("option")).toHaveLength(1);
    fireEvent.click(within(componentDialog).getByRole("option", { name: /HM-1/ }));
    fireEvent.change(screen.getByLabelText("Miktar 1"), { target: { value: "2.1250" } });
    fireEvent.change(screen.getByLabelText("Fire % 1"), { target: { value: "0.2500" } });
    fireEvent.change(screen.getByLabelText("Standart maliyet 1"), { target: { value: "31.9876" } });
    fireEvent.change(screen.getByLabelText("Tercih edilen iş merkezi 1"), { target: { value: "center-1" } });
    fireEvent.click(alt);
    const alternateDialog = screen.getByRole("dialog", { name: "Alternatif iş merkezleri 1" });
    expect(within(alternateDialog).queryByRole("option", { name: /IM-1/ })).toBeNull();
    fireEvent.click(within(alternateDialog).getByRole("option", { name: /IM-2/ }));
    fireEvent.click(within(alternateDialog).getByRole("button", { name: "Seçimi uygula" }));
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(vi.mocked(api).mock.calls.some(([url]) => url === "/api/manufacturing/boms")).toBe(true));
    const request = vi.mocked(api).mock.calls.find(([url]) => url === "/api/manufacturing/boms")?.[2] as RequestInit;
    const body = JSON.parse(String(request.body));
    expect(body.lines).toHaveLength(1);
    expect(body.operations).toHaveLength(1);
    expect(body.productStockItemId).toBe("product-1");
    expect(body.lines[0]).toEqual({ componentStockItemId: "component-1", quantity: 2.125, scrapPercent: .25, standardUnitCostBase: 31.9876 });
    expect(body.operations[0].workCenterId).toBe("center-1");
    expect(body.operations[0].eligibleWorkCenterIds).toEqual(["center-1", "center-2"]);
  });

  it("explains that the preferred work center is required and alternatives are optional", async () => {
    vi.mocked(loadAllPages).mockResolvedValue([]);
    vi.mocked(api).mockResolvedValue([] as never);
    render(<ManufacturingRecipeDocument id={null} token="tok" />);
    fireEvent.click(screen.getAllByRole("button", { name: "Satır ekle" })[1]);
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    expect(await within(screen.getByRole("status")).findByText(/Her operasyon için tercih edilen iş merkezini seçin/)).toBeTruthy();
    expect(vi.mocked(api).mock.calls.some(([url]) => url === "/api/manufacturing/boms")).toBe(false);
  });

  it("keeps a saved inactive stock caption and the original identifiers on a normal edited save", async () => {
    vi.mocked(loadAllPages).mockResolvedValue([
      { id: "product", code: "MM-4", name: "Dolum makinesi", isActive: true },
      { id: "inactive", code: "HM-4", name: "Önceki parça", isActive: false },
    ]);
    const recipe = { id: "recipe", code: "RC-004", name: "Dolum", productStockItemId: "product", productName: "Dolum makinesi", outputQuantity: 1,
      isActive: true, rowVersion: "base64-version", lines: [{ componentStockItemId: "inactive", componentName: "Önceki parça", quantity: 1.0625, scrapPercent: 0, standardUnitCostBase: 4.125 }], operations: [] };
    vi.mocked(api).mockImplementation(async path => path === "/api/manufacturing/boms/recipe/document" ? { recipe, activity: [] } as never
      : path === "/api/manufacturing/work-centers/" ? [] as never : recipe as never);
    render(<ManufacturingRecipeDocument id="recipe" token="tok" />);
    const picker = await screen.findByRole("button", { name: "Stok kartı 1" });
    expect(picker.textContent).toMatch(/Önceki parça.*pasif/);
    fireEvent.click(picker);
    const dialog = screen.getByRole("dialog", { name: "Stok kartı 1" });
    expect(within(dialog).queryByRole("option", { name: /Önceki parça/ })).toBeNull();
    fireEvent.keyDown(within(dialog).getByRole("searchbox"), { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(picker));
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(vi.mocked(api).mock.calls.some(([path, , init]) => path === "/api/manufacturing/boms/recipe" && init?.method === "PUT")).toBe(true));
    const save = vi.mocked(api).mock.calls.find(([path]) => path === "/api/manufacturing/boms/recipe")?.[2] as RequestInit;
    expect(JSON.parse(String(save.body))).toMatchObject({ productStockItemId: "product", rowVersion: "base64-version",
      lines: [{ componentStockItemId: "inactive", quantity: 1.0625, standardUnitCostBase: 4.125 }] });
  });
  it("keeps the optional route selection beneath the required fields and preserves the exact status action", async () => {
    vi.mocked(loadAllPages).mockResolvedValue([]);
    const preferred = { id: "center-a", code: "IM-A", name: "İlk merkez", isActive: true };
    const alternative = { id: "center-b", code: "IM-B", name: "Alternatif merkez", isActive: true };
    const workLine = Object.freeze({ sequence: 1, workCenterId: preferred.id, setupMinutes: 12, runMinutesPerOutputUnit: 8,
      minimumWaitDaysAfterPrevious: 0, setupFamilyCode: "MON", plannedEnergyKwhPerOutput: 1.5,
      plannedEnergyCostPerKwhBase: 2.25, eligibleWorkCenterIds: Object.freeze([preferred.id, alternative.id]) });
    const recipe = Object.freeze({ id: "existing", code: "REC-280-A", name: "Örnek reçete", productStockItemId: "product", productName: "Örnek mamul", outputQuantity: 1,
      isActive: true, rowVersion: "unchanged", lines: [], operations: Object.freeze([workLine]) });
    vi.mocked(api).mockImplementation(async path => {
      if (path === "/api/manufacturing/work-centers/") return [preferred, alternative] as never;
      if (path === "/api/manufacturing/boms/existing/document") return { recipe, activity: [{ step: "Oluşturuldu", message: null, createdAt: "2026-12-18" }] } as never;
      if (path === "/api/manufacturing/boms/existing/deactivate") return undefined as never;
      throw new Error(`unexpected request: ${path}`);
    });
    render(<ManufacturingRecipeDocument id="existing" token="tok" />);
    const banner = screen.getByRole("banner");
    await within(banner).findByRole("heading", { name: "Üretim Reçetesi", level: 1 });
    expect(within(banner).getByText("REC-280-A")).toBeTruthy();
    expect(within(banner).getAllByRole("button").map(button => button.textContent)).toEqual(["Pasife al", "Kaydet"]);
    const routeTable = screen.getByRole("table", { name: "Rota satırları" });
    const center = within(routeTable).getByRole("combobox", { name: "Tercih edilen iş merkezi 1" });
    const alternatives = within(routeTable).getByRole("button", { name: /^Alternatif iş merkezleri 1:/ });
    expect((center as HTMLSelectElement).required).toBe(true);
    expect(center.closest("tr")?.nextElementSibling).toBe(alternatives.closest("tr"));
    expect(alternatives.getAttribute("aria-haspopup")).toBe("dialog");
    expect(screen.getByText("Oluşturuldu")).toBeTruthy();
    expect(vi.mocked(api).mock.calls.filter(([, , init]) => !!init?.method)).toHaveLength(0);
    fireEvent.click(within(banner).getByRole("button", { name: "Pasife al" }));
    await within(banner).findByRole("button", { name: "Etkinleştir" });
    expect(vi.mocked(api).mock.calls.filter(([, , init]) => !!init?.method)).toEqual([
      ["/api/manufacturing/boms/existing/deactivate", "tok", { method: "POST" }],
    ]);
    expect(recipe.isActive).toBe(true);
    expect(workLine.eligibleWorkCenterIds).toEqual([preferred.id, alternative.id]);
  });

});
