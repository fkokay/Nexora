import { useId, type ReactNode } from "react";
import { Circle, Diamond, Minus, Square, Trash2, Triangle } from "lucide-react";
import { defaultShapeStroke, isPrintShapeKind, printShapeKinds, printShapeLabels, type PrintShape } from "./printShapes";

export function PrintShapeInspector({ shape, disabled, positionLocked, coordinates, change, behavior, remove }: {
  shape: PrintShape; disabled: boolean; positionLocked?: boolean; coordinates: ReactNode; behavior?: ReactNode;
  change: (shape: PrintShape, group?: string) => void; remove: () => void;
}) {
  const id = useId();
  const Icon = { line: Minus, rectangle: Square, ellipse: Circle, triangle: Triangle, diamond: Diamond }[shape.kind];
  return <section className="nx-print-title-inspector" aria-labelledby={id}>
    <header className="nx-print-title-heading"><span className="nx-print-title-icon" aria-hidden="true"><Icon size={17} /></span>
      <div><h3 id={id}>{printShapeLabels[shape.kind]}</h3><p>{shape.totalAnchor ? "Toplam çizgisi · Taşıyınca serbestleşir" : "Baskı şekli"}</p></div>
    </header>
    {behavior}
    <div className="nx-print-coordinate-form" aria-label="Şekil görünümü">
      {shape.kind !== "line" && <label>Şekil türü
        <select aria-label="Şekil türü" disabled={disabled} value={shape.kind} onChange={event => {
          const kind = event.currentTarget.value;
          if (isPrintShapeKind(kind) && kind !== "line") change({ ...shape, kind });
        }}>{printShapeKinds.filter(kind => kind !== "line").map(kind => <option key={kind} value={kind}>{printShapeLabels[kind]}</option>)}</select>
      </label>}
      <label>Çizgi rengi <input type="color" aria-label="Çizgi rengi" disabled={disabled} value={shape.stroke ?? defaultShapeStroke}
        onChange={event => change({ ...shape, stroke: event.target.value }, shape.id + ":stroke")} /></label>
      <label>Çizgi kalınlığı (pt) <select aria-label="Çizgi kalınlığı (pt)" disabled={disabled} value={shape.strokePt ?? 1} onChange={event => change({ ...shape, strokePt: Number(event.target.value) })}>
        {Array.from({ length: 24 }, (_, i) => (i + 1) / 4).map(pt => <option key={pt} value={pt}>{pt}</option>)}
      </select></label>
      {shape.kind !== "line" && <>
        <label><input type="checkbox" disabled={disabled} checked={!!shape.fill} onChange={event => {
          const next = { ...shape };
          if (event.target.checked) next.fill = "#F8F9FA"; else delete next.fill;
          change(next);
        }} /> Dolgu göster</label>
        {shape.fill && <label>Dolgu rengi <input type="color" aria-label="Dolgu rengi" disabled={disabled} value={shape.fill}
          onChange={event => change({ ...shape, fill: event.target.value }, shape.id + ":fill")} /></label>}
      </>}
    </div>
    <div className="nx-print-title-geometry"><h4>Konum ve boyut</h4>{coordinates}</div>
    <button type="button" className="secondary nx-print-delete-field" disabled={disabled || positionLocked} onClick={remove}><Trash2 size={14} aria-hidden="true" /> Şekli sil</button>
  </section>;
}
