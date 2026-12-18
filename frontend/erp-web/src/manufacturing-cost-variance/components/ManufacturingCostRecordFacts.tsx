import { useId } from "react";
import { formatCell } from "../../custom-page/cellFormat";
import "./manufacturing-cost-record-facts.css";

const EMPTY = "—";
const costs = [
  { label: "Malzeme", plan: "plannedMaterialBase", actual: "actualMaterialBase" },
  { label: "Dönüşüm", plan: "plannedConversionBase", actual: "actualConversionBase" },
  { label: "İşçilik", plan: "plannedLaborBase", actual: "actualLaborBase" },
] as const;
const totals = [
  { label: "Dönüşüm farkı", key: "conversionVarianceBase" },
  { label: "Fiilî toplam", key: "actualTotalCostBase" },
  { label: "Toplam fark", key: "totalVarianceBase" },
] as const;

export function ManufacturingCostRecordFacts({ row, status, baseCurrency }: {
  row: Record<string, unknown>; status: string; baseCurrency?: unknown;
}) {
  const titleId = useId();
  const currency = [row.currencyCode, baseCurrency].find((value): value is string => typeof value === "string" && /^[A-Z]{3}$/.test(value));
  const money = (key: string) => formatCell(row[key], "money");
  const hasUncalculated = [...costs.flatMap(({ plan, actual }) => [plan, actual]), ...totals.map(({ key }) => key)]
    .some((key) => money(key) === EMPTY);
  return <div className="cost-record-facts">
    <dl className="cost-record-facts__identity" aria-label="Üretim emri">
      <div><dt>Üretim emri</dt><dd>{formatCell(row.orderCode, "code")}</dd></div>
      <div><dt>Plan tarihi</dt><dd>{formatCell(row.plannedDate, "date")}</dd></div>
      <div><dt>Miktar</dt><dd>{formatCell(row.plannedQuantity, "number")}</dd></div>
      <div><dt>Durum</dt><dd>{status !== EMPTY ? <span className="cost-record-facts__status">{status}</span> : status}</dd></div>
      <div><dt>Operasyon sayısı</dt><dd>{formatCell(row.operationCount, "number")}</dd></div>
    </dl>
    <section className="cost-record-facts__comparison" aria-labelledby={titleId}>
      <h3 id={titleId}>Maliyet Karşılaştırması{currency && <span className="cost-record-facts__currency">{currency}</span>}</h3>
      <table aria-labelledby={titleId}>
        <thead><tr><th scope="col">Maliyet kalemi</th><th scope="col">Planlanan</th><th scope="col">Fiilî</th></tr></thead>
        <tbody>{costs.map(({ label, plan, actual }) =>
          <tr key={plan}><th scope="row">{label}</th><td>{money(plan)}</td><td>{money(actual)}</td></tr>)}</tbody>
      </table>
    </section>
    <dl className="cost-record-facts__totals" aria-label="Toplamlar ve farklar">
      {totals.map(({ label, key }) => <div key={key}><dt>{label}</dt><dd>{money(key)}</dd></div>)}
    </dl>
    {hasUncalculated && <p className="cost-record-facts__note">“—” gösterilen alanlarda hesaplanmış değer yok.</p>}
  </div>;
}
