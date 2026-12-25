import { cleanup, createEvent, fireEvent, render as renderPlain, screen, within } from "@testing-library/react";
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
  it("renders a compact, full-span empty row in a workspace without replacing loading or form prompts", () => {
    const { rerender } = render(<AdvancedDataGrid workspaceSettings selectable clientWorkspaceFooter={{}}>{headers}<tbody /></AdvancedDataGrid>);
    const empty = screen.getByText("Veri yok");
    expect(empty.classList.contains("nx-workspace-empty-cell")).toBe(true);
    expect(empty.getAttribute("colspan")).toBe("3");
    expect(screen.getByText("Kayıtları göster 0-0 / Toplam 0")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sayfa 1" })).toBeNull();
    rerender(<AdvancedDataGrid workspaceSettings selectable clientWorkspaceFooter={{ loading: true }}>{headers}<tbody /></AdvancedDataGrid>);
    expect(screen.queryByText("Veri yok")).toBeNull();
    rerender(<AdvancedDataGrid workspaceSettings selectable>{headers}<tbody><tr><td colSpan={2} className="table-empty">
      <div><button>Cari seç</button></div>
    </td></tr></tbody></AdvancedDataGrid>);
    expect(screen.getByRole("button", { name: "Cari seç" }).closest("td")?.classList.contains("nx-workspace-empty-cell")).toBe(false);
  });

  it("uses the rendered row height for long-list scrolling and spacers", () => {
    const records = Array.from({ length: 220 }, (_, index) => <tr key={index}><td>{index}</td><td>Record</td></tr>);
    const box = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const height = this.matches("tr[data-grid-row]") ? 41 : 0;
      return { top: 0, left: 0, bottom: height, right: 0, x: 0, y: 0, width: 0, height, toJSON() {} };
    });
    try {
      const { container } = render(<AdvancedDataGrid aria-label="Long list" serverData={{
        page: 1, pageSize: 250, total: records.length, onQueryChange: vi.fn(),
      }}>{headers}<tbody>{records}</tbody></AdvancedDataGrid>);
      const scroll = container.querySelector<HTMLElement>(".advanced-grid-scroll")!;
      scroll.scrollTop = 41 * 110;
      fireEvent.scroll(scroll);
      expect(container.querySelector<HTMLElement>(".advanced-grid-virtual-spacer")?.style.height).toBe((102 * 41) + "px");
      expect(container.querySelector("tbody > tr[data-grid-row]")?.getAttribute("data-grid-row")).toBe("102");
    } finally { box.mockRestore(); }
  });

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

  it("keeps the workbench selection column fixed while visible data columns fill a wide viewport", () => {
    const preference = "nexora.grid.fixed-selection-viewport";
    localStorage.setItem(preference, JSON.stringify({ widths: { 0: 160 } }));
    const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("advanced-grid-scroll") ? 800 : 0;
    });
    try {
      const { container } = render(<AdvancedDataGrid aria-label="Geniş Izgara" gridId="fixed-selection-viewport" workspaceSettings selectable initialPinned={{ 0: "left" }}>{headers}{rows}</AdvancedDataGrid>);
      const table = container.querySelector("table")!;
      expect(table.style.width).toBe("800px");
      expect(table.querySelector("col")?.style.width).toBe("48px");
      expect(table.querySelector<HTMLElement>("thead .advanced-grid-select-cell")?.style.width).toBe("48px");
      expect(screen.getByRole("columnheader", { name: "Kod" }).style.left).toBe("48px");
      expect(JSON.parse(localStorage.getItem(preference)!).widths[0]).toBe(160);
    } finally { width.mockRestore(); }
  });

  it("pins the default identity only with space to scroll and preserves an explicit unpin", () => {
    const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("advanced-grid-scroll") ? 800 : 0;
    });
    try {
      const first = render(<AdvancedDataGrid gridId="responsive-identity" workspaceSettings selectable responsiveIdentityColumn={0}>{headers}{rows}</AdvancedDataGrid>);
      expect(screen.getByRole("columnheader", { name: "Kod" }).style.left).toBe("48px");
      first.unmount();
      localStorage.setItem("nexora.grid.responsive-identity", JSON.stringify({pinned:{0:"none"},widths:{0:208}}));
      const second = render(<AdvancedDataGrid gridId="responsive-identity" workspaceSettings selectable responsiveIdentityColumn={0}>{headers}{rows}</AdvancedDataGrid>);
      expect(screen.getByRole("columnheader", { name: "Kod" }).style.left).toBe("");
      expect(JSON.parse(localStorage.getItem("nexora.grid.responsive-identity")!).widths[0]).toBe(208);
      second.unmount();
      localStorage.setItem("nexora.grid.responsive-other-pin", JSON.stringify({pinned:{1:"left"}}));
      const third = render(<AdvancedDataGrid gridId="responsive-other-pin" workspaceSettings selectable responsiveIdentityColumn={0}>{headers}{rows}</AdvancedDataGrid>);
      expect(screen.getByRole("columnheader", { name: "Kod" }).style.left).toBe("");
      expect(screen.getByRole("columnheader", { name: "Departman" }).style.left).toBe("48px");
      third.unmount();
      width.mockImplementation(function (this: HTMLElement) { return this.classList.contains("advanced-grid-scroll") ? 390 : 0; });
      render(<AdvancedDataGrid gridId="responsive-identity-narrow" workspaceSettings selectable responsiveIdentityColumn={0}>{headers}{rows}</AdvancedDataGrid>);
      expect(screen.getByRole("columnheader", { name: "Kod" }).style.left).toBe("");
    } finally { width.mockRestore(); }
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
    expect(container.querySelector(".list-workspace-pager")).not.toBeNull();
    expect(container.querySelector(".advanced-grid-toolbar")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "BST-001 ekstresini aç" }));
    expect(onOpen).toHaveBeenCalledWith(statement);
  });
});

