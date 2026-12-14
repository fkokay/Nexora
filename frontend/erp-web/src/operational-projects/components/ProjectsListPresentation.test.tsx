import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandProvider } from "../../commands/CommandProvider";
import { ProjectListFilters } from "./ProjectListFilters";
import { ProjectRegister } from "./ProjectRegister";

afterEach(cleanup);

describe("project list presentation", () => {
  const emptyPage = { items: [], total: 0, page: 1, pageSize: 25 };
  const register = (canManage: boolean, hasFilters = false, onClearFilters = vi.fn()) => (
    <ProjectRegister page={emptyPage} pageNumber={1} search="" loading={false} en={false}
      canManage={canManage} busy={false} hasFilters={hasFilters} fields={[]} selectedId={null}
      renderValue={() => null} onQueryChange={vi.fn()} onSelect={vi.fn()}
      onPageChange={vi.fn()} onClearFilters={onClearFilters} />
  );

  it("keeps one compact empty state, pointing an editor to the existing page action", () => {
    const { rerender } = render(register(true), { wrapper: CommandProvider });
    expect(screen.getByText("Henüz proje yok")).toBeTruthy();
    expect(screen.getByText("İlk projenizi üstteki düğmeyle oluşturabilirsiniz.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Proje oluştur" })).toBeNull();
    rerender(register(false));
    expect(screen.queryByText("İlk projenizi üstteki düğmeyle oluşturabilirsiniz.")).toBeNull();
  });

  it("can still clear filters directly from an empty filtered list", () => {
    const clear = vi.fn();
    render(register(true, true, clear), { wrapper: CommandProvider });
    expect(screen.getByText("Bu filtrelerle eşleşen proje yok")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Filtreleri temizle" }));
    expect(clear).toHaveBeenCalledOnce();
  });

  it("keeps all five filters available without a duplicate filter popup", () => {
    const onStatus = vi.fn(), onOverdue = vi.fn(), onTask = vi.fn(), onUpcoming = vi.fn(), onTimeEntryDays = vi.fn();
    render(<ProjectListFilters en={false} statusFilter="" taskFilter="" overdueOnly={false}
      upcomingWithinDays="" timeEntryDays="" status={(value) => value}
      onStatus={onStatus} onTask={onTask} onOverdue={onOverdue} onUpcoming={onUpcoming} onTimeEntryDays={onTimeEntryDays} />);
    const pick = (label: string, option: string) => {
      fireEvent.click(screen.getByRole("combobox", { name: label }));
      fireEvent.click(screen.getByRole("option", { name: option }));
    };
    pick("Durum", "Active");
    pick("Görevler", "Açık görevi olan");
    pick("Yaklaşan tarih", "Önümüzdeki 30 gün");
    pick("Süre kayıtları", "Son 90 gün");
    const overdue = screen.getByRole("combobox", { name: "Yalnız geciken görevi olanlar" });
    expect(overdue.textContent).toBe("Hayır");
    expect(screen.queryByRole("checkbox", { name: "Yalnız geciken görevi olanlar" })).toBeNull();
    fireEvent.click(overdue);
    const overdueChoices = within(screen.getByRole("listbox", { name: "Yalnız geciken görevi olanlar" }));
    expect(overdueChoices.getAllByRole("option").map((option) => option.textContent)).toEqual(["Evet", "Hayır"]);
    expect(overdueChoices.getByRole("option", { name: "Hayır" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(overdueChoices.getByRole("option", { name: "Evet" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onStatus).toHaveBeenCalledWith("Active");
    expect(onTask).toHaveBeenCalledWith("has-open");
    expect(onUpcoming).toHaveBeenCalledWith("30");
    expect(onTimeEntryDays).toHaveBeenCalledWith("90");
    expect(onOverdue).toHaveBeenCalledWith(true);
  });

  it("uses a separate checkbox column and the grid's own server pager without duplicate exports", () => {
    const onSelect = vi.fn(), onQueryChange = vi.fn(), onPageChange = vi.fn();
    const item = { id: "p1", code: "PRJ-001", name: "Sentetik proje", status: "Active", currencyCode: "TRY", budgetAmount: 100,
      customerAccountId: null, startDate: null, endDate: null, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z",
      taskCount: 0, completedTaskCount: 0, overdueTaskCount: 0, allocatedHours: 0, actualHours: 0, nextTaskDate: null,
      timeEntryCount: 0, latestTimeEntryDate: null };
    const fields = [{ key: "name", label: "Proje adı", visible: true, position: 0 }, { key: "actions", label: "İşlemler", visible: true, position: 1 }];
    render(<ProjectRegister page={{ page: 1, pageSize: 100, total: 101, items: [item] }} pageNumber={1} search="" loading={false}
      en={false} canManage busy={false} hasFilters={false} fields={fields} selectedId={null} renderValue={(row) => row.name}
      onQueryChange={onQueryChange} onPageChange={onPageChange} onSelect={onSelect} onClearFilters={vi.fn()} />, { wrapper: CommandProvider });
    const grid = within(screen.getByRole("table", { name: "Proje listesi" }));
    const all = grid.getByRole("checkbox", { name: "Tümünü seç" });
    expect(all.closest("th")?.classList.contains("advanced-grid-select-cell")).toBe(true);
    expect(grid.getByRole("columnheader", { name: "Proje adı" }).querySelector("input")).toBeNull();
    const row = grid.getByRole("checkbox", { name: "Satırı seç 1" });
    expect(row.closest("td")?.classList.contains("advanced-grid-select-cell")).toBe(true);
    fireEvent.click(all);
    expect((row as HTMLInputElement).checked).toBe(true);
    expect(onSelect).not.toHaveBeenCalled();
    const opener = grid.getByRole("button", { name: "Satır işlemleri" });
    fireEvent.doubleClick(opener.closest("td")!);
    fireEvent.doubleClick(opener);
    expect(onSelect).not.toHaveBeenCalled();
    expect(grid.getByRole("columnheader", { name: "İşlemler" }).textContent?.trim()).toBe("");
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole("menuitem", { name: "Aç" }));
    expect(onSelect).toHaveBeenCalledWith(item, opener);
    expect(screen.queryByRole("button", { name: "XLSX" })).toBeNull();
    expect(screen.queryByRole("button", { name: "CSV" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pivot görünümü" })).toBeNull();
    const scroller = screen.getByRole("table", { name: "Proje listesi" }).closest(".advanced-grid-scroll")!;
    Object.defineProperty(scroller, "scrollTo", { value: vi.fn() });
    fireEvent.click(grid.getByRole("button", { name: "Proje adı" }));
    expect(onQueryChange).toHaveBeenLastCalledWith(expect.objectContaining({ sorts: [{ index: 0, direction: "asc" }] }));
    fireEvent.click(screen.getByRole("button", { name: "Sonraki" }));
    expect(onPageChange).toHaveBeenLastCalledWith(2);
    expect(screen.queryByRole("combobox", { name: "Sayfa başına" })).toBeNull();
    expect(screen.getByText("Kayıtları göster 1–100 / Toplam 101")).toBeTruthy();
  });
});
