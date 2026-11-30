import type { DraftInput } from "../types";
import { RecordFormGroup, RequiredMark } from "../../record-form/RecordForm";

type Props = {
  draft: DraftInput;
  onUpdate: <K extends keyof DraftInput>(
    field: K,
    value: DraftInput[K],
  ) => void;
};

/**
 * Belge toplamları tedarikçi belgesinden girilir (hesaplanmaz), bu yüzden belge takımının salt okunur toplamlar
 * bloğu yerine giriş alanlarıdır; sırası belge toplamlarınınkiyle aynıdır.
 */
export function InvoiceDraftTotals({
  draft,
  onUpdate,
}: Props) {
  const lineTotal = draft.lines.reduce((sum, line) => sum + (Number(line.total) || 0), 0);
  const difference = (Number(draft.grandTotal) || 0) - lineTotal;
  return (
    <RecordFormGroup title="Belge toplamları" hint="Toplamları tedarikçi belgesinden aynen aktarın." bodyClassName="doc-form-fields sid-totals-fields">
        <p className="rf-field rf-span-2" aria-live="polite">
          Satır toplamları: <b>{lineTotal.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {draft.currencyCode}</b>
          {" · Belge genel toplamı farkı: "}
          <b>{difference.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {draft.currencyCode}</b>
        </p>
        <label>
          <span>Ara toplam <RequiredMark /></span>
          <input
            className="rf-num"
            type="number"
            min="0"
            step="0.01"
            value={draft.subtotal}
            onChange={(e) => onUpdate("subtotal", e.target.value)}
            required
          />
        </label>
        <label>
          <span>İskonto toplamı <RequiredMark /></span>
          <input
            className="rf-num"
            type="number"
            min="0"
            step="0.01"
            value={draft.discountTotal}
            onChange={(e) => onUpdate("discountTotal", e.target.value)}
            required
          />
        </label>
        <label>
          <span>Vergi toplamı <RequiredMark /></span>
          <input
            className="rf-num"
            type="number"
            min="0"
            step="0.01"
            value={draft.taxTotal}
            onChange={(e) => onUpdate("taxTotal", e.target.value)}
            required
          />
        </label>
        <label>
          <span>Genel toplam <RequiredMark /></span>
          <input
            className="rf-num"
            type="number"
            min="0"
            step="0.01"
            value={draft.grandTotal}
            onChange={(e) => onUpdate("grandTotal", e.target.value)}
            required
          />
        </label>
    </RecordFormGroup>
  );
}
