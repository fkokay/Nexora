import { cleanup, fireEvent, render as renderPlain, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdvancedDataGrid from "./AdvancedDataGrid";
import { BankStatementList } from "./finance/components/BankStatementList";
import type { BankStatement } from "./erp-types";
import { CommandProvider } from "./commands/CommandProvider";

const render = (ui: Parameters<typeof renderPlain>[0]) => renderPlain(ui, { wrapper: CommandProvider });

const headers = <thead><tr><th>Kod</th><th>Departman</th></tr></thead>;
const rows = <tbody><tr key="2"><td>KYM-02</td><td>Finans</td></tr><tr key="1"><td>KYM-01</td><td>Operasyon</td></tr></tbody>;
const bodyRows = (root: ParentNode) => Array.from(root.querySelectorAll("tbody tr")).map(row => row.textContent);

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  HTMLElement.prototype.scrollTo = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("standard ERP grid", () => {
  it("sorts using native header buttons and preserves checkbox selection", () => {
    const { container } = render(<AdvancedDataGrid aria-label="Yerel kayıtlar" selectable>{headers}{rows}</AdvancedDataGrid>);
    const sort = screen.getByRole("button", { name: "Kod" });
    fireEvent.click(sort);
    expect(screen.getByRole("columnheader", { name: "Kod" }).getAttribute("aria-sort")).toBe("ascending");
    expect(bodyRows(container)).toEqual(["KYM-01Operasyon", "KYM-02Finans"]);
    const check = within(container.querySelector("tbody tr")! as HTMLElement).getByRole("checkbox");
    fireEvent.click(check);
    expect(container.querySelector("tbody tr")?.classList.contains("advanced-grid-row-selected")).toBe(true);
    fireEvent.click(sort);
    expect(bodyRows(container)).toEqual(["KYM-02Finans", "KYM-01Operasyon"]);
    expect(container.querySelector("tbody tr.advanced-grid-row-selected")).toBeNull();
  });

  it("shows and removes actual active rules, resetting the remote page without clearing global search", () => {
    const onQueryChange = vi.fn();
    const { container } = render(<AdvancedDataGrid aria-label="Sunucu kayıtları" serverData={{
      page: 2, pageSize: 25, total: 52, search: "genel", onQueryChange, supported: { sorting: false },
    }}>{headers}{rows}</AdvancedDataGrid>);
    expect(screen.queryByRole("button", { name: "Departman" })).toBeNull();
    const menu = container.querySelector<HTMLDetailsElement>(".advanced-grid-filters-menu")!;
    menu.open = true;
    fireEvent.change(within(menu).getByRole("textbox", { name: "Departman" }), { target: { value: "Finans" } });
    const chip = container.querySelector<HTMLButtonElement>(".advanced-grid-filter-chip")!;
    expect(chip.textContent).toContain("Finans");
    fireEvent.click(chip);
    expect(container.querySelector(".advanced-grid-active-filters")).toBeNull();
    expect(onQueryChange).toHaveBeenLastCalledWith(expect.objectContaining({ filters: {}, search: "genel", page: 1 }));
  });

  it("uses the same grid in Banka Ekstreleri without overriding page actions or the numeric columns", () => {
    const statement = {id:"st",code:"BST-001",accountName:"Örnek Banka",currencyCode:"TRY",startDate:"2026-11-01",endDate:"2026-11-30",createdAt:"2026-12-01",status:"Imported",openingBalance:1500,closingBalance:1900,matchedLineCount:2,lineCount:3} as BankStatement;
    const onOpen = vi.fn();
    const { container } = render(<BankStatementList active={false} loading={false} busy={false} statements={[statement]} visibleStatements={[statement]}
      search="" status="" onSearchChange={()=>{}} onStatusChange={()=>{}} onRefresh={()=>{}} onOpen={onOpen} onImport={()=>{}} onExport={()=>{}} />);
    expect(container.querySelector(".advanced-grid-table")).toBeTruthy();
    expect(container.querySelector(".advanced-grid-table tbody .nx-num")?.textContent).toContain("1.500,00");
    expect(container.querySelector(".advanced-grid")?.getAttribute("data-server-hide-footer")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "BST-001 ekstresini aç" }));
    expect(onOpen).toHaveBeenCalledWith(statement);
  });
});
