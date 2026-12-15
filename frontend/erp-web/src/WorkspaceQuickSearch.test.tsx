import { useId, useRef, useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandProvider } from "./commands/CommandProvider";
import { WorkspaceTopbar } from "./WorkspaceTopbar";
import { WorkspaceSearchDialog } from "./WorkspaceSearchDialog";
import { useWorkspaceGlobalCommands } from "./useWorkspaceGlobalCommands";
import { useWorkspaceSearch } from "./useWorkspaceSearch";
import { CustomerReferenceSidebar } from "./customers/components/CustomerReferenceSidebar";

vi.mock("./erpApi", () => ({ api: vi.fn(async () => []) }));

afterEach(cleanup);

const tenant = { id: "test", slug: "test", name: "Deneme", role: "TenantAdmin" };
const pages = [
  { page: "inventory", label: "Stok kartları", description: "Stok" },
  { page: "inventory-movements", label: "Stok hareketleri", description: "Stok" },
];
const noop = () => {};

function Workspace({ activate = noop, otherModal = false, showWidgets = false }: { activate?: (page: string) => void; otherModal?: boolean; showWidgets?: boolean }) {
  const search = useWorkspaceSearch({
    pages, quickLinks: pages, locale: "tr", token: "", tenant, page: "customers", setPage: activate, onSelectModule: noop,
  });
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [widgetsOpen, setWidgetsOpen] = useState(false);
  const closeSearch = () => search.setOpen(false);
  useWorkspaceGlobalCommands({
    page: "customers", moduleTabs: [], searchOpen: search.open, searchInputRef: search.inputRef,
    onOpenSearch: search.openSearch, onToggleSearch: search.toggleSearch, onCloseSearch: closeSearch,
    onClearSearch: search.clearQuery, onSelectTab: noop, onCloseTab: noop,
  });

  return <>
    <WorkspaceTopbar
      tabs={<button type="button">Stok sekmesi</button>}
      locale="tr" token="" tenant={tenant} tenants={[tenant]} theme="light"
      standaloneStudio={false} developerModeOpen={false}
      searchOpen={search.open} searchDialogId={id} searchTriggerRef={trigger} onOpenSearch={search.openSearch}
      onThemeChange={noop} onLocaleChange={noop} onOpenDeveloperMode={noop}
      onSelectTenant={noop} onOpenCompanySettings={noop} onNavigate={noop} onSignOut={noop}
    />
    {showWidgets && <CustomerReferenceSidebar token="" page="customers" locale="tr" open={widgetsOpen}
      onToggle={() => setWidgetsOpen((value) => !value)} />}
    <WorkspaceSearchDialog
      id={id} returnFocusRef={trigger} open={search.open} locale="tr" query={search.query} results={search.results}
      allItems={pages} quickLinks={pages} activeIndex={search.activeIndex} inputRef={search.inputRef}
      editMode={false} quickMenuPageIds={[]} onQueryChange={search.changeQuery} onMoveActiveIndex={search.moveActiveIndex}
      onOpenResult={search.openResult} onClose={closeSearch}
      onToggleEditMode={noop} onToggleQuickLink={noop} onShowMarketplace={noop}
    />
    {otherModal && <div role="dialog" aria-modal="true" aria-label="Başka pencere"><button>Bu pencerede kal</button></div>}
  </>;
}

function setup(props: Parameters<typeof Workspace>[0] = {}) {
  return render(<CommandProvider><Workspace {...props} /></CommandProvider>);
}
const findTrigger = () => screen.getByRole("button", { name: "Ekran ve cari ara" });
const findSearch = () => screen.getByRole("textbox", { name: "Modül, işlem veya cari ara" });

describe("compact workspace quick search", () => {
  it("shows only an accessible magnifier at rest and restores its focus after Escape", () => {
    setup();
    const button = findTrigger();
    expect(button.classList.contains("is-collapsible")).toBe(true);
    expect(button.textContent).toBe("");
    expect(button.getAttribute("aria-keyshortcuts")).toBe("Control+K");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("dialog")).toBeNull();

    button.focus();
    fireEvent.click(button);
    const dialog = screen.getByRole("dialog");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(button.getAttribute("aria-controls")).toBe(dialog.id);
    expect(document.activeElement).toBe(findSearch());
    fireEvent.keyDown(findSearch(), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("keeps Ctrl+K, arrow and Enter navigation, and collapses after selecting a result", () => {
    const activate = vi.fn();
    setup({ activate });
    const tab = screen.getByRole("button", { name: "Stok sekmesi" });
    tab.focus();
    fireEvent.keyDown(tab, { key: "k", ctrlKey: true });
    const search = findSearch();
    expect(document.activeElement).toBe(search);
    fireEvent.change(search, { target: { value: "Stok" } });
    fireEvent.keyDown(search, { key: "ArrowDown" });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(activate).toHaveBeenCalledWith("inventory-movements");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(tab);
  });

  it("does not consume Escape from a different modal", () => {
    setup({ otherModal: true });
    const other = screen.getByRole("button", { name: "Bu pencerede kal" });
    other.focus();
    expect(fireEvent.keyDown(other, { key: "Escape" })).toBe(true);
    fireEvent.click(findTrigger());
    other.focus();
    expect(fireEvent.keyDown(other, { key: "Escape" })).toBe(true);
    expect(findSearch()).not.toBeNull();
    fireEvent.keyDown(findSearch(), { key: "Escape" });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(document.activeElement).toBe(other);
  });
});

describe("workspace widget header toggle", () => {
  it("keeps a single icon toggle and its focus in the widget header, not the topbar", () => {
    const fetch = vi.fn(async () => ({ ok: false } as Response));
    vi.stubGlobal("fetch", fetch);
    setup({ showWidgets: true });
    const button = screen.getByRole("button", { name: "Yan paneli aç", expanded: false });
    const aside = screen.getByRole("complementary", { name: "Widgetler" });
    expect(aside.querySelector("header")?.contains(button)).toBe(true);
    expect(button.closest(".topbar")).toBeNull();
    const body = document.getElementById(button.getAttribute("aria-controls")!);
    expect(body?.hidden).toBe(true);
    expect(body?.childElementCount).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
    const checkIcon = (direction: "open" | "close") => {
      expect(button.textContent).toBe("");
      expect(button.children).toHaveLength(1);
      expect(button.querySelector('svg[aria-hidden="true"]')?.classList.contains(direction === "open" ? "lucide-chevron-down" : "lucide-chevron-up")).toBe(true);
    };

    expect(button.title).toBe("Yan paneli aç");
    checkIcon("open");
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);

    expect(screen.getByRole("button", { name: "Yan paneli kapat", expanded: true })).toBe(button);
    expect(button.title).toBe("Yan paneli kapat");
    checkIcon("close");
    expect(document.activeElement).toBe(button);
    expect(body?.hidden).toBe(false);
    expect(body?.childElementCount).toBeGreaterThan(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Widget kütüphanesini aç" }));
    expect(screen.getByText("Widget kütüphanesi", { exact: true })).toBeTruthy();
    button.focus();
    fireEvent.click(button);

    expect(screen.getByRole("button", { name: "Yan paneli aç", expanded: false })).toBe(button);
    checkIcon("open");
    expect(document.activeElement).toBe(button);
    expect(body?.hidden).toBe(true);
    expect(body?.childElementCount).toBe(0);
    expect(screen.queryByRole("button", { name: "Widget kütüphanesini aç" })).toBeNull();
    expect(screen.queryByText("Widget kütüphanesi", { exact: true })).toBeNull();
  });
});
