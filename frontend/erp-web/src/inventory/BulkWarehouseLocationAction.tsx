import { ListPlus } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { PageDialog, type ActionStatus } from "../custom-page/PageDialog";
import { api } from "../erpApi";
import type { ShellAction } from "../page-templates/PageShell";
import SearchableRecordPicker from "../SearchableRecordPicker";
import { BULK_LOCATION_LIMIT, generateLocationRange, parseLocationPaste, validateBulkLocations, type LocationRange } from "./bulkWarehouseLocations";
import "./bulk-warehouse-locations.css";

export type BulkWarehouseLocation = { id: string; code: string; name: string; isActive: boolean };
type Props = {
  token: string; warehouseId: string; warehouseLabel: string; locations: BulkWarehouseLocation[];
  disabledReason?: string; onSaved: (count: number) => void; onUncertain: () => void; children: (action: ShellAction) => ReactNode;
};
const EMPTY_RANGE: LocationRange = { prefix: "", start: "", end: "", namePrefix: "", children: "" };

export function BulkWarehouseLocationAction({ token, warehouseId, warehouseLabel, locations, disabledReason, onSaved, onUncertain, children }: Props) {
  const [opener, setOpener] = useState<{ element: HTMLElement | null; warehouseId: string } | null>(null);
  const [mode, setMode] = useState<"range" | "paste">("range");
  const [range, setRange] = useState(EMPTY_RANGE);
  const [paste, setPaste] = useState("");
  const [parent, setParent] = useState("");
  const [status, setStatus] = useState<ActionStatus | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<number, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const dialogId = useId();
  const parentId = useId();
  const helpId = useId();
  const activeLocations = locations.filter(location => location.isActive);
  const selectedParent = activeLocations.find(location => location.id === parent);
  const preview = validateBulkLocations(mode === "range" ? generateLocationRange(range) : parseLocationPaste(paste),
    locations.map(location => location.code), selectedParent?.id);
  const blocked = disabledReason || (uncertain ? "Kaydetme sonucu belirsiz. Pencereyi kapatıp konum listesini yenileyin." : undefined)
    || (parent && !selectedParent ? "Seçili üst konum artık etkin değil." : undefined)
    || (Object.keys(fieldErrors).length ? "Sunucunun işaretlediği satırları düzeltin." : undefined)
    || (preview.items.length === 0 ? "Kaydetmeden önce geçerli konumlar girin." : undefined);

  useEffect(() => {
    setOpener(current => current?.warehouseId === warehouseId ? current : null);
    setBusy(false);
    return () => { pending.current?.abort(); pending.current = null; };
  }, [warehouseId, token]);
  const clearMessages = () => { setStatus(null); setFieldErrors({}); };
  const reset = () => { setMode("range"); setRange(EMPTY_RANGE); setPaste(""); setParent(""); setUncertain(false); clearMessages(); };
  const close = () => { if (!pending.current) setOpener(null); };
  const submit = async () => {
    if (blocked || pending.current || opener?.warehouseId !== warehouseId || !warehouseId) return;
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    clearMessages();
    try {
      const endpoint = `/api/warehouses/${encodeURIComponent(warehouseId)}/locations/bulk`;
      const result = await api<{ created?: { id: string; code: string; warehouseId: string }[] }>(endpoint, token, {
        method: "POST", signal: request.signal, body: JSON.stringify({ items: preview.items }),
      });
      if (request.signal.aborted) return;
      const asciiCodes = preview.items.every(item => /^[\x00-\x7f]+$/.test(item.code));
      const expected = new Set(preview.items.map(item => item.code.toUpperCase()));
      const ids = new Set<string>();
      const codes = new Set<string>();
      if (!Array.isArray(result?.created) || result.created.length !== preview.items.length || !result.created.every(item => {
        if (typeof item?.id !== "string" || !item.id.trim() || typeof item?.code !== "string" || !item.code.trim()
          || typeof item.warehouseId !== "string" || item.warehouseId.toLowerCase() !== warehouseId.toLowerCase()) return false;
        const id = item.id.trim().toLowerCase();
        const code = item.code.trim();
        if (ids.has(id) || codes.has(code) || (asciiCodes && !expected.delete(code.toUpperCase()))) return false;
        ids.add(id);
        codes.add(code);
        return true;
      })) {
        setUncertain(true);
        setStatus({ tone: "error", text: "Kaydın tamamlandığı doğrulanamadı. Yeniden göndermeden önce konum listesini kontrol edin." });
        onUncertain();
        return;
      }
      setOpener(null);
      onSaved(result.created.length);
    } catch (error) {
      if (request.signal.aborted) return;
      const failure = error as Error & { status?: number; fieldErrors?: Record<string, string[]> };
      const errors: Record<number, string[]> = {};
      for (const [field, messages] of Object.entries(failure.fieldErrors ?? {})) {
        const match = /^items(?:\[(\d+)\]|\.(\d+))(?:\.|$)/i.exec(field);
        if (match && Array.isArray(messages)) {
          const index = Number(match[1] ?? match[2]);
          if (index < preview.rows.length) errors[index] = [...(errors[index] ?? []), ...messages.filter(message => typeof message === "string")];
        }
      }
      setFieldErrors(errors);
      if (!failure.status || failure.status >= 500) {
        setUncertain(true);
        onUncertain();
      }
      setStatus({ tone: "error", text: failure.status && failure.status < 500
        ? failure.message || "Konumlar kaydedilemedi." : "Kaydın sonucu doğrulanamadı. Yeniden göndermeden önce konum listesini kontrol edin." });
    } finally {
      if (pending.current === request) pending.current = null;
      if (!request.signal.aborted) setBusy(false);
    }
  };
  const rangeField = (key: keyof LocationRange, label: string, pattern = false, placeholder = "") => <label>
    <span>{label}</span>
    <input value={range[key]} inputMode={pattern ? "numeric" : undefined} maxLength={pattern ? 6 : key === "prefix" ? 40 : 120}
      placeholder={placeholder} disabled={busy} onChange={event => {
        const value = event.currentTarget.value;
        setRange(current => ({ ...current, [key]: value })); clearMessages();
      }} />
  </label>;

  const action: ShellAction = { id: "bulk-warehouse-locations", label: "Toplu konum ekle", kind: "normal",
    icon: <ListPlus size={15} aria-hidden="true" />, disabled: !!disabledReason || !warehouseId || opener?.warehouseId === warehouseId,
    disabledReason, run: (element) => {
      if (disabledReason || !warehouseId || opener?.warehouseId === warehouseId) return;
      reset();
      setOpener({ warehouseId, element: element ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null) });
    } };
  return <>
    {children(action)}
    <PageDialog open={opener?.warehouseId === warehouseId} id={dialogId} title="Toplu konum ekle" presentation="dialog" size="lg" trapFocus saveInDialogOnly
      onClose={close} returnFocus={opener?.element ?? null} status={status} className="nx-bulk-warehouse-locations"
      save={{ label: "Kaydet", busy, disabledReason: blocked, run: () => void submit() }} ids={["location-inputs"]} renderOwned={() => <div className="nx-bulk-location-form">
        <dl className="nx-bulk-location-warehouse"><dt>Depo</dt><dd>{warehouseLabel}</dd></dl>
        {!locations.length && <p className="nx-bulk-location-hint">
          İlk rafları eklemeden önce açık depo sayımı ve konumsuz stok kontrol edilir. Bu işlem mevcut stoku bir rafa taşımaz.
        </p>}
        <div className="nx-bulk-location-mode" role="group" aria-label="Tanımlama yöntemi">
          <button type="button" aria-pressed={mode === "range"} disabled={busy} onClick={() => { setMode("range"); clearMessages(); }}>Kod aralığı</button>
          <button type="button" aria-pressed={mode === "paste"} disabled={busy} onClick={() => { setMode("paste"); clearMessages(); }}>Liste yapıştır</button>
        </div>
        <div className="nx-bulk-location-parent">
          <label htmlFor={parentId}>Varsayılan üst konum (isteğe bağlı)</label>
          <SearchableRecordPicker id={parentId} triggerLabel="Varsayılan üst konum" options={activeLocations.map(location => ({ id: location.id, label: `${location.code} · ${location.name}` }))}
            selectedId={parent} selectedLabel={parent && !selectedParent ? "Üst konum etkin değil" : undefined}
            title="Etkin bir üst konum seçin" placeholder="Üst konum yok" searchPlaceholder="Kod veya ad ara"
            emptyMessage="Bu depoda eşleşen etkin konum yok." clearable disabled={busy} modalKeyboard maxVisibleOptions={activeLocations.length || 1}
            onSelect={id => { setParent(id); clearMessages(); }} />
        </div>
        {mode === "range" ? <>
          <div className="nx-bulk-location-range">
            {rangeField("prefix", "Kod ön eki", false, "RAF-")}{rangeField("start", "Başlangıç", true, "01")}{rangeField("end", "Bitiş", true, "05")}
            {rangeField("namePrefix", "Konum adı ön eki", false, "Raf")}{rangeField("children", "Raf başına alt konum (isteğe bağlı)", true, "0")}
          </div>
          <p className="nx-bulk-location-hint">Örnek: RAF- ve 01–05 aralığı, RAF-01 ile RAF-05 kodlarını üretir. Raf başına 2 girerseniz RAF-01-01 ve RAF-01-02 gibi alt konumlar aynı kayıtta eklenir.</p>
        </> : <label className="nx-bulk-location-paste">
          <span>Yapıştırılacak liste</span>
          <textarea aria-label="Yapıştırılacak liste" aria-describedby={helpId} value={paste} rows={4} maxLength={100000} disabled={busy}
            placeholder={"RAF-01\tRaf 01\nRAF-01-01\tAlt konum 1\tRAF-01"} onChange={event => { setPaste(event.currentTarget.value); clearMessages(); }} />
          <small id={helpId}>Excel’den şu sırayla yapıştırın: Konum kodu, Konum adı, isteğe bağlı Üst konum kodu. Üçüncü sütun listedeki yeni bir konumu gösterir. Boşsa seçili üst konum kullanılır. Sekme veya noktalı virgül ayırıcı kabul edilir.</small>
        </label>}
        <section aria-label="Konum önizlemesi" className="nx-bulk-location-preview">
          <header><h3>Önizleme</h3><span aria-live="polite">{preview.rows.length} / {BULK_LOCATION_LIMIT} konum</span></header>
          {preview.issue ? <p role="alert">{preview.issue}</p> : preview.rows.length ? <div className="nx-bulk-location-preview-scroll" tabIndex={0} aria-label="Önizleme satırları">
            <table><thead><tr><th scope="col">Satır</th><th scope="col">Konum kodu</th><th scope="col">Konum adı</th><th scope="col">Üst konum</th><th scope="col">Kontrol</th></tr></thead>
              <tbody>{preview.rows.map((row, index) => {
                const errors = [...row.errors, ...(fieldErrors[index] ?? [])];
                return <tr key={row.line} data-invalid={errors.length ? "true" : undefined}>
                  <td>{row.line}</td><td>{row.code || "—"}</td><td>{row.name || "—"}</td><td>{row.parentCode ?? (row.parentLocationId ? selectedParent?.code : null) ?? "—"}</td>
                  <td>{errors.length ? errors.join(" ") : "Hazır"}</td>
                </tr>;
              })}</tbody>
            </table>
          </div> : <p>Aralığı doldurun veya listeyi yapıştırın. Kayıtlar burada gösterilir.</p>}
        </section>
      </div>} />
  </>;
}
