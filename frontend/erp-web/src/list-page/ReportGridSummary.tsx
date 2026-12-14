import "./report-grid-summary.css";

export type ReportGridSummaryGroup = {
  key: string;
  title?: string;
  entries: readonly (readonly [label: string, value: string | null])[];
};

/** A report's authoritative totals, directly after its result rows (not part of paging, selection or export). */
export function ReportGridSummary({ label, groups }: { label: string; groups: readonly ReportGridSummaryGroup[] }) {
  const populated = groups.filter(({ entries }) => entries.some(([, value]) => value !== null));
  if (!populated.length) return null;
  return <section className="report-grid-summary" aria-label={label}>
    <div className="report-grid-summary-content">
      <div className="report-grid-summary-title" role="heading" aria-level={2}>Özet</div>
      <div className="report-grid-summary-groups">
        {populated.map(({ key, title, entries }) => <div className="report-grid-summary-group" key={key}>
          {title && <div className="report-grid-summary-group-title" role="heading" aria-level={3}>{title}</div>}
          <dl>
            {entries.map(([name, value]) => value !== null && <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
          </dl>
        </div>)}
      </div>
    </div>
  </section>;
}
