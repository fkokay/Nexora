import { useState, type Ref } from "react";
import { maxPrintSectionHeightMm, printHeightSections, type PrintHeightSection, type PrintSectionHeights } from "./printSectionHeights";

function HeightInput({ section, height, disabled, onChange }: {
  section: PrintHeightSection; height: number; disabled: boolean; onChange: (height: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return <label>{printHeightSections[section].label}
    <input data-section-height={section} type="number" aria-label={printHeightSections[section].label + " asgari yükseklik (mm)"}
      disabled={disabled} min={0} max={maxPrintSectionHeightMm} step={1}
      value={draft ?? height} onChange={event => setDraft(event.currentTarget.value)} onBlur={() => {
        if (draft !== null) {
          const value = draft.trim() === "" ? 0 : Number(draft);
          if (Number.isInteger(value) && value >= 0 && value <= maxPrintSectionHeightMm) onChange(value);
        }
        setDraft(null);
      }} onKeyDown={event => {
        if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
      }} />
  </label>;
}

export function PrintSectionHeightControls({ sections, heights, disabled, onChange, detailsRef }: {
  sections: readonly PrintHeightSection[]; heights?: PrintSectionHeights; disabled: boolean;
  onChange: (section: PrintHeightSection, height: number) => void; detailsRef: Ref<HTMLDetailsElement>;
}) {
  if (!sections.length) return null;
  return <details ref={detailsRef} className="nx-print-inspector-group">
    <summary>{sections.length === 1 ? "Yerleşim" : "Bölüm yükseklikleri"}</summary>
    <fieldset className="nx-print-height-inputs" disabled={disabled} aria-label="Bölüm asgari yükseklikleri (mm)">
      <p>{sections.length === 1 ? "Yüksekliği tuvalde bant çizgisinden de ayarlayabilirsiniz. 0 = Otomatik." : "0 = Otomatik. İçerik gerektiğinde bölüm büyür."}</p>
      {sections.map(section => <HeightInput key={section} section={section} height={heights?.[section] ?? 0}
        disabled={disabled} onChange={value => onChange(section, value)} />)}
    </fieldset>
  </details>;
}
