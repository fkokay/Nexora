import { PrintBandCellFields } from "./PrintPageBandControls";
import { printReportBandLabels, printReportBandMax, printReportBandMin, reportSubBandConditions,
  type PrintReportBandKind, type PrintReportSubBand } from "./printReportBands";

export function PrintReportSubBandControls({ kind, value, disabled, visible, onChange }: {
  kind: PrintReportBandKind; value: PrintReportSubBand; disabled: boolean; visible: boolean;
  onChange: (value?: PrintReportSubBand) => void;
}) {
  const label = printReportBandLabels[kind] + " alt bandı";
  return <section className="nx-print-group-band-inspector" aria-label={label + " özellikleri"} data-print-report-sub-band-editor={kind}>
    <fieldset className="nx-print-rows-inspector" disabled={disabled}>
      <legend>{label}</legend>
      <label>Baskı koşulu<select aria-label="Alt bant baskı koşulu" value={value.when} onChange={event => {
        const next = event.currentTarget.value;
        if (Object.hasOwn(reportSubBandConditions, next)) onChange({ ...value, when: next as PrintReportSubBand["when"] });
      }}>{Object.entries(reportSubBandConditions).map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></label>
      <label>Yükseklik (mm)<input aria-label="Alt bant yüksekliği (mm)" type="number" key={value.heightMm}
        min={printReportBandMin} max={printReportBandMax} step={1} defaultValue={value.heightMm}
        onBlur={event => {
          const heightMm = event.currentTarget.valueAsNumber;
          if (Number.isInteger(heightMm) && heightMm >= printReportBandMin && heightMm <= printReportBandMax)
            onChange({ ...value, heightMm });
          else event.currentTarget.value = String(value.heightMm);
        }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} /></label>
      <PrintBandCellFields cells={value.cells} onCells={cells => onChange(Object.keys(cells).length ? { ...value, cells } : undefined)} />
      <small>Üst bantla aynı sayfada kalır; koşul sağlanmazsa boşluk bırakmaz.</small>
      {!visible && <p role="status">Bu sipariş koşulu sağlamıyor. Alt bant tasarımda görünür, baskıya girmez.</p>}
      <button type="button" className="secondary" onClick={() => onChange()}>Alt bandı kaldır</button>
    </fieldset>
  </section>;
}
