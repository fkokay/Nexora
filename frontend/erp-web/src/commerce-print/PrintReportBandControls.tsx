import { PrintBandCellFields } from "./PrintPageBandControls";
import { printReportBandLabels, printReportBandMax, printReportBandMin, type PrintReportBand, type PrintReportBandKind } from "./printReportBands";

export function PrintReportBandControls({ kind, value, disabled, onChange, onSubBand }: {
  kind: PrintReportBandKind; value: PrintReportBand; disabled: boolean; onChange: (value?: PrintReportBand) => void; onSubBand: () => void;
}) {
  const label = printReportBandLabels[kind];
  return <section className="nx-print-group-band-inspector" aria-label={label + " özellikleri"} data-print-report-band-editor={kind}>
    <fieldset className="nx-print-rows-inspector" disabled={disabled}>
      <legend>{label}</legend>
      <small>{kind === "header" ? "Raporun başında bir kez basılır." : "Raporun sonunda bir kez basılır."}</small>
      <label>Yükseklik (mm)<input aria-label="Rapor bandı yüksekliği (mm)" type="number" key={value.heightMm}
        min={printReportBandMin} max={printReportBandMax} step={1} defaultValue={value.heightMm} onBlur={event => {
          const heightMm = event.currentTarget.valueAsNumber;
          if (Number.isInteger(heightMm) && heightMm >= printReportBandMin && heightMm <= printReportBandMax) onChange({ ...value, heightMm });
          else event.currentTarget.value = String(value.heightMm);
        }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} /></label>
      <PrintBandCellFields cells={value.cells} onCells={cells => onChange(Object.keys(cells).length ? { ...value, cells } : undefined)} />
      {kind === "footer" && <label className="nx-print-rows-check"><input type="checkbox" checked={value.newPage === true}
        onChange={event => {
          const next = { ...value };
          if (event.currentTarget.checked) next.newPage = true; else delete next.newPage;
          onChange(next);
        }} /> Rapor altlığını yeni sayfadan başlat</label>}
      {kind === "footer" && <label className="nx-print-rows-check"><input type="checkbox" checked={value.printAtBottom === true}
        onChange={event => {
          const next = { ...value };
          if (event.currentTarget.checked) next.printAtBottom = true; else delete next.printAtBottom;
          onChange(next);
        }} /> Sayfanın altında yazdır</label>}
      <button type="button" className="secondary" onClick={onSubBand}>{value.subBand ? "Alt bant özellikleri" : "Alt bant ekle"}</button>
      <button type="button" className="secondary" onClick={() => onChange()}>{label} bandını kaldır</button>
    </fieldset>
  </section>;
}
