import { useRef } from "react";
import { render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useListWorkspaceHeight } from "./useListWorkspaceHeight";

function Fixture({ enabled = true }: { enabled?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useListWorkspaceHeight(ref, enabled);
  return <div className="page-shell"><div ref={ref} data-testid="workspace" /></div>;
}
afterEach(() => vi.restoreAllMocks());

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
