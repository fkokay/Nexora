import { useId, useState } from "react";
import { ArrowRight, FileChartColumn, Search } from "lucide-react";
import AdvancedDataGrid from "./AdvancedDataGrid";
import { recordIdOf, setPageParams } from "./pageNavigation";
import { ListPageHeader } from "./list-page/ListPageHeader";
import type { Locale } from "./WorkspaceComponents";
import { ReadyReportCustomerPicker, reportCustomerLabel, type ReportCustomer } from "./ready-reports/ReadyReportCustomerPicker";
import { customerReportPage, normalizeReportSearch, reportGroup, reportLabel, reportTerms, useReadyReportCatalog,
  type ReadyReport } from "./ready-reports/readyReportCatalog";
import "./ready-reports/ready-reports.css";

export default function ReadyReportsPage({ token, tenantId, locale = "tr", onNavigate }: {
  token: string; tenantId?: string; locale?: Locale; onNavigate: (page: string) => void;
}) {
  const { items, loading, error } = useReadyReportCatalog(token, true, tenantId);
  const id = useId();
  const [query, setQuery] = useState("");
  const [module, setModule] = useState("");
  const [picked, setPicked] = useState<{ token: string; tenantId?: string; row: ReportCustomer } | null>(null);
  const customer = picked?.token === token && picked?.tenantId === tenantId ? picked?.row ?? null : null;
  const en = locale === "en";
  const tr = (turkish: string, english: string) => en ? english : turkish;
  const heading = tr("Hazır Raporlar", "Ready-made reports");
  const description = tr("Standart raporları bulun ve açın.", "Find and open standard reports.");
  const permittedItems = customer ? items.filter((item) => customerReportPage(item.page)) : items;
  const groups = [...new Map(permittedItems.map((item) => [item.group, reportGroup(item, locale)]))];
  const normalizedQuery = normalizeReportSearch(query);
  const shown = permittedItems.filter((item) => (!module || item.group === module) &&
    (!normalizedQuery || normalizeReportSearch(reportTerms(item).join(" ")).includes(normalizedQuery)));

  function open(item: ReadyReport) {
    if (customerReportPage(item.page)) {
      const customerId = recordIdOf(customer?.id);
      setPageParams(item.page, customerId && customer
        ? { customerId, customerLabel: reportCustomerLabel(customer), ...(tenantId ? { customerTenant: tenantId } : {}),
          ...(customer.type === "Supplier" ? { direction: "payables" } : {}) } : {});
    }
    onNavigate(item.page);
  }

  return <main className="list-v2 ready-reports-page">
    <div>
      <ListPageHeader title={heading} description={description}>
        <button className="secondary ready-reports-builder" type="button" onClick={() => onNavigate("reports")}>{tr("Rapor oluşturucu", "Report builder")}</button>
      </ListPageHeader>
      <p className="ready-reports-subtitle">{description}</p>
    </div>
    <section className="ready-reports-toolbox" aria-label={tr("Rapor filtreleri", "Report filters")}>
      <div className="ready-reports-toolbar">
        <label htmlFor={id + "-search"}>{tr("Rapor ara", "Search reports")}
          <span className="ready-reports-search"><Search size={17} aria-hidden="true" />
            <input id={id + "-search"} type="search" value={query} onChange={(event) => setQuery(event.target.value)}
              placeholder={tr("Rapor adı veya anahtar kelime", "Report name or keyword")} />
          </span>
        </label>
        <label htmlFor={id + "-module"}>{tr("Modül", "Module")}
          <select id={id + "-module"} value={module} onChange={(event) => setModule(event.target.value)}>
            <option value="">{tr("Tümü", "All")}</option>
            {groups.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <div className="ready-reports-customer">
          <label htmlFor={id + "-customer"}>{tr("Cari", "Account")}</label>
          <ReadyReportCustomerPicker key={tenantId} id={id + "-customer"} token={token} locale={locale} selected={customer}
            disabled={!items.some((item) => customerReportPage(item.page))}
            onChange={(row) => {
              setPicked(row ? { token, tenantId, row } : null);
              if (row && module && !items.some((item) => item.group === module && customerReportPage(item.page))) setModule("");
            }} />
        </div>
        <button type="button" className="ready-reports-reset" disabled={!query && !module && !customer}
          onClick={() => { setQuery(""); setModule(""); setPicked(null); }}>{tr("Temizle", "Clear")}</button>
      </div>
      <p className="ready-reports-hint">{tr("Üst aramadan da rapor adına göre doğrudan açabilirsiniz.", "Use the top search to open a report directly by name.")}</p>
      {customer && <p role="status" className="ready-reports-hint">{tr("Cari seçiliyken yalnızca cari filtresi destekleyen raporlar listelenir.",
        "With an account selected, only reports supporting the account filter are shown.")}</p>}
    </section>
    {error && <div role="alert" className="alert inline-alert">{error}</div>}
    <div className="ready-reports-results">
      <AdvancedDataGrid className="ready-reports-grid" gridId="ready-reports-catalog" aria-label={heading}
        embedded workspaceSettings enableRowSelection={false} fixedPageSize={Math.max(25, items.length)}
        hideFilters hideSearch hidePivot hideColumnChooser hideFooter hideExport hideExportCommand>
        <thead><tr><th>{tr("Rapor adı", "Report name")}</th><th>{tr("Modül", "Module")}</th><th data-grid-utility={true}>{tr("İşlem", "Action")}</th></tr></thead>
        <tbody>
          {shown.map((item) => <tr key={item.id}>
            <td><span className="ready-reports-name"><FileChartColumn size={20} aria-hidden="true" />{reportLabel(item, locale)}</span></td>
            <td>{reportGroup(item, locale)}</td>
            <td><button type="button" className="ready-reports-open" aria-label={reportLabel(item, locale) + ": " + tr("Raporu aç", "Open report")}
              onClick={() => open(item)}><span>{tr("Raporu aç", "Open report")}</span><ArrowRight size={16} aria-hidden="true" /></button></td>
          </tr>)}
          {!shown.length && !error && <tr><td colSpan={3} className="ready-reports-empty">
            <span role="status">{loading ? tr("Raporlar yükleniyor…", "Loading reports…") :
              tr("Eşleşen erişilebilir rapor bulunamadı.", "No accessible reports match your search.")}</span>
          </td></tr>}
        </tbody>
      </AdvancedDataGrid>
    </div>
  </main>;
}
