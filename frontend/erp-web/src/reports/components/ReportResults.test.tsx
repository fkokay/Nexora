import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandProvider } from "../../commands/CommandProvider";
import { ReportResults } from "./ReportResults";
import type { Column, Result } from "../reportTypes";

const columns: Column[] = [{ code: "code", label: "Sipariş kodu", dataType: "text" }, { code: "amount", label: "Genel toplam", dataType: "decimal" }];
const result: Result = { source: "salesOrders", page: 1, pageSize: 2, totalCount: 4, columns, rows: [{ code: "QA-A01", amount: 99 }, { code: "QA-B02", amount: 0 }] };

beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }); if (!HTMLElement.prototype.scrollTo) HTMLElement.prototype.scrollTo = () => {}; });
afterEach(() => { cleanup(); localStorage.clear(); sessionStorage.clear(); vi.unstubAllGlobals(); });

describe("report builder result workspace", () => {
  it("keeps grid search local and server pager authoritative, with the existing file actions", () => {
    const onPageChange = vi.fn();
    const preview = render(<CommandProvider><ReportResults standardGrid result={result} columns={columns} isGrouped={false}
      resultGroupingFields={[]} drilldownBase={null} busy={false} locale="tr-TR" groupValue={String}
      onReturnToGroups={() => {}} onDrillIntoGroup={() => {}} onPageChange={onPageChange} /></CommandProvider>);
    const table = screen.getByRole("table", { name: "Rapor sonuçları" });
    expect(table.closest(".tenant-page-data-grid--single-frame")).toBeTruthy();
    expect(preview.container.querySelectorAll(".advanced-grid-toolbar")).toHaveLength(1);
    const search = screen.getByRole("searchbox", { name: "Tüm sütunlarda ara" });
    fireEvent.change(search, { target: { value: "QA-B02" } });
    expect(within(table).getByText("QA-B02")).toBeTruthy();
    expect(within(table).queryByText("QA-A01")).toBeNull();
    expect(screen.getByText(/Toplam 4/)).toBeTruthy();
    expect(onPageChange).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Excel|XLSX/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /CSV/ })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Sayfalama" })).getByRole("button", { name: "Sonraki" }));
    expect(onPageChange).toHaveBeenCalledExactlyOnceWith(2);
  });

  it("pages groups by group count, preserves drilldown, and does not offer another page for an empty result", () => {
    const onPageChange = vi.fn(), onDrillIntoGroup = vi.fn();
    const renderResult = (payload: Result, isGrouped: boolean) => <CommandProvider><ReportResults standardGrid result={payload} columns={columns}
      isGrouped={isGrouped} resultGroupingFields={isGrouped ? ["code"] : []} drilldownBase={null} busy={false} locale="tr-TR" groupValue={String}
      onReturnToGroups={() => {}} onDrillIntoGroup={onDrillIntoGroup} onPageChange={onPageChange} /></CommandProvider>;
    const grouped: Result = { ...result, totalCount: 23, totalGroups: 2, aggregate: "count", groups: [
      { groupValue: "QA", rowCount: 17, value: 17 }, { groupValue: "QA2", rowCount: 6, value: 6 },
    ] };
    const view = render(renderResult(grouped, true));
    expect(screen.getByText(/2 grup.*23 kayıt/)).toBeTruthy();
    expect(screen.getByText(/Toplam 2/)).toBeTruthy();
    fireEvent.click(screen.getByText("QA", { selector: "button.report-group-drill" }));
    expect(onDrillIntoGroup).toHaveBeenCalledExactlyOnceWith(["QA"]);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Sonraki" }).disabled).toBe(true);
    view.rerender(renderResult({ ...result, totalCount: 0, rows: [] }, false));
    expect(screen.getByText("Filtreye uygun kayıt bulunamadı.")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Sonraki" }).disabled).toBe(true);
  });
});
