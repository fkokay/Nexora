import { useEffect, useState } from "react";
import { ClipboardList, Save } from "lucide-react";
import { api } from "./erpApi";
import { readRequestEntryPolicy, requestEntryPolicyChanged, requestEntryPolicyPath, type RequestEntryPolicy } from "./request-create/requestEntryPolicy";

const groups = [
  { title: "Satış Talebi", fields: [{ key: "salesCustomerRequired", label: "Müşteri (cari)" }, { key: "salesEstimatedUnitPriceRequired", label: "Tahmini birim fiyat" }] },
  { title: "Satınalma Talebi", fields: [{ key: "purchaseSupplierRequired", label: "Tedarikçi (cari)" }, { key: "purchaseProjectRequired", label: "Proje kodu" }, { key: "purchaseEstimatedUnitPriceRequired", label: "Tahmini birim fiyat" }] },
] as const;

export function RequestEntryPolicyPanel({ token }: { token: string }) {
  const [saved, setSaved] = useState<RequestEntryPolicy | null>(null);
  const [draft, setDraft] = useState<RequestEntryPolicy | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const changed = !!draft && !!saved && groups.some(({ fields }) => fields.some(({ key }) => draft[key] !== saved[key]));

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    void readRequestEntryPolicy(token, controller.signal).then((value) => {
      if (controller.signal.aborted) return;
      setSaved(value);
      setDraft(value);
    }, () => {
      if (!controller.signal.aborted) setError("Firma talep ayarları yüklenemedi.");
    });
    return () => controller.abort();
  }, [token, revision]);

  async function save() {
    if (busy || !draft || !changed) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(requestEntryPolicyPath, token, { method: "PUT", body: JSON.stringify(draft) });
      setSaved(draft);
      setNotice("Talep giriş ayarları kaydedildi.");
      window.dispatchEvent(new Event(requestEntryPolicyChanged));
    } catch (cause) {
      setError((cause as Error).message || "Talep giriş ayarları kaydedilemedi.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel company-setting-card">
    <div className="panel-heading"><div><h3><ClipboardList size={17} aria-hidden="true" /> Talep giriş kuralları</h3>
      <p>Cari ile tahmini birim fiyatın zorunlu olup olmadığını belge türüne göre seçin. Satınalma talebi için proje kodunu da zorunlu yapabilirsiniz.</p></div></div>
    {error && <div className="alert inline-alert" role="alert">{error}{!draft && <button type="button" className="secondary" onClick={() => setRevision((current) => current + 1)}>Yeniden dene</button>}</div>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {!draft && !error && <p role="status">Talep ayarları yükleniyor…</p>}
    {draft && <>
      {groups.map(({ title, fields }) => <fieldset key={title} className="company-setting-field nx-request-policy-group"><legend>{title}</legend>
        {fields.map(({ key, label }) => <label key={key} className="company-setting-field">{label}
          <select disabled={busy} value={draft[key] ? "required" : "optional"} onChange={(event) => {
            setDraft({ ...draft, [key]: event.target.value === "required" });
            setError("");
            setNotice("");
          }}><option value="optional">İsteğe bağlı</option><option value="required">Zorunlu</option></select>
        </label>)}
      </fieldset>)}
      <div className="modal-foot"><div className="setting-actions">
        {changed && <button type="button" className="secondary small-button" disabled={busy} onClick={() => { setDraft(saved); setError(""); setNotice(""); }}>Geri al</button>}
        <button type="button" className="primary" disabled={busy || !changed} onClick={() => void save()}><Save size={15} aria-hidden="true" />{busy ? "Kaydediliyor…" : "Kaydet"}</button>
      </div></div>
    </>}
  </section>;
}
