import { useEffect, type RefObject } from "react";

/** Liste ızgarasının en küçük kaydırma yüksekliği (advanced-data-grid.css'teki `min-height` ile aynı). */
const MIN_SCROLL = 220;
/** Sayfanın altında bırakılan boşluk (çalışma alanının alt iç boşluğu 20 px). */
const BOTTOM_GAP = 24;

/**
 * Liste kalıbında ızgaranın satır alanını pencerenin altına kadar uzatır, sayfa kaydırması oluşturmaz: kabuğun alt kenarı ile
 * pencere alt kenarı arasındaki boşluk ızgaranın kaydırma alanına eklenir (`--list-fill-h`). Uzun listede satırlar ızgaranın
 * içinde kayar. Kart kipinde (dar ekran) ya da ızgara yoksa değişken silinir, ızgara kendi yüksekliğinde kalır.
 */
export function useFillHeight(listRef: RefObject<HTMLDivElement | null>, enabled: boolean) {
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const clear = () => { list.style.removeProperty("--list-fill-h"); delete list.dataset.fill; };
    if (!enabled || typeof window === "undefined") { clear(); return; }
    let frame = 0;
    const measure = () => {
      frame = 0;
      const scroll = list.querySelector<HTMLElement>(".advanced-grid-scroll");
      const shell = list.closest<HTMLElement>(".page-shell");
      if (!scroll || !shell || scroll.closest(".is-fullscreen")) { clear(); return; }
      const current = scroll.getBoundingClientRect().height;
      const slack = window.innerHeight - shell.getBoundingClientRect().bottom - BOTTOM_GAP;
      const next = Math.max(MIN_SCROLL, Math.floor(current + slack));
      if (Math.abs(next - current) < 2 && list.dataset.fill) return;
      list.style.setProperty("--list-fill-h", `${next}px`);
      list.dataset.fill = "";
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(measure); };
    schedule();
    window.addEventListener("resize", schedule);
    const shell = list.closest<HTMLElement>(".page-shell");
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    if (shell) observer?.observe(shell);
    const mutations = typeof MutationObserver === "undefined" ? null : new MutationObserver(schedule);
    mutations?.observe(list, { childList: true, subtree: true });
    return () => {
      window.removeEventListener("resize", schedule);
      observer?.disconnect();
      mutations?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      clear();
    };
  }, [listRef, enabled]);
}
