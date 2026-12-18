import { Database, Eye, FileText, GripVertical, Layers3, LockKeyhole, Minus, Plus, Settings2, TableProperties } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type DragEvent, type ReactNode, type RefObject } from "react";
import { buildCommercePrintHtml, printStatus, salesOrderFieldValue, salesOrderLineValue, salesOrderTotalFields, type PrintTemplate, type PrintableDocument } from "./commercePrint";
import { PrintPaperControls } from "./PrintPaperControls";
import { PrintPositionedField } from "./PrintPositionedField";
import { canvasHeightMm, clampPageRectangle, clampPrintRectangle, defaultPrintPaper, defaultPrintRectangle, extraSalesOrderColumnIds, isExtraSalesOrderColumn, isSalesOrderDesign, moveSalesOrderItem, newSalesOrderDesign, salesOrderColumns, salesOrderFieldIds, salesOrderFields,
  type PrintRectangle, type SalesOrderColumn, type SalesOrderDesign, type SalesOrderField, type SalesOrderFieldBand } from "./salesOrderDesign";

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
  const paper = design.paper ?? defaultPrintPaper;
  const clampOnPaper = (rect: PrintRectangle) => clampPageRectangle(rect, paper);
  const movedField = (id: SalesOrderField) => Boolean(design.positions?.[id] || design.pagePositions?.[id]);
  const rulerTicks = (dimension: number) => Array.from({ length: 5 }, (_, index) => Math.round(dimension * index / 4) / 10);
  const [extraColumn, setExtraColumn] = useState("");
  const [band, setBand] = useState<Band>("title");
  const [field, setField] = useState<SalesOrderField | null>(null);
  const [column, setColumn] = useState<SalesOrderColumn>("item");
  const [preview, setPreview] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  const [inspector, setInspector] = useState<"properties" | "fields" | "structure">("properties");
  const [wholePage, setWholePage] = useState(() => Object.keys(design.pagePositions ?? {}).length > 0);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [sheetWidth, setSheetWidth] = useState(0);
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet || !wholePage || preview) return;
    const sync = () => setSheetWidth(sheet.clientWidth);
    sync();
    if (typeof ResizeObserver === "undefined") return;
    const resize = new ResizeObserver(sync);
    resize.observe(sheet);
    return () => resize.disconnect();
  }, [wholePage, preview]);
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
  const placeOnPage = (id: SalesOrderField, position: PrintRectangle) => {
    const positions = { ...design.positions };
    delete positions[id];
    const next = { ...design, headerFields: design.headerFields.filter(item => item !== id),
      footerFields: design.footerFields.filter(item => item !== id),
      pagePositions: { ...design.pagePositions, [id]: clampOnPaper(position) } };
    if (design.positions) next.positions = positions;
    patch(next, salesOrderFields[id] + " serbest sayfaya yerleştirildi.");
    setField(id); setInspector("fields");
  };
  const place = (id: SalesOrderField, slot: SalesOrderFieldBand, before: SalesOrderField | null = null, position?: PrintRectangle) => {
    if (id === before) return;
    const other = slot === "headerFields" ? "footerFields" : "headerFields";
    const nextBand = slot === "headerFields" ? "top" : "bottom";
    const next = { ...design, [slot]: position && design[slot].includes(id) ? design[slot] : moveSalesOrderItem(design[slot], id, before), [other]: design[other].filter(item => item !== id) };
    if (design.pagePositions?.[id]) {
      next.pagePositions = { ...design.pagePositions };
      delete next.pagePositions[id];
      if (!Object.keys(next.pagePositions).length) delete next.pagePositions;
    }
    if (position) next.positions = { ...design.positions, [id]: clampPrintRectangle(position) };
    patch(next, `${salesOrderFields[id]}: ${bands[nextBand]}.`);
    setField(id); setBand(nextBand);
  };
  const removeField = (id: SalesOrderField) => {
    const positions = { ...design.positions };
    delete positions[id];
    const pagePositions = { ...design.pagePositions };
    delete pagePositions[id];
    const next = { ...design, ...(design.positions ? { positions } : {}), headerFields: design.headerFields.filter(item => item !== id),
      footerFields: design.footerFields.filter(item => item !== id) };
    if (Object.keys(pagePositions).length) next.pagePositions = pagePositions; else delete next.pagePositions;
    patch(next, "Alan tasarımdan kaldırıldı.");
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
  const dropProps = (kind: DragItem["kind"], key: string, apply: (item: DragItem, event: DragEvent) => void) => ({
    "data-drop-active": target === key || undefined,
    onDragOver: (event: DragEvent) => {
      if (!disabled && dragged.current?.kind === kind && event.dataTransfer.types.includes(transferType)) {
        event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = "move"; setTarget(key);
      }
    },
    onDrop: (event: DragEvent) => {
      const item = dragged.current;
      if (disabled || !item || item.kind !== kind || event.dataTransfer.getData(transferType) !== `${item.kind}:${item.id}`) return;
      event.preventDefault(); event.stopPropagation(); apply(item, event); clearDrag();
    },
  });
  const fixed = (id: Band) => id === "title" || id === "identity";
  const section = (id: Band, content: ReactNode) => <section className="nx-print-band" data-print-band={id} data-band-current={band === id || undefined}>
    <h4><button type="button" onClick={() => setBand(id)}>{bands[id]}</button>{fixed(id) && <LockKeyhole size={12} aria-label="Zorunlu bölüm" />}</h4>
    {content}
  </section>;
  const fieldBand = (id: "top" | "bottom", staticBlocks: ReactNode) => {
    const slot = id === "top" ? "headerFields" : "footerFields";
    const positioned = design[slot].filter(item => design.positions?.[item]);
    const flowing = design[slot].filter(item => !design.positions?.[item]);
    const selectField = (item: SalesOrderField) => { setField(item); setBand(id); };
    return <section className="nx-print-band nx-print-optional-band" aria-label={bands[id]} data-print-band={id} data-band-current={band === id || undefined}
      {...dropProps("field", id, item => { if (item.kind === "field") place(item.id, slot); })}>
      <h4><button type="button" onClick={() => setBand(id)}>{bands[id]}</button></h4>
      {id === "top" && staticBlocks}
      <div className="nx-print-bound-fields">
        {flowing.map(item => <button type="button" className="nx-print-field-chip" key={item} disabled={disabled} aria-pressed={field === item}
          {...dragProps({ kind: "field", id: item })} {...dropProps("field", item, incoming => { if (incoming.kind === "field") place(incoming.id, slot, item); })}
          onClick={() => { setField(item); setBand(id); }}><span>{salesOrderFields[item]}</span><strong>{salesOrderFieldValue(record, item, template) || "—"}</strong></button>)}
        {!flowing.length && !positioned.length && <small>Belge alanı bırakın</small>}
      </div>
      <div className="nx-print-free-plane" aria-label={bands[id] + " serbest yerleşim"}
        style={{ aspectRatio: (paper.widthMm - 24) / canvasHeightMm }}
        {...dropProps("field", id + "-plane", (item, event) => {
          if (item.kind !== "field") return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (!bounds.width || !bounds.height) return;
          const previous = design.positions?.[item.id] ?? defaultPrintRectangle;
          place(item.id, slot, null, { ...previous, x: (event.clientX - bounds.left) * 100 / bounds.width,
            y: (event.clientY - bounds.top) * 100 / bounds.height });
        })}>
        {!positioned.length && <small>Serbest konum için alanı buraya bırakın</small>}
        {positioned.map(item => <PrintPositionedField key={item} id={item} rect={design.positions![item]!}
          value={salesOrderFieldValue(record, item, template)} selected={field === item} disabled={disabled}
          onSelect={() => selectField(item)} onChange={rect => place(item, slot, null, rect)} />)}
      </div>
      {id === "bottom" && staticBlocks}
    </section>;
  };
  const columnIndex = design.lineColumns.indexOf(column);
  const inPage = !!field && Boolean(design.pagePositions?.[field]);
  const fieldPlaced = !!field && (inPage || [...design.headerFields, ...design.footerFields].includes(field));
  const selectedPosition = field ? design.pagePositions?.[field] ?? design.positions?.[field] : undefined;
  const toPlane = (slot: SalesOrderFieldBand) => {
    if (!field) return;
    const count = design[slot].filter(item => item !== field && design.positions?.[item]).length;
    place(field, slot, null, selectedPosition ?? { ...defaultPrintRectangle, x: count % 2 ? 50 : 0, y: Math.floor(count / 2) * 30 });
  };
  const nudgeField = (delta: -1 | 1) => {
    if (!field || !fieldPlaced || inPage) return;
    const slot = design.headerFields.includes(field) ? "headerFields" : "footerFields";
    const i = design[slot].indexOf(field);
    if (i + delta < 0 || i + delta >= design[slot].length) return;
    place(field, slot, design[slot][i + (delta < 0 ? -1 : 2)] ?? null);
  };
  const fields = <>
        <h3>Belge alanları</h3>
        <p>{wholePage
          ? "Alanları yazdırılabilir sayfada istediğiniz yere bırakın. Satır tablosu normal akışında kalır; çakışmaları önizlemede kontrol edin."
          : "Bir alanı seçin ve yerleştirin veya tuvale sürükleyin."}</p>
        {salesOrderFieldIds.map(id => <button type="button" key={id} className="nx-print-design-block" aria-pressed={field === id} disabled={disabled}
          {...dragProps({ kind: "field", id })} onClick={() => setField(id)}><GripVertical size={14} aria-hidden="true" />{salesOrderFields[id]}</button>)}
        <div className="nx-print-design-nudges" aria-label="Alan yerleşimi">
          {wholePage ? <button type="button" className="secondary" disabled={!field || disabled} onClick={() => {
            if (!field) return;
            const count = Object.keys(design.pagePositions ?? {}).length;
            placeOnPage(field, selectedPosition ?? { x: 55, y: Math.min(94, 55 + count * 6), width: 40, height: 6 });
          }}>Sayfaya ekle</button> : <>
          <button type="button" className="secondary" disabled={!field || disabled} onClick={() => toPlane("headerFields")}>Üst alana ekle</button>
          <button type="button" className="secondary" disabled={!field || disabled} onClick={() => toPlane("footerFields")}>Alt alana ekle</button>
          <button type="button" className="secondary" disabled={!fieldPlaced || disabled} onClick={() => nudgeField(-1)}>Alanı öne taşı</button>
          <button type="button" className="secondary" disabled={!fieldPlaced || disabled} onClick={() => nudgeField(1)}>Alanı sona doğru taşı</button></>}
          <button type="button" className="secondary" disabled={!fieldPlaced || disabled} onClick={() => {
            if (field) removeField(field);
          }}>Alanı kaldır</button>
        </div>
        <h3>Satır alanları</h3>
        <p>Bir alanı satır başlığına sürükleyin veya düğmeyle ekleyin.</p>
        {extraSalesOrderColumnIds.filter(id => !design.lineColumns.includes(id)).map(id =>
          <button type="button" key={id} className="nx-print-design-block" disabled={disabled}
            aria-label={salesOrderColumns[id] + " satıra ekle"}
            {...dragProps({ kind: "column", id })} onClick={() => moveColumn(id, null)}><GripVertical size={14} aria-hidden="true" />{salesOrderColumns[id]}</button>)}
        {field && selectedPosition && <div className="nx-print-coordinate-form" aria-label="Seçili alanın konumu">
          {([["x", "Sol (%)"], ["y", "Üst (%)"], ["width", "Genişlik (%)"], ["height", "Yükseklik (%)"]] as const).map(([key, label]) =>
            <label key={key}>{label}<input key={field + key + selectedPosition[key]} defaultValue={selectedPosition[key]} type="number" min={0} max={100} disabled={disabled}
              onBlur={event => {
                const value = Number(event.currentTarget.value);
                if (!event.currentTarget.value || !Number.isFinite(value)) { event.currentTarget.value = String(selectedPosition[key]); return; }
                const next = (inPage ? clampOnPaper : clampPrintRectangle)({ ...selectedPosition, [key]: value });
                event.currentTarget.value = String(next[key]);
                if (inPage) placeOnPage(field, next);
                else place(field, design.headerFields.includes(field) ? "headerFields" : "footerFields", null, next);
              }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} /></label>)}
        </div>}
  </>;
  const structure = <>
        <h3>Rapor yapısı</h3>
        <nav className="nx-print-band-tree" aria-label="Rapor bölümleri">
          {bandIds.map(id => <button type="button" key={id} aria-current={band === id ? "location" : undefined} onClick={() => selectBand(id)}>
            {!fixed(id) ? <span className="nx-print-unlocked" /> : <LockKeyhole size={13} aria-hidden="true" />}{bands[id]}
          </button>)}
        </nav>
        {blocks}
  </>;
  const sheetBackdrop = useMemo(() => wholePage ? buildCommercePrintHtml(record, template, false, true) : undefined, [wholePage, record, template]);
  const pageCanvas = <div className="nx-print-paper nx-print-whole-sheet" ref={sheetRef}
    style={{ aspectRatio: paper.widthMm / paper.heightMm }}>
    <iframe title="Serbest yerleşim belge zemini" tabIndex={-1} inert sandbox=""
      style={{ width: paper.widthMm + "mm", height: paper.heightMm + "mm",
        transform: "scale(" + (sheetWidth / (paper.widthMm * 96 / 25.4)) + ")" }}
      srcDoc={sheetBackdrop} />
    <div className="nx-print-free-plane nx-print-full-plane" aria-label="Tam sayfa serbest yerleşim"
      style={{ inset: (1200 / paper.heightMm) + "% " + (1200 / paper.widthMm) + "%" }}
      {...dropProps("field", "full-page", (item, event) => {
        if (item.kind !== "field") return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        placeOnPage(item.id, { ...(design.pagePositions?.[item.id] ?? { width: 38, height: 6 }),
          x: (event.clientX - bounds.left) * 100 / bounds.width, y: (event.clientY - bounds.top) * 100 / bounds.height });
      })}>
      {Object.entries(design.pagePositions ?? {}).map(([key, rect]) => {
        const id = key as SalesOrderField;
        return <PrintPositionedField key={id} id={id} rect={rect} value={salesOrderFieldValue(record, id, template)}
          selected={field === id} disabled={disabled} clamp={clampOnPaper} onSelect={() => { setField(id); setInspector("fields"); }}
          onChange={next => placeOnPage(id, next)} />;
      })}
    </div>
  </div>;
  return <>
    <div className="nx-print-studio-toolbar" aria-label="Tuval araçları">
      <PrintPaperControls paper={design.paper} disabled={disabled} onChange={paper => {
        const next = { ...design };
        if (paper) next.paper = paper; else delete next.paper;
        if (design.pagePositions) next.pagePositions = Object.fromEntries(Object.entries(design.pagePositions)
          .map(([key, rect]) => [key, clampPageRectangle(rect, paper)]));
        patch(next, "Sayfa ölçüsü güncellendi.");
      }} />
      <div className="nx-print-zoom-group">
        <button type="button" aria-label="Uzaklaştır" disabled={zoom === 50 || preview} onClick={() => setZoom(Math.max(50, (zoom ?? 100) - 25))}><Minus size={14} aria-hidden="true" /></button>
        <select aria-label="Yakınlaştırma" value={zoom ?? "fit"} disabled={preview} onChange={event => setZoom(event.target.value === "fit" ? null : Number(event.target.value))}>
          <option value="fit">Sayfaya sığdır</option>{[50, 75, 100, 125, 150].map(value => <option key={value} value={value}>{value}%</option>)}
        </select>
        <button type="button" aria-label="Yakınlaştır" disabled={zoom === 150 || preview} onClick={() => setZoom(Math.min(150, (zoom ?? 100) + 25))}><Plus size={14} aria-hidden="true" /></button>
      </div>
      <div className="nx-print-mode-group" aria-label="Yerleşim biçimi">
        <button type="button" aria-pressed={!wholePage} onClick={() => { setPreview(false); setWholePage(false); }}>Bölümler</button>
        <button type="button" aria-pressed={wholePage} onClick={() => { setPreview(false); setWholePage(true); setInspector("fields"); }}>Tam sayfa serbest</button>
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
        <div className="nx-print-artboard" style={{ width: zoom === null
          ? "min(100%, " + (paper.widthMm * 2.7 + 18) + "px" + (wholePage ? ", calc((var(--nx-print-fit-height) - 44px) * " + (paper.widthMm / paper.heightMm) + " + 18px)" : "") + ")"
          : paper.widthMm * 2.7 + 18, zoom: zoom === null ? undefined : zoom / 100 }}>
          <div className="nx-print-ruler is-horizontal" aria-hidden="true">{rulerTicks(paper.widthMm).map(n => <span key={n}>{n}</span>)}</div>
          <div className="nx-print-ruler is-vertical" aria-hidden="true">{rulerTicks(paper.heightMm).map(n => <span key={n}>{n}</span>)}</div>
          {wholePage ? pageCanvas : <div className="nx-print-paper" style={{ aspectRatio: paper.widthMm / paper.heightMm }} data-paper-width={paper.widthMm} data-paper-height={paper.heightMm}>
            {section("title", <div className="nx-print-sample-title"><strong>{template.title || "—"}</strong><span>{[!movedField("documentNo") && record.code, !movedField("documentDate") && record.date].filter(Boolean).join(" · ")}</span><small>{printStatus(record.kind, record.status)}</small></div>)}
            {fieldBand("top", topBlocks)}
            {section("identity", <div className="nx-print-sample-content">{!movedField("customerName") && <strong>{record.party || "—"}</strong>}{record.due && !movedField("deliveryDate") && <span>Teslim: {record.due}</span>}{record.project && !movedField("project") && <span>Proje: {record.project}</span>}{record.currency && !movedField("currency") && <span>Para birimi: {record.currency}</span>}</div>)}
            {section("columns", <div className="nx-print-column-preview" style={{ gridTemplateColumns: "repeat(" + design.lineColumns.length + ", minmax(46px,1fr)) 18px" }}>
              {design.lineColumns.map(id => <button type="button" className="nx-print-field-chip" key={id} disabled={disabled} aria-pressed={column === id}
                aria-label={salesOrderColumns[id]}
                {...dragProps({ kind: "column", id })} {...dropProps("column", id, item => { if (item.kind === "column") moveColumn(item.id, id); })}
                onClick={() => { setColumn(id); setBand("columns"); }}><GripVertical size={12} aria-hidden="true" />
                <span className="nx-print-column-long">{salesOrderColumns[id]}</span><span className="nx-print-column-short" aria-hidden="true">{({ item: "Stok", quantity: "Miktar", price: "Fiyat", total: "Tutar" } as Partial<Record<SalesOrderColumn, string>>)[id] ?? salesOrderColumns[id]}</span></button>)}
              <button type="button" className="nx-print-column-drop" aria-label="Sütunları sona taşımak için bırakma alanı" tabIndex={-1}
                {...dropProps("column", "end", item => { if (item.kind === "column") moveColumn(item.id, null); })}>+</button>
            </div>)}
            {section("rows", <div className="nx-print-row-preview">
              {record.lines.slice(0, 2).map((row, index) => <div key={index} style={{ gridTemplateColumns: "repeat(" + design.lineColumns.length + ", minmax(46px,1fr))" }}>
                {design.lineColumns.map(id => <span key={id}>{salesOrderLineValue(row, id) || "-"}</span>)}
              </div>)}
              {record.lines.length > 2 && <small>+ {record.lines.length - 2} satır · Tam belge baskı önizlemesinde</small>}
            </div>)}
            {section("totals", <div className="nx-print-total-preview">{record.totals.filter(([label]) => ![...design.headerFields, ...design.footerFields, ...Object.keys(design.pagePositions ?? {}) as SalesOrderField[]].some(id =>
              (salesOrderTotalFields as readonly SalesOrderField[]).includes(id) && salesOrderFields[id] === label)).map(([label,value], index) => <div key={index}><span>{label}</span><strong>{value} {record.currency}</strong></div>)}</div>)}
            {fieldBand("bottom", bottomBlocks)}
          </div>}
        </div>
      </div>
      <div className="nx-print-artwork-preview" hidden={!preview}>{children}</div>
    </section>
    <aside className="nx-print-studio-inspector" aria-label="Tasarım denetçisi">
      <div className="nx-print-design-palette" hidden={inspector !== "fields"}>{fields}</div>
      <div className="nx-print-design-palette" hidden={inspector !== "structure"}>{structure}</div>
      <div className="nx-print-studio-properties" hidden={inspector !== "properties"}>
      <h3>Özellikler</h3>
      <div className="nx-print-band-properties"><strong>{bands[band]}</strong><small>{!fixed(band) ? "Yerleşim düzenlenebilir" : "Belge bölümü korumalı"}</small></div>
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
          <button type="button" className="secondary" disabled={!isExtraSalesOrderColumn(column)} onClick={() => {
            patch({ ...design, lineColumns: design.lineColumns.filter(id => id !== column) }, "Satır alanı kaldırıldı.");
            setColumn("item");
          }}>Satır alanını kaldır</button>
        </div>
        <label>Satıra alan ekle <select value={extraColumn} onChange={event => setExtraColumn(event.currentTarget.value)}>
          <option value="">Alan seçin</option>{extraSalesOrderColumnIds.filter(id => !design.lineColumns.includes(id)).map(id =>
            <option key={id} value={id}>{salesOrderColumns[id]}</option>)}
        </select></label>
        <button type="button" className="secondary" disabled={!extraColumn || design.lineColumns.includes(extraColumn as SalesOrderColumn)}
          onClick={() => { moveColumn(extraColumn as SalesOrderColumn, null); setExtraColumn(""); }}>Satıra ekle</button>
      </fieldset>
      <button type="button" className="secondary nx-print-design-reset" disabled={disabled || !isSalesOrderDesign(template.salesOrderDesign)}
        onClick={() => {
          const next = newSalesOrderDesign();
          if (design.paper) next.paper = design.paper;
          if (design.companyTitle) next.companyTitle = design.companyTitle;
          onChange(next.paper || next.companyTitle ? next : null);
          setColumn("item"); setStatus("Alanlar ve sütunlar standart düzene döndü.");
        }}>Alan ve sütunları sıfırla</button>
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
