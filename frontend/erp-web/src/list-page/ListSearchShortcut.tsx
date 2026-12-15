import "./list-search-shortcut.css";

export const LIST_SEARCH_SHORTCUT = "Alt+S";

export function ListSearchShortcutHint() {
  return <kbd className="nx-list-search-shortcut" aria-hidden="true">{LIST_SEARCH_SHORTCUT}</kbd>;
}

/** Prefer the active view's principal heading search, then its first available list search. */
export function activeListSearch(page: string): HTMLInputElement | undefined {
  const view = [...document.querySelectorAll<HTMLElement>(".workspace-view[data-nx-view]:not([hidden])")]
    .find((element) => element.dataset.nxView === page);
  if (!view) return;
  const searches = [...view.querySelectorAll<HTMLInputElement>(`input[aria-keyshortcuts="${LIST_SEARCH_SHORTCUT}"]`)]
    .filter((input) => !input.disabled && !input.readOnly && !input.closest("[hidden],[inert],[aria-hidden=true]")
      && input.getClientRects().length > 0 && getComputedStyle(input).visibility === "visible");
  const active = document.activeElement;
  const pane = active?.closest("[data-nx-search-scope]");
  return searches.find((input) => input === active)
    ?? searches.find((input) => pane?.contains(input))
    ?? searches.find((input) => input.closest(".nx-page-heading")) ?? searches[0];
}
