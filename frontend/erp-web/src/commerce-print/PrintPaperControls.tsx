import { ChevronDown, File, RectangleHorizontal, RectangleVertical, RotateCcw } from "lucide-react";
import { useId, useState } from "react";
import { defaultPrintPaper, isPrintPaper, printPaperMargins, printPaperSizes, type PrintMargins, type PrintPaper } from "./salesOrderDesign";
import { normalizePrintPaper, printMarginMax } from "./printPaperMargin";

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

export function PrintPaperControls({ paper, onChange, disabled, section = "size" }: { paper: PrintPaper | undefined; onChange: (value: PrintPaper | undefined) => void; disabled: boolean; section?: "size" | "margins" }) {
  const id = useId();
  const actual = paper ?? defaultPrintPaper;
  const margins = printPaperMargins(actual);
  const [sizeError, setSizeError] = useState("");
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
    onChange(normalizePrintPaper(value));
  };
  const setMargin = (side: keyof PrintMargins, value: number) => update({ ...actual, margins: { ...margins, [side]: value } });
  if (section === "margins") return <fieldset className="nx-print-margins" disabled={disabled} aria-label="Kenar boşlukları (mm)">
      <Measure label="Üst kenar (mm)" value={margins.topMm} onChange={value => setMargin("topMm", value)} min={0} max={printMarginMax(actual, "topMm")} disabled={disabled} />
      <Measure label="Sağ kenar (mm)" value={margins.rightMm} onChange={value => setMargin("rightMm", value)} min={0} max={printMarginMax(actual, "rightMm")} disabled={disabled} />
      <Measure label="Alt kenar (mm)" value={margins.bottomMm} onChange={value => setMargin("bottomMm", value)} min={0} max={printMarginMax(actual, "bottomMm")} disabled={disabled} />
      <Measure label="Sol kenar (mm)" value={margins.leftMm} onChange={value => setMargin("leftMm", value)} min={0} max={printMarginMax(actual, "leftMm")} disabled={disabled} />
      <button type="button" className="nx-print-margin-reset" onClick={() => update({ widthMm: actual.widthMm, heightMm: actual.heightMm })}>
        <RotateCcw size={12} aria-hidden="true" /><span>12 mm’ye dön</span>
      </button>
  </fieldset>;
  return <fieldset className="nx-print-page-controls" disabled={disabled} aria-label="Sayfa ayarları">
    <label className="nx-print-paper-choice is-size" data-custom={current === "custom" || undefined} title="Sayfa boyutu">
      <File size={13} aria-hidden="true" />
      <select aria-label="Sayfa boyutu" aria-describedby={id} value={current} onChange={event => {
      const choice = event.currentTarget.value;
      setChooseCustom(choice === "custom");
      if (choice !== "custom") update({ ...actual, ...dimensions(choice as PaperKind, direction) });
    }}>
      <option value="A5">A5</option><option value="A4">A4</option><option value="A3">A3</option>
      <option value="Letter">Letter</option><option value="custom">Özel ölçü</option>
      </select>
      <ChevronDown className="nx-print-select-chevron" size={13} aria-hidden="true" />
    </label>
    <label className="nx-print-paper-choice is-direction" title="Sayfa yönü">
      {direction === "portrait" ? <RectangleVertical size={13} aria-hidden="true" /> : <RectangleHorizontal size={13} aria-hidden="true" />}
      <select aria-label="Yön" value={direction} disabled={disabled || actual.widthMm === actual.heightMm} onChange={() => update({
      ...actual, widthMm: actual.heightMm, heightMm: actual.widthMm,
    })}><option value="portrait">Dikey</option><option value="landscape">Yatay</option></select>
      <ChevronDown className="nx-print-select-chevron" size={13} aria-hidden="true" />
    </label>
    {current === "custom" && <>
      <Measure label="Genişlik (mm)" value={actual.widthMm} disabled={disabled} onChange={widthMm => update({ ...actual, widthMm })} />
      <Measure label="Yükseklik (mm)" value={actual.heightMm} disabled={disabled} onChange={heightMm => update({ ...actual, heightMm })} />
    </>}
    <span id={id} className="nx-print-paper-dimensions">{actual.widthMm} × {actual.heightMm} mm</span>
    {sizeError && <span role="status" className="nx-print-paper-warning">{sizeError}</span>}
  </fieldset>;
}
