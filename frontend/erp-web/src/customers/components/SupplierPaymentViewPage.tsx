import { useEffect, useState } from "react";
import { api } from "../../erpApi";
import { requestClosePage, usePageParams } from "../../pageNavigation";
import { PageShell } from "../../page-templates/PageShell";
import { DetailKeyValues } from "../../document-detail/DocumentDetailLayout";
import "../../document-detail/document-detail.css";

const PAGE = "supplier-payment-view";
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
  return <PageShell title={data ? "Serbest Ödeme · " + data.code : "Serbest Ödeme Belgesi"} crumbs={[]}
      actions={[{ id: "close", label: "Kapat", kind: "normal", run: () => requestClosePage(PAGE) }]}>
    {!id ? <p role="status">Cari Hesap Hareketleri’nden bir ödeme belgesi seçin.</p>
      : view?.error ? <p role="alert">{view.error}</p>
      : !data ? <p role="status">Ödeme belgesi yükleniyor…</p>
      : <section className="dd-box" aria-label="Ödeme bilgileri">
        <DetailKeyValues items={[
          { label: "Belge no", value: data.code }, { label: "Tedarikçi", value: data.supplierName },
          { label: "Ödeme tarihi", value: data.paymentDate.split("-").reverse().join(".") },
          { label: "Tutar", value: Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(data.amount) + " " + data.currencyCode },
          { label: "Ödeme yöntemi", value: data.paymentMethod === "Cash" ? "Nakit" : data.paymentMethod === "Bank transfer" ? "Havale / EFT" : data.paymentMethod },
          { label: "Durum", value: data.status === "Voided" ? "İptal edildi" : "Kaydedildi" },
          { label: "Kasa / Banka", value: data.financialAccountName || "—" },
          { label: "Referans", value: data.reference || "—" },
        ]} />
      </section>}
  </PageShell>;
}
