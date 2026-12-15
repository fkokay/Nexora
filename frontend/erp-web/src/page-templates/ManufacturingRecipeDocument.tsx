import { useEffect, useState } from "react";
import { api, loadAllPages } from "../erpApi";
import { SearchMultiSelect } from "../custom-page/SearchSelectControl";
import { PageShell, type ShellAction } from "./PageShell";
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
  const cell = (label: string, value: string | number, onChange: (value: string) => void, type = "text") => <label>{label}<input type={type} value={value} onChange={e => onChange(e.target.value)} /></label>;
  const activeStock = stockItems.filter(x => x.isActive);
  const activeCenters = workCenters.filter(x => x.isActive);
  const stockLabel = (id: string, fallback?: string) => recordLabel(stockItems.find(x => x.id === id) ?? { code: "", name: fallback || "Pasif veya erişilemeyen stok kartı" });
  const centerLabel = (id: string, fallback?: string) => recordLabel(workCenters.find(x => x.id === id) ?? { code: "", name: fallback || "Pasif veya erişilemeyen iş merkezi" });
  const actions: ShellAction[] = [{ id: "save", label: "Kaydet", kind: "primary", disabled: busy, run: () => void save() }];
  if (id) {
    actions.push(recipe.isActive
      ? { id: "deactivate", label: "Pasife al", kind: "normal", disabled: busy, run: () => void transition("deactivate") }
      : { id: "activate", label: "Etkinleştir", kind: "normal", disabled: busy, run: () => void transition("activate") });
  }
  const status = <span className={`belge-badge${recipe.isActive ? " is-Open" : ""}`}>{recipe.isActive ? "Aktif" : "Pasif"}</span>;
  return <div className="belge-template-page mrd-page">
    <PageShell title={recipe.code || "Yeni üretim reçetesi"} titleAside={status} crumbs={[]} actions={actions}>
    {message && <p role="status" className="mrd-message">{message}</p>}
    <section className="belge-fields" aria-label="Reçete alanları">{cell("Kod", recipe.code, v => edit("code", v))}{cell("Ad", recipe.name, v => edit("name", v))}
      <label>Mamul stok kartı<select aria-label="Mamul stok kartı" value={recipe.productStockItemId} onChange={e => edit("productStockItemId", e.target.value)} required>
        <option value="" hidden disabled>Mamul seçin</option>{recipe.productStockItemId && !activeStock.some(x => x.id === recipe.productStockItemId) && <option value={recipe.productStockItemId}>{stockLabel(recipe.productStockItemId, recipe.productName)} (pasif)</option>}
        {activeStock.map(x => <option key={x.id} value={x.id}>{recordLabel(x)}</option>)}</select></label>{cell("Çıktı miktarı", recipe.outputQuantity, v => edit("outputQuantity", num(v)), "number")}</section>
    <RecipeGrid title="Bileşenler" labels={["Stok kartı", "Miktar", "Fire %", "Standart maliyet"]} rows={recipe.lines} fields={["componentStockItemId", "quantity", "scrapPercent", "standardUnitCostBase"]}
      options={activeStock.map(x => ({ id: x.id, label: recordLabel(x) }))} displayValue={row => stockLabel(String(row.componentStockItemId ?? ""), typeof row.componentName === "string" ? row.componentName : undefined)}
      onRows={rows => edit("lines", rows as ComponentLine[])} />
    <RecipeGrid title="Rota" labels={["Tercih edilen iş merkezi", "Kurulum dk", "Birim çalışma dk", "Bekleme günü", "Kurulum ailesi", "Enerji", "Enerji maliyeti", "Alternatif iş merkezleri"]}
      rows={recipe.operations} fields={["workCenterId", "setupMinutes", "runMinutesPerOutputUnit", "minimumWaitDaysAfterPrevious", "setupFamilyCode", "plannedEnergyKwhPerOutput", "plannedEnergyCostPerKwhBase", "eligibleWorkCenterIds"]}
      options={activeCenters.map(x => ({ id: x.id, label: recordLabel(x) }))} displayValue={row => centerLabel(String(row.workCenterId ?? ""), typeof row.workCenterName === "string" ? row.workCenterName : undefined)} workCenters={workCenters}
      onRows={rows => edit("operations", rows.map((r, i) => ({ ...r, sequence: i + 1 })) as RouteLine[])} max={50} />
    <p>Her operasyon için tercih edilen iş merkezi zorunludur. Alternatif iş merkezleri isteğe bağlıdır ve aynı operasyonu yapabilen diğer merkezler olarak seçilir.</p>
    <section className="belge-totals mrd-summary"><h2>Özet</h2><p>Bileşen sayısı: {recipe.lines.length} · Operasyon sayısı: {recipe.operations.length}</p>
      <p>Toplam standart maliyet: {recipe.lines.reduce((sum, x) => sum + num(x.quantity) * (1 + num(x.scrapPercent) / 100) * num(x.standardUnitCostBase), 0).toLocaleString("tr-TR")}</p></section>
    <section className="belge-activity" aria-label="İşlem günlüğü"><h2>İşlem günlüğü</h2><ul>{activity.map((item, i) => <li key={`${item.createdAt}-${i}`}><strong>{item.step}</strong>{item.message ? ` — ${item.message}` : ""}</li>)}</ul></section>
    </PageShell>
  </div>;
}

