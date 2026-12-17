import { parseDisplayDate } from "./custom-page/dateInputModel";

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InventoryReportsPage } from "./InventoryReportsPage";
import { CommandProvider } from "./commands/CommandProvider";
import { read, utils, type WorkBook } from "xlsx";

type ExportAction = { run: () => Promise<void> | void; disabledReason?: string };
const { apiMock, registered, exported } = vi.hoisted(() => ({
  apiMock: vi.fn(), registered: {} as { current?: ExportAction },
  exported: [] as Array<{ name: string; bytes: ArrayBuffer }>,
}));
vi.mock("./erpApi", async (importOriginal) => ({ ...(await importOriginal<typeof import("./erpApi")>()), api: apiMock }));
vi.mock("./commands/PageCommandsSlot", () => ({ PageCommandsSlot: ({ commands }: { commands: { export?: ExportAction } }) => {
  registered.current = commands.export;
  return null;
} }));
vi.mock("xlsx", async (importOriginal) => {
  const xlsx = await importOriginal<typeof import("xlsx")>();
  return { ...xlsx, writeFileXLSX: (book: WorkBook, name: string) => {
    exported.push({ name, bytes: xlsx.write(book, { bookType: "xlsx", type: "array" }) as ArrayBuffer });
  } };
});
afterEach(() => { cleanup(); apiMock.mockReset(); localStorage.clear(); registered.current = undefined; exported.length = 0; });

const opts = [
  [{ id: "wh1", code: "MRK", name: "Merkez" }, { id: "wh0", code: "Old", name: "Kapalı", isActive: false }],
  [{ id: "cat1", name: "Hammadde" }, { id: "cat0", name: "Arşiv", isActive: false }],
];
const balances = [
  { stockItemId: "i1", stockCode: "ST-1", stockName: "Parça", warehouseName: "Merkez", quantity: 4, unitCode: "EA", unitCost: 3, value: 12 },
  { stockItemId: "i2", stockCode: "ST-2", stockName: "Çelik", warehouseName: "Merkez", quantity: 8, unitCode: "KG", unitCost: 10, value: 80 },
];
const movement = { stockItemId: "i1", stockCode: "ST-1", stockName: "Parça", opening: 4, inQuantity: 5, outQuantity: 2, closing: 7, value: 21 };
const latestReport = () => apiMock.mock.calls.filter(([path]) => String(path).includes("/reports/")).at(-1);
function installApi(response: (path: string) => unknown) {
  apiMock.mockImplementation(async (path: string) => {
    if (path === "/api/warehouses/") return opts[0];
    if (path === "/api/stock/categories/") return opts[1];
    return response(path);
  });
}
async function choose(name: string, option: string) {
  fireEvent.click(screen.getByRole("combobox", { name }));
  const popup = await screen.findByRole("listbox", { name });
  fireEvent.click(within(popup).getByRole("option", { name: option }));
}

