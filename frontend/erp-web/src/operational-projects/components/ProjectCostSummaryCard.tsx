import type { ProjectCostSummary } from "../types";

export function ProjectCostSummaryCard({
  summary,
  en,
}: {
  summary: ProjectCostSummary | null;
  en: boolean;
}) {
  const hourUnit = en ? "h" : "saat";
  const formatHours = (value: number) =>
    value.toLocaleString(en ? "en-US" : "tr-TR", { maximumFractionDigits: 2 });
  return (
    <div className="op-editor-summary">
      <dl>
        <div><dt>{en ? "Project budget" : "Proje bütçesi"}</dt><dd>{summary ? summary.budgetAmount.toLocaleString(en ? "en-US" : "tr-TR", {
          style: "currency", currency: summary.budgetCurrencyCode,
        }) : "—"}</dd></div>
        <div><dt>{en ? "Actual hours" : "Fiili süre"}</dt><dd>{summary ? formatHours(summary.actualHours) + " " + hourUnit : "—"}</dd></div>
        <div><dt>{en ? "Actual labor cost" : "İşçilik maliyeti"}</dt><dd>{summary?.actualLaborCost == null ? (en ? "Not calculated" : "Hesaplanmıyor") : formatHours(summary.actualLaborCost)}</dd></div>
      </dl>
      {!!summary?.plannedCosts.length && <ul>{summary.plannedCosts.map(cost => <li key={cost.currencyCode}>
        <b>{cost.plannedCost.toLocaleString(en ? "en-US" : "tr-TR", {style:"currency",currency:cost.currencyCode})}</b>
        <small>{formatHours(cost.allocatedHours)} {hourUnit} · {cost.allocationCount} {en ? "allocations" : "planlama"} · {formatHours(cost.unpricedHours)} {hourUnit} {en ? "unpriced" : "fiyatsız"}</small>
      </li>)}</ul>}
      <p className="muted">{summary?.limitation ?? (en ? "Cost summary unavailable." : "Maliyet özeti görüntülenemiyor.")}</p>
    </div>
  );
}
