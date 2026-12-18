import { useRef } from "react";
import { Plus, X } from "lucide-react";
import { confirmDialog } from "../../confirmDialog";
import { isInPopup, ownsKeyboard, useWindowKeyDown } from "../../record-form/recordFormKeys";
import { useCommerceDocumentWidgetsHidden } from "../../shell/workspaceWidgets";
import { categories, type LineInput } from "../types";
import type { DirectCashBudgetEditorProps } from "./DirectCashBudgetEditor";
import "../../finance-budget/budget-draft.css";
import "./direct-cash-budget-draft.css";

type Props = Omit<DirectCashBudgetEditorProps, "selected">;
const MAX_LINES = 1200;

function currencyAmount(value: number, currency: string): string {
  try {
    const formatter = new Intl.NumberFormat("tr-TR", { style: "currency", currency, currencyDisplay: "code" });
    const parts = formatter.formatToParts(value).filter(part => part.type !== "currency").map(part => part.value).join("").trim();
    return `${parts} ${currency}`;
  } catch {
    return [value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), currency].filter(Boolean).join(" ");
  }
}

export default function DirectCashBudgetDraftForm({ name, year, currency, lines, busy, onSubmit, onNameChange,
  onYearChange, onCurrencyChange, onAddLine, onUpdateLine, onRemoveLine, onCancel }: Props) {
  useCommerceDocumentWidgetsHidden(true);
  const form = useRef<HTMLFormElement>(null);
  const baseline = useRef({ name, year, currency, lines });
  const dirty = name !== baseline.current.name || year !== baseline.current.year || currency !== baseline.current.currency
    || lines !== baseline.current.lines;
  const saveBlocked = busy || !name.trim() || !/^[A-Z]{3}$/.test(currency) || lines.length === 0 || lines.length > MAX_LINES;
  const canAdd = !busy && lines.length < MAX_LINES;
  const inflow = lines.filter(line => line.direction === "Inflow").reduce((sum, line) => sum + Number(line.amount || 0), 0);
  const outflow = lines.filter(line => line.direction === "Outflow").reduce((sum, line) => sum + Number(line.amount || 0), 0);

  const cancel = async () => {
    if (busy) return;
    if (!dirty || await confirmDialog({
      title: "Kaydedilmemiş değişiklikler", message: "Kaydedilmemiş değişiklikler kaybolacak. Devam edilsin mi?",
      confirmLabel: "Taslağı bırak", cancelLabel: "Düzenlemeye dön",
    })) onCancel();
  };

  useWindowKeyDown(true, event => {
    if (!ownsKeyboard(form.current) || event.defaultPrevented || event.altKey || isInPopup(event.target)) return;
    if (event.key === "Escape" && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault();
      void cancel();
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s" && !event.shiftKey) {
      event.preventDefault();
      if (!saveBlocked) form.current?.requestSubmit();
    } else if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && event.shiftKey && canAdd) {
      event.preventDefault();
      onAddLine();
    }
  });

  return <form ref={form} className="budget-draft-form direct-cash-draft" aria-label="Yeni nakit bütçesi taslağı" onSubmit={event => {
    if (saveBlocked) { event.preventDefault(); return; }
    onSubmit(event);
  }}>
    <header className="budget-draft-heading">
      <div><h1>Doğrudan Nakit Bütçesi</h1><p>Tahsilat ve ödemeleri planlayın. Taslağı kaydetmek gerçek bir işlem başlatmaz.</p></div>
      <div className="budget-draft-actions">
        <button type="button" className="budget-draft-button" disabled={busy} onClick={() => void cancel()}>Vazgeç</button>
        <button type="submit" className="budget-draft-button is-primary" disabled={saveBlocked}>{busy ? "Kaydediliyor…" : "Kaydet"}</button>
      </div>
    </header>
    <section className="budget-draft-box" aria-label="Plan kimliği">
      <h2>Plan kimliği</h2>
      <div className="budget-draft-identity">
        <label><span>Mali yıl <span aria-hidden="true">*</span></span>
          <input required type="number" min={2000} max={2100} value={year} disabled={busy}
            onChange={event => onYearChange(Number(event.target.value))} /></label>
        <label><span>Plan adı <span aria-hidden="true">*</span></span>
          <input required value={name} maxLength={120} disabled={busy} onChange={event => onNameChange(event.target.value)} /></label>
        <label><span>Para birimi (ISO 4217) <span aria-hidden="true">*</span></span>
          <input required value={currency} minLength={3} maxLength={3} pattern="[A-Z]{3}" disabled={busy} aria-describedby="cash-draft-currency-note"
            onChange={event => onCurrencyChange(event.target.value.toUpperCase())} /></label>
      </div>
      <p className="budget-draft-note cash-draft-currency-note" id="cash-draft-currency-note">Plan aynı para birimindeki tahmin satırlarıyla toplanır; kur çevrimi yapılmaz.</p>
    </section>
    <section className="budget-draft-box budget-draft-entries" aria-label="Aylık nakit satırları">
      <div className="budget-draft-entries-title">
        <div><h2>Aylık nakit satırları</h2><p>En çok 1.200 satır; ayın ilk günü kullanılır.</p></div>
        <button className="budget-draft-button" type="button" data-line-add-shortcut title="Ctrl+Shift+Enter ile satır ekle"
          disabled={!canAdd} onClick={onAddLine}><Plus size={14} aria-hidden="true" /> Satır ekle</button>
      </div>
      <div role="table" aria-label="Nakit bütçesi satırları" className="budget-draft-grid">
        <div role="row" className="budget-draft-grid-head">
          <span role="columnheader">Ay</span><span role="columnheader">Tür</span><span role="columnheader">Kategori</span>
          <span role="columnheader">Açıklama</span><span role="columnheader">Tutar</span><span role="columnheader" aria-label="İşlem" />
        </div>
        {lines.map((line, index) => <div role="row" className="budget-draft-grid-row" key={index}>
          <label role="cell"><span>Ay</span><input aria-label="Ay" type="month" required value={line.periodStart.slice(0, 7)}
            disabled={busy} onChange={event => onUpdateLine(index, { periodStart: `${event.target.value}-01` })} /></label>
          <label role="cell"><span>Tür</span>
            <select aria-label="Tür" value={line.direction} disabled={busy} onChange={event => onUpdateLine(index, { direction: event.target.value as LineInput["direction"] })}>
              <option value="Inflow">Tahsilat</option><option value="Outflow">Ödeme</option>
            </select></label>
          <label role="cell"><span>Kategori</span>
            <select aria-label="Kategori" value={line.category} disabled={busy} onChange={event => onUpdateLine(index, { category: event.target.value })}>
              {categories.map(([value, label]) => <option key={value} value={value}>{value === "Suppliers" && line.direction === "Outflow" ? "Tedarikçi ödemeleri" : label}</option>)}
            </select></label>
          <label role="cell"><span>Açıklama</span><input aria-label="Açıklama" required maxLength={240} value={line.description} disabled={busy}
            onChange={event => onUpdateLine(index, { description: event.target.value })} /></label>
          <label role="cell"><span>Tutar</span><input aria-label="Tutar" required type="number" min={0} max="9999999999999999" step="0.01"
            value={line.amount} disabled={busy} onChange={event => onUpdateLine(index, { amount: Number(event.target.value) })} /></label>
          <span role="cell" className="budget-draft-row-tools"><button type="button" className="budget-draft-button"
            aria-label={`Satır ${index + 1} sil`} title={lines.length <= 1 ? "En az bir satır kalmalı" : "Satırı sil"}
            disabled={busy || lines.length <= 1} onClick={() => onRemoveLine(index)}><X size={14} aria-hidden="true" /></button></span>
        </div>)}
      </div>
      <div className="budget-draft-footer cash-draft-footer" aria-live="polite">
        <span>{lines.length} satır</span><span>Tahsilat {currencyAmount(inflow, currency)} · Ödeme {currencyAmount(outflow, currency)}</span>
        <strong>Net nakit: {currencyAmount(inflow - outflow, currency)}</strong>
      </div>
    </section>
    <p className="budget-draft-note">Sürüm 1 · Onaylama farklı bir firma yöneticisi tarafından yapılır.</p>
  </form>;
}