describe("workbench column drop feedback", () => {
  const marker = () => document.querySelector<HTMLElement>(".list-workspace-column-drop-marker");
  const dataTransfer = () => ({ setData: vi.fn(), setDragImage: vi.fn(), effectAllowed: "uninitialized", dropEffect: "none" });
  const eventAt = (type: "dragOver" | "drop", element: HTMLElement, transfer: ReturnType<typeof dataTransfer>, x: number) => {
    const event = createEvent[type](element, { dataTransfer: transfer });
    Object.defineProperty(event, "clientX", { value: x });
    fireEvent(element, event);
    return event;
  };
  const mockHeaderRect = (header: HTMLElement) =>
    vi.spyOn(header, "getBoundingClientRect").mockReturnValue({
      x: 100, y: 120, left: 100, right: 220, top: 120, bottom: 150, width: 120, height: 30,
      toJSON() { return {}; },
    });

  it("places both arrows at the chosen edge and moves the whole column there", () => {
    const { container } = render(<AdvancedDataGrid aria-label="Workspace" workspaceSettings>{headers}{rows}</AdvancedDataGrid>);
    const source = screen.getByRole("columnheader", { name: "Kod" });
    const target = screen.getByRole("columnheader", { name: "Departman" });
    mockHeaderRect(target);
    const transfer = dataTransfer();
    fireEvent.dragStart(source, { dataTransfer: transfer });
    expect(transfer.setDragImage).toHaveBeenCalledWith(expect.any(HTMLCanvasElement), 0, 0);
    eventAt("dragOver", target, transfer, 128);
    expect(marker()?.style.left).toBe("100px");
    eventAt("dragOver", target, transfer, 195);
    expect(marker()?.style.left).toBe("220px");
    expect(marker()?.style.top).toBe("120px");
    expect(transfer.dropEffect).toBe("move");
    eventAt("drop", target, transfer, 195);
    expect(marker()).toBeNull();
    expect(screen.getAllByRole("columnheader").map((head) => head.getAttribute("aria-label"))).toEqual(["Departman", "Kod"]);
    expect(bodyRows(container)).toEqual(["1FinansKYM-02", "2OperasyonKYM-01"]);
    expect(screen.queryByRole("columnheader", { name: "Kod" })?.getAttribute("aria-sort")).toBeNull();
  });

  it("clears the marker on leave or cancel and ignores unrelated drags", () => {
    render(<AdvancedDataGrid aria-label="Workspace" workspaceSettings>{headers}{rows}</AdvancedDataGrid>);
    const source = screen.getByRole("columnheader", { name: "Kod" });
    const target = screen.getByRole("columnheader", { name: "Departman" });
    mockHeaderRect(target);
    const transfer = dataTransfer();
    expect(eventAt("dragOver", target, transfer, 195).defaultPrevented).toBe(false);
    expect(marker()).toBeNull();
    fireEvent.dragStart(source, { dataTransfer: transfer });
    eventAt("dragOver", target, transfer, 195);
    expect(marker()).not.toBeNull();
    fireEvent.dragLeave(target);
    expect(marker()).toBeNull();
    eventAt("dragOver", target, transfer, 195);
    fireEvent.dragEnd(source, { dataTransfer: transfer });
    expect(marker()).toBeNull();
    eventAt("drop", target, transfer, 195);
    expect(screen.getAllByRole("columnheader")[0]).toBe(source);
  });
});

