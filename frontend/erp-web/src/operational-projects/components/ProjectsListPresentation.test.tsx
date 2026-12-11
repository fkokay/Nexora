import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
      renderValue={() => null} onQueryChange={vi.fn()} onSelect={vi.fn()} onPageChange={vi.fn()}
      onClearFilters={onClearFilters} />
  );

  it("keeps one compact empty state, pointing an editor to the existing page action", () => {
    const { rerender } = render(register(true));
    expect(screen.getByText("Henüz proje yok")).toBeTruthy();
    expect(screen.getByText("İlk projenizi üstteki düğmeyle oluşturabilirsiniz.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Proje oluştur" })).toBeNull();
    rerender(register(false));
    expect(screen.queryByText("İlk projenizi üstteki düğmeyle oluşturabilirsiniz.")).toBeNull();
  });

  it("can still clear filters directly from an empty filtered list", () => {
    const clear = vi.fn();
    render(register(true, true, clear));
    expect(screen.getByText("Bu filtrelerle eşleşen proje yok")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Filtreleri temizle" }));
    expect(clear).toHaveBeenCalledOnce();
  });

  it("uses the shared filter surface and keeps grouped controls functional", () => {
    const onStatus = vi.fn();
    const onOverdue = vi.fn();
    const { container } = render(
      <ProjectListFilters en={false} search="" statusFilter="" taskFilter="" overdueOnly={false}
        upcomingWithinDays="" timeEntryDays="" status={(value) => value}
        onSearch={vi.fn()} onSearchApply={vi.fn()} onStatus={onStatus} onTask={vi.fn()}
        onOverdue={onOverdue} onUpcoming={vi.fn()} onTimeEntryDays={vi.fn()} onRefresh={vi.fn()} />,
      { wrapper: CommandProvider },
    );
    expect(container.querySelector(".list-v2-toolbar.nx-filter-panel")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Durum" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Görevler" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Active" }));
    fireEvent.click(screen.getByRole("button", { name: "Yalnız geciken görevi olanlar" }));
    expect(onStatus).toHaveBeenCalledWith("Active");
    expect(onOverdue).toHaveBeenCalledWith(true);
  });
});
