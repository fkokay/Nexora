import { useLayoutEffect, type RefObject } from "react";

const PAGE_GUTTER = 20;

function visibleRailTop(rail: HTMLElement | null, viewportBottom: number): number {
  if (!rail || !rail.getClientRects().length) return viewportBottom;
  const style = window.getComputedStyle(rail);
  if (style.position !== "fixed" || style.display === "none" || style.visibility === "hidden") return viewportBottom;
  const bounds = rail.getBoundingClientRect();
  return bounds.width > 0 && bounds.height > 0 && bounds.top >= 0 && bounds.bottom >= viewportBottom - 1
    ? Math.min(viewportBottom, bounds.top) : viewportBottom;
}

/** Give a docked list the space below its heading, independent of the number of rows. */
export function useListWorkspaceHeight(ref: RefObject<HTMLElement | null>, enabled: boolean) {
  useLayoutEffect(() => {
    const workspace = ref.current;
    if (!enabled || !workspace) return;
    const shell = workspace.closest(".page-shell");
    const viewport = window.visualViewport;
    const rail = workspace.closest(".app-shell:not(.standalone-studio)")?.querySelector<HTMLElement>(":scope > .workspace-rail") ?? null;
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (workspace.getClientRects().length === 0) return;
      const rect = workspace.getBoundingClientRect();
      // Do not grow the grid just because the user scrolled the outer page.
      const viewportBottom = (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight);
      const height = Math.floor(visibleRailTop(rail, viewportBottom)
        - Math.max(0, rect.top + window.scrollY) - PAGE_GUTTER);
      const next = Math.max(0, height) + "px";
      if (workspace.style.getPropertyValue("--list-workspace-height") !== next) {
        workspace.style.setProperty("--list-workspace-height", next);
      }
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(measure); };
    measure();
    window.addEventListener("resize", schedule);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    // The heading and KPI strip can wrap, and a kept-alive tab can become visible again.
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    if (shell) observer?.observe(shell);
    if (rail) observer?.observe(rail);
    const body = workspace.parentElement;
    if (body) for (const sibling of body.children) { if (sibling !== workspace) observer?.observe(sibling); }
    const mutations = typeof MutationObserver === "undefined" || !body ? null : new MutationObserver(schedule);
    if (body) mutations?.observe(body, { childList: true });
    return () => {
      window.removeEventListener("resize", schedule);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      observer?.disconnect();
      mutations?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      workspace.style.removeProperty("--list-workspace-height");
    };
  }, [ref, enabled]);
}
