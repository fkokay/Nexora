import { useState } from "react";

export type QuarantineReleaseState = {
  canApprove: boolean;
  canRelease: boolean;
  tracking: Array<{ trackingCode: string; quantity: number; expiryDate?: string | null }>;
  reinspectedAt?: string | null;
  reinspectionReason?: string | null;
  releasedAt?: string | null;
  releaseReason?: string | null;
  releaseTransferCode?: string | null;
  releaseRowVersion?: string | null;
};

type Props = {
  state: QuarantineReleaseState;
  quantity: number;
  rowVersion: string;
  submit: (action: "approve" | "release", body: object) => Promise<void>;
};

const formatQuantity = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 4 });

export function QualityQuarantineReleasePanel({ state, quantity, rowVersion, submit }: Props) {
  const [action, setAction] = useState<"approve" | "release" | null>(null);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [requestId, setRequestId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const maySubmit = confirmed && reason.trim().length > 0 && reason.trim().length <= 500 &&
    (action === "approve" ? state.canApprove : state.canRelease && Boolean(state.releaseRowVersion));
  function begin(next: "approve" | "release") {
    setAction(next);
    setReason("");
    setConfirmed(false);
    setError("");
    setRequestId(next === "release" ? crypto.randomUUID() : "");
  }
  async function save() {
    if (!action || !maySubmit || busy) return;
    setBusy(true);
    setError("");
    try {
      const body = action === "approve" ? { allPassed: true, reason: reason.trim(), rowVersion } :
        { confirmed: true, reason: reason.trim(), requestId, rowVersion: state.releaseRowVersion };
      await submit(action, body);
      setAction(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "İşlem tamamlanamadı.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset className="quality-release" disabled={busy}>
      <legend>Karantina ve yeniden muayene</legend>
      <p role="status">
        {state.releasedAt ? `Serbest bırakıldı · ${state.releaseTransferCode ?? ""}` :
          state.reinspectedAt ? "Yeniden muayene uygun. Serbest bırakmak için ikinci bir yetkili gerekiyor." :
            `${formatQuantity(quantity)} birim karantinada. Yalnız partinin tamamı uygunsa onaylayın.`}
      </p>
      {state.tracking.length > 0 && <ul aria-label="Karantinadaki lot ve seri numaraları">
        {state.tracking.map(x => <li key={x.trackingCode}>{x.trackingCode} · {formatQuantity(x.quantity)}{x.expiryDate ? ` · ${x.expiryDate}` : ""}</li>)}
      </ul>}
      {state.reinspectionReason && <p>Muayene gerekçesi: {state.reinspectionReason}</p>}
      {state.releaseReason && <p>Serbest bırakma gerekçesi: {state.releaseReason}</p>}
      {!action && state.canApprove && <button type="button" onClick={() => begin("approve")}>Yeniden muayeneyi kaydet</button>}
      {!action && state.canRelease && <button type="button" onClick={() => begin("release")}>Karantinadan serbest bırak</button>}
      {action && <>
        <label>Gerekçe<textarea value={reason} maxLength={500} onChange={e => setReason(e.currentTarget.value)} required /></label>
        <label className="quality-release-check"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.currentTarget.checked)} />
          {action === "approve" ? "Yeniden muayenede partinin tamamı uygun bulundu." : "Partinin tamamını özgün üretim deposu ve rafına iade etmeyi onaylıyorum."}
        </label>
        {error && <p role="alert" className="mwb-error">{error}</p>}
        <div className="quality-release-actions">
          <button type="button" className="primary" disabled={!maySubmit} onClick={() => void save()}>
            {action === "approve" ? "Uygunluğu onayla" : "Serbest bırakmayı kaydet"}
          </button>
          <button type="button" onClick={() => setAction(null)}>Vazgeç</button>
        </div>
      </>}
    </fieldset>
  );
}
