import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PrintPageNumbering } from "./printPageNumbering";
import { physicalPrintDocument } from "./physicalPrintDocument";
import type { RunningHeaderAlignment } from "./printRunningHeader";
import { paginateFreeBandPreview } from "./paginateFreeBandPreview";
import { fitPrintLabels } from "./printLabelFit";
import type { PrintPaper } from "./salesOrderDesign";
import "./freeBandPaginatedPreview.css";

export function FreeBandPaginatedPreview({ html, paper, numbering, runningHeader, runningFooter, physical = false, headerAlign, printFrame, onPrintReady }: { html: string; paper: PrintPaper; numbering?: PrintPageNumbering; runningHeader?: string; runningFooter?: string; physical?: boolean; headerAlign?: RunningHeaderAlignment;
  printFrame?: RefObject<HTMLIFrameElement | null>; onPrintReady?: () => void }) {
  const probe = useRef<HTMLIFrameElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const jumpFocus = useRef<string | null>(null);
  const [ready, setReady] = useState<string | null>(null);
  const [result, setResult] = useState<{ html: string; pages: string[] | null }>();
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (ready !== html) return;
    const container = surface.current;
    if (!container) return;
    let disposed = false;
    let measured = false;
    const measure = () => {
      if (measured || !container.clientWidth) return; // Designer "Tasarım" hides this panel initially.
      const doc = probe.current?.contentDocument;
      if (!doc?.body) return;
      measured = true;
      const complete = () => {
        if (disposed) return;
        setResult({ html, pages: paginateFreeBandPreview(doc, paper, numbering, runningHeader, runningFooter, physical ? { headerAlign } : undefined) });
        setIndex(0);
      };
      if (doc.fonts?.status === "loading") void doc.fonts.ready.then(complete, complete);
      else complete();
    };
    measure();
    const resize = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    resize?.observe(container);
    return () => { disposed = true; resize?.disconnect(); };
  }, [html, paper, ready, numbering, runningHeader, runningFooter, physical, headerAlign]);

  const pages = result?.html === html ? result.pages : undefined;
  const printHtml = useMemo(() => physical && printFrame && pages ? physicalPrintDocument(pages, paper) : undefined, [pages, paper, physical, printFrame]);
  const current = pages ? Math.min(index, pages.length - 1) : 0;
  const count = pages?.length ?? 0;
  return <div className="nx-free-band-preview" ref={surface}>
    {printHtml && <iframe className="nx-free-band-preview__probe" title="Baskıya hazır sayfalar" ref={printFrame}
      aria-hidden="true" tabIndex={-1} sandbox="allow-same-origin allow-modals" onLoad={onPrintReady}
      style={{ width: paper.widthMm + "mm", height: paper.heightMm + "mm" }} srcDoc={printHtml} />}
    <iframe className="nx-free-band-preview__probe" ref={probe} srcDoc={html} title="Sayfa ölçümü"
      aria-hidden="true" tabIndex={-1} sandbox="allow-same-origin" style={{ width: paper.widthMm + "mm", height: paper.heightMm + "mm" }}
      onLoad={() => setReady(html)} />
    {pages && <div className="nx-free-band-preview__toolbar">
      <div className="nx-free-band-preview__nav" role="group" aria-label="Önizleme sayfaları">
        <button type="button" className="secondary icon-button" aria-label="Önceki sayfa" disabled={current === 0} onClick={() => setIndex(current - 1)}><ChevronLeft size={16} aria-hidden="true" /></button>
        <span role="status" aria-live="polite">Sayfa {current + 1} / {count}</span>
        <button type="button" className="secondary icon-button" aria-label="Sonraki sayfa" disabled={current >= count - 1} onClick={() => setIndex(current + 1)}><ChevronRight size={16} aria-hidden="true" /></button>
      </div>
      <small>{physical ? "Önizleme ve PDF aynı sayfa düzenini kullanır." : "Önizleme yerleşimi yaklaşık olabilir. Kesin sayfa sonları Yazdır / PDF çıktısındadır."}</small>
    </div>}
    {pages?.some(page => page.includes('data-print-fit-result="unfit"')) && <p role="status">Bazı etiketler 6 puntoyla da kutuya sığmadı. Baskı Kontrolü’nden ilgili kutuyu büyütebilirsiniz.</p>}
    {pages?.some(page => page.includes('data-print-height-result="blocked"')) && <p role="status">Bazı etiketler için yeterli boşluk yok. Baskı Kontrolü’nden yerleşimi inceleyebilirsiniz.</p>}
    {pages === undefined && <p role="status">Sayfalar hazırlanıyor…</p>}
    {pages === null && <p role="status">{physical ? "Bir bölüm sayfaya sığmadı. Yazdırmadan önce düzeni veya kâğıt boyutunu değiştirin." : "Bu belge kesintisiz önizleniyor. Sayfa sonlarını PDF çıktısında görebilirsiniz."}</p>}
    {pages !== undefined && <div className="nx-free-band-preview__scroll">
      <iframe key={current} className="nx-free-band-preview__page" title="Belge baskı önizlemesi" sandbox="allow-same-origin"
        style={{ width: paper.widthMm + "mm", ...(pages ? { height: paper.heightMm + "mm" } : { minHeight: paper.heightMm + "mm" }) }}
        srcDoc={pages?.[current] ?? html} onLoad={event => {
          const document = event.currentTarget.contentDocument;
          if (!pages && document) fitPrintLabels(document);
          document?.querySelectorAll<HTMLAnchorElement>("[data-nx-contents-jump]").forEach(link => {
            const target = Number(link.dataset.nxContentsJump);
            if (!Number.isInteger(target) || target <= 0 || target >= count) return;
            link.onclick = click => {
              click.preventDefault();
              jumpFocus.current = link.getAttribute("href")?.slice(1) || "";
              setIndex(target);
            };
          });
          if (jumpFocus.current !== null) {
            const id = jumpFocus.current;
            jumpFocus.current = null;
            const target = document?.getElementById(id) ?? document?.querySelector("main");
            target?.setAttribute("tabindex", "-1");
            target?.focus({ preventScroll: true });
            if (id.startsWith("nx-contents-bookmark-")) target?.scrollIntoView({ block: "nearest" });
          }
        }} />
    </div>}
  </div>;
}
