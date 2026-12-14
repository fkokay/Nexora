import { useEffect, type RefObject } from "react";

/** Keep programmatically selected tabs visible without scrolling the surrounding page. */
export function useVisibleContentTab(strip: RefObject<HTMLElement | null>, selected: string | number) {
  useEffect(() => {
    const node = strip.current;
    if (!node) return;
    function reveal() {
      if (!node) return;
      const tab = node.querySelector<HTMLElement>(':scope > [role="tab"][aria-selected="true"]');
      if (!tab) return;
      const viewport = node.getBoundingClientRect();
      const item = tab.getBoundingClientRect();
      if (item.left < viewport.left) node.scrollLeft += item.left - viewport.left;
      else if (item.right > viewport.right) node.scrollLeft += item.right - viewport.right;
    }
    reveal();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(reveal);
    observer.observe(node);
    return () => observer.disconnect();
  }, [strip, selected]);
}
