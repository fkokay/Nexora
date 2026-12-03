import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WorkspaceSearchDialog } from "./WorkspaceSearchDialog";

describe("WorkspaceSearchDialog keyboard navigation", () => {
  const baseProps = {
    open: true,
    locale: "tr" as const,
    query: "modül",
    results: [
      { page: "modules", label: "Modül pazaryeri", description: "Modül pazaryeri" },
      { page: "settings", label: "Ayarlar", description: "Yönetim" },
    ],
    allItems: [],
    quickLinks: [],
    activeIndex: 0,
    inputRef: { current: null },
    editMode: false,
    quickMenuPageIds: [],
    onQueryChange: vi.fn(),
    onMoveActiveIndex: vi.fn(),
    onOpenResult: vi.fn(),
    onClose: vi.fn(),
    onToggleEditMode: vi.fn(),
    onToggleQuickLink: vi.fn(),
    onShowMarketplace: vi.fn(),
  };

  it("opens the highlighted first result with Enter", () => {
    render(<WorkspaceSearchDialog {...baseProps} />);
    fireEvent.keyDown(screen.getByLabelText("Modül, işlem veya cari ara"), { key: "Enter" });
    expect(baseProps.onOpenResult).toHaveBeenCalledWith(baseProps.results[0]);
  });

  it("moves the highlight with the arrow keys", () => {
    const { container } = render(<WorkspaceSearchDialog {...baseProps} />);
    fireEvent.keyDown(container.querySelector("input")!, { key: "ArrowDown" });
    expect(baseProps.onMoveActiveIndex).toHaveBeenCalledWith(1, 2);
    fireEvent.keyDown(container.querySelector("input")!, { key: "ArrowUp" });
    expect(baseProps.onMoveActiveIndex).toHaveBeenCalledWith(-1, 2);
  });
});