describe("locally owned column settings", () => {
  it("ignores the shared legacy layout and switches owners without sharing changes", () => {
    const legacy = "nexora.grid.customers-test";
    localStorage.setItem(legacy, JSON.stringify({ order: [1, 0], widths: { 0: 500 } }));
    const ownerA = '["firm-a","user-a"]', ownerB = '["firm-a","user-b"]';
    const scopeKey = (owner: string) => "nexora.grid.user.v1:" + JSON.stringify([owner, "customers-test"]);
    localStorage.setItem(scopeKey(ownerA), JSON.stringify({ order: [1, 0], widths: { 0: 210 }, pinned: { 1: "left" } }));
    const grid = (settingsOwner: string | null) =>
      <AdvancedDataGrid gridId="customers-test" settingsOwner={settingsOwner}>{headers}{rows}</AdvancedDataGrid>;
    const { rerender, unmount } = render(grid(ownerB));
    const order = () => screen.getAllByRole("columnheader").map((el) => el.getAttribute("aria-label"));
    expect(order()).toEqual(["Kod", "Departman"]);
    expect(screen.getByRole("columnheader", { name: "Kod" }).style.width).not.toBe("500px");
    rerender(grid(ownerA));
    expect(order()).toEqual(["Departman", "Kod"]);
    expect(screen.getByRole("columnheader", { name: "Kod" }).style.width).toBe("210px");
    expect(screen.getByRole("columnheader", { name: "Departman" }).style.position).toBe("sticky");
    const before = new Map(Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)]));
    rerender(grid(null));
    expect(order()).toEqual(["Kod", "Departman"]);
    const drag = { setData: vi.fn(), getData: () => "1" };
    fireEvent.dragStart(screen.getByRole("columnheader", { name: "Departman" }), { dataTransfer: drag });
    fireEvent.drop(screen.getByRole("columnheader", { name: "Kod" }), { dataTransfer: drag });
    expect(order()).toEqual(["Departman", "Kod"]);
    expect(new Map(Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)]))).toEqual(before);
    unmount();
    render(grid(ownerB));
    expect(order()).toEqual(["Kod", "Departman"]);
  });
});

it("keeps the row action column at the right when old settings try to move or pin it left", () => {
  localStorage.setItem("nexora.grid.locked-actions", JSON.stringify({ order: [2, 1, 0], pinned: { 2: "left" } }));
  const head = <thead><tr><th>Kod</th><th>Departman</th><th aria-label="İşlemler" data-grid-utility /></tr></thead>;
  const tableRows = <tbody><tr key="1"><td>KYM-01</td><td>Finans</td><td><button type="button">Satır işlemleri</button></td></tr></tbody>;
  render(<AdvancedDataGrid gridId="locked-actions" workspaceSettings>{head}{tableRows}</AdvancedDataGrid>);
  const action = screen.getByRole("columnheader", { name: "İşlemler" });
  expect(screen.getAllByRole("columnheader").at(-1)).toBe(action);
  expect(action.textContent).toBe("");
  expect(action.getAttribute("draggable")).toBe("false");
  expect(action.style.right).toBe("0px");
  expect(action.style.left).toBe("");
  const dataTransfer = { setData: vi.fn(), effectAllowed: "uninitialized" };
  fireEvent.dragStart(action, { dataTransfer });
  expect(dataTransfer.setData).not.toHaveBeenCalled();
  fireEvent.click(action);
  expect(action.getAttribute("aria-sort")).toBeNull();
  const tags = screen.getByRole("button", { name: "Departman" });
  fireEvent.click(tags);
  expect(screen.getByRole("columnheader", { name: "Departman" }).getAttribute("aria-sort")).toBe("ascending");
  expect(screen.getByRole("button", { name: "Satır işlemleri" })).toBeTruthy();
});

