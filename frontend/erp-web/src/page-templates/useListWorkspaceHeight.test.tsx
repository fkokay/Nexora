import { useRef } from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { initialOptionalListFiltersOpen } from "../list-page/listWorkspaceGeometry";
import { useListWorkspaceHeight } from "./useListWorkspaceHeight";

function Fixture({ enabled = true }: { enabled?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useListWorkspaceHeight(ref, enabled);
  return <div className="page-shell"><div ref={ref} data-testid="workspace" /></div>;
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("fills from the list start to the viewport gutter, regardless of its rows", async () => {
  let top = 260;
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue({ length: 1 } as DOMRectList);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => new DOMRect(0, top, 900, 0));
  const { getByTestId, rerender } = render(<Fixture />);
  const element = getByTestId("workspace");
  const height = () => element.style.getPropertyValue("--list-workspace-height");
  expect(height()).toBe(window.innerHeight - 280 + "px");
  top = 320;
  window.dispatchEvent(new Event("resize"));
  await waitFor(() => expect(height()).toBe(window.innerHeight - 340 + "px"));
  rerender(<Fixture enabled={false} />);
  expect(height()).toBe("");
});

function RailFixture({ fixed = true, visible = true, standalone = false }: {
  fixed?: boolean; visible?: boolean; standalone?: boolean;
}) {
  return <div className={standalone ? "app-shell standalone-studio" : "app-shell"}>
    <aside className="workspace-rail" style={{ position: fixed ? "fixed" : "sticky", display: visible ? "block" : "none" }} />
    <div className="main-area"><Fixture /></div>
  </div>;
}

it("reserves the actual visible fixed bottom navigation only, including changed height", async () => {
  let railHeight = 68;
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue({ length: 1 } as DOMRectList);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function(this: HTMLElement) {
    return this.classList.contains("workspace-rail")
      ? new DOMRect(0, window.innerHeight - railHeight, 390, railHeight)
      : new DOMRect(0, 260, 390, 0);
  });
  const { getByTestId, rerender } = render(<RailFixture />);
  const height = () => getByTestId("workspace").style.getPropertyValue("--list-workspace-height");
  expect(height()).toBe(window.innerHeight - 280 - railHeight + "px");
  railHeight = 90;
  window.dispatchEvent(new Event("resize"));
  await waitFor(() => expect(height()).toBe(window.innerHeight - 280 - railHeight + "px"));
  rerender(<RailFixture fixed={false} />);
  window.dispatchEvent(new Event("resize"));
  await waitFor(() => expect(height()).toBe(window.innerHeight - 280 + "px"));
  rerender(<RailFixture visible={false} />);
  window.dispatchEvent(new Event("resize"));
  await waitFor(() => expect(height()).toBe(window.innerHeight - 280 + "px"));
});

it("standalone tools do not reserve the application navigation", () => {
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue({ length: 1 } as DOMRectList);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function(this: HTMLElement) {
    return this.classList.contains("workspace-rail") ? new DOMRect(0, window.innerHeight - 68, 390, 68) : new DOMRect(0,260,390,0);
  });
  const { getByTestId } = render(<RailFixture standalone />);
  expect(getByTestId("workspace").style.getPropertyValue("--list-workspace-height")).toBe(window.innerHeight - 280 + "px");
});

it("starts optional filter panels closed on narrow screens and open on desktop", () => {
  const original = window.matchMedia;
  try {
    window.matchMedia = vi.fn(() => ({ matches: false }) as MediaQueryList);
    expect(initialOptionalListFiltersOpen()).toBe(false);
    window.matchMedia = vi.fn(() => ({ matches: true }) as MediaQueryList);
    expect(initialOptionalListFiltersOpen()).toBe(true);
  } finally { window.matchMedia = original; }
});
