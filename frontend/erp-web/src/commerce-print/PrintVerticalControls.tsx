import "./print-vertical-controls.css";
import { ArrowDown, ArrowUp } from "lucide-react";
import { printAreaMm, salesOrderColumns, type PrintPaper } from "./salesOrderDesign";
import { defaultVerticalPrint, maxVerticalFields, maxVerticalTotalWidthMm, minVerticalTotalWidthMm, validVerticalPrint, verticalPrintFields, verticalSummaryWidthMm, verticalTotalOptions, verticalTotalWidthMm, type VerticalPrint } from "./printVerticalRows";

export function PrintVerticalControls({ value, paper, disabled, onChange }: {
  value?: VerticalPrint; paper?: PrintPaper; disabled: boolean; onChange: (value: VerticalPrint) => void;
}) {
  const width = printAreaMm(paper).widthMm;
  const base: VerticalPrint = value ?? (width >= 89 ? defaultVerticalPrint
    : { ...defaultVerticalPrint, headerMm: 20, detailMm: 24, total: "none" });
  const fits = validVerticalPrint({ ...base, enabled: true }, paper);
  const change = (data: Partial<VerticalPrint>) => {
    const next = { ...base, ...data };
    if (validVerticalPrint(next, paper)) onChange(next);
  };
  const measure = (id: "headerMm" | "detailMm" | "totalMm", label: string, min: number, max: number) =>
    <label>{label}<input aria-label={label} key={base[id] ?? verticalTotalWidthMm} type="number" min={min} max={max} step={1} defaultValue={base[id] ?? verticalTotalWidthMm}
      onBlur={event => {
        const next = event.currentTarget.valueAsNumber;
        if (!Number.isInteger(next) || next < min || next > max) event.currentTarget.value = String(base[id] ?? verticalTotalWidthMm);
        else if (next !== base[id]) change({ [id]: next });
      }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} /></label>;
  const totalWidth = verticalSummaryWidthMm(base);
  const shift = (index: number, offset: number) => {
    const fields = [...base.fields], target = index + offset;
    if (target < 0 || target >= fields.length) return;
    [fields[index], fields[target]] = [fields[target]!, fields[index]!];
    change({ fields });
  };
  return <details className="nx-print-property-section" open data-print-band-panel="vertical">
    <summary>Dikey bantlar</summary>
    <fieldset className="nx-print-rows-inspector" disabled={disabled}>
      <legend className="sr-only">Dikey bant özellikleri</legend>
      <p>Dikey düzende her kalem bir sütundur. Yatay düzenin ayarları silinmez.</p>
      <label>Kalem düzeni<select aria-label="Kalem düzeni" value={base.enabled && value ? "vertical" : "horizontal"}
        onChange={event => change({ enabled: event.currentTarget.value === "vertical" })}>
        <option value="horizontal">Yatay (mevcut satır düzeni)</option>
        <option value="vertical" disabled={!fits}>Dikey (kalemler yan yana)</option>
      </select></label>
      {value && <>
        {!fits && <small>Genişlikleri küçültün veya daha geniş kâğıt seçin.</small>}
        <label>Yerleşim<select aria-label="Dikey yerleşim" value={base.flow} onChange={e => change({ flow: e.currentTarget.value as VerticalPrint["flow"] })}>
          <option value="acrossThenDown">Yan yana, yer varsa alta devam et</option>
          <option value="acrossOnly">Yan yana, sıra bitince yeni sayfa</option>
        </select></label>
        <div className="nx-print-rows-form">
          {measure("headerMm", "Dikey başlık genişliği (mm)", 20, base.enabled ? Math.min(80, width - base.detailMm - totalWidth) : 80)}
          {measure("detailMm", "Dikey detay genişliği (mm)", 24, base.enabled ? Math.min(120, width - base.headerMm - totalWidth) : 120)}
        </div>
        <label>Dikey toplam<select aria-label="Dikey toplam" value={base.total} onChange={e => change({ total: e.currentTarget.value as VerticalPrint["total"] })}>
          {Object.entries(verticalTotalOptions).map(([key,label]) => <option key={key} value={key}
            disabled={key !== "none" && base.enabled && base.headerMm + base.detailMm + (base.totalMm ?? verticalTotalWidthMm) > width}>{label}</option>)}
        </select></label>
        {base.total !== "none" && measure("totalMm", "Dikey toplam genişliği (mm)", minVerticalTotalWidthMm,
          base.enabled ? Math.min(maxVerticalTotalWidthMm, width - base.headerMm - base.detailMm) : maxVerticalTotalWidthMm)}
        <small>Dikey toplam seçilirse son kalemin yanına eklenir. Belge tutarları değişmez.</small>
        <label>Dikey alan ekle<select aria-label="Dikey alan ekle" value="" disabled={base.fields.length >= maxVerticalFields} onChange={e => {
          const id = verticalPrintFields.find(field => field === e.currentTarget.value);
          if (id && !base.fields.includes(id)) change({ fields: [...base.fields, id] });
        }}><option value="">Alan seç</option>{verticalPrintFields.filter(id => !base.fields.includes(id)).map(id =>
          <option key={id} value={id}>{salesOrderColumns[id]}</option>)}</select></label>
        <ul className="nx-print-vertical-fields">{base.fields.map((id,index) => <li key={id}>
          <span>{salesOrderColumns[id]}</span>
          <button type="button" className="secondary icon-button" aria-label={salesOrderColumns[id] + " yukarı"} disabled={index === 0} onClick={() => shift(index,-1)}><ArrowUp size={14} /></button>
          <button type="button" className="secondary icon-button" aria-label={salesOrderColumns[id] + " aşağı"} disabled={index === base.fields.length-1} onClick={() => shift(index,1)}><ArrowDown size={14} /></button>
          <button type="button" className="secondary" aria-label={salesOrderColumns[id] + " kaldır"} disabled={id==="item"} onClick={() => change({ fields: base.fields.filter(field => field !== id) })}>×</button>
        </li>)}</ul>
      </>}
    </fieldset>
  </details>;
}
