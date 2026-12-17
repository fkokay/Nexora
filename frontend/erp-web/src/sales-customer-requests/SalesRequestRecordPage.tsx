import { useEffect, useRef, useState } from "react";
import { api } from "../erpApi";
import { useErpOperations } from "../custom-page/useErpOperations";
import { openWorkspacePage, openerOf, recordIdOf, requestClosePage, usePageParams } from "../pageNavigation";
import { promptDialog } from "../confirmDialog";
import { openSalesQuote } from "../sales/salesNavigation";
import RequestCreatePage from "../request-create/RequestCreatePage";
import {
  openSalesRequestRecord, requestListPages, SALES_REQUEST_EDIT_PAGE, SALES_REQUEST_VIEW_PAGE, setSalesRequestEditDirty,
} from "../request-create/requestCreateNavigation";
import { SalesRequestDetailSurface } from "./components/SalesRequestDetailSurface";
import type { SalesRequestDetail } from "./types";

type Props = {
  mode: "view" | "edit"; token: string; tenantId: string; locale: "tr" | "en"; onDirty: (dirty: boolean) => void;
};
const route = (id: string) => "/api/sales/requests/" + encodeURIComponent(id);

export default function SalesRequestRecordPage({ mode, token, tenantId, locale, onDirty }: Props) {
  const page = mode === "edit" ? SALES_REQUEST_EDIT_PAGE : SALES_REQUEST_VIEW_PAGE;
  useEffect(() => () => { if (mode === "edit") setSalesRequestEditDirty(false); }, [mode]);
  const { id: rawId, updated } = usePageParams(page);
  const id = recordIdOf(rawId) ?? "";
  const { operations, error: operationError } = useErpOperations(token, !!id);
  const allowed = (operation: string) => operations?.get(operation)?.allowed === true;
  const canRead = allowed("satis.talep.getir");
  const canUpdate = allowed("satis.talep.guncelle");
  const [loaded, setLoaded] = useState<{ id: string; token: string; value: SalesRequestDetail } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const detail = loaded && loaded.id === id && loaded.token === token ? loaded.value : null;
  useEffect(() => {
    if (!id || !canRead) return;
    const controller = new AbortController();
    setError("");
    setNotice("");
    void api<SalesRequestDetail>(route(id), token, { signal: controller.signal }).then((record) => {
      if (!controller.signal.aborted) setLoaded({ id, token, value: record });
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) {
        setLoaded(null);
        setError((cause as Error).message);
      }
    });
    return () => controller.abort();
  }, [id, token, canRead, updated]);

  const back = () => {
    const opener = openerOf(page);
    requestClosePage(page);
    openWorkspacePage({ page: opener ?? requestListPages.sales, params: {}, keepParams: true, replace: false, from: page, refresh: !!notice });
  };

  const finishEdit = (saved?: boolean) => {
    onDirty(false);
    const source = openerOf(page);
    requestClosePage(page);
    if (saved) {
      openWorkspacePage({ page: requestListPages.sales, params: {}, keepParams: true, replace: false, from: page, refresh: true });
      openSalesRequestRecord(id, "view", requestListPages.sales, "Talep güncellendi.");
    } else if (source) {
      openWorkspacePage({ page: source, params: {}, keepParams: true, replace: false });
    } else openSalesRequestRecord(id);
  };

  async function cancel() {
    if (!detail || writing.current || detail.status !== "Open" || detail.quotes.length || !allowed("satis.talep.iptalEt")) return;
    writing.current = true;
    try {
      const reason = (await promptDialog({ title: "Talep iptal edilsin mi?", message: detail.code + " talebi iptal edilecek.",
        label: "İptal gerekçesi", required: true, multiline: true, tone: "danger", confirmLabel: "İptal et" }))?.trim();
      if (!reason) return;
      setBusy(true);
      setError("");
      const value = await api<SalesRequestDetail>(route(id) + "/cancel", token, { method: "POST", body: JSON.stringify({ reason }) });
      setLoaded({ id, token, value });
      setNotice("Talep iptal edildi.");
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  if (!id || operationError || (operations && !canRead) || (error && !detail)) {
    return <div className="panel"><p role={operationError || error || (operations && !canRead) ? "alert" : "status"}>
      {operationError || error || (!id ? "Satış Talepleri listesinden bir talep seçin." : "Bu talebi görüntüleme yetkiniz yok.")}
    </p><button type="button" className="secondary" onClick={back}>Listeye dön</button></div>;
  }
  if (!detail) return <p role="status">Talep yükleniyor…</p>;
  const editable = detail.status === "Open" && detail.quotes.length === 0;
  if (mode === "edit") {
    if (!editable || !canUpdate) return <div className="panel"><p role="alert">
      {!canUpdate ? "Bu talebi düzenleme yetkiniz yok." : "Yalnızca henüz teklif hazırlanmamış açık talepler düzenlenebilir."}
    </p><button type="button" className="secondary" onClick={() => finishEdit()}>Geri dön</button></div>;
    return <RequestCreatePage key={tenantId + ":" + detail.id} kind="sales" token={token} tenantId={tenantId} locale={locale}
      onDirty={(dirty) => { setSalesRequestEditDirty(dirty); onDirty(dirty); }} editing={detail} onEditClose={finishEdit} />;
  }
  return <SalesRequestDetailSurface key={detail.id} detail={detail} token={token} error={error} notice={notice}
    onDismissError={() => setError("")} onDismissNotice={() => setNotice("")} onClose={back} onOpenQuote={openSalesQuote}
    actions={<>
      {canUpdate && <button type="button" className="secondary" disabled={!editable || busy}
        title={editable ? undefined : "Yalnızca henüz teklif hazırlanmamış açık talepler düzenlenebilir."}
        onClick={() => openSalesRequestRecord(id, "edit", page)}>Düzenle</button>}
      {allowed("satis.teklif.olustur") && detail.status !== "Cancelled" && <button type="button" className="primary" disabled={busy || !detail.customerId}
        title={!detail.customerId ? "Teklif hazırlamak için önce talebe müşteri seçin." : undefined}
        onClick={() => openWorkspacePage({ page: "sales-quote-document", params: { salesRequestId: id }, from: page, replace: false })}>Teklif hazırla</button>}
      {allowed("satis.talep.iptalEt") && editable && <button type="button" className="secondary danger" disabled={busy} onClick={() => void cancel()}>Talebi iptal et</button>}
    </>} />;
}
