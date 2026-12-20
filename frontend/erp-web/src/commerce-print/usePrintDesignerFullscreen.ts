import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

const focusableSelector = 'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],summary,[tabindex]:not([tabindex="-1"])';
const availableItems = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>(focusableSelector))
  .filter(item => item.tabIndex >= 0 && item.getClientRects().length && !item.closest("[hidden],[inert]"));

export function usePrintDesignerFullscreen(enabled: boolean) {
  const root = useRef<HTMLElement>(null);
  const pending = useRef(false);
  const [mode, setMode] = useState<"native" | "app" | null>(null);
  const [notice, setNotice] = useState("");

  useLayoutEffect(() => {
    const element = root.current;
    const window = element?.ownerDocument.defaultView;
    if (!enabled || !element || !window) return;
    const measure = () => {
      const bounds = element.getBoundingClientRect();
      if (bounds.width > 0 && !mode) element.style.setProperty("--nx-print-workspace-top", Math.max(0, bounds.top) + "px");
    };
    measure();
    window.addEventListener("resize", measure);
    const parent = element.parentElement;
    const observer = parent && typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (observer && parent) observer.observe(parent);
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); };
  }, [enabled, mode]);

  useEffect(() => {
    const element = root.current;
    if (!enabled || !element) return;
    const doc = element.ownerDocument;
    const sync = () => {
      setMode(prev => doc.fullscreenElement === element ? "native" : prev === "native" ? null : prev);
    };
    doc.addEventListener("fullscreenchange", sync);
    return () => {
      doc.removeEventListener("fullscreenchange", sync);
      if (doc.fullscreenElement === element) void doc.exitFullscreen().catch(() => {});
    };
  }, [enabled]);

  useEffect(() => {
    const element = root.current;
    if (!element || mode !== "app") return;
    const keepFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !element.contains(event.target)) {
        (element.querySelector<HTMLElement>(".nx-print-fullscreen-toggle") ?? element).focus();
      }
    };
    const doc = element.ownerDocument;
    doc.addEventListener("focusin", keepFocus);
    return () => doc.removeEventListener("focusin", keepFocus);
  }, [mode]);

  async function leave() {
    const element = root.current;
    const doc = element?.ownerDocument;
    if (element && doc?.fullscreenElement === element) {
      try { await doc.exitFullscreen(); }
      catch {
        setNotice("Tam ekrandan çıkılamadı. Esc tuşunu kullanın.");
        return false;
      }
    }
    setMode(null);
    setNotice("");
    return true;
  }

  async function toggle() {
    const element = root.current;
    if (!element || pending.current) return;
    const doc = element.ownerDocument;
    pending.current = true;
    try {
      if (mode || doc.fullscreenElement === element) { await leave(); return; }
      if (doc.fullscreenElement) {
        setNotice("Başka bir öğe zaten tam ekranda.");
        return;
      }
      if (doc.fullscreenEnabled && typeof element.requestFullscreen === "function") {
        try {
          await element.requestFullscreen();
          if (doc.fullscreenElement === element) {
            setMode("native");
            setNotice("");
            return;
          }
        } catch { /* Unavailable in this browser context; use the scoped app view. */ }
      }
      if (root.current !== element || !element.isConnected) return;
      setMode("app");
      setNotice("Tarayıcı tam ekranı kullanılamadı. Tasarımcı uygulama içinde büyütüldü.");
    } finally { pending.current = false; }
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.target instanceof Element && event.target.closest("[data-print-canvas-menu]")) return;
    if (mode && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      void leave();
      return;
    }
    if (mode !== "app" || event.key !== "Tab") return;
    const items = availableItems(event.currentTarget);
    const first = items.at(0), last = items.at(-1);
    if ((!first || !last) || (event.shiftKey ? event.target === first : event.target === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }

  return { root, mode, notice, toggle, leave, onKeyDown };
}
