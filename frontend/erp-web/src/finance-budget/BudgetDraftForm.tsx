import { useRef } from "react";
import { Plus, X } from "lucide-react";
import { confirmDialog } from "../confirmDialog";
import { useCommerceDocumentWidgetsHidden } from "../shell/workspaceWidgets";
import { isInPopup, ownsKeyboard, useWindowKeyDown } from "../record-form/recordFormKeys";
import type { BudgetEditorProps } from "./BudgetEditor";
import "./budget-draft.css";

type Props = Omit<BudgetEditorProps, "selected" | "onNew">;

export default function BudgetDraftForm(props: Props) {
  const { name, year, entries, eligible, baseCurrency, controlsLocked, busy, onNameChange, onYearChange,
    onAddLine, onUpdateLine, onRemoveLine, onCancel, onSubmit } = props;
  useCommerceDocumentWidgetsHidden(true);
  const form = useRef<HTMLFormElement>(null);
  const firstYear = useRef(year);
  const dirty = name !== "" || year !== firstYear.current || entries.length !== 1 ||
    entries.some(row => Boolean(row.accountId || row.notes || row.plannedAmount) || row.periodStart !== `${year}-01-01`);
  const saveBlocked = controlsLocked || !baseCurrency || !eligible.length || !entries.length;
  const total = entries.reduce((sum, row) => sum + (Number(row.plannedAmount) || 0), 0);
  const amount = total.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const cancel = async () => {
    if (controlsLocked) return;
    if (!dirty || await confirmDialog({
      title: "Kaydedilmemiş değişiklikler",
      message: "Kaydedilmemiş değişiklikler kaybolacak. Devam edilsin mi?",
      confirmLabel: "Taslağı bırak",
      cancelLabel: "Düzenlemeye dön",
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
    } else if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key === "Enter") {
      event.preventDefault();
      if (!controlsLocked) onAddLine();
    }
  });

  return <form className="budget-draft-form" ref={form} aria-label="Yeni bütçe taslağı" onSubmit={event => {
    if (saveBlocked) { event.preventDefault(); return; }
    onSubmit(event);
  }}>
    <header className="budget-draft-heading">
      <div><h1>Yeni bütçe taslağı</h1><p>Mali yıl ve senaryoyu seçin, aylık bütçeyi hesap bazında girin.</p></div>
      <div className="budget-draft-actions">
        <button type="button" className="budget-draft-button" disabled={controlsLocked} onClick={() => void cancel()}>Vazgeç</button>
        <button type="submit" className="budget-draft-button is-primary" disabled={saveBlocked}>{busy ? "Kaydediliyor…" : "Kaydet"}</button>
      </div>
    </header>
    <section className="budget-draft-box" aria-label="Bütçe kimliği">
      <h2>Bütçe kimliği</h2>
      <div className="budget-draft-identity">
        <label><span>Mali yıl <span aria-hidden="true">*</span></span>
          <input type="number" required min={2000} max={2100} value={year} disabled={controlsLocked}
            onChange={event => onYearChange(Number(event.target.value))} /></label>
        <label><span>Senaryo adı <span aria-hidden="true">*</span></span>
          <input required autoComplete="off" maxLength={120} value={name} disabled={controlsLocked}
            onChange={event => onNameChange(event.target.value)} /></label>
        <label><span>Baz para birimi</span><input value={baseCurrency ? `${baseCurrency} · Firma para birimi` : ""} readOnly aria-describedby="budget-draft-currency-note" /></label>
      </div>
    </section>
    <section className="budget-draft-box budget-draft-entries" aria-label="Aylık bütçe satırları">
      <div className="budget-draft-entries-title">
        <div><h2>Aylık bütçe satırları</h2><p>Her satır bir hesap ve aya ait planlanan tahakkuktur.</p></div>
        <button type="button" className="budget-draft-button" data-line-add-shortcut title="Ctrl+Shift+Enter ile satır ekle"
          onClick={onAddLine} disabled={controlsLocked}><Plus size={14} aria-hidden="true" /> Satır ekle</button>
      </div>
      {!eligible.length && <p className="budget-draft-warning" role="status">Aktif gelir veya gider hesabı bulunamadı. Bütçe oluşturmadan önce hesap planını güncelleyin.</p>}
      {!entries.length && <p className="budget-draft-warning" role="status">Kaydetmek için en az bir bütçe satırı ekleyin.</p>}
      <div role="table" aria-label="Bütçe satırları" className="budget-draft-grid">
        <div role="row" className="budget-draft-grid-head">
          <span role="columnheader">Gelir / gider hesabı *</span><span role="columnheader">Ay *</span>
          <span role="columnheader">Plan tutarı *</span><span role="columnheader">Not</span><span role="columnheader" aria-label="İşlem" />
        </div>
        {entries.map((row, index) => <div role="row" className="budget-draft-grid-row" key={index}>
          <label role="cell"><span aria-hidden="true">Gelir / gider hesabı *</span>
            <select aria-label={`Satır ${index + 1} hesap`} required value={row.accountId} disabled={controlsLocked}
              onChange={event => onUpdateLine(index, { accountId: event.target.value })}>
              <option value="" hidden disabled>Hesap seçin</option>
              {eligible.map(account => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
            </select></label>
          <label role="cell"><span aria-hidden="true">Ay *</span>
            <input aria-label={`Satır ${index + 1} ay`} type="month" required value={row.periodStart.slice(0, 7)} disabled={controlsLocked}
              onChange={event => onUpdateLine(index, { periodStart: `${event.target.value}-01` })} /></label>
          <label role="cell"><span aria-hidden="true">Plan tutarı *</span>
            <input aria-label={`Satır ${index + 1} plan tutarı`} type="number" min={0} step="0.01" required value={row.plannedAmount}
              disabled={controlsLocked} onChange={event => onUpdateLine(index, { plannedAmount: Number(event.target.value) })} /></label>
          <label role="cell"><span aria-hidden="true">Not</span>
            <input aria-label={`Satır ${index + 1} not`} maxLength={240} value={row.notes ?? ""} disabled={controlsLocked}
              onChange={event => onUpdateLine(index, { notes: event.target.value || null })} /></label>
          <span role="cell" className="budget-draft-row-tools"><button type="button" className="budget-draft-button"
            aria-label={`Satır ${index + 1} sil`} title={entries.length === 1 ? "En az bir satır kalmalı" : "Satırı sil"}
            disabled={controlsLocked || entries.length === 1} onClick={() => onRemoveLine(index)}><X size={14} aria-hidden="true" /></button></span>
        </div>)}
      </div>
      <div className="budget-draft-footer"><span>{entries.length} satır</span><strong>Toplam plan: {amount}{baseCurrency ? ` ${baseCurrency}` : ""}</strong></div>
    </section>
    <p className="budget-draft-note" id="budget-draft-currency-note">Gerçekleşen tutarlar ilgili mali yılın yevmiye kayıtlarından, firmanın baz para birimiyle hesaplanır. Döviz çevrimi uygulanmaz.</p>
  </form>;
}
