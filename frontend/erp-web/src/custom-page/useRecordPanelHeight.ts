import { useLayoutEffect, useRef } from "react";

/** Fill the remaining viewport without forcing a short mobile page to overflow. */
export function useRecordPanelHeight(enabled?: boolean) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!enabled || !ref.current) return;
    const panel = ref.current;
    const workspace = panel.closest(".workspace-content");
    const update = () => {
      if (!panel.getClientRects().length) return;
      const workspaceBottom = workspace?.getBoundingClientRect().bottom ?? window.innerHeight;
      const bottom = Math.min(window.innerHeight, workspaceBottom || window.innerHeight);
      const top = panel.getBoundingClientRect().top + (workspace?.scrollTop ?? 0);
      panel.style.setProperty("--nx-record-panel-height", `${Math.max(0, Math.round(bottom - top - 18))}px`);
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(panel);
    const head = panel.closest(".record-template-page")?.querySelector(".record-template-head");
    if (head) observer?.observe(head);
    update();
    window.addEventListener("resize", update);
    return () => { observer?.disconnect(); window.removeEventListener("resize", update); };
  }, [enabled]);
  return ref;
}