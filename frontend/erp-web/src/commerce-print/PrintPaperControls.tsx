import { useId, useState } from "react";
import { defaultPrintMargins, defaultPrintPaper, isPrintPaper, maximumPrintMarginMm, minimumPrintableMm, printMarginKeys, printPaperMargins, printPaperSizes, type PrintMargins, type PrintPaper } from "./salesOrderDesign";

type PaperKind = keyof typeof printPaperSizes;
type Direction = "portrait" | "landscape";
const dimensions = (kind: PaperKind, direction: Direction): PrintPaper => {
  const { short, long } = printPaperSizes[kind];
  return direction === "portrait" ? { widthMm: short, heightMm: long } : { widthMm: long, heightMm: short };
};

function Measure({ label, value, onChange, disabled, min = 100, max = 594 }: { label: string; value: number; onChange: (value: number) => void; disabled: boolean; min?: number; max?: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <label>{label} <input type="number" min={min} max={max} step={1} disabled={disabled}
    value={draft ?? value} onChange={event => setDraft(event.currentTarget.value)} onBlur={() => {
      const next = Number(draft);
      if (draft !== null && draft.trim() !== "" && Number.isInteger(next) && next >= min && next <= max) onChange(next);
      setDraft(null);
    }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} /></label>;
}

export function PrintPaperControls({ paper, onChange, disabled }: { paper: PrintPaper | undefined; onChange: (value: PrintPaper | undefined) => void; disabled: boolean }) {
  const id = useId();
  const actual = paper ?? defaultPrintPaper;
  const margins = printPaperMargins(actual);
  const [marginsOpen, setMarginsOpen] = useState(false);
  const [sizeError, setSizeError] = useState("");
  const marginsId = useId();
  const direction = actual.widthMm > actual.heightMm ? "landscape" : "portrait";
  const preset = (Object.keys(printPaperSizes) as PaperKind[]).find(key => {
    const expected = dimensions(key, direction);
    return expected.widthMm === actual.widthMm && expected.heightMm === actual.heightMm;
  }) ?? "custom";
  const [chooseCustom, setChooseCustom] = useState(false);
  const current = chooseCustom ? "custom" : preset;
  const update = (value: PrintPaper) => {
    if (!isPrintPaper(value)) { setSizeError("Bu sayfa boyutu için önce kenar boşluklarını azaltın."); return; }
    setSizeError("");
    const normalized = { ...value };
    if (normalized.margins && printMarginKeys.every(key => normalized.margins?.[key] === defaultPrintMargins[key])) delete normalized.margins;
    onChange(!normalized.margins && normalized.widthMm === defaultPrintPaper.widthMm && normalized.heightMm === defaultPrintPaper.heightMm ? undefined : normalized);
  };
  const setMargin = (side: keyof PrintMargins, value: number) => update({ ...actual, margins: { ...margins, [side]: value } });
  const max = (dimension: number, opposite: number) => Math.min(maximumPrintMarginMm, dimension - opposite - minimumPrintableMm);
  return <fieldset className="nx-print-page-controls" disabled={disabled} aria-label="Sayfa ayarları">
    <label htmlFor={id}>Sayfa boyutu</label>
    <select id={id} value={current} onChange={event => {
      const choice = event.currentTarget.value;
      setChooseCustom(choice === "custom");
      if (choice !== "custom") update({ ...actual, ...dimensions(choice as PaperKind, direction) });
    }}>
      <option value="A5">A5</option><option value="A4">A4</option><option value="A3">A3</option>
      <option value="Letter">Letter</option><option value="custom">Özel ölçü</option>
    </select>
    <label>Yön <select aria-label="Yön" value={direction} disabled={disabled || actual.widthMm === actual.heightMm} onChange={() => update({
      ...actual, widthMm: actual.heightMm, heightMm: actual.widthMm,
    })}><option value="portrait">Dikey</option><option value="landscape">Yatay</option></select></label>
    {current === "custom" && <>
      <Measure label="Genişlik (mm)" value={actual.widthMm} disabled={disabled} onChange={widthMm => update({ ...actual, widthMm })} />
      <Measure label="Yükseklik (mm)" value={actual.heightMm} disabled={disabled} onChange={heightMm => update({ ...actual, heightMm })} />
    </>}
    <output>{actual.widthMm} × {actual.heightMm} mm</output>
    <button type="button" className="secondary nx-print-margins-toggle" aria-expanded={marginsOpen} aria-controls={marginsId}
      onClick={() => setMarginsOpen(open => !open)}>Kenar boşlukları</button>
    {marginsOpen && <div className="nx-print-margins" id={marginsId} role="group" aria-label="Kenar boşlukları (mm)">
      <Measure label="Üst kenar (mm)" value={margins.topMm} onChange={value => setMargin("topMm", value)} min={0} max={max(actual.heightMm, margins.bottomMm)} disabled={disabled} />
      <Measure label="Sağ kenar (mm)" value={margins.rightMm} onChange={value => setMargin("rightMm", value)} min={0} max={max(actual.widthMm, margins.leftMm)} disabled={disabled} />
      <Measure label="Alt kenar (mm)" value={margins.bottomMm} onChange={value => setMargin("bottomMm", value)} min={0} max={max(actual.heightMm, margins.topMm)} disabled={disabled} />
      <Measure label="Sol kenar (mm)" value={margins.leftMm} onChange={value => setMargin("leftMm", value)} min={0} max={max(actual.widthMm, margins.rightMm)} disabled={disabled} />
      <button type="button" onClick={() => update({ widthMm: actual.widthMm, heightMm: actual.heightMm })}>12 mm’ye dön</button>
    </div>}
    {sizeError && <span role="status" className="nx-print-paper-warning">{sizeError}</span>}
  </fieldset>;
}
