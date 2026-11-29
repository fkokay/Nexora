import { createContext, useContext, type ReactNode } from "react";
import "./component-panel.css";

/** Panelin sahibi (TemplateInspector) başlık için seçili bileşenin tür adını ve ⋯ menüsünü verir; panel bileşenleri tek tek taşımaz. */
export const InspectorContext = createContext<{ menu?: ReactNode; typeName?: string }>({});

export const INSPECTOR_SECTIONS = ["Ne gösterir", "Davranış", "Görünüm", "Gelişmiş"] as const;

/** Sağ paneldeki bileşenlerin ortak, tek sütunlu iskeleti. */
export function InspectorShell({ label, labelName = "Etiket", onRename, type, icon, what, behavior, appearance, advanced, menu, disabled, labelMaxLength }: {
  label: string; labelName?: string; onRename?: (value: string) => void; type: string; icon?: ReactNode;
  disabled?: boolean; labelMaxLength?: number;
  what?: ReactNode; behavior?: ReactNode; appearance?: ReactNode; advanced?: ReactNode; menu?: ReactNode;
}) {
  const context = useContext(InspectorContext);
  const pill = context.typeName ?? type;
  const menuNode = menu ?? context.menu;
  return <div className="cpanel cpanel-inspector" data-inspector-shell>
    <header className="cpanel-head cpanel-inspector-head">
      <span className="cpanel-inspector-icon" aria-hidden="true">{icon ?? "◇"}</span>
      {onRename ? <label className="cpanel-inspector-label"><span className="sr-only">{labelName}</span><input aria-label={labelName} value={label} maxLength={labelMaxLength} disabled={disabled} onChange={(event) => onRename(event.target.value)} /></label>
        : <div className="cpanel-title"><b>{label}</b></div>}
      <span className="cpanel-kind-pill">{pill}</span>{menuNode}
    </header>
    <section className="cpanel-sec" data-inspector-section="what"><h4>Ne gösterir</h4>{what}</section>
    <section className="cpanel-sec" data-inspector-section="behavior"><h4>Davranış</h4>{behavior}</section>
    <section className="cpanel-sec" data-inspector-section="appearance"><details><summary>Görünüm</summary><div className="cpanel-body">{appearance}</div></details></section>
    <section className="cpanel-sec" data-inspector-section="advanced"><details><summary>Gelişmiş</summary><div className="cpanel-body">{advanced}</div></details></section>
  </div>;
}

export function InspectorAdvanced({ children }: { children?: ReactNode }) {
  return <div className="cpanel-advanced">{children}</div>;
}
