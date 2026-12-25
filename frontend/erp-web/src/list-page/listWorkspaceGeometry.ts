import { useSyncExternalStore, type CSSProperties } from "react";

// The Smartstore-style leading toolbar slot and fixed checkbox column share one dimension.
export const WORKSPACE_SELECTION_COLUMN_WIDTH = 48;
export const workspaceLeadingLaneStyle = {
  "--list-workspace-leading-lane": WORKSPACE_SELECTION_COLUMN_WIDTH + "px",
} as CSSProperties;

export function initialOptionalListFiltersOpen(): boolean {
  return typeof window === "undefined" || typeof window.matchMedia !== "function" || window.matchMedia("(min-width: 880px)").matches;
}

function subscribeToListViewport(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia("(min-width: 880px)");
  if (typeof media.addEventListener !== "function") return () => {};
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function useCompactListViewport(): boolean {
  return useSyncExternalStore(subscribeToListViewport, () => !initialOptionalListFiltersOpen(), () => false);
}
