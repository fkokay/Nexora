import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { api } from "../../erpApi";
import { requestClosePage, usePageParams } from "../../pageNavigation";
import { PageHeadingFrame, PageHeadingIdentity } from "../../page-header/PageHeadingFrame";
import "./supplier-payment-view.css";

const PAGE = "supplier-payment-view";
const AMOUNT = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
type Payment = {
  id: string; code: string; supplierName: string; paymentDate: string; amount: number;
  currencyCode: string; paymentMethod: string; financialAccountName: string; reference?: string;
  status: "Posted" | "Voided";
};
type Result = { id: string; token: string; data?: Payment; error?: string };

export default function SupplierPaymentViewPage({ token }: { token: string }) {
  const { id } = usePageParams(PAGE);
  const [result, setResult] = useState<Result>();
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void api<Payment>("/api/purchasing/payments/" + encodeURIComponent(id), token, { signal: controller.signal })
      .then(data => {
        if (!controller.signal.aborted) setResult(data.id === id ? { id, token, data } : { id, token, error: "Ödeme belgesi bulunamadı." });
      }).catch((cause: { status?: number }) => {
        if (!controller.signal.aborted) setResult({ id, token, error: cause.status === 403 || cause.status === 404
          ? "Bu ödeme belgesi bulunamadı veya belgeyi görüntüleme yetkiniz yok."
          : "Ödeme belgesi yüklenemedi." });
      });
    return () => controller.abort();
  }, [id, token]);
  const view = result?.id === id && result?.token === token ? result : undefined;
  const data = view?.data;
  const voided = data?.status === "Voided";
  const StatusIcon = voided ? X : Check;

  return <article className="supplier-payment-view" aria-label="Serbest Ödeme Belgesi">
    <PageHeadingFrame className="supplier-payment-heading"
      identity={<PageHeadingIdentity title="Serbest Ödeme"
        aside={data && <p className="supplier-payment-number">{data.code}</p>} />}
      actions={<button type="button" className="secondary supplier-payment-close" onClick={() => requestClosePage(PAGE)}>Kapat</button>}
    />
    {!id ? <p className="supplier-payment-message" role="status">Cari Hesap Hareketleri'nden bir ödeme belgesi seçin.</p>
      : view?.error ? <p className="supplier-payment-message" role="alert">{view.error}</p>
      : !data ? <p className="supplier-payment-message" role="status">Ödeme belgesi yükleniyor…</p>
      : <div className="supplier-payment-paper">
        <div className="supplier-payment-summary" role="group" aria-label="Ödeme özeti">
          <dl className="supplier-payment-counterparty">
            <dt>Tedarikçi</dt>
            <dd>{data.supplierName}</dd>
          </dl>
          <dl className="supplier-payment-total">
            <div>
              <dt>Tutar</dt>
              <dd className="supplier-payment-amount">{AMOUNT.format(data.amount)} {data.currencyCode}</dd>
            </div>
            <div>
              <dt className="supplier-payment-visually-hidden">Durum</dt>
              <dd className="supplier-payment-state" data-state={voided ? "voided" : "posted"}>
                <StatusIcon size={15} aria-hidden="true" />
                {voided ? "İptal edildi" : "Kaydedildi"}
              </dd>
            </div>
          </dl>
        </div>
        <div className="supplier-payment-facts">
          <section aria-label="Belge bilgileri">
            <h2>Belge bilgileri</h2>
            <dl>
              <div><dt>Belge no</dt><dd>{data.code}</dd></div>
              <div><dt>Ödeme tarihi</dt><dd><time dateTime={data.paymentDate}>{data.paymentDate.split("-").reverse().join(".")}</time></dd></div>
            </dl>
          </section>
          <section aria-label="Ödeme bilgileri">
            <h2>Ödeme bilgileri</h2>
            <dl>
              <div><dt>Ödeme yöntemi</dt><dd>{data.paymentMethod === "Cash" ? "Nakit" : data.paymentMethod === "Bank transfer" ? "Havale / EFT" : data.paymentMethod}</dd></div>
              <div><dt>Kasa / Banka</dt><dd>{data.financialAccountName || "—"}</dd></div>
              <div><dt>Referans</dt><dd>{data.reference || "—"}</dd></div>
            </dl>
          </section>
        </div>
      </div>}
  </article>;
}
