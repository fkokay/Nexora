import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { FileSpreadsheet, FileText, Pencil } from "lucide-react";
import type { GridExportActions } from "../AdvancedDataGrid";
import { PageDialog } from "../custom-page/PageDialog";
import { api } from "../erpApi";
import type { StockItemUnitConversion } from "../erp-types";
import { RowActionsMenu } from "../page-templates/RowActionsMenu";
import "./stock-unit-conversion-tools.css";

export type ConversionRow = Pick<StockItemUnitConversion, "id" | "unitCode" | "factorToBase">;
type Props = {
  token: string; stockId: string; selected?: ConversionRow; canEdit: boolean; loading: boolean; hasRows: boolean;
  newButton: ReactNode; actions: RefObject<GridExportActions | null>; onRefresh: () => void;
};
const decimalText = (value: string) => {
  const text = value.trim().replace(",", ".");
  return /^\d{1,10}(?:\.\d{1,8})?$/.test(text) && Number(text) > 0 ? text.replace(/^0+(?=\d)/, "") : null;
};

/** Update only the selected conversion's factor. Its unit code and recorded movements are not edited. */
export function StockUnitConversionTools({ token, stockId, selected, canEdit, loading, hasRows, newButton, actions, onRefresh }: Props) {
  const id = useId();
  const editTrigger = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState<ConversionRow | null>(null);
  const [factor, setFactor] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  const permissions = useRef({ canEdit, stockId });
  permissions.current = { canEdit, stockId };
  useEffect(() => () => pending.current?.abort(), [token, stockId]);
  const close = () => { if (!pending.current) { setEditing(null); setError(""); } };
  const save = async () => {
    const next = decimalText(factor);
    if (!canEdit || !editing || !next || pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    setError("");
    const route = `/api/stock/items/${encodeURIComponent(stockId)}/units`;
    try {
      const { conversions } = await api<{ conversions: StockItemUnitConversion[] }>(route, token, { signal: request.signal });
      if (request.signal.aborted || permissions.current.stockId !== stockId || !permissions.current.canEdit) return;
      const current = conversions.find(({ id }) => id === editing.id);
      if (!current || current.unitCode !== editing.unitCode || current.factorToBase !== editing.factorToBase) {
        setError("Birim dönüşümü değişmiş veya artık mevcut değil. Listeyi yenileyip kaydı yeniden seçin.");
        onRefresh();
        return;
      }
      await api<StockItemUnitConversion>(`${route}/${encodeURIComponent(editing.id)}`, token, {
        method: "PUT", signal: request.signal,
        // Keep the exact decimal accepted by the API (without a JavaScript float round-trip).
        body: `{"unitCode":${JSON.stringify(current.unitCode)},"factorToBase":${next}}`,
      });
      if (!request.signal.aborted) { setEditing(null); onRefresh(); }
    } catch (failure) {
      if (!request.signal.aborted) setError(failure instanceof Error ? failure.message : "Birim dönüşümü güncellenemedi.");
    } finally {
      if (pending.current === request) { pending.current = null; if (!request.signal.aborted) setBusy(false); }
    }
  };
  const dialogHost = editTrigger.current?.closest(".tenant-custom-page") ?? document.getElementById("root") ?? document.body;
  return <div className="stock-unit-tools" role="group" aria-label="Birim dönüşümü işlemleri">
    {newButton}
    <button ref={editTrigger} type="button" className="advanced-grid-action" disabled={!canEdit || !selected || loading}
      title={!canEdit ? "Birim dönüşümünü yalnız yetkili firma yöneticisi düzenleyebilir." : !selected ? "Önce bir birim satırı seçin." : undefined}
      onClick={() => { if (selected) { setEditing(selected); setFactor(String(selected.factorToBase)); setError(""); } }}>
      <Pencil size={15} aria-hidden="true" /> Düzenle
    </button>
    <button type="button" className="advanced-grid-action" disabled={!hasRows || loading} onClick={() => void actions.current?.exportExcel()}>
      <FileSpreadsheet size={15} aria-hidden="true" /> Excel
    </button>
    <div className="stock-unit-tools-more"><RowActionsMenu row={{}} label="Birim dönüşümü diğer işlemleri" actions={[
      { id: "csv", label: "CSV", icon: FileText, visible: () => true, disabled: () => hasRows && !loading ? null : "Aktarılacak satır yok.",
        run: () => actions.current?.exportCsv() },
    ]} /></div>
    {editing && createPortal(<PageDialog id={id} title="Birim dönüşümünü düzenle" presentation="dialog" open trapFocus size="sm"
      onClose={close} returnFocus={editTrigger.current} status={error ? { tone: "error", text: error } : null}
      save={{ label: "Kaydet", busy, disabledReason: !canEdit || !decimalText(factor) ? "Pozitif bir katsayı girin (en fazla 8 ondalık basamak)." : undefined, run: () => void save() }}
      saveInDialogOnly ids={["factor"]} renderOwned={() => <div className="stock-unit-edit-fields">
        <label>Birim<input type="text" value={editing.unitCode} readOnly /></label>
        <label>Ana birim katsayısı<input inputMode="decimal" value={factor} maxLength={19} disabled={busy} onChange={(event) => setFactor(event.target.value)} /></label>
      </div>} />, dialogHost)}
  </div>;
}
