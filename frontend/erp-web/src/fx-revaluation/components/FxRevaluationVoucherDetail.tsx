import { useState } from "react";
import { FinanceStudioGrid } from "../../FinanceStudioGrid";
import { financeGridDefaults } from "../../financeCatalog";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";
import type { FxRevaluationVoucherDetailProps } from "./types";

export default function FxRevaluationVoucherDetail({
  token,
  voucher,
  money,
  onClose,
}: FxRevaluationVoucherDetailProps) {
  const [tab, setTab] = useState("summary");
  const adjustment = voucher.lines.reduce((total, line) => total + line.adjustmentBase, 0);
  return (
    <RecordDetailPanel
      className="fx-voucher-detail"
      ariaLabel="Döviz değerleme fişi özeti"
      code={voucher.code}
      kind="Döviz değerleme fişi"
      title={`${voucher.asOfDate.split("-").reverse().join(".")} dönem sonu`}
      metrics={[
        { label: "Fark", value: money(adjustment, voucher.baseCurrencyCode) },
        { label: "Fatura satırı", value: voucher.lines.length, unit: "kayıt" },
      ]}
      tabs={[
        { id: "summary", label: "Özet" },
        { id: "lines", label: "Fatura satırları" },
      ]}
      activeTab={tab}
      onTabChange={setTab}
      facts={[
        { label: "Değerleme tarihi", value: voucher.asOfDate.split("-").reverse().join(".") },
        { label: "Baz para birimi", value: voucher.baseCurrencyCode },
        { label: "Oluşturulma tarihi", value: voucher.createdAt },
      ]}
      onClose={onClose}
    >
      {tab === "lines" && <div className="ledger-list nx-record-grid-frame">
        <FinanceStudioGrid
          token={token}
          screenKey="finance-fx-revaluation-lines"
          embedded
          defaults={financeGridDefaults["finance-fx-revaluation-lines"]}
        >
          <table className="customer-table">
            <thead>
              <tr>
                <th>Fatura / cari</th>
                <th>Yön</th>
                <th>Açık tutar</th>
                <th>Fatura kuru</th>
                <th>Dönem kuru</th>
                <th>Bu fişin farkı</th>
                <th>Borç tutarı</th>
                <th>Borç hesabı</th>
                <th>Alacak tutarı</th>
                <th>Alacak hesabı</th>
              </tr>
            </thead>
            <tbody>
              {voucher.lines.map((line) => (
                <tr key={line.id}>
                  <td>
                    <b>{line.invoiceCode}</b>
                    <small className="cell-subtitle">
                      {line.counterpartyName}
                    </small>
                  </td>
                  <td>
                    {line.direction === "Receivable" ? "Alacak" : "Borç"} ·{" "}
                    {line.currencyCode}
                  </td>
                  <td>{money(line.outstandingAmount, line.currencyCode)}</td>
                  <td>
                    {line.invoiceDateRate.toLocaleString("tr-TR", {
                      maximumFractionDigits: 8,
                    })}
                  </td>
                  <td>
                    {line.closingRate.toLocaleString("tr-TR", {
                      maximumFractionDigits: 8,
                    })}
                  </td>
                  <td>
                    {money(line.adjustmentBase, voucher.baseCurrencyCode)}
                  </td>
                  <td>
                    {money(line.debitBaseAmount, voucher.baseCurrencyCode)}
                  </td>
                  <td>{line.debitAccount || "—"}</td>
                  <td>
                    {money(line.creditBaseAmount, voucher.baseCurrencyCode)}
                  </td>
                  <td>{line.creditAccount || "—"}</td>
                </tr>
              ))}
              {voucher.lines.length === 0 && (
                <tr>
                  <td colSpan={10} className="table-empty">
                    Bu dönemde değerleme gerektiren açık döviz faturası yok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </FinanceStudioGrid>
      </div>}
    </RecordDetailPanel>
  );
}
