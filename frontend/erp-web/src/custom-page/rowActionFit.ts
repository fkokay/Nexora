import { useLayoutEffect, useState } from "react";

/**
 * Satır işlemleri sütununun genişliği. Izgara sabit yerleşimlidir (`table-layout: fixed`), bu yüzden sütun içeriğe göre
 * kendisi genişlemez: genişlik düğme etiketlerinden hesaplanır; listeye sığmayan düğmeler satırın "⋯" menüsüne taşınır.
 * Ölçüler `.tenant-page-row-action` (600 11.5px, 8px iç boşluk, 1px kenar, 4px sol aralık) ile uyumlu, biraz boldur.
 */
const BUTTON_CHROME = 24;
const MENU_WIDTH = 36;
const CELL_CHROME = 20;
/** "İşlemler" başlığının kesilmediği en dar sütun. */
const MIN_COLUMN_WIDTH = 96;
const SELECT_COLUMN_WIDTH = 34;

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Harf genişliği bol tahmin edilir: fazlası birkaç piksel boşluk, azı kesilen düğmedir. */
const charWidth = (char: string) => /[mwMW@%]/.test(char) ? 11.5 : /\p{Lu}/u.test(char) ? 8.8 : /[iıjl .,:;'|!]/.test(char) ? 4 : 6.8;
const buttonWidth = (label: string) => Math.ceil(sum(Array.from(label, charWidth))) + BUTTON_CHROME;

/**
 * `rows`: her satırın görünen eylem etiketleri. `available`: diğer sütunlardan listede kalan genişlik (ölçülemiyorsa null:
 * hepsi düğme). Her satırda en az ilk eylem düğme kalır. `inline[i]`: i. satırda düğme çizilecek eylem sayısı.
 */
export function fitRowActions(rows: string[][], available: number | null): { width: number; inline: number[] } {
  let widest = 0;
  const inline = rows.map((labels) => {
    const widths = labels.map(buttonWidth);
    let count = widths.length;
    let used = sum(widths);
    if (available !== null && count > 1 && used + CELL_CHROME > available) {
      let fit = 1;
      while (fit + 1 < count && sum(widths.slice(0, fit + 1)) + MENU_WIDTH + CELL_CHROME <= available) fit++;
      const withMenu = sum(widths.slice(0, fit)) + MENU_WIDTH;
      // Menü düğmelerin kendisinden dar değilse taşımanın anlamı yok.
      if (withMenu < used) { count = fit; used = withMenu; }
    }
    widest = Math.max(widest, used);
    return count;
  });
  return { width: Math.max(MIN_COLUMN_WIDTH, widest + CELL_CHROME), inline };
}

/**
 * Listede işlem sütununa kalan genişlik: kaydırma alanı eksi diğer sütunların (kullanıcının ayarladığı) genişlikleri.
 * Sütun gizleme/genişletme ızgaranın kendi durumudur, bu yüzden DOM izlenir. Yerleşim yoksa (0) null.
 */
export function useRowActionSpace(active: boolean): [(element: HTMLElement | null) => void, number | null] {
  const [wrap, setWrap] = useState<HTMLElement | null>(null);
  const [space, setSpace] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!active || !wrap) return;
    let observed: Element | null = null;
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => measure());
    function measure() {
      const scroll = wrap!.querySelector<HTMLElement>(".advanced-grid-scroll");
      if (scroll && scroll !== observed) { observed = scroll; resize?.observe(scroll); }
      if (!scroll || scroll.clientWidth <= 0) { setSpace(null); return; }
      let others = 0;
      scroll.querySelectorAll<HTMLTableCellElement>("table > thead > tr:last-child > th:not(.tenant-page-row-actions)").forEach((cell) => {
        others += cell.classList.contains("advanced-grid-select-cell") ? SELECT_COLUMN_WIDTH : parseFloat(cell.style.width) || 0;
      });
      setSpace(Math.floor(scroll.clientWidth - others));
    }
    const mutations = new MutationObserver(() => measure());
    mutations.observe(wrap, { subtree: true, childList: true, attributes: true, attributeFilter: ["style", "class"] });
    resize?.observe(wrap);
    measure();
    return () => { mutations.disconnect(); resize?.disconnect(); };
  }, [active, wrap]);
  return [setWrap, space];
}
