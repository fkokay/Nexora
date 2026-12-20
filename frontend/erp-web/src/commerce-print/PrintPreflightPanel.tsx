import { useRef, useState } from "react";
import { ArrowRight, CircleAlert, CircleCheck, Maximize2 } from "lucide-react";
import { fitPrintLabels } from "./printLabelFit";
import { printLabelSheetReview } from "./printLabelSheetReview";
import { paginateFreeBandPreview } from "./paginateFreeBandPreview";
import { findPrintOverflow, findPrintShapeOverlaps, findPrintTextCollisions, measurePrintFit, type PrintFitSize, type PrintOverflowFinding } from "./printPreflight";
import type { PrintPaper } from "./salesOrderDesign";

export function PrintPreflightPanel({ html, paper, label, onSelect, canFit, onFit }: {
  html: string; paper: PrintPaper; label: (finding: PrintOverflowFinding) => string; onSelect: (finding: PrintOverflowFinding) => void;
  canFit: (id: string) => boolean; onFit: (id: string, size: PrintFitSize) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [fitMessage, setFitMessage] = useState("");
  const [result, setResult] = useState<{ html: string; findings: PrintOverflowFinding[]; collisions: [string, string][]; shapeOverlaps: [string, string][] }>();
  const measured = result?.html === html ? result : undefined;
  const findings = measured?.findings;
  const collisions = measured?.collisions ?? [];
  const shapeOverlaps = measured?.shapeOverlaps ?? [];
  return <section className="nx-print-studio-properties nx-print-preflight" aria-label="Baskı kontrolü sonuçları">
    <h3>Baskı kontrolü</h3>
    <p>Bu belgenin gerçek değerleriyle serbest alanlar, satır alanları ve tablo hücreleri ölçülür.</p>
    <div className="nx-print-preflight-probe" aria-hidden="true" inert>
      <iframe ref={frame} title="Baskı kontrolü ölçümü" tabIndex={-1} sandbox="allow-same-origin" srcDoc={html}
        style={{ width: paper.widthMm + "mm", height: paper.heightMm + "mm" }}
        onLoad={event => {
          const node = event.currentTarget;
          const doc = node.contentDocument;
          if (!doc?.querySelector("main")) return;
          const measure = () => {
            if (frame.current !== node || node.contentDocument !== doc || node.getAttribute("srcdoc") !== html) return;
            const labels = [...doc.querySelectorAll<HTMLElement>("[data-text-box]:is([data-print-label-height],[data-print-fit-text])")];
            const review = printLabelSheetReview();
            const sheets = labels.length ? paginateFreeBandPreview(doc, paper, undefined, undefined, undefined, { measureSheet: review.measure }) : null;
            if (sheets) review.project(labels);
            fitPrintLabels(doc);
            const findings = findPrintOverflow(doc);
            setResult({ html, findings: sheets ? review.merge(findings) : findings, collisions: findPrintTextCollisions(doc), shapeOverlaps: findPrintShapeOverlaps(doc) });
          };
          if (doc.fonts?.status === "loading") void doc.fonts.ready.then(measure, measure); else measure();
        }} />
    </div>
    {fitMessage && <p role="status">{fitMessage}</p>}
    {findings === undefined ? <p role="status">Alanlar ölçülüyor…</p> : findings.length === 0
      ? collisions.length === 0 && shapeOverlaps.length === 0 && <p className="nx-print-preflight-summary" role="status"><CircleCheck size={16} aria-hidden="true" /> Bu belgede taşan alan bulunmadı.</p>
      : <>
        <p className="nx-print-preflight-summary" role="status"><CircleAlert size={16} aria-hidden="true" /> {findings.length} alanda taşma var.</p>
        <ul>
          {findings.map(finding => <li key={(finding.column ? finding.column.part : finding.row ? "row:" : "page:") + ":" + finding.id}>
            <button type="button" className="secondary" onClick={() => onSelect(finding)}>
              <span><strong>{label(finding)}</strong><small>{finding.horizontal && finding.vertical ? "Genişlik ve yükseklik yetmiyor" : finding.horizontal ? "Genişlik yetmiyor" : "Yükseklik yetmiyor"}</small>
                {finding.pages && <small>Sayfalar: {finding.pages.samples.join(", ")}{finding.pages.count > finding.pages.samples.length ? " ve " + (finding.pages.count - finding.pages.samples.length) + " diğer" : ""}</small>}
                {(finding.row || finding.column?.part === "body") && (() => {
                  const rows = finding.row ?? finding.column!;
                  return <small>Satırlar: {rows.samples.join(", ")}{rows.count > rows.samples.length ? " ve " + (rows.count - rows.samples.length) + " diğer" : ""}</small>;
                })()}</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
            {!finding.row && !finding.column && canFit(finding.id) && <button type="button" className="secondary nx-print-preflight-fit"
              onClick={() => {
                setFitMessage("");
                const doc = frame.current?.contentDocument;
                const size = doc && measurePrintFit(doc, finding.id);
                if (!size) { setFitMessage("Kutuyu burada büyütmek için yeterli alan yok. Alanı seçip boşluk açın."); return; }
                onFit(finding.id, size);
              }}><Maximize2 size={14} aria-hidden="true" /> Kutuyu büyüt</button>}
          </li>)}
        </ul>
      </>}
    {collisions.length > 0 && <>
      <p className="nx-print-preflight-summary" role="status"><CircleAlert size={16} aria-hidden="true" /> {collisions.length} alan çiftinde metin üst üste geliyor.</p>
      <ul aria-label="Üst üste gelen metinler">
        {collisions.map(pair => <li key={JSON.stringify(pair)}>
          {pair.map(id => {
            const field = { id, horizontal: false, vertical: false };
            return <button key={id} type="button" className="secondary" onClick={() => onSelect(field)}>
              <strong>{label(field)}</strong><ArrowRight size={15} aria-hidden="true" />
            </button>;
          })}
        </li>)}
      </ul>
    </>}
    {shapeOverlaps.length > 0 && <>
      <p className="nx-print-preflight-summary" role="status"><CircleAlert size={16} aria-hidden="true" />
        {" "}{shapeOverlaps.length} şekil çifti üst üste geliyor. Yerleşimi gözden geçirin.</p>
      <ul aria-label="Üst üste gelen şekiller">
        {shapeOverlaps.map(pair => <li key={JSON.stringify(pair)}>
          {pair.map(id => {
            const field = { id, horizontal: false, vertical: false };
            return <button key={id} type="button" className="secondary" onClick={() => onSelect(field)}>
              <strong>{label(field)}</strong><ArrowRight size={15} aria-hidden="true" />
            </button>;
          })}
        </li>)}
      </ul>
    </>}
  </section>;
}