describe("Inventory report workspaces", () => {
  it("shows both stock lines of a transfer and searches by stock code without duplicating receipts", async () => {
    const common = { id: "transfer-1", code: "TRF-2026-001", transferDate: "2026-12-18", sourceWarehouseName: "Merkez", targetWarehouseName: "Sevkiyat" };
    const lines = [
      { ...common, lineId: "out-1", stockCode: "HM-061", stockName: "Paslanmaz Nozul", quantity: 12, unitCode: "EA", enteredQuantity: 1, enteredUnitCode: "KOLI" },
      { ...common, lineId: "out-2", stockCode: "HM-072", stockName: "Montaj Rondelası", quantity: 2.125, unitCode: "KG" },
    ];
    installApi(path => {
      const q = new URL(path, "https://fixture.invalid").searchParams.get("q");
      const rows = lines.filter(line => !q || line.stockCode.includes(q));
      return { rows, total: rows.length };
    });
    render(<InventoryReportsPage token="token" kind="transfer" />, { wrapper: CommandProvider });
    const nozzle = await screen.findByText("Paslanmaz Nozul");
    expect(within(nozzle.closest("tr")!).getByText("EA")).toBeTruthy();
    expect(within(nozzle.closest("tr")!).getByText("KOLI")).toBeTruthy();
    expect(screen.getAllByText("TRF-2026-001")).toHaveLength(2);
    expect(screen.getByText("2,125")).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox", { name: "Stok veya transfer ara" }), { target: { value: "HM-072" } });
    await waitFor(() => expect(screen.queryByText("Paslanmaz Nozul")).toBeNull());
    expect(await screen.findByText("Montaj Rondelası")).toBeTruthy();
    expect(latestReport()?.[0]).toMatch(/q=HM-072$/);
  });

  it.each([
    ["balance", "Depo Bazlı Stok Bakiyesi", 7],
    ["movement", "Stok Hareket Özeti", 6],
  ] as const)("docks the %s filter rail, keeps a single heading search and uses the shared footer", async (kind, title, columns) => {
    installApi(() => ({ rows: kind === "balance" ? balances : [movement], total: 1, totalValue: 92 }));
    const { container } = render(<InventoryReportsPage token="token" kind={kind} />, { wrapper: CommandProvider });
    await screen.findByText("ST-1");
    expect(screen.getByRole("heading", { name: title, level: 1 })).toBeTruthy();
    const rail = screen.getByRole("complementary", { name: "Filtre" });
    const toggle = screen.getByRole("button", { name: "Filtre paneli" });
    expect(rail.parentElement?.classList.contains("list-workspace")).toBe(true);
    expect(toggle.closest(".list-workspace-filter-lane")).toBe(container.querySelector(".list-workspace-commands")?.firstElementChild);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.getAttribute("aria-controls")).toBe(rail.id);
    expect(container.querySelector(".inventory-report-filters,.nx-summary-item")).toBeNull();
    expect(container.querySelector("table thead tr")?.children).toHaveLength(columns);
    expect(screen.getAllByRole("searchbox")).toHaveLength(1);
    expect(screen.getByRole("navigation", { name: "Sayfalama" })).toBeTruthy();
    const before = apiMock.mock.calls.length;
    fireEvent.click(toggle);
    expect(rail.hidden).toBe(true);
    fireEvent.click(toggle);
    expect(rail.hidden).toBe(false);
    expect(apiMock.mock.calls).toHaveLength(before);
  });

  it("passes existing balance filters and keeps the report total in the footer", async () => {
    installApi(path => ({ rows: balances, total: 2, totalValue: path.includes("hideZero=false") ? 105 : 92 }));
    const { container } = render(<InventoryReportsPage token="token" kind="balance" />, { wrapper: CommandProvider });
    await screen.findByText("ST-1");
    const total = await screen.findByText("Toplam stok değeri");
    expect(within(total.closest("dl.list-workspace-report-totals") as HTMLElement).getByText("92,00")).toBeTruthy();
    await choose("Depo", "MRK · Merkez");
    await choose("Kategori", "Hammadde");
    const rail = screen.getByRole("complementary", { name: "Filtre" });
    fireEvent.change(within(rail).getByLabelText("Tarih itibarıyla"), { target: { value: "2026-11-30" } });
    fireEvent.click(within(rail).getByRole("checkbox", { name: "Sıfır bakiyeleri gizle" }));
    await screen.findByText("105,00");
    expect(latestReport()?.[0]).toBe("/api/stock/reports/balances?asOfDate=2026-11-30&warehouseId=wh1&category=Hammadde&hideZero=false");
    const count = apiMock.mock.calls.length;
    fireEvent.change(screen.getByRole("searchbox", { name: "Stok ara" }), { target: { value: "çelik" } });
    expect(screen.queryByText("ST-1")).toBeNull();
    expect(screen.getByText("ST-2")).toBeTruthy();
    expect(within(screen.getByText("Toplam stok değeri").closest("dl.list-workspace-report-totals") as HTMLElement).getByText("80,00")).toBeTruthy();
    expect(apiMock.mock.calls).toHaveLength(count);
    fireEvent.click(within(rail).getByRole("button", { name: "Sıfırla" }));
    await screen.findByText("ST-1");
    expect(latestReport()?.[0]).toMatch(/asOfDate=\d{4}-\d{2}-\d{2}&hideZero=true$/);
    expect(container.querySelector(".inventory-report-totals")).toBeNull();
  });

  it("retains the movement date range, existing server search and refresh", async () => {
    installApi(path => ({ rows: path.includes("q=ST-2") ? [{ ...movement, stockCode: "ST-2" }] : [movement], total: 1 }));
    render(<InventoryReportsPage token="token" kind="movement" />, { wrapper: CommandProvider });
    await screen.findByText("ST-1");
    const rail = screen.getByRole("complementary", { name: "Filtre" });
    fireEvent.change(within(rail).getByLabelText("Başlangıç tarihi"), { target: { value: "2026-11-01" } });
    fireEvent.change(within(rail).getByLabelText("Bitiş tarihi"), { target: { value: "2026-11-30" } });
    await choose("Depo", "MRK · Merkez");
    await choose("Kategori", "Hammadde");
    fireEvent.change(screen.getByRole("searchbox", { name: "Stok ara" }), { target: { value: "ST-2" } });
    await screen.findByText("ST-2");
    expect(latestReport()?.[0]).toBe("/api/stock/reports/movements?fromDate=2026-11-01&toDate=2026-11-30&warehouseId=wh1&category=Hammadde&q=ST-2");
    expect(screen.queryByText("ST-1")).toBeNull();
    const count = apiMock.mock.calls.length;
    fireEvent.click(within(screen.getByRole("navigation", { name: "Sayfalama" })).getByRole("button", { name: "Yenile" }));
    await screen.findByText("ST-2");
    expect(apiMock.mock.calls).toHaveLength(count + 1);
    expect(apiMock.mock.calls.every(([, , init]) => !init?.method || init.method === "GET")).toBe(true);
  });

  it("retains client paging, numeric sorting and page size", async () => {
    if (!HTMLElement.prototype.scrollTo) Object.defineProperty(HTMLElement.prototype, "scrollTo", { value: () => undefined, configurable: true });
    const many = [...Array(31)].map((_, i) => ({ ...movement, stockItemId: "i" + i, stockCode: "QA-" + String(i + 1).padStart(2, "0"), value: i === 30 ? 10_000 : i + 2 }));
    installApi(() => ({ rows: many, total: 31 }));
    render(<InventoryReportsPage token="token" kind="movement" />, { wrapper: CommandProvider });
    await screen.findByText("QA-01");
    expect(screen.queryByText("QA-31")).toBeNull();
    const count = apiMock.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Sonraki" }));
    expect(screen.getByText("QA-31")).toBeTruthy();
    expect(screen.queryByText("QA-01")).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: "Sayfa başına" }), { target: { value: "50" } });
    expect(screen.getByText("QA-01")).toBeTruthy();
    expect(screen.getByText("QA-31")).toBeTruthy();
    const sort = screen.getByRole("button", { name: /Değer/ });
    fireEvent.click(sort);
    fireEvent.click(sort);
    expect((screen.getByText("QA-31").closest("tbody")?.firstElementChild?.textContent ?? "").startsWith("QA-31")).toBe(true);
    expect(apiMock.mock.calls).toHaveLength(count);
  });

  it("shows authorized stock names under their codes without coalescing duplicate names, and keeps sorting by code", async () => {
    const sameName = "316L Paslanmaz Dolum Nozulu";
    installApi(() => ({ rows: [
      { ...movement, stockItemId: "i10", stockCode: "HM-10", stockName: sameName, closing: 7 },
      { ...movement, stockItemId: "i2", stockCode: "HM-2", stockName: sameName, closing: 12 },
      { ...movement, stockItemId: "i3", stockCode: "HM-3", stockName: "  " },
    ], total: 3 }));
    const { container } = render(<InventoryReportsPage token="token" kind="movement" />, { wrapper: CommandProvider });
    const code = await screen.findByText("HM-10");
    const cell = code.closest("td")!;
    expect(within(cell).getByText(sameName)).toBeTruthy();
    expect(screen.getAllByText(sameName)).toHaveLength(2);
    expect(screen.getByText("HM-3").closest("td")?.textContent).toBe("HM-3");
    const readCodes = () => [...container.querySelectorAll("tbody .inventory-report-stock-code")].map(el => el.textContent);
    const stockSort = screen.getByRole("button", { name: "Stok" });
    fireEvent.click(stockSort);
    expect(readCodes()).toEqual(["HM-2", "HM-3", "HM-10"]);
    fireEvent.click(stockSort);
    expect(readCodes()).toEqual(["HM-10", "HM-3", "HM-2"]);
    expect(container.querySelector("table thead tr")?.children).toHaveLength(6);
  });

  it("exports only the server-filtered rows with names plus the original code and numeric columns", async () => {
    const sameName = "Dolum nozulu";
    installApi(path => {
      const matching = new URL(path, "http://fixture.invalid").searchParams.has("q");
      return { rows: [
        { ...movement, stockItemId: "i1", stockCode: "MRK-01", stockName: sameName },
        { ...movement, stockItemId: "i2", stockCode: "MRK-02", stockName: sameName, closing: 12, value: 36 },
        ...(!matching ? [{ ...movement, stockItemId: "i3", stockCode: "MRK-03", stockName: "Hortum" }] : []),
      ], total: matching ? 2 : 3 };
    });
    render(<InventoryReportsPage token="token" kind="movement" />, { wrapper: CommandProvider });
    await screen.findByText("Hortum");
    fireEvent.change(screen.getByRole("searchbox", { name: "Stok ara" }), { target: { value: sameName } });
    await waitFor(() => {
      expect(screen.getAllByText(sameName)).toHaveLength(2);
      expect(screen.queryByText("Hortum")).toBeNull();
      expect(registered.current?.disabledReason).toBeUndefined();
    });
    expect(new URL(String(latestReport()?.[0]), "http://fixture.invalid").searchParams.get("q")).toBe(sameName);
    await act(async () => { await registered.current?.run(); });
    expect(exported).toHaveLength(1);
    expect(exported[0].name).toBe("movement-raporu.xlsx");
    const book = read(exported[0].bytes, { type: "array" });
    expect(utils.sheet_to_json(book.Sheets.Rapor, { header: 1 })).toEqual([
      ["Stok", "Açılış", "Giriş", "Çıkış", "Kapanış", "Değer", "Stok adı"],
      ["MRK-01", 4, 5, 2, 7, 21, sameName],
      ["MRK-02", 4, 5, 2, 12, 36, sameName],
    ]);
  });

  it("clears stale data on new report requests and errors", async () => {
    let resolveOld: (value: unknown) => void = () => undefined;
    installApi(path => {
      if (path.includes("q=eski")) return new Promise(resolve => { resolveOld = resolve; });
      if (path.includes("q=yeni")) return Promise.reject(new Error("Rapor erişimi yok."));
      return { rows: [movement], total: 1 };
    });
    render(<InventoryReportsPage token="token" kind="movement" />, { wrapper: CommandProvider });
    await screen.findByText("ST-1");
    const search = screen.getByRole("searchbox", { name: "Stok ara" });
    fireEvent.change(search, { target: { value: "eski" } });
    expect(screen.queryByText("ST-1")).toBeNull();
    expect(screen.getByText("Rapor yükleniyor…")).toBeTruthy();
    const signal = latestReport()?.[2]?.signal as AbortSignal;
    fireEvent.change(search, { target: { value: "yeni" } });
    expect((await screen.findByRole("alert")).textContent).toBe("Rapor erişimi yok.");
    expect(signal.aborted).toBe(true);
    await act(async () => resolveOld({ rows: [movement], total: 1 }));
    expect(screen.queryByText("ST-1")).toBeNull();
  });

  it.each([
    ["balance", "Tarih itibarıyla", "asOfDate"],
    ["location", "Tarih itibarıyla", "asOfDate"],
    ["movement", "Başlangıç tarihi", "fromDate"],
    ["transfer", "Başlangıç tarihi", "fromDate"],
  ] as const)("resets the %s filters to the default query", async (kind, label, parameter) => {
    installApi(() => ({ rows: [], total: 0 }));
    render(<InventoryReportsPage token="token" kind={kind} />, { wrapper: CommandProvider });
    const date = screen.getByLabelText<HTMLInputElement>(label);
    const reset = within(date.closest("aside, .inventory-report-filters")!).getByRole<HTMLButtonElement>("button", { name: "Sıfırla" });
    const defaultValue = date.value;
    expect(reset.disabled).toBe(true);
    fireEvent.change(date, { target: { value: "2025-10-01" } });
    expect(reset.disabled).toBe(false);
    await waitFor(() => expect(latestReport()?.[0]).toContain(parameter + "=2025-10-01"));
    fireEvent.click(reset);
    expect(reset.disabled).toBe(true);
    expect(date.value).toBe(defaultValue);
    await waitFor(() => expect(latestReport()?.[0]).toContain(parameter + "=" + parseDisplayDate(defaultValue)));
    expect(apiMock.mock.calls.every(([, , init]) => !init?.method || init.method === "GET")).toBe(true);
  });

  it.each(["transfer", "location"] as const)("uses the shared list and keeps the original endpoint for %s", async (kind) => {
    installApi(() => ({ rows: kind === "transfer" ? [{ id: "t1", code: "TR-1", transferDate: "2026-12-01", sourceWarehouseName: "Merkez", targetWarehouseName: "Şube" }] : [{ stockCode: "TR-1", locationCode: "A1" }], total: 1, totalValue: 4 }));
    const { container } = render(<InventoryReportsPage token="token" kind={kind} />, { wrapper: CommandProvider });
    await screen.findByText("TR-1");
    expect(latestReport()?.[0]).toContain("/api/warehouses/reports/" + (kind === "transfer" ? "transfers" : "locations") + "?");
    expect(container.querySelectorAll("table thead tr > th")).toHaveLength(kind === "transfer" ? 10 : 8);
    expect(container.querySelector(".inventory-report-filters")).toBeNull();
    expect(screen.getByRole("complementary", { name: "Filtre" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Sayfalama" })).toBeTruthy();
    if (kind === "transfer") {
      await choose("Çıkış deposu", "MRK · Merkez");
      await choose("Varış deposu", "MRK · Merkez");
      fireEvent.change(screen.getByRole("searchbox", { name: "Stok veya transfer ara" }), { target: { value: "TR-1" } });
      await waitFor(() => expect(latestReport()?.[0]).toMatch(/sourceWarehouseId=wh1&targetWarehouseId=wh1&q=TR-1$/));
      expect(screen.queryByRole("combobox", { name: "Kategori" })).toBeNull();
    } else {
      await choose("Depo", "MRK · Merkez");
      await waitFor(() => expect(latestReport()?.[0]).toMatch(/&warehouseId=wh1$/));
      expect(screen.queryByRole("searchbox")).toBeNull();
      expect(within(screen.getByText("Toplam stok değeri").closest("dl")!).getByText("4,00")).toBeTruthy();
    }
  });
});
