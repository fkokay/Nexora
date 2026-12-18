import { Fragment, useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api, loadAllPages } from "../erpApi";
import { DocumentInputGrid } from "../AdvancedDataGrid";
import SearchableRecordPicker, { type SearchableRecordOption } from "../SearchableRecordPicker";
import { SearchMultiSelect } from "../custom-page/SearchSelectControl";
import { ActionBarSlot, useSlotBreadcrumb } from "../action-bar/ActionBarSlot";
import { PageHeadingFrame, PageHeadingIdentity } from "../page-header/PageHeadingFrame";
import type { ShellAction } from "./PageShell";
import "./page-templates.css";
import "./manufacturing-recipe-document.css";

type StockOption = { id: string; code: string; name: string; isActive: boolean };
type WorkCenterOption = { id: string; code: string; name: string; isActive: boolean };
type ComponentLine = { componentStockItemId: string; componentName?: string; quantity: number; scrapPercent: number; standardUnitCostBase: number };
type RouteLine = { sequence: number; workCenterId: string; workCenterName?: string; setupMinutes: number; runMinutesPerOutputUnit: number;
  minimumWaitDaysAfterPrevious: number; setupFamilyCode: string; plannedEnergyKwhPerOutput: number; plannedEnergyCostPerKwhBase: number; eligibleWorkCenterIds: string[] };
type Recipe = { id: string; code: string; name: string; productStockItemId: string; productName: string; outputQuantity: number; isActive: boolean;
  rowVersion: string; lines: ComponentLine[]; operations: RouteLine[] };
const blank = (): Recipe => ({ id: "", code: "", name: "", productStockItemId: "", productName: "", outputQuantity: 1, isActive: true, rowVersion: "", lines: [], operations: [] });
const num = (v: unknown) => Number(v || 0);
const recordLabel = (item: { code: string; name: string }) => `${item.code} · ${item.name}`;
const COMPONENT_WIDTHS = [420, 108, 95, 144, 52];
const ROUTE_WIDTHS = [220, 86, 109, 92, 99, 76, 109, 52];

function RecipeStockPicker({ label, value, selectedLabel, options, change }: {
  label: string; value: string; selectedLabel?: string; options: SearchableRecordOption[]; change: (id: string) => void;
}) {
  return <SearchableRecordPicker title={label} triggerLabel={label} placeholder="Stok kartı seçin"
    searchPlaceholder="Stok kodu veya adıyla ara" emptyMessage="Eşleşen aktif stok kartı bulunamadı."
    triggerVariant="ellipsis" overlayClassName="mrd-stock-picker" modalKeyboard required selectedId={value} selectedLabel={value ? selectedLabel : undefined} options={options}
    onSelect={next => { if (options.some(option => option.id === next)) change(next); }} />;
}

function RecipeHeading({ code, active, actions }: { code: string; active: boolean; actions: ShellAction[] }) {
  const { slotRef, breadcrumb, hidePageBreadcrumbs } = useSlotBreadcrumb();
  const status = <div className="mrd-record-id">{code && <span>{code}</span>}<span className={`mrd-status${active ? " is-active" : ""}`}>{active ? "Aktif" : "Pasif"}</span></div>;
  return <>
    <PageHeadingFrame className="mrd-heading" crumbs={hidePageBreadcrumbs ? undefined : breadcrumb}
      identity={<PageHeadingIdentity title={code ? "Üretim Reçetesi" : "Yeni üretim reçetesi"} aside={status} />}
      actions={<div className="mrd-heading-actions" role="toolbar" aria-label="İşlemler">{actions.map(action =>
        <button key={action.id} type="button" className={`page-shell-action page-shell-action--${action.kind} ${action.kind === "primary" ? "primary" : "secondary"}`}
          disabled={action.disabled} onClick={event => action.run(event.currentTarget)}>{action.label}</button>)}</div>} />
    <ActionBarSlot slotRef={slotRef} />
  </>;
}

