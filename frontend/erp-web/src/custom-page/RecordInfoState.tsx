import type { CSSProperties } from "react";
import { Boxes, Images, Ruler, SlidersHorizontal } from "lucide-react";

const icons = { units: Ruler, variants: Boxes, fields: SlidersHorizontal, images: Images };

export function RecordInfoState({ icon, title, message, style }: {
  icon: keyof typeof icons; title: string; message: string; style?: CSSProperties;
}) {
  const Icon = icons[icon];
  return <section className="tenant-page-block record-info-state" aria-label={title} style={style}>
    <span className="record-info-state__icon" aria-hidden="true"><Icon size={18} strokeWidth={1.75} /></span>
    <div><h3>{title}</h3><p>{message}</p></div>
  </section>;
}