function RecipeGrid({ title, labels, rows, fields, onRows, max = 200, options = [], displayValue, workCenters = [] }: { title: string; labels: string[]; rows: Record<string, unknown>[]; fields: string[]; onRows: (rows: Record<string, unknown>[]) => void; max?: number; options?: { id: string; label: string }[]; displayValue?: (row: Record<string, unknown>) => string; workCenters?: WorkCenterOption[] }) {
  const update = (index: number, field: string, value: unknown) => onRows(rows.map((x, ix) => ix === index ? { ...x, [field]: value } : x));
  const centerField = title === "Rota";
  return <section className="mrd-card" aria-label={title}><div className="mrd-card-head"><h2>{title}</h2><button type="button" disabled={rows.length >= max} onClick={() => onRows([...rows, Object.fromEntries(fields.map(x => [x, x === "eligibleWorkCenterIds" ? [] : ""]))])}>Satır ekle</button></div><div className="belge-grid-scroll nx-record-grid-frame"><table><thead><tr>{labels.map(x => <th key={x}>{x}</th>)}<th /></tr></thead><tbody>
    {rows.map((row, i) => <tr key={i}>{fields.map((field, j) => <td key={field}>
      {field === "eligibleWorkCenterIds" && centerField ? <SearchMultiSelect mode="both" label={`Alternatif iş merkezleri ${i + 1}`}
        values={((row.eligibleWorkCenterIds ?? []) as string[]).filter((id) => id !== row.workCenterId)}
        choices={workCenters.filter((x) => x.id !== row.workCenterId && (x.isActive || ((row.eligibleWorkCenterIds ?? []) as string[]).includes(x.id)))
          .map((x) => ({ value: x.id, label: recordLabel(x) + (x.isActive ? "" : " (pasif)") }))}
        maximum={19} onChange={(ids) => update(i, field, [...ids, ...(row.workCenterId ? [String(row.workCenterId)] : [])])} /> : (field === "componentStockItemId" || (field === "workCenterId" && centerField)) ? <select aria-label={`${labels[j]} ${i + 1}`} value={String(row[field] ?? "")} onChange={e => {
        if (field === "workCenterId") {
          const selected = e.target.value;
          onRows(rows.map((x, ix) => ix === i ? { ...x, workCenterId: selected,
            eligibleWorkCenterIds: [...(row.eligibleWorkCenterIds as string[] ?? []).filter(x => x !== row.workCenterId), ...(selected ? [selected] : [])] } : x));
        } else update(i, field, e.target.value);
      }} required><option value="" hidden disabled>{field === "workCenterId" ? "İş merkezi seçin" : "Stok kartı seçin"}</option>{String(row[field] ?? "") && !options.some(x => x.id === row[field]) && <option value={String(row[field])}>{displayValue?.(row)} (pasif)</option>}{options.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
        : <input aria-label={`${labels[j]} ${i + 1}`} value={Array.isArray(row[field]) ? (row[field] as string[]).join(", ") : String(row[field] ?? "")} onChange={e => update(i, field, e.target.value)} />}</td>)}<td><button aria-label={`${title} satırını sil`} onClick={() => onRows(rows.filter((_, ix) => ix !== i))}>Sil</button></td></tr>)}
    {rows.length === 0 && <tr><td className="mrd-empty" colSpan={labels.length + 1}>Henüz satır yok.</td></tr>}</tbody></table></div></section>;
}
