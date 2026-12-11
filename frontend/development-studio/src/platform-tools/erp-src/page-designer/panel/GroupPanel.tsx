import { useState, type ReactNode } from "react";
import { fromConsultantText, toConsultantText, type FieldToken } from "./consultantText";
import { addToGroup, groupAddableTypes, isGroup, moveInGroup, removeFromGroup } from "./dialogsModel";
import { DetailCardFields, type DetailCardKey } from "../ReferenceFields";
import { DraftInput } from "./DraftInput";
import type { ModelComponent, ModelDefinition } from "./listPanelModel";
import "./component-panel.css";

// Taslak 12 metinleri.
export const GROUP_NOTE = "Grup içine eklenebilenler: rozet, başlık, metin, gösterge, uyarı, düğme, form, tablo, detay paneli, sekmeler.";
/** Grup üyesi türlerinin adları (sunucu: GroupChildTypes, aynı sırayla notta); menü yalnız `groupAddableTypes`'ı sunar. */
const CHILD_LABELS: [string, string][] = [["badge", "Rozet"], ["heading", "Başlık"], ["text", "Metin"], ["metric", "Gösterge"], ["alert", "Uyarı"],
  ["button", "Düğme"], ["formCard", "Form"], ["dataTable", "Tablo"], ["contextPanel", "Detay paneli"], ["tabs", "Sekmeler"]];
const MAX_TITLE = 120;
const MAX_DESCRIPTION = 300;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const typeLabel = (type: string) => CHILD_LABELS.find(([value]) => value === type)?.[1] ?? "Bileşen";

/** Bağlama içeren metni insan diline çevirir: tek alansa "Seçili satırdan: Stok adı", karışıksa `{Stok adı}` gösterimi; tanınmayan bağlama gösterilmez. */
export function humanText(stored: string, tokens: FieldToken[]): string {
  if (!stored.includes("{{")) return stored;
  const { text: shown, unknown } = toConsultantText(stored, tokens);
  if (unknown) return "";
  const single = /^\{([^{}]+)\}$/.exec(shown);
  return single ? `Seçili satırdan: ${single[1]}` : shown;
}
/** Üyenin görünen adı: metin, başlık ya da etiket (bağlamalar insan diline çevrilir); yoksa türün adı. İç ad ve kimlik gösterilmez. */
export const memberLabel = (child: ModelComponent, tokens: FieldToken[] = []) =>
  [child.props.text, child.props.title, child.props.label].map((value) => humanText(text(value), tokens)).find((value) => value !== "") || typeLabel(child.type);

/**
 * Grup paneli (taslak 12): kalıplı sayfada pencere içeriğindeki ya da Liste detayındaki `section` / `card` + `children`. Başlık,
 * açıklama, "Ne zaman görünsün" (çağıranın koşul düzenleyicisi) ve üyeler (ekle / çıkar / sırala; yalnız izinli türler, tek kat).
 */
export function GroupPanel({ def, groupId, disabled, onChange, visibility, tokens = [] }: {
  /** Metindeki alan bağlamalarını insan adına çeviren kolonlar (`fieldTokens`). */
  tokens?: FieldToken[];
  def: ModelDefinition; groupId: string; disabled?: boolean; onChange: (next: ModelDefinition) => void;
  /** Grubun `visibleWhen` düzenleyicisi; verilmezse yalnız "Her zaman". */
  visibility?: ReactNode;
}) {
  const group = def.components.find((component) => component.id === groupId);
  if (!isGroup(group)) return null;
  const children = (group.children as ModelComponent[]).filter((child) => !!child && typeof child === "object");
  const change = (components: ModelComponent[]) => { if (!disabled && components !== def.components) onChange({ ...def, components }); };
  const patch = (key: "title" | "description" | DetailCardKey, value: string | string[]) => {
    const props = { ...group.props };
    if (typeof value === "string" ? value.trim() : value.length) props[key] = value; else delete props[key];
    change(def.components.map((component) => component === group ? { ...component, props } : component));
  };
  const [dragId, setDragId] = useState<string | null>(null);
  const title = text(group.props.title);
  const shownTitle = toConsultantText(title, tokens);
  const description = text(group.props.description);
  const shownDescription = toConsultantText(description, tokens);
  const move = (id: string, to: number) => {
    const from = children.findIndex((child) => child.id === id);
    if (from < 0 || to < 0 || to >= children.length || from === to) return;
    let next = def.components;
    for (let step = 0; step < Math.abs(to - from); step++) next = moveInGroup(next, groupId, id, to > from ? 1 : -1);
    change(next);
  };
  return <div className="cpanel cpanel-group">
    <section className="cpanel-sec" data-part="group"><h4>{humanText(title, tokens) ? `Grup · ${humanText(title, tokens)}` : "Grup"}</h4>
      <DraftInput label="Başlık" value={shownTitle.unknown ? "" : shownTitle.text} maxLength={MAX_TITLE} disabled={disabled} onCommit={(value) => patch("title", fromConsultantText(value, tokens, title))}/>
      {humanText(title, tokens).startsWith("Seçili satırdan") && <small className="cpanel-note">{humanText(title, tokens)}</small>}
      <DraftInput label="Açıklama" value={shownDescription.unknown ? "" : shownDescription.text} maxLength={MAX_DESCRIPTION} disabled={disabled} onCommit={(value) => patch("description", fromConsultantText(value, tokens, description))}/>
      {humanText(description, tokens).startsWith("Seçili satırdan") && <small className="cpanel-note">{humanText(description, tokens)}</small>}
      <DetailCardFields card={group} disabled={disabled} className="cpanel-q" controlClassName="cpanel-txt" onChange={patch}/>
      <div className="cpanel-q">Ne zaman görünsün</div>
      {visibility ?? <div className="cpanel-seg"><button type="button" className="on" disabled>Her zaman</button></div>}
      <div className="cpanel-q">Üyeler</div>
      <ol className="cpanel-steps" data-part="group-members" aria-label="Üyeler · sürükleyip sıralayın">{children.map((child, index) => {
        const label = memberLabel(child, tokens);
        return <li key={child.id} className="cpanel-row" draggable={!disabled} data-dragging={dragId === child.id || undefined}
          onDragStart={(event) => { setDragId(child.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", child.id); }}
          onDragOver={(event) => { if (dragId) event.preventDefault(); }}
          onDrop={(event) => { event.preventDefault(); if (dragId) move(dragId, index); setDragId(null); }}
          onDragEnd={() => setDragId(null)}
          onKeyDown={(event) => { if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) { event.preventDefault(); move(child.id, index + (event.key === "ArrowUp" ? -1 : 1)); } }}>
          <span title="Sürükleyerek sıralayın (Alt + ↑/↓)">{label}</span><small className="cpanel-member-type">{typeLabel(child.type)}</small>
          <button type="button" className="cpanel-member-remove" aria-label={`${label} kaldır`} title="Gruptan çıkar" disabled={disabled} onClick={() => change(removeFromGroup(def.components, groupId, child.id))}>✕</button></li>;
      })}</ol>
      <select className="cpanel-add" aria-label="Üye ekle" value="" disabled={disabled}
        onChange={(event) => { if (event.target.value) change(addToGroup(def.components, groupId, event.target.value, def.queries)); }}>
        <option value="">+ ekle</option>
        {CHILD_LABELS.filter(([type]) => groupAddableTypes(def.queries).includes(type)).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
      </select>
      <p className="cpanel-note">{GROUP_NOTE}</p>
    </section>
  </div>;
}
