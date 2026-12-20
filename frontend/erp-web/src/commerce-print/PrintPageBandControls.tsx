import { useState } from "react";
import type { PrintPaper } from "./salesOrderDesign";
import { defaultPrintPageSubBand, maxAvailablePageBandMm, maxAvailablePageSubBandMm, minPageBandMm, pageSubBandConditions,
  printBandSlots, printBandSources, printMarginBand, validPageBandText, printPageBandLabels, isPageBandPrintOn, pageBandPrintOn,
  type PrintBandCell, type PrintPageBand, type PrintPageBandKind, type PrintPageBands, type PrintPageSubBand } from "./printPageBands";

const labels = { ...printPageBandLabels, left: "Sol", center: "Orta", right: "Sağ" };
export function PrintPageBandControls({ value, paper, disabled, onChange, kind }: {
  kind: PrintPageBandKind;
  value?: PrintPageBands; paper?: PrintPaper; disabled: boolean; onChange: (bands?: PrintPageBands) => void;
}) {
  const [childOpen, setChildOpen] = useState(false);
  function update(kind: PrintPageBandKind, band?: PrintPageBand) {
    const next = { ...value };
    if (band && Object.keys(band.cells).length) next[kind] = band;
    else delete next[kind];
    onChange(Object.keys(next).length ? next : undefined);
  }
  const band = value?.[kind];
  if (!band) return null;
  const max = maxAvailablePageBandMm(kind, paper, value);
  const subMax = maxAvailablePageSubBandMm(kind, paper, value);
  const sub = band.subBand;
  function writeSub(next?: PrintPageSubBand) {
    if (!band) return;
    if (next && Object.keys(next.cells).length) update(kind, { ...band, subBand: next });
    else {
      const { subBand: _removed, ...rest } = band;
      update(kind, rest);
      setChildOpen(false);
    }
  }
  return <section className="nx-print-group-band-inspector" aria-label={labels[kind] + " özellikleri"} data-print-page-band-editor={kind}>
      <fieldset className="nx-print-rows-inspector" disabled={disabled}>
        <legend>{labels[kind]}</legend>
        {!printMarginBand(kind) && <label>Yazdırılacağı sayfalar<select aria-label="Yazdırılacağı sayfalar" value={band.printOn ?? ""} onChange={event => {
          const next = { ...band }, setting = event.currentTarget.value;
          if (isPageBandPrintOn(setting)) next.printOn = setting; else delete next.printOn;
          update(kind, next);
        }}><option value="">Tüm belge sayfaları</option>{Object.entries(pageBandPrintOn).map(([key, label]) =>
          <option value={key} key={key}>{label}</option>)}</select></label>}
          <label>Yükseklik (mm)<input aria-label="Bant yüksekliği (mm)" type="number" key={band.heightMm} min={minPageBandMm} max={max} step={1}
            defaultValue={band.heightMm} onBlur={e => {
              const height = e.currentTarget.valueAsNumber;
              if (!Number.isInteger(height) || height < minPageBandMm || height > max) e.currentTarget.value = String(band.heightMm);
              else if (height !== band.heightMm) update(kind, { ...band, heightMm: height });
            }} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} /></label>
          <PrintBandCellFields cells={band.cells} onCells={cells => update(kind, { ...band, cells })} />
          <button type="button" className="secondary" onClick={() => update(kind)}>{labels[kind]} bandını kaldır</button>
        <small>Bu kenar boşluğunda en fazla {max} mm. Uzun değerler sütuna sığacak şekilde kısaltılır.</small>
        {!printMarginBand(kind) && (sub ? <details className="nx-print-inspector-group nx-print-property-section" open={childOpen}
          onToggle={event => setChildOpen(event.currentTarget.open)}>
          <summary>{labels[kind]} alt bandı</summary>
          <fieldset className="nx-print-rows-inspector" aria-label={labels[kind] + " alt bandı özellikleri"}>
            <legend>Alt bant</legend>
            <label>Gösterim koşulu<select aria-label="Alt bant gösterim koşulu" value={sub.when}
              onChange={event => writeSub({ ...sub, when: event.currentTarget.value as PrintPageSubBand["when"] })}>
              {Object.entries(pageSubBandConditions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            <label>Yükseklik (mm)<input aria-label="Alt bant yüksekliği (mm)" type="number" key={sub.heightMm}
              min={minPageBandMm} max={subMax} step={1} defaultValue={sub.heightMm} onBlur={event => {
                const heightMm = event.currentTarget.valueAsNumber;
                if (!Number.isInteger(heightMm) || heightMm < minPageBandMm || heightMm > subMax) event.currentTarget.value = String(sub.heightMm);
                else if (heightMm !== sub.heightMm) writeSub({ ...sub, heightMm });
              }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} /></label>
            <PrintBandCellFields cells={sub.cells} onCells={cells => writeSub({ ...sub, cells })} />
            <button type="button" className="secondary" onClick={() => writeSub()}>Alt bandı kaldır</button>
            <small>Alt bant, koşulu sağlandığında üst bandıyla aynı sayfalarda görünür. Kenar boşluğu değişmez.</small>
          </fieldset>
        </details> : <button type="button" className="secondary" disabled={subMax < minPageBandMm}
          title={subMax < minPageBandMm ? "Kenar boşluğunu artırın." : undefined} onClick={() => {
            writeSub(defaultPrintPageSubBand());
            setChildOpen(true);
          }}>Alt bant ekle</button>)}
      </fieldset>
  </section>;
}

export function PrintBandCellFields({ cells, onCells }: { cells: PrintPageBand["cells"]; onCells: (cells: PrintPageBand["cells"]) => void }) {
  return <>
          {printBandSlots.map(slot => {
            const cell = cells[slot];
            return <div key={slot} className="nx-print-rows-form">
              <label>{labels[slot]} alan<select aria-label={labels[slot] + " alan"} value={cell?.source ?? ""} onChange={e => {
                const source = e.currentTarget.value as PrintBandCell["source"] | "";
                const next = { ...cells };
                if (!source) delete next[slot];
                else next[slot] = source === "text" ? { source, text: "Metin" } : { source };
                onCells(next);
              }}><option value="">Boş</option>{Object.entries(printBandSources).map(([key,label]) =>
                <option key={key} value={key}>{label}</option>)}</select></label>
              {cell?.source === "text" && <label>{labels[slot]} metin<input aria-label={labels[slot] + " metin"} key={cell.text} defaultValue={cell.text} maxLength={64}
                onBlur={e => {
                  const text = e.currentTarget.value.trim();
                  if (!validPageBandText(text)) e.currentTarget.value = cell.text;
                  else if (text !== cell.text) onCells({ ...cells, [slot]: { source: "text", text } });
                }} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} /></label>}
            </div>;
          })}
  </>;
}
