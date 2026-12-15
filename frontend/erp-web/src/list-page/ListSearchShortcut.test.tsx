import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { activeListSearch, LIST_SEARCH_SHORTCUT } from "./ListSearchShortcut";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("active list search", () => {
  it("prefers the active tab heading and never selects a hidden or disabled search", () => {
    vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
    const search = (id: string, disabled = false) =>
      <input id={id} type="search" aria-keyshortcuts={LIST_SEARCH_SHORTCUT} disabled={disabled} />;
    render(<>
      <div className="workspace-view" data-nx-view="customers" hidden>{search("inactive")}</div>
      <div className="workspace-view" data-nx-view="stock">
        {search("fallback")}
        <header className="nx-page-heading">
          <div hidden>{search("hidden")}</div>
          {search("disabled", true)}
          {search("heading")}
        </header>
      </div>
    </>);
    expect(activeListSearch("customers")).toBeUndefined();
    expect(activeListSearch("stock")?.id).toBe("heading");
    expect(activeListSearch("missing")).toBeUndefined();
  });
});
