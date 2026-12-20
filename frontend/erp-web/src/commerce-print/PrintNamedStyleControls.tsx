import { useRef } from "react";
import type { SalesOrderDesign } from "./salesOrderDesign";
import { PrintDocumentFieldStyleControls } from "./PrintDocumentFieldStyleControls";
import { deleteNamedPrintStyle, linkPrintStyle, maxNamedPrintStyles, resolvedPrintFieldStyle, setLocalPrintStyle, validPrintStyleName, type NamedPrintStyle } from "./printNamedStyles";

export function PrintNamedStyleControls({ design, id, groupName, disabled, onChange }: {
  design: SalesOrderDesign; id: string; groupName: string; disabled: boolean; onChange: (design: SalesOrderDesign) => void;
}) {
  const panel = useRef<HTMLDetailsElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const styles = design.namedStyles ?? [];
  const shared = styles.find(style => style.id === design.styleLinks?.[id]);
  const update = (next: NamedPrintStyle) => onChange({ ...design, namedStyles: styles.map(style => style.id === next.id ? next : style) });
  const create = () => {
    const index = Array.from({ length: maxNamedPrintStyles }, (_, n) => n + 1).find(n => !styles.some(style => style.id === "style-" + n));
    if (!index) return;
    let n = index;
    while (styles.some(style => style.name === "Stil " + n)) n++;
    const next = { id: "style-" + index, name: "Stil " + n, style: resolvedPrintFieldStyle(design, id) ?? {} };
    onChange(linkPrintStyle({ ...setLocalPrintStyle(design, id), namedStyles: [...styles, next] }, id, next.id));
    if (panel.current) panel.current.open = true;
    requestAnimationFrame(() => { nameInput.current?.focus(); nameInput.current?.select(); });
  };
  const count = shared ? Object.values(design.styleLinks ?? {}).filter(link => link === shared.id).length : 0;
  return <div className="nx-print-named-styles">
    <select className="nx-print-named-style-picker" aria-label="Bağlı stil" disabled={disabled}
      value={shared?.id ?? ""} onChange={e => {
        const value = e.currentTarget.value;
        if (value === "create") { create(); return; }
        onChange(linkPrintStyle(design, id, value));
      }}>
      <option value="">Bağımsız biçim</option>
      <option value="create" disabled={styles.length >= maxNamedPrintStyles}>Yeni bir stil oluştur</option>
      {styles.map(style => <option key={style.id} value={style.id}>{style.name}</option>)}
    </select>
    <details ref={panel} name={groupName} className="nx-print-property-section">
      <summary>Stil</summary>
      <div className="nx-print-property-content">
      {!shared && <small>Listeden bir stil seçin veya yeni bir stil oluşturun.</small>}
      {shared && <fieldset className="nx-print-rows-inspector" disabled={disabled}>
      <label>Stil adı<input ref={nameInput} key={shared.id + ":" + shared.name} defaultValue={shared.name} maxLength={48} onBlur={e => {
        const name = e.currentTarget.value.trim();
        if (!validPrintStyleName(name) || styles.some(style => style.id !== shared.id && style.name === name)) {
          e.currentTarget.value = shared.name; return;
        }
        if (name !== shared.name) update({ ...shared, name });
      }} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} /></label>
      <small>{count} bağlı alan. Ortak biçim değişiklikleri bağlı tüm alanlara yansır.</small>
      <details open><summary>Ortak biçimi düzenle</summary><PrintDocumentFieldStyleControls key={shared.id} value={shared.style} label="Ortak biçim"
        disabled={disabled} onChange={style => update({ ...shared, style: style ?? {} })} /></details>
      <button type="button" className="secondary" onClick={() => onChange(deleteNamedPrintStyle(design, shared.id))}>Stili kaldır, biçimi koru</button>
      </fieldset>}
      </div>
    </details>
  </div>;
}
