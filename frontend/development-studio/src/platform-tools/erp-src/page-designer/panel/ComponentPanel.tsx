import type { ReactNode } from "react";
import { InspectorShell } from "./InspectorShell";
import "./component-panel.css";

const TYPE_NAMES: Record<string, string> = { actionBar: "İşlem çubuğu", filterBar: "Süzgeç alanı", contextPanel: "Detay kartı", dialog: "Pencere", customFieldsBlock: "Özel alan bloğu", metric: "Gösterge", progress: "İlerleme göstergesi", badge: "Durum rozeti", dataTable: "Liste", form: "Form", editableGrid: "Satır tablosu", recordHeader: "Kayıt özeti", section: "Bölüm", tabs: "Bölümler", heading: "Başlık", text: "Açıklama", label: "Etiket", alert: "Bilgi kutusu", image: "Görsel", button: "Düğme", card: "Bilgi kartı" };
/** Panel başlığındaki tür rozeti: bileşen türünün insan adı. */
export const componentTypeName = (type: string) => TYPE_NAMES[type] ?? "Bileşen";
export function componentDisplayName(type: string, props: Record<string, unknown>) {
  for (const key of ["title", "label", "text"]) if (typeof props[key] === "string" && (props[key] as string).trim() && !(props[key] as string).includes("{{")) return props[key] as string;
  return TYPE_NAMES[type] ?? "Bileşen";
}

/** Tek tip bileşen paneli (§6.2): ad, ne gösterilsin, temel ayarlar, eylemler, kapalı "Görünüm". Sekme ve açılır pencere yok. */
export function ComponentPanel(props: {
  name: string; onRename: (name: string) => void;
  what: ReactNode; basics: ReactNode; actions: ReactNode; appearance: ReactNode;
  /** Parça başlıkları (isteğe bağlı): Liste paneli taslaktaki gibi "Ne listelensin?" der; null başlığı çizmez. */
  whatTitle?: string; basicsTitle?: string | null; children?: ReactNode;
  /** Eylemler parçasının başlığı (ör. Kayıt kartında "Ek eylemler"). */
  actionsTitle?: string;
  /** Ad bağlamalarda kullanılıyorsa panel başlığından değiştirilmez (ör. `{{suzgec.q}}`). */
  nameReadOnly?: boolean;
  displayName?: string;
  developer?: boolean;
  /** Ad kutusunun erişilebilir etiketi (ör. Liste panelinde "Liste başlığı"). */
  nameLabel?: string;
  /** Adı olmayan bileşende ad kutusunda görünen tür adı (ör. "Metin", "Gösterge"). */
  namePlaceholder?: string;
  /** Ad bölümünün hemen altındaki satır (ör. ek alandaki bileşenin "Yeri" seçimi). */
  place?: ReactNode;
}) {
  const label = props.displayName || (props.nameReadOnly ? props.namePlaceholder : props.name) || props.namePlaceholder || "Bileşen";
  return <div className="cpanel-component-wrap" data-part="component-panel">
    <InspectorShell label={label} labelName={props.nameLabel ?? "Etiket"} type={props.namePlaceholder || "Bileşen"}
      onRename={props.nameReadOnly ? undefined : props.onRename}
      what={<>{props.place}{props.whatTitle && <h5 className="cpanel-subtitle">{props.whatTitle}</h5>}{props.what}</>}
      behavior={<>{props.basicsTitle !== null && <h5 className="cpanel-subtitle">{props.basicsTitle ?? "Ayarlar"}</h5>}{props.basics}{<h5 className="cpanel-subtitle">{props.actionsTitle ?? "Eylemler"}</h5>}{props.actions}</>}
      appearance={props.appearance} advanced={props.children}/>
  </div>;
}

export function ProvidedByDeveloper({ children }: { children: ReactNode }) {
  return <div className="cpanel-dev">Yazılımcının hazırladığı · {children}</div>;
}

/** Panelin karşılamadığı özellikleri salt okunur listeler; kayıtta olduğu gibi korunurlar (§5.2). */
export function LegacySettings({ props, known }: { props: Record<string, unknown>; known: Set<string> }) {
  const extra = Object.entries(props).filter(([key]) => !known.has(key));
  if (extra.length === 0) return null;
  return (
    <details className="cpanel-legacy">
      <summary>Gelişmiş · Eski ayarlar (salt okunur)</summary>
      <dl>{extra.map(([key, value]) => (
        <div key={key}><dt>{key}</dt><dd>{typeof value === "string" ? value : JSON.stringify(value)}</dd></div>
      ))}</dl>
    </details>
  );
}
