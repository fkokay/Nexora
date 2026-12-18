import { Database, Eye, FileText, GripVertical, Layers3, LockKeyhole, Minus, Plus, Settings2, TableProperties } from "lucide-react";
import { useRef, useState, type DragEvent, type ReactNode, type RefObject } from "react";
import { printStatus, salesOrderFieldValue, type PrintTemplate, type PrintableDocument } from "./commercePrint";
import { isSalesOrderDesign, moveSalesOrderItem, newSalesOrderDesign, salesOrderColumns, salesOrderFieldIds, salesOrderFields,
  type SalesOrderColumn, type SalesOrderDesign, type SalesOrderField, type SalesOrderFieldBand } from "./salesOrderDesign";

const transferType = "application/x-nexora-sales-order-layout";
const bands = { title: "Belge başlığı", top: "Üst alan", identity: "Belge bilgileri", columns: "Satır başlığı",
  rows: "Sipariş satırları", totals: "Toplamlar", bottom: "Alt alan" } as const;
const bandIds = Object.keys(bands) as Band[];
type Band = keyof typeof bands;
type DragItem = { kind: "field"; id: SalesOrderField } | { kind: "column"; id: SalesOrderColumn };

export function PrintStudio({ template, record, disabled, onChange, canvasRef, blocks, topBlocks, bottomBlocks, properties, actions, children }: {
  template: PrintTemplate; record: PrintableDocument; disabled: boolean; onChange: (design: SalesOrderDesign | null) => void;
  canvasRef: RefObject<HTMLElement | null>; blocks: ReactNode; topBlocks: ReactNode; bottomBlocks: ReactNode; properties: ReactNode; actions: ReactNode; children: ReactNode;
}) {
  const design = isSalesOrderDesign(template.salesOrderDesign) ? template.salesOrderDesign : newSalesOrderDesign();
  const [band, setBand] = useState<Band>("title");
  const [field, setField] = useState<SalesOrderField | null>(null);
  const [column, setColumn] = useState<SalesOrderColumn>("item");
  const [preview, setPreview] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  const [inspector, setInspector] = useState<"properties" | "fields" | "structure">("properties");
  const [status, setStatus] = useState("");
  const [target, setTarget] = useState("");
  const dragged = useRef<DragItem | null>(null);
  const clearDrag = () => { dragged.current = null; setTarget(""); };
  const selectBand = (id: Band) => {
    setBand(id);
    setPreview(false);
    requestAnimationFrame(() => canvasRef.current?.querySelector(`[data-print-band="${id}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" }));
  };
  const patch = (value: SalesOrderDesign, note: string) => {
    if (!disabled && JSON.stringify(value) !== JSON.stringify(design)) { onChange(value); setStatus(note); }
  };
  const place = (id: SalesOrderField, slot: SalesOrderFieldBand, before: SalesOrderField | null = null) => {
    if (id === before) return;
    const other = slot === "headerFields" ? "footerFields" : "headerFields";
    const nextBand = slot === "headerFields" ? "top" : "bottom";
    patch({ ...design, [slot]: moveSalesOrderItem(design[slot], id, before), [other]: design[other].filter(item => item !== id) }, `${salesOrderFields[id]}: ${bands[nextBand]}.`);
    setField(id); setBand(nextBand);
  };
  const moveColumn = (id: SalesOrderColumn, before: SalesOrderColumn | null) => {
    patch({ ...design, lineColumns: moveSalesOrderItem(design.lineColumns, id, before) }, `${salesOrderColumns[id]} sütunu taşındı.`);
    setColumn(id); setBand("columns");
  };
  const dragProps = (item: DragItem) => ({
    draggable: !disabled,
    onDragStart: (event: DragEvent) => {
      if (disabled) { event.preventDefault(); return; }
      dragged.current = item;
      event.dataTransfer.setData(transferType, `${item.kind}:${item.id}`);
      event.dataTransfer.effectAllowed = "move";
    },
    onDragEnd: clearDrag,
  });
  const dropProps = (kind: DragItem["kind"], key: string, apply: (item: DragItem) => void) => ({
    "data-drop-active": target === key || undefined,
    onDragOver: (event: DragEvent) => {
      if (!disabled && dragged.current?.kind === kind && event.dataTransfer.types.includes(transferType)) {
        event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = "move"; setTarget(key);
      }
    },
    onDrop: (event: DragEvent) => {
      const item = dragged.current;
      if (disabled || !item || item.kind !== kind || event.dataTransfer.getData(transferType) !== `${item.kind}:${item.id}`) return;
      event.preventDefault(); event.stopPropagation(); apply(item); clearDrag();
    },
  });
  const section = (id: Band, content: ReactNode) => <section className="nx-print-band" data-print-band={id} data-band-current={band === id || undefined}>
    <h4><button type="button" onClick={() => setBand(id)}>{bands[id]}</button><LockKeyhole size={12} aria-label="Zorunlu bölüm" /></h4>
    {content}
  </section>;
  const fieldBand = (id: "top" | "bottom", staticBlocks: ReactNode) => {
    const slot = id === "top" ? "headerFields" : "footerFields";
    return <section className="nx-print-band nx-print-optional-band" aria-label={bands[id]} data-print-band={id} data-band-current={band === id || undefined}
      {...dropProps("field", id, item => { if (item.kind === "field") place(item.id, slot); })}>
      <h4><button type="button" onClick={() => setBand(id)}>{bands[id]}</button></h4>
      <div className="nx-print-bound-fields">
        {design[slot].map(item => <button type="button" className="nx-print-field-chip" key={item} disabled={disabled} aria-pressed={field === item}
          {...dragProps({ kind: "field", id: item })} {...dropProps("field", item, incoming => { if (incoming.kind === "field") place(incoming.id, slot, item); })}
          onClick={() => { setField(item); setBand(id); }}><span>{salesOrderFields[item]}</span><strong>{salesOrderFieldValue(record, item) || "—"}</strong></button>)}
        {!design[slot].length && <small>Belge alanı bırakın</small>}
      </div>
      {staticBlocks}
    </section>;
  };
  const columnIndex = design.lineColumns.indexOf(column);
  const fieldPlaced = !!field && [...design.headerFields, ...design.footerFields].includes(field);
  const nudgeField = (delta: -1 | 1) => {
    if (!field || !fieldPlaced) return;
    const slot = design.headerFields.includes(field) ? "headerFields" : "footerFields";
    const i = design[slot].indexOf(field);
    if (i + delta < 0 || i + delta >= design[slot].length) return;
    place(field, slot, design[slot][i + (delta < 0 ? -1 : 2)] ?? null);
  };
  const fields = <>
        <h3>Belge alanları</h3>
        <p>Bir alanı seçin ve yerleştirin veya tuvale sürükleyin.</p>
        {salesOrderFieldIds.map(id => <button type="button" key={id} className="nx-print-design-block" aria-pressed={field === id} disabled={disabled}
          {...dragProps({ kind: "field", id })} onClick={() => setField(id)}><GripVertical size={14} aria-hidden="true" />{salesOrderFields[id]}</button>)}
        <div className="nx-print-design-nudges" aria-label="Alan yerleşimi">
          <button type="button" className="secondary" disabled={!field || disabled} onClick={() => field && place(field, "headerFields")}>Üst alana ekle</button>
          <button type="button" className="secondary" disabled={!field || disabled} onClick={() => field && place(field, "footerFields")}>Alt alana ekle</button>
          <button type="button" className="secondary" disabled={!fieldPlaced || disabled} onClick={() => nudgeField(-1)}>Alanı öne taşı</button>
          <button type="button" className="secondary" disabled={!fieldPlaced || disabled} onClick={() => nudgeField(1)}>Alanı sona doğru taşı</button>
          <button type="button" className="secondary" disabled={!fieldPlaced || disabled} onClick={() => {
            patch({ ...design, headerFields: design.headerFields.filter(id => id !== field), footerFields: design.footerFields.filter(id => id !== field) }, "Alan tasarımdan kaldırıldı.");
          }}>Alanı kaldır</button>
        </div>
  </>;
  const structure = <>
        <h3>Rapor yapısı</h3>
        <nav className="nx-print-band-tree" aria-label="Rapor bölümleri">
          {bandIds.map(id => <button type="button" key={id} aria-current={band === id ? "location" : undefined} onClick={() => selectBand(id)}>
            {id === "top" || id === "bottom" ? <span className="nx-print-unlocked" /> : <LockKeyhole size={13} aria-hidden="true" />}{bands[id]}
          </button>)}
        </nav>
        {blocks}
  </>;
  return <>
    <div className="nx-print-studio-toolbar" aria-label="Tuval araçları">
      <strong>A4</strong>
      <div className="nx-print-zoom-group">
        <button type="button" aria-label="Uzaklaştır" disabled={zoom === 50 || preview} onClick={() => setZoom(Math.max(50, (zoom ?? 100) - 25))}><Minus size={14} aria-hidden="true" /></button>
        <select aria-label="Yakınlaştırma" value={zoom ?? "fit"} disabled={preview} onChange={event => setZoom(event.target.value === "fit" ? null : Number(event.target.value))}>
          <option value="fit">Sayfaya sığdır</option>{[50, 75, 100, 125, 150].map(value => <option key={value} value={value}>{value}%</option>)}
        </select>
        <button type="button" aria-label="Yakınlaştır" disabled={zoom === 150 || preview} onClick={() => setZoom(Math.min(150, (zoom ?? 100) + 25))}><Plus size={14} aria-hidden="true" /></button>
      </div>
      <div className="nx-print-mode-group" aria-label="Görünüm"><button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>Tasarım</button>
        <button type="button" aria-pressed={preview} onClick={() => setPreview(true)}><Eye size={14} aria-hidden="true" /> Önizleme</button></div>
    </div>
    <aside className="nx-print-toolbox" aria-label="Tasarım araçları">
      <button type="button" title="Belge başlığı" aria-label="Belge başlığını seç" onClick={() => { selectBand("title"); setInspector("properties"); }}><FileText size={19} aria-hidden="true" /></button>
      <button type="button" title="Satır sütunları" aria-label="Satır sütunlarını seç" onClick={() => { selectBand("columns"); setInspector("properties"); }}><TableProperties size={19} aria-hidden="true" /></button>
      <button type="button" title="Belge alanları" aria-label="Belge alanlarını aç" onClick={() => { setPreview(false); setInspector("fields"); }}><Database size={19} aria-hidden="true" /></button>
      <button type="button" title="Rapor yapısı" aria-label="Rapor yapısını aç" onClick={() => { setPreview(false); setInspector("structure"); }}><Layers3 size={19} aria-hidden="true" /></button>
    </aside>
    <section className="nx-print-design-canvas" aria-label="Tasarım tuvali" ref={canvasRef}>
      <div className="nx-print-paper-scroll" hidden={preview}>
        <div className="nx-print-artboard" style={zoom === null ? undefined : { width: 560, zoom: zoom / 100 }}>
          <div className="nx-print-ruler is-horizontal" aria-hidden="true">{[0, 5, 10, 15, 20].map(n => <span key={n}>{n}</span>)}</div>
          <div className="nx-print-ruler is-vertical" aria-hidden="true">{[0, 5, 10, 15, 20, 25].map(n => <span key={n}>{n}</span>)}</div>
          <div className="nx-print-paper">
            {section("title", <div className="nx-print-sample-title"><strong>{template.title || "—"}</strong><span>{record.code} · {record.date}</span><small>{printStatus(record.kind, record.status)}</small></div>)}
            {fieldBand("top", topBlocks)}
            {section("identity", <div className="nx-print-sample-content"><strong>{record.party || "—"}</strong>{record.due && <span>Teslim: {record.due}</span>}{record.project && <span>Proje: {record.project}</span>}</div>)}
            {section("columns", <div className="nx-print-column-preview">
              {design.lineColumns.map(id => <button type="button" className="nx-print-field-chip" key={id} disabled={disabled} aria-pressed={column === id}
                aria-label={salesOrderColumns[id]}
                {...dragProps({ kind: "column", id })} {...dropProps("column", id, item => { if (item.kind === "column") moveColumn(item.id, id); })}
                onClick={() => { setColumn(id); setBand("columns"); }}><GripVertical size={12} aria-hidden="true" />
                <span className="nx-print-column-long">{salesOrderColumns[id]}</span><span className="nx-print-column-short" aria-hidden="true">{({ item: "Stok", quantity: "Miktar", price: "Fiyat", total: "Tutar" })[id]}</span></button>)}
              <button type="button" className="nx-print-column-drop" aria-label="Sütunları sona taşımak için bırakma alanı" tabIndex={-1}
                {...dropProps("column", "end", item => { if (item.kind === "column") moveColumn(item.id, null); })}>+</button>
            </div>)}
            {section("rows", <div className="nx-print-row-preview">
              {record.lines.slice(0, 2).map((row, index) => <div key={index}>{design.lineColumns.map(id => <span key={id}>
                {(id === "item" ? [row.item,row.description].filter(Boolean).join(" · ") : id === "quantity" ? [row.quantity,row.unit].filter(Boolean).join(" ") : row[id]) || "—"}
              </span>)}</div>)}
              {record.lines.length > 2 && <small>+ {record.lines.length - 2} satır · Tam belge baskı önizlemesinde</small>}
            </div>)}
            {section("totals", <div className="nx-print-total-preview">{record.totals.map(([label,value], index) => <div key={index}><span>{label}</span><strong>{value} {record.currency}</strong></div>)}</div>)}
            {fieldBand("bottom", bottomBlocks)}
          </div>
        </div>
      </div>
      <div className="nx-print-artwork-preview" hidden={!preview}>{children}</div>
    </section>
    <aside className="nx-print-studio-inspector" aria-label="Tasarım denetçisi">
      <div className="nx-print-design-palette" hidden={inspector !== "fields"}>{fields}</div>
      <div className="nx-print-design-palette" hidden={inspector !== "structure"}>{structure}</div>
      <div className="nx-print-studio-properties" hidden={inspector !== "properties"}>
      <h3>Özellikler</h3>
      <div className="nx-print-band-properties"><strong>{bands[band]}</strong><small>{band === "top" || band === "bottom" ? "Yerleşim düzenlenebilir" : "Belge bölümü korumalı"}</small></div>
      <details className="nx-print-inspector-group" open>
        <summary>Satır düzeni</summary>
        <fieldset className="nx-print-column-properties" disabled={disabled}>
        <legend>Satır sütunları</legend>
        <label>Sütun <select aria-label="Sütun" value={column} onChange={event => { setColumn(event.target.value as SalesOrderColumn); setBand("columns"); }}>
          {design.lineColumns.map(id => <option key={id} value={id}>{salesOrderColumns[id]}</option>)}
        </select></label>
        <div className="nx-print-design-nudges">
          <button type="button" className="secondary" disabled={columnIndex === 0} onClick={() => moveColumn(column, design.lineColumns[columnIndex - 1])}>Sola taşı</button>
          <button type="button" className="secondary" disabled={columnIndex === design.lineColumns.length - 1} onClick={() => moveColumn(column, design.lineColumns[columnIndex + 2] ?? null)}>Sağa taşı</button>
        </div>
      </fieldset>
      <button type="button" className="secondary nx-print-design-reset" disabled={disabled || !isSalesOrderDesign(template.salesOrderDesign)}
        onClick={() => { onChange(null); setStatus("Alanlar ve sütunlar standart düzene döndü."); }}>Alan ve sütunları sıfırla</button>
      </details>
      <details className="nx-print-inspector-group" open><summary>Firma tasarımı</summary>{properties}</details>
      </div>
      <div className="nx-print-inspector-switch" aria-label="Denetçi bölümleri">
        <button type="button" title="Özellikler" aria-label="Özellikler" aria-pressed={inspector === "properties"} onClick={() => setInspector("properties")}><Settings2 size={18} aria-hidden="true" /></button>
        <button type="button" title="Belge alanları" aria-label="Belge alanları" aria-pressed={inspector === "fields"} onClick={() => setInspector("fields")}><Database size={18} aria-hidden="true" /></button>
        <button type="button" title="Rapor yapısı" aria-label="Rapor yapısı" aria-pressed={inspector === "structure"} onClick={() => setInspector("structure")}><Layers3 size={18} aria-hidden="true" /></button>
      </div>
    </aside>
    <footer className="nx-print-studio-actions" onClickCapture={event => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[type="submit"]');
      const form = button?.form;
      const group = form?.closest("details");
      if (!form || (inspector === "properties" && group?.open)) return;
      event.preventDefault();
      setInspector("properties");
      if (group) group.open = true;
      requestAnimationFrame(() => form.requestSubmit());
    }}><p role="status">{status || "Yalnızca firmanın satış siparişi baskı tasarımı değiştirilir."}</p><div>{actions}</div></footer>
  </>;
}