/** Reçete Belgesi: the component and route grids share one existing BOM create/update request. */
export function ManufacturingRecipeDocument({ id, token, onSaved }: { id: string | null; token?: string; onSaved?: (id: string) => void }) {
  const [recipe, setRecipe] = useState<Recipe>(blank); const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  const [stockItems, setStockItems] = useState<StockOption[]>([]); const [workCenters, setWorkCenters] = useState<WorkCenterOption[]>([]);
  const [activity, setActivity] = useState<{ step: string; message: string | null; createdAt: string }[]>([]);
  useEffect(() => {
    let live = true;
    void Promise.all([
      loadAllPages<StockOption>("/api/stock/items/", token ?? ""),
      api<WorkCenterOption[]>("/api/manufacturing/work-centers/", token),
    ]).then(([items, centers]) => { if (live) { setStockItems(items); setWorkCenters(centers); } })
      .catch(e => { if (live) setMessage(e instanceof Error ? e.message : "Kayıt listeleri yüklenemedi."); });
    return () => { live = false; };
  }, [token]);
  useEffect(() => { let live = true; if (!id) { setRecipe(blank()); setActivity([]); return () => { live = false; }; }
    api<{ recipe: Recipe; activity: { step: string; message: string | null; createdAt: string }[] }>(`/api/manufacturing/boms/${encodeURIComponent(id)}/document`, token).then(x => { if (live) { setRecipe(x.recipe); setActivity(x.activity); } })
      .catch(e => { if (live) setMessage(e instanceof Error ? e.message : "Reçete yüklenemedi."); }); return () => { live = false; };
  }, [id, token]);
  const edit = <K extends keyof Recipe>(key: K, value: Recipe[K]) => setRecipe(x => ({ ...x, [key]: value }));
  const save = async () => { setBusy(true); setMessage("");
    const missingPrimary = recipe.operations.some(o => !o.workCenterId);
    if (missingPrimary) { setMessage("Her operasyon için tercih edilen iş merkezini seçin. Alternatif iş merkezleri isteğe bağlıdır."); setBusy(false); return; }
    try {
      const body = { code: recipe.code, name: recipe.name, productStockItemId: recipe.productStockItemId, outputQuantity: num(recipe.outputQuantity),
        rowVersion: recipe.rowVersion, lines: recipe.lines.map(({ componentStockItemId, quantity, scrapPercent, standardUnitCostBase }) => ({ componentStockItemId, quantity: num(quantity), scrapPercent: num(scrapPercent), standardUnitCostBase: num(standardUnitCostBase) })),
        operations: recipe.operations.map((o, i) => ({ ...o, sequence: i + 1, setupMinutes: num(o.setupMinutes), runMinutesPerOutputUnit: num(o.runMinutesPerOutputUnit),
          minimumWaitDaysAfterPrevious: num(o.minimumWaitDaysAfterPrevious), plannedEnergyKwhPerOutput: num(o.plannedEnergyKwhPerOutput), plannedEnergyCostPerKwhBase: num(o.plannedEnergyCostPerKwhBase),
          eligibleWorkCenterIds: [...new Set([o.workCenterId, ...o.eligibleWorkCenterIds.filter(x => x !== o.workCenterId)])] })) };
      const saved = await api<Recipe>(id ? `/api/manufacturing/boms/${encodeURIComponent(id)}` : "/api/manufacturing/boms", token,
        { method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); setRecipe(saved); setMessage("Reçete kaydedildi."); if (!id) onSaved?.(saved.id);
    } catch (e) { setMessage(e instanceof Error ? e.message : "Reçete kaydedilemedi."); } finally { setBusy(false); } };
  const transition = async (action: "activate" | "deactivate") => { if (!id) return; setBusy(true); try { await api(`/api/manufacturing/boms/${encodeURIComponent(id)}/${action}`, token, { method: "POST" }); setRecipe(x => ({ ...x, isActive: action === "activate" })); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Durum değiştirilemedi."); } finally { setBusy(false); } };
  const cell = (field: string, label: string, value: string | number, onChange: (value: string) => void, type = "text") => <label className={`mrd-${field}`}>{label}<input type={type} value={value} onChange={e => onChange(e.target.value)} /></label>;
  const activeStock = useMemo(() => stockItems.filter(x => x.isActive).map(x => ({ id: x.id, label: recordLabel(x) })), [stockItems]);
  const activeCenters = workCenters.filter(x => x.isActive);
  const stockLabel = (id: string, fallback?: string) => {
    const stock = stockItems.find(x => x.id === id);
    return stock ? recordLabel(stock) + (stock.isActive ? "" : " (pasif)")
      : fallback || "Pasif veya erişilemeyen stok kartı";
  };
  const centerLabel = (id: string, fallback?: string) => recordLabel(workCenters.find(x => x.id === id) ?? { code: "", name: fallback || "Pasif veya erişilemeyen iş merkezi" });
  const actions: ShellAction[] = [];
  if (id) {
    actions.push(recipe.isActive
      ? { id: "deactivate", label: "Pasife al", kind: "normal", disabled: busy, run: () => void transition("deactivate") }
      : { id: "activate", label: "Etkinleştir", kind: "normal", disabled: busy, run: () => void transition("activate") });
  }
  actions.push({ id: "save", label: "Kaydet", kind: "primary", disabled: busy, run: () => void save() });
  return <div className="belge-template-page mrd-page"><div className="page-shell list-v2">
    <RecipeHeading code={recipe.code} active={recipe.isActive} actions={actions} />
    <div className="page-shell-body mrd-body">
    {message && <p role="status" className="mrd-message">{message}</p>}
    <section className="belge-fields" aria-label="Reçete alanları">{cell("code", "Kod", recipe.code, v => edit("code", v))}{cell("name", "Ad", recipe.name, v => edit("name", v))}
      <div className="mrd-field mrd-product"><span>Mamul stok kartı</span>
        <RecipeStockPicker label="Mamul stok kartı" value={recipe.productStockItemId} selectedLabel={stockLabel(recipe.productStockItemId, recipe.productName)}
          options={activeStock} change={value => edit("productStockItemId", value)} />
      </div>{cell("output", "Çıktı miktarı", recipe.outputQuantity, v => edit("outputQuantity", num(v)), "number")}</section>
    <RecipeGrid title="Bileşenler" labels={["Stok kartı", "Miktar", "Fire %", "Standart maliyet"]} rows={recipe.lines} fields={["componentStockItemId", "quantity", "scrapPercent", "standardUnitCostBase"]}
      stockOptions={activeStock} displayValue={row => stockLabel(String(row.componentStockItemId ?? ""), typeof row.componentName === "string" ? row.componentName : undefined)}
      onRows={rows => edit("lines", rows as ComponentLine[])} />
    <RecipeGrid title="Rota" labels={["Tercih edilen iş merkezi", "Kurulum dk", "Birim çalışma dk", "Bekleme günü", "Kurulum ailesi", "Enerji", "Enerji maliyeti", "Alternatif iş merkezleri"]}
      rows={recipe.operations} fields={["workCenterId", "setupMinutes", "runMinutesPerOutputUnit", "minimumWaitDaysAfterPrevious", "setupFamilyCode", "plannedEnergyKwhPerOutput", "plannedEnergyCostPerKwhBase", "eligibleWorkCenterIds"]}
      options={activeCenters.map(x => ({ id: x.id, label: recordLabel(x) }))} displayValue={row => centerLabel(String(row.workCenterId ?? ""), typeof row.workCenterName === "string" ? row.workCenterName : undefined)} workCenters={workCenters}
      help="Her operasyon için tercih edilen iş merkezi zorunludur. Alternatif iş merkezleri isteğe bağlıdır ve aynı operasyonu yapabilen diğer merkezler olarak seçilir."
      onRows={rows => edit("operations", rows.map((r, i) => ({ ...r, sequence: i + 1 })) as RouteLine[])} max={50} />
    <section className="mrd-summary" aria-label="Özet"><h2>Özet</h2><dl>
      <div><dt>Bileşen sayısı</dt><dd>{recipe.lines.length}</dd></div>
      <div><dt>Operasyon sayısı</dt><dd>{recipe.operations.length}</dd></div>
      <div><dt>Toplam standart maliyet</dt><dd>{recipe.lines.reduce((sum, x) => sum + num(x.quantity) * (1 + num(x.scrapPercent) / 100) * num(x.standardUnitCostBase), 0).toLocaleString("tr-TR")}</dd></div>
    </dl></section>
    <section className="mrd-activity" aria-label="İşlem günlüğü"><h2>İşlem günlüğü</h2>
      {activity.length > 0 ? <ul>{activity.map((item, i) => <li key={`${item.createdAt}-${i}`}><strong>{item.step}</strong>{item.message ? ` - ${item.message}` : ""}</li>)}</ul> : <p>Henüz işlem kaydı yok.</p>}
    </section>
    </div>
  </div></div>;
}

function RecipeGrid({ title, labels, rows, fields, onRows, max = 200, options = [], stockOptions = [], displayValue, workCenters = [], help }: { title: string; labels: string[]; rows: Record<string, unknown>[]; fields: string[]; onRows: (rows: Record<string, unknown>[]) => void; max?: number; options?: { id: string; label: string }[]; stockOptions?: SearchableRecordOption[]; displayValue?: (row: Record<string, unknown>) => string; workCenters?: WorkCenterOption[]; help?: string }) {
  const update = (index: number, field: string, value: unknown) => onRows(rows.map((x, ix) => ix === index ? { ...x, [field]: value } : x));
  const centerField = title === "Rota";
  const alternate = centerField ? fields.indexOf("eligibleWorkCenterIds") : -1;
  const mainFields = fields.map((field, index) => ({ field, index })).filter(({ index }) => index !== alternate);
  const control = (row: Record<string, unknown>, i: number, field: string, j: number) => {
    if (field === "eligibleWorkCenterIds" && centerField) return <SearchMultiSelect mode="popup" label={`Alternatif iş merkezleri ${i + 1}`}
      values={((row.eligibleWorkCenterIds ?? []) as string[]).filter((id) => id !== row.workCenterId)}
      choices={workCenters.filter((x) => x.id !== row.workCenterId && (x.isActive || ((row.eligibleWorkCenterIds ?? []) as string[]).includes(x.id)))
        .map((x) => ({ value: x.id, label: recordLabel(x) + (x.isActive ? "" : " (pasif)") }))}
      maximum={19} onChange={(ids) => update(i, field, [...ids, ...(row.workCenterId ? [String(row.workCenterId)] : [])])} />;
    if (field === "componentStockItemId") return <RecipeStockPicker label={`${labels[j]} ${i + 1}`} value={String(row[field] ?? "")} selectedLabel={displayValue?.(row)}
      options={stockOptions} change={value => update(i, field, value)} />;
    if (field === "workCenterId" && centerField) return <select aria-label={`${labels[j]} ${i + 1}`} value={String(row[field] ?? "")} onChange={e => {
        const selected = e.target.value;
        onRows(rows.map((x, ix) => ix === i ? { ...x, workCenterId: selected,
          eligibleWorkCenterIds: [...(row.eligibleWorkCenterIds as string[] ?? []).filter(x => x !== row.workCenterId), ...(selected ? [selected] : [])] } : x));
      }} required><option value="" hidden disabled>İş merkezi seçin</option>{String(row[field] ?? "") && !options.some(x => x.id === row[field]) && <option value={String(row[field])}>{displayValue?.(row)} (pasif)</option>}{options.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}</select>;
    return <input aria-label={`${labels[j]} ${i + 1}`} value={String(row[field] ?? "")} onChange={e => update(i, field, e.target.value)} className={field === "setupFamilyCode" ? undefined : "mrd-number"} />;
  };
  const colCount = mainFields.length + 1;
  return <section className={`mrd-card ${centerField ? "mrd-routes" : "mrd-components"}`} aria-label={title}>
    <div className="mrd-card-head"><h2>{title}</h2><button type="button" className="secondary mrd-add" disabled={rows.length >= max} onClick={() => onRows([...rows, Object.fromEntries(fields.map(x => [x, x === "eligibleWorkCenterIds" ? [] : ""]))])}><Plus size={15} aria-hidden="true" />Satır ekle</button></div>
    <DocumentInputGrid aria-label={title + " satırları"} role="table" columnWidths={centerField ? ROUTE_WIDTHS : COMPONENT_WIDTHS}>
      <thead role="rowgroup"><tr role="row">{mainFields.map(({ field, index }) => <th key={field} role="columnheader" scope="col">{labels[index]}{field === "workCenterId" ? " *" : ""}</th>)}<th role="columnheader" aria-label="Satır işlemleri" scope="col" /></tr></thead>
      <tbody role="rowgroup">{rows.map((row, i) => <Fragment key={i}>
        <tr role="row" className="mrd-line">{mainFields.map(({ field, index }) => <td key={field} role="cell" data-mrd-field={field}>
          <span className="mrd-stacked-label" aria-hidden="true">{labels[index]}{field === "workCenterId" ? " *" : ""}</span>
          {control(row, i, field, index)}</td>)}
          <td role="cell" className="mrd-row-actions"><button type="button" className="secondary" aria-label={`${title} satırını sil`} title="Satırı sil" onClick={() => onRows(rows.filter((_, ix) => ix !== i))}><Trash2 size={15} aria-hidden="true" /></button></td>
        </tr>
        {alternate >= 0 && <tr role="row" className="mrd-alternate-row"><td role="cell" colSpan={colCount}>
          <div className="mrd-alternate-field"><span aria-hidden="true">{labels[alternate]} <small>(isteğe bağlı)</small></span>{control(row, i, fields[alternate], alternate)}</div>
        </td></tr>}
      </Fragment>)}
      {rows.length === 0 && <tr><td className="mrd-empty" colSpan={colCount}>Henüz satır yok.</td></tr>}</tbody>
    </DocumentInputGrid>
    {help && <p className="mrd-grid-help">{help}</p>}
  </section>;
}
