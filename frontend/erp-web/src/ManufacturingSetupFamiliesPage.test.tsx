import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandProvider } from "./commands/CommandProvider";
import { api } from "./erpApi";
import ManufacturingSetupFamiliesPage from "./ManufacturingSetupFamiliesPage";

vi.mock("./erpApi", async (original) => ({ ...(await original<typeof import("./erpApi")>()), api: vi.fn() }));

const mockApi = vi.mocked(api);
const root = "/api/manufacturing/setup-families";
const locked = { id: "family-1", code: "BOYA-01", name: "Boya ve kaplama", isActive: true, rowVersion: "AQ==",
  recipeOperationCount: 4, ruleCount: 1, openOrderSnapshotCount: 0 };
const free = { ...locked, id: "family-2", code: "MONTAJ-02", name: "Montaj", recipeOperationCount: 0, ruleCount: 0 };
const mount = () => render(<CommandProvider><ManufacturingSetupFamiliesPage token="fixture" /></CommandProvider>);
const writes = () => mockApi.mock.calls.filter(([, , init]) => init?.method && init.method !== "GET");
const isDisabled = (element: HTMLElement) => (element as HTMLButtonElement).disabled;

describe("Kurulum aileleri çalışma alanı", () => {
  afterEach(cleanup);
  beforeEach(() => {
    mockApi.mockReset();
    // The real browser fixture exercises native top-layer and cancel behavior.
    if (!HTMLDialogElement.prototype.showModal) HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
    if (!HTMLDialogElement.prototype.close) HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  });

  it("shows one shared full list grid and preserves search/focus after declining edits", async () => {
    mockApi.mockResolvedValue([locked, free]);
    const { container } = mount();
    const rowButton = await screen.findByRole("button", { name: "BOYA-01 düzenle" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(container.querySelectorAll(".advanced-grid-scroll").length).toBe(1);
    expect(container.querySelectorAll(".list-workspace").length).toBe(1);
    const toolbar = within(screen.getByRole("toolbar", { name: "Kurulum aileleri işlemleri" }));
    const search = screen.getByRole("searchbox", { name: "Kurulum ailesi ara" });
    expect(search.closest(".list-v2-heading")).toBeTruthy();
    expect(toolbar.queryByRole("searchbox")).toBeNull();
    expect(screen.getAllByRole("searchbox")).toHaveLength(1);
    for (const name of ["Yeni", "Filtre", "Excel"]) expect(toolbar.getByRole("button", { name })).toBeTruthy();
    const refresh = screen.getByRole("button", { name: "Yenile" });
    expect(refresh.closest(".list-workspace-pager")).toBeTruthy();
    fireEvent.click(toolbar.getByRole("button", { name: "Filtre" }));
    expect(document.activeElement).toBe(search);
    fireEvent.change(search, { target: { value: "boya" } });
    expect(screen.queryByRole("button", { name: "MONTAJ-02 düzenle" })).toBeNull();
    const beforeRefresh = mockApi.mock.calls.length;
    fireEvent.click(refresh);
    await waitFor(() => expect(mockApi.mock.calls.length).toBe(beforeRefresh + 1));
    await waitFor(() => expect((rowButton as HTMLButtonElement).disabled).toBe(false));
    expect((search as HTMLInputElement).value).toBe("boya");
    rowButton.focus();
    fireEvent.click(rowButton);
    const dialog = screen.getByRole("dialog", { name: "Kurulum ailesini düzenle" });
    const nameInput = within(dialog).getByRole("textbox", { name: "Ad" });
    expect(document.activeElement).toBe(nameInput);
    expect((within(dialog).getByRole("textbox", { name: "Kod" }) as HTMLInputElement).readOnly).toBe(true);
    expect(isDisabled(within(dialog).getByRole("button", { name: "Sil" }))).toBe(true);
    fireEvent.change(nameInput, { target: { value: "Kaydedilmemiş ad" } });
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(screen.getByRole("dialog", { name: "Değişikliklerden vazgeçilsin mi?" })).toBe(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Değişiklikleri at" }));
    await waitFor(() => expect(document.activeElement).toBe(rowButton));
    expect((search as HTMLInputElement).value).toBe("boya");
    fireEvent.click(screen.getByRole("button", { name: "Aramayı sıfırla" }));
    expect((search as HTMLInputElement).value).toBe("");
    expect(screen.getByRole("button", { name: "MONTAJ-02 düzenle" })).toBeTruthy();
    expect(writes()).toEqual([]);
  });

  it("only saves valid new definitions and preserves server validation in the popup", async () => {
    const saved = { ...free, code: "KESIM-02", name: "Metal kesim" };
    mockApi.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("Bu kod zaten tanımlı.")).mockResolvedValueOnce(saved);
    mount();
    expect(await screen.findByText("Henüz kurulum ailesi yok.")).toBeTruthy();
    const create = screen.getByRole<HTMLButtonElement>("button", { name: "Yeni" });
    expect(screen.queryByRole("button", { name: "Kurulum ailesi ekle" })).toBeNull();
    await waitFor(() => expect(create.disabled).toBe(false));
    fireEvent.click(create);
    const dialog = screen.getByRole("dialog", { name: "Yeni kurulum ailesi" });
    const code = within(dialog).getByRole("textbox", { name: "Kod" });
    expect(document.activeElement).toBe(code);
    const submit = within(dialog).getByRole("button", { name: "Kaydet" });
    expect(isDisabled(submit)).toBe(true);
    fireEvent.change(code, { target: { value: "kesim 02" } });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Ad" }), { target: { value: "Metal kesim" } });
    expect(isDisabled(submit)).toBe(true);
    fireEvent.change(code, { target: { value: "kesim-02" } });
    fireEvent.click(submit);
    expect((await within(dialog).findByRole("alert")).textContent).toContain("Bu kod zaten tanımlı.");
    expect((code as HTMLInputElement).value).toBe("KESIM-02");
    fireEvent.keyDown(code, { key: "s", ctrlKey: true });
    expect(await screen.findByRole("button", { name: "KESIM-02 düzenle" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    const call = writes().at(-1)!;
    expect(call[0]).toBe(root);
    expect(call[2]).toMatchObject({ method: "POST", body: JSON.stringify({ code: "KESIM-02", name: "Metal kesim" }) });
  });

  it("sends the existing edit version, activation and explicitly confirmed delete", async () => {
    const updated = { ...free, name: "Son montaj", rowVersion: "Ag==" };
    mockApi.mockResolvedValueOnce([free]).mockResolvedValueOnce(updated)
      .mockResolvedValueOnce({ ...updated, isActive: false, rowVersion: "Aw==" }).mockResolvedValueOnce(undefined);
    mount();
    const entry = await screen.findByRole("button", { name: "MONTAJ-02 düzenle" });
    fireEvent.click(entry);
    let dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Ad" }), { target: { value: updated.name } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Kaydet" }));
    expect(await screen.findByText(updated.name)).toBeTruthy();
    expect(writes()[0]).toMatchObject([`${root}/${free.id}`, "fixture", { method: "PUT", body: JSON.stringify({ name: updated.name, rowVersion: free.rowVersion }) }]);
    fireEvent.click(screen.getByRole("button", { name: "MONTAJ-02 düzenle" }));
    dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Pasife al" }));
    expect(await within(dialog).findByRole("button", { name: "Etkinleştir" })).toBeTruthy();
    expect(writes()[1]).toMatchObject([`${root}/${free.id}/deactivate`, "fixture", { method: "POST" }]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Sil" }));
    expect(writes()).toHaveLength(2);
    fireEvent.click(within(dialog).getByRole("button", { name: "Sil" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes()[2]).toMatchObject([`${root}/${free.id}`, "fixture", { method: "DELETE" }]);
    expect(screen.queryByRole("button", { name: "MONTAJ-02 düzenle" })).toBeNull();
  });
});