it("restores the dedicated row menu even when it was hidden in a saved column layout", () => {
  localStorage.setItem("nexora.grid.dedicated-actions", JSON.stringify({
    hiddenSet: true, hidden: [2], order: [2, 1, 0], pinned: { 2: "left" },
  }));
  const head = <thead><tr><th>Kod</th><th>Departman</th><th aria-label="İşlemler" data-grid-utility="menu" /></tr></thead>;
  const body = <tbody><tr key="1"><td>KYM-01</td><td>Finans</td><td><button type="button">Satır işlemleri</button></td></tr></tbody>;
  render(<AdvancedDataGrid gridId="dedicated-actions" workspaceSettings>{head}{body}</AdvancedDataGrid>);
  const menu = screen.getByRole("columnheader", { name: "İşlemler" });
  expect(screen.getAllByRole("columnheader").at(-1)).toBe(menu);
  expect(menu.style.right).toBe("0px");
  expect(menu.style.top).toBe("auto");
  expect(screen.getByRole("button", { name: "Satır işlemleri" })).toBeTruthy();
});

describe("workbench sort cycle", () => {
  const unsorted = <tbody>
    <tr key="b"><td>KYM-02</td><td>Finans</td></tr>
    <tr key="c"><td>KYM-03</td><td>Operasyon</td></tr>
    <tr key="a"><td>KYM-01</td><td>Finans</td></tr>
  </tbody>;

  it("cycles ascending, descending, original row order, and ascending again", () => {
    const { container } = render(<AdvancedDataGrid workspaceSettings selectable>{headers}{unsorted}</AdvancedDataGrid>);
    const sort = screen.getByRole("button", { name: "Kod" });
    const head = screen.getByRole("columnheader", { name: "Kod" });
    const order = () => Array.from(container.querySelectorAll("tbody td:nth-child(2)")).map((e) => e.textContent);
    expect(order()).toEqual(["KYM-02", "KYM-03", "KYM-01"]);
    fireEvent.click(sort);
    expect(head.getAttribute("aria-sort")).toBe("ascending");
    expect(order()).toEqual(["KYM-01", "KYM-02", "KYM-03"]);
    fireEvent.click(sort);
    expect(head.getAttribute("aria-sort")).toBe("descending");
    expect(order()).toEqual(["KYM-03", "KYM-02", "KYM-01"]);
    fireEvent.click(sort);
    expect(head.hasAttribute("aria-sort")).toBe(false);
    expect(order()).toEqual(["KYM-02", "KYM-03", "KYM-01"]);
    fireEvent.click(sort);
    expect(head.getAttribute("aria-sort")).toBe("ascending");
  });

  it("clears the descending rule without clearing other Shift-sort rules", () => {
    render(<AdvancedDataGrid workspaceSettings>{headers}{unsorted}</AdvancedDataGrid>);
    fireEvent.click(screen.getByRole("button", { name: "Departman" }));
    const secondary = screen.getByRole("button", { name: "Kod" });
    for (let n = 0; n < 3; n += 1) fireEvent.click(secondary, { shiftKey: true });
    expect(screen.getByRole("columnheader", { name: "Departman" }).getAttribute("aria-sort")).toBe("ascending");
    expect(screen.getByRole("columnheader", { name: "Kod" }).hasAttribute("aria-sort")).toBe(false);
  });

  it("sends no sort descriptors in the third state of a remotely sorted workspace", () => {
    const onQueryChange = vi.fn();
    render(<AdvancedDataGrid workspaceSettings serverData={{page: 2, pageSize: 25, total: 30, search: "Finans", onQueryChange}}>{headers}{unsorted}</AdvancedDataGrid>);
    const sort = screen.getByRole("button", { name: "Kod" });
    for (let n = 0; n < 3; n += 1) fireEvent.click(sort);
    expect(onQueryChange.mock.calls.map(([q]) => q.sorts)).toEqual([
      [{index: 0, direction: "asc"}], [{index: 0, direction: "desc"}], [],
    ]);
    expect(onQueryChange).toHaveBeenLastCalledWith(expect.objectContaining({ search: "Finans", page: 1 }));
  });
});


