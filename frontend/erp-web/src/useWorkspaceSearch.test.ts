import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useWorkspaceSearch } from "./useWorkspaceSearch";

describe("workspace search index and keyboard selection", () => {
  it("finds the marketplace by Turkish search terms and opens the default result", () => {
    const setPage = vi.fn();
    const onSelectModule = vi.fn();
    const { result } = renderHook(() => useWorkspaceSearch({
      pages: [
        { page: "modules", label: "Modül pazaryeri", description: "Modül pazaryeri" },
        { page: "settings", label: "Ayarlar", description: "Yönetim" },
      ],
      quickLinks: [],
      locale: "tr",
      token: "",
      tenant: null,
      page: "launcher",
      setPage,
      onSelectModule,
    }));

    act(() => {
      result.current.openSearch();
      result.current.changeQuery("pazar");
    });
    expect(result.current.results[0].page).toBe("modules");
    expect(result.current.activeIndex).toBe(0);
    act(() => result.current.openResult(result.current.results[result.current.activeIndex]));
    expect(setPage).toHaveBeenCalledWith("modules");
  });

  it("moves the active result with up and down navigation", () => {
    const { result } = renderHook(() => useWorkspaceSearch({
      pages: [{ page: "modules", label: "Modül pazaryeri", description: "Modül pazaryeri" }, { page: "settings", label: "Ayarlar", description: "Yönetim" }],
      quickLinks: [], locale: "tr", token: "", tenant: null, page: "launcher", setPage: vi.fn(), onSelectModule: vi.fn(),
    }));
    act(() => { result.current.openSearch(); result.current.changeQuery("a"); });
    act(() => result.current.moveActiveIndex(1));
    expect(result.current.activeIndex).toBe(1);
    act(() => result.current.moveActiveIndex(-1));
    expect(result.current.activeIndex).toBe(0);
  });

  it("keeps the highlight past the quick links when no query is typed", () => {
    const { result } = renderHook(() => useWorkspaceSearch({
      pages: [], quickLinks: [{ page: "settings", label: "Ayarlar", description: "Yönetim" }],
      locale: "tr", token: "", tenant: null, page: "launcher", setPage: vi.fn(), onSelectModule: vi.fn(),
    }));
    act(() => { result.current.openSearch(); });
    act(() => result.current.moveActiveIndex(5, 50));
    act(() => result.current.moveActiveIndex(1, 50));
    expect(result.current.activeIndex).toBeGreaterThan(1);
  });

  it("preselects the first typed result on the home page, whose search box is not the dialog", () => {
    const setPage = vi.fn();
    const { result } = renderHook(() => useWorkspaceSearch({
      pages: [{ page: "modules", label: "Modül pazaryeri", description: "Modül pazaryeri" }],
      quickLinks: [], locale: "tr", token: "", tenant: null, page: "launcher", setPage, onSelectModule: vi.fn(),
    }));
    act(() => { result.current.changeQuery("pazar"); });
    expect(result.current.open).toBe(false);
    expect(result.current.activeIndex).toBe(0);
  });
});
