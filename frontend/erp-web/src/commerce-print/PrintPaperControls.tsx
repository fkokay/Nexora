import { useId, useState } from "react";
import { defaultPrintPaper, isPrintPaper, printPaperSizes, type PrintPaper } from "./salesOrderDesign";

type PaperKind = keyof typeof printPaperSizes;
type Direction = "portrait" | "landscape";
const dimensions = (kind: PaperKind, direction: Direction): PrintPaper => {
  const { short, long } = printPaperSizes[kind];
  return direction === "portrait" ? { widthMm: short, heightMm: long } : { widthMm: long, heightMm: short };
};

function Measure({ label, value, onChange, disabled }: { label: string; value: number; onChange: (value: number) => void; disabled: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <label>{label} <input type="number" min={100} max={594} step={1} disabled={disabled}
    value={draft ?? value} onChange={event => setDraft(event.currentTarget.value)} onBlur={() => {
      const next = Number(draft);
      if (draft !== null && Number.isInteger(next) && next >= 100 && next <= 594) onChange(next);
      setDraft(null);
    }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} /></label>;
}

export function PrintPaperControls({ paper, onChange, disabled }: { paper: PrintPaper | undefined; onChange: (value: PrintPaper | undefined) => void; disabled: boolean }) {
  const id = useId();
  const actual = paper ?? defaultPrintPaper;
  const direction = actual.widthMm > actual.heightMm ? "landscape" : "portrait";
  const preset = (Object.keys(printPaperSizes) as PaperKind[]).find(key => {
    const expected = dimensions(key, direction);
    return expected.widthMm === actual.widthMm && expected.heightMm === actual.heightMm;
  }) ?? "custom";
  const [chooseCustom, setChooseCustom] = useState(false);
  const current = chooseCustom ? "custom" : preset;
  const update = (value: PrintPaper) => {
    if (!isPrintPaper(value)) return;
    onChange(value.widthMm === defaultPrintPaper.widthMm && value.heightMm === defaultPrintPaper.heightMm ? undefined : value);
  };
  return <fieldset className="nx-print-page-controls" disabled={disabled} aria-label="Sayfa ayarları">
    <label htmlFor={id}>Sayfa boyutu</label>
    <select id={id} value={current} onChange={event => {
      const choice = event.currentTarget.value;
      setChooseCustom(choice === "custom");
      if (choice !== "custom") update(dimensions(choice as PaperKind, direction));
    }}>
      <option value="A5">A5</option><option value="A4">A4</option><option value="A3">A3</option>
      <option value="Letter">Letter</option><option value="custom">Özel ölçü</option>
    </select>
    <label>Yön <select aria-label="Yön" value={direction} disabled={disabled || actual.widthMm === actual.heightMm} onChange={() => update({
      widthMm: actual.heightMm, heightMm: actual.widthMm,
    })}><option value="portrait">Dikey</option><option value="landscape">Yatay</option></select></label>
    {current === "custom" && <>
      <Measure label="Genişlik (mm)" value={actual.widthMm} disabled={disabled} onChange={widthMm => update({ ...actual, widthMm })} />
      <Measure label="Yükseklik (mm)" value={actual.heightMm} disabled={disabled} onChange={heightMm => update({ ...actual, heightMm })} />
    </>}
    <output>{actual.widthMm} × {actual.heightMm} mm</output>
  </fieldset>;
}