it("defaults only newly added optional columns to hidden without discarding earlier visibility choices", () => {
  const key = "nexora.grid.ledger-visibility-migration";
  localStorage.setItem(key, JSON.stringify({ hiddenSet: true, hidden: [1], widths: { 0: 150 }, order: [1, 0] }));
  const view = <AdvancedDataGrid gridId="ledger-visibility-migration" initialHidden={[1, 2, 3]}
    newlyHiddenDefaults={{ key: "new-ledger", indexes: [2, 3] }}>
    <thead><tr><th>Kod</th><th>Departman</th><th>Cari Bakiye</th><th>Cari Borç</th></tr></thead>
    <tbody><tr><td>C1</td><td>Operasyon</td><td>90 TRY</td><td>150 TRY</td></tr></tbody>
  </AdvancedDataGrid>;
  const first = render(view);
  const header = (name: string) => screen.queryByRole("columnheader", { name });
  expect(header("Kod")).toBeTruthy();
  expect(header("Departman")).toBeNull();
  expect(header("Cari Bakiye")).toBeNull();
  expect(header("Cari Borç")).toBeNull();
  fireEvent.click(screen.getByLabelText("Cari Bakiye", { selector: 'input[type="checkbox"]' }));
  expect(header("Cari Bakiye")).toBeTruthy();
  expect(header("Cari Borç")).toBeNull();
  const saved = JSON.parse(localStorage.getItem(key)!);
  expect(saved.hidden).toEqual([1, 3]);
  expect(saved.widths[0]).toBe(150);
  first.unmount();
  render(view);
  expect(header("Cari Bakiye")).toBeTruthy();
  expect(header("Departman")).toBeNull();
  expect(header("Cari Borç")).toBeNull();
});


it.each([
  { previous: undefined, ledgerVisible: false, hidden: [2] },
  { previous: "customer-ledger-totals-v10", ledgerVisible: true, hidden: [2] },
])("composes new private defaults with the earlier saved marker ($previous)", ({ previous, ledgerVisible, hidden }) => {
  const key = "nexora.grid.layered-hidden-rollouts";
  localStorage.setItem(key, JSON.stringify({ hiddenSet: true, hidden, hiddenDefaultsKey: previous, widths: { 0: 181, 3: 48 }, order: [2, 1, 0] }));
  const layout = <AdvancedDataGrid gridId="layered-hidden-rollouts" initialHidden={[1, 3, 4]}
    newlyHiddenDefaults={{ key: "optional-v11", indexes: [3, 4], legacyUtilityIndex: 3,
      prior: { key: "customer-ledger-totals-v10", indexes: [1] } }}>
    <thead><tr><th>Kod</th><th>Cari Bakiye</th><th>Grup</th><th>E-posta</th><th>Telefon</th><th data-grid-utility="menu">İşlemler</th></tr></thead>
    <tbody><tr><td>C1</td><td>90 TRY</td><td>Toptan</td><td>synthetic@example.invalid</td><td>123</td><td></td></tr></tbody>
  </AdvancedDataGrid>;
  const first = render(layout);
  const header = (name: string) => screen.queryByRole("columnheader", { name });
  expect(Boolean(header("Cari Bakiye"))).toBe(ledgerVisible);
  expect(header("E-posta")).toBeNull();
  expect(header("Telefon")).toBeNull();
  expect(header("Grup")).toBeNull();
  fireEvent.click(screen.getByLabelText("E-posta", { selector: 'input[type="checkbox"]' }));
  expect(header("E-posta")).toBeTruthy();
  expect(Boolean(header("Cari Bakiye"))).toBe(ledgerVisible);
  const saved = JSON.parse(localStorage.getItem(key)!);
  expect(saved.widths).toEqual({ 0: 181 });
  expect(saved.hidden).toEqual(ledgerVisible ? [2, 4] : [2, 1, 4]);
  first.unmount();
  render(layout);
  expect(header("E-posta")).toBeTruthy();
  expect(header("Telefon")).toBeNull();
  expect(Boolean(header("Cari Bakiye"))).toBe(ledgerVisible);
});
