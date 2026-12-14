import { useLayoutEffect, type RefObject } from "react";

const PAGE_GUTTER = 20;

/** Give a docked list the space below its heading, independent of the number of rows. */
export function useListWorkspaceHeight(ref: RefObject<HTMLDivElement | null>, enabled: boolean) {
  useLayoutEffect(() => {
    const workspace = ref.current;
    if (!enabled || !workspace) return;
    const shell = workspace.closest(".page-shell");
    const viewport = window.visualViewport;
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (workspace.getClientRects().length === 0) return;
      const rect = workspace.getBoundingClientRect();
      // Do not grow the grid just because the user scrolled the outer page.
      const height = Math.floor((viewport?.height ?? window.innerHeight)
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
    // The heading and KPI strip can wrap, and a kept-alive tab can become visible again.
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    if (shell) observer?.observe(shell);
    const body = workspace.parentElement;
    if (body) for (const sibling of body.children) { if (sibling !== workspace) observer?.observe(sibling); }
    const mutations = typeof MutationObserver === "undefined" || !body ? null : new MutationObserver(schedule);
    if (body) mutations?.observe(body, { childList: true });
    return () => {
      window.removeEventListener("resize", schedule);
      viewport?.removeEventListener("resize", schedule);
      observer?.disconnect();
      mutations?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      workspace.style.removeProperty("--list-workspace-height");
    };
  }, [ref, enabled]);
}
