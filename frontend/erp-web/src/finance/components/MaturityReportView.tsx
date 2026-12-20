import { useContext, useEffect, useId, useRef, useState } from "react";
import { FileSpreadsheet, Filter, PanelLeftClose } from "lucide-react";
import type { MaturityReport } from "../../erp-types";
import { FinanceStudioGrid } from "../../FinanceStudioGrid";
import type { GridPageTools } from "../../AdvancedDataGrid";
import { financeGridDefaults } from "../../financeCatalog";
import { ActionBarSlot, useSlotBreadcrumb } from "../../action-bar/ActionBarSlot";
import { PageCommandsSlot } from "../../commands/PageCommandsSlot";
import { useOptionalCommandRegistry, ViewKeyContext } from "../../commands/CommandProvider";
import { ListChipGroup } from "../../list-page/ListToolbar";
import { NativeListSearch, NativeListWorkspace } from "../../list-page/NativeListWorkspace";
import { StatusTag } from "../../list-page/StatusTag";
import { PageHeadingFrame, PageHeadingIdentity } from "../../page-header/PageHeadingFrame";
import { isInPopup, openDialogs, useWindowKeyDown } from "../../record-form/recordFormKeys";
import { downloadCsv, downloadXlsx, type ExportCell } from "../../general-ledger/ledgerReportUtils";
import "../../custom-page/data-table-grid.css";
import "../../finance-hub.css";
import "../finance-maturities.css";

type Direction = "all" | "Receivable" | "Payable";
type Item = MaturityReport["items"][number];
type Summary = MaturityReport["summaries"][number];

const amount = (value: number) => value.toLocaleString("tr-TR", { minimumFractionDigits: 2 });
const date = (value: string) => value.split("-").reverse().join(".");
const directionLabel = (direction: Item["direction"]) => (direction === "Receivable" ? "Alacak" : "Borç");

type Props = {
  token: string;
  title: string;
  description: string;
  maturity: MaturityReport | null;
  loading: boolean;
  refreshFailed: boolean;
  /** Yenile / F9: the same GET /api/finance/maturities as before. */
  onRun: () => void;
  query: string;
  onQueryChange: (value: string) => void;
  direction: Direction;
  onDirectionChange: (value: Direction) => void;
  /** Open invoices after the direction / search filter. */
  items: Item[];
  /** Aging rows after the direction filter. */
  summaries: Summary[];
  overdueCount: number;
  receivableCount: number;
  payableCount: number;
};

/**
 * Vade Takibi as a report screen: the endpoint takes no parameters, so the panel holds the
 * filters of the loaded report (Yön). Aging per direction × currency on top, the open invoices below; both grids keep
 * the tenant's screen layouts ("finance-maturity-aging", "finance-maturities").
 */
export function MaturityReportView({
  token,
  title,
  description,
  maturity,
  loading,
  refreshFailed,
  onRun,
  query,
  onQueryChange,
  direction,
  onDirectionChange,
  items,
  summaries,
  overdueCount,
  receivableCount,
  payableCount,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const paramToggle = useRef<HTMLButtonElement>(null);
  const filtersId = useId();
  const [paramsOpen, setParamsOpen] = useState(true);
  const agingTools = useRef<GridPageTools | null>(null);
  const agingSection = useRef<HTMLElement>(null);
  const invoiceSection = useRef<HTMLElement>(null);
  const { slotRef, breadcrumb } = useSlotBreadcrumb();
  const registry = useOptionalCommandRegistry();
  const viewKey = useContext(ViewKeyContext);
  const asOf = maturity?.asOfDate;
  // The grid's generic pivot can sum arbitrary cells. Never offer that for mixed-currency amounts.
  const currenciesInAging = new Set(summaries.map(summary => summary.currencyCode));
  const canPivotAging = currenciesInAging.size === 1;

  function exportRows(): ExportCell[][] {
    return [
      ["Fatura", "Cari", "Yön", "Fatura tarihi", "Vade tarihi", "Döviz", "Kalan tutar", "Gecikme (gün)"],
      ...items.map((item) => [
        item.invoiceCode, item.counterpartyName, directionLabel(item.direction), item.invoiceDate, item.dueDate,
        item.currencyCode, item.outstandingAmount, item.daysOverdue,
      ]),
    ];
  }
  const fileBase = `vade-takibi-${asOf}`;
  const reportDisabledReason = loading ? "Rapor yenileniyor"
    : refreshFailed ? "Rapor yenilenemedi. Yenile ile tekrar deneyin."
    : !maturity ? "Rapor henüz hazır değil" : undefined;
  const exportDisabledReason = reportDisabledReason ?? (items.length ? undefined : "Gösterilecek fatura yok");
  const emptyResults = (message: string) => !maturity && reportDisabledReason ? reportDisabledReason : message;
  const exportExcel = () => {
    if (!exportDisabledReason) void downloadXlsx(`${fileBase}.xlsx`, "Vade takibi", exportRows());
  };

  const exportCsv = () => {
    if (!exportDisabledReason) downloadCsv(`${fileBase}.csv`, exportRows());
  };

  useEffect(() => registry?.claimMoreMenu(viewKey, () => {
    const details = invoiceSection.current?.querySelector<HTMLDetailsElement>(".list-workspace-settings-menu");
    if (!details?.isConnected) return;
    details.open = !details.open;
    details.querySelector("summary")?.focus();
  }), [registry, viewKey]);

  useWindowKeyDown(true, (event) => {
    if (event.defaultPrevented || event.altKey || event.metaKey || isInPopup(event.target) ||
      !root.current || root.current.closest("[hidden]") || openDialogs().length) return;
    if (event.key === "F9" && !event.ctrlKey && !event.shiftKey) {
      event.preventDefault();
      if (!loading) onRun();
    } else if (event.key === "." && event.ctrlKey && !event.shiftKey) {
      event.preventDefault();
      setParamsOpen(open => !open);
    }
  });

  return (
    <div ref={root} className="maturity-workspace">
      <PageCommandsSlot commands={{
        shell: true,
        refresh: { hidden: true },
        export: { disabledReason: exportDisabledReason, run: exportExcel },
        filter: { run: () => {
          const input = invoiceSection.current?.querySelector<HTMLInputElement>('input[type="search"]');
          input?.focus();
          input?.select();
        } },
      }} />
      <PageHeadingFrame className="maturity-heading" crumbs={breadcrumb}
        identity={<PageHeadingIdentity title={title} description={description} />}
        actions={<>
          <ActionBarSlot slotRef={slotRef} />
          <button type="button" className="maturity-control" ref={paramToggle}
            aria-expanded={paramsOpen} aria-controls={filtersId} onClick={() => setParamsOpen(open => !open)}>
            <Filter size={15} aria-hidden="true" />Parametreler
          </button>
        </>} />
      <div className="maturity-body" data-params-open={paramsOpen}>
        <aside className="maturity-params nx-filter-panel" id={filtersId} aria-label="Parametreler" hidden={!paramsOpen}>
          <div className="maturity-param-head"><h2>Parametreler</h2>
            <button type="button" className="maturity-control" title="Parametreleri gizle (Ctrl+.)"
              onClick={() => { setParamsOpen(false); paramToggle.current?.focus(); }}>
              <PanelLeftClose size={14} aria-hidden="true" />Gizle
            </button>
          </div>
          <div className="maturity-direction"><span>Yön</span>
            <ListChipGroup label="Yön" value={direction} onChange={value => onDirectionChange((value || "all") as Direction)}
              options={[
                { value: "all", label: "Alacak ve borç", count: maturity?.items.length },
                { value: "Receivable", label: "Alacak", count: maturity ? receivableCount : undefined },
                { value: "Payable", label: "Borç", count: maturity ? payableCount : undefined },
              ]} />
          </div>
          <p>Rapor bugünün tarihiyle hesaplanır.<br />Yön, yüklü raporu süzer.</p>
        </aside>
        <div className="maturity-results" aria-busy={loading}>
          <div className="maturity-meta">
            <span>Rapor tarihi: <b>{asOf ? date(asOf) : "—"}</b></span>
            <span>Yön: <b>{direction === "all" ? "Alacak ve borç" : directionLabel(direction)}</b></span>
            {maturity && overdueCount > 0 && <StatusTag tone="warn">Rapor genelinde {overdueCount} faturanın vadesi geçmiş</StatusTag>}
            {loading && <span role="status">Yükleniyor…</span>}
            {!loading && refreshFailed && maturity && <span role="status"><StatusTag tone="warn">Rapor yenilenemedi. Son başarılı sonuç gösteriliyor.</StatusTag></span>}
            {!loading && refreshFailed && !maturity && <span role="status">Rapor alınamadı.</span>}
          </div>
          <section ref={agingSection} className="maturity-grid-section" aria-label="Yaşlandırma">
            <h2>Yaşlandırma</h2>
            <NativeListWorkspace embedded title="Yaşlandırma" className="maturity-native-grid maturity-aging-grid"
              commands={<div className="page-shell-bar maturity-aging-tools">
                <span>Satış vadesi cari ödeme gününden hesaplanır.</span>
              </div>}>
              <FinanceStudioGrid
                key={canPivotAging ? "one-currency" : "separate-currencies"}
                token={token}
                screenKey="finance-maturity-aging"
                defaults={financeGridDefaults["finance-maturity-aging"]}
                nativeReport={{
                  retainTools: true, pager: true, allowPivot: canPivotAging,
                  focusTools: () => agingSection.current?.querySelector<HTMLElement>(".list-workspace-settings-menu > summary")?.focus(),
                  footer: { loading, refresh: { id: "refresh", kind: "normal", label: "Yenile", run: onRun, disabled: loading } },
                  appearanceActions: <>
                    <button type="button" className="maturity-control" disabled={!summaries.length} onClick={event => {
                      event.currentTarget.closest<HTMLDetailsElement>("details")?.removeAttribute("open");
                      agingTools.current?.openFilters();
                    }}>Sütun filtreleri</button>
                    {canPivotAging && <button type="button" className="maturity-control" onClick={event => {
                      event.currentTarget.closest<HTMLDetailsElement>("details")?.removeAttribute("open");
                      agingTools.current?.togglePivot();
                    }}>Pivot görünümü</button>}
                    <button type="button" className="maturity-control" disabled={!!reportDisabledReason || !summaries.length} onClick={() => {
                      if (!reportDisabledReason) window.print();
                    }}>Yazdır</button>
                    <button type="button" className="maturity-control" onClick={event => {
                      event.currentTarget.closest<HTMLDetailsElement>("details")?.removeAttribute("open");
                      agingTools.current?.toggleFullscreen();
                    }}>Tam ekran</button>
                  </>,
                }}
                pageToolsRef={agingTools}
                fixedPageSize={Math.max(1, summaries.length)}
                enableRowSelection={false}
                hideSearch
                hideExport
              >
                <table className="customer-table tenant-page-grid-table" aria-label="Yaşlandırma tablosu">
                  <thead>
                    <tr>
                      <th>Yön</th>
                      <th>Döviz</th>
                      <th>Fatura</th>
                      <th>Açık tutar</th>
                      <th>Vadesi gelmemiş</th>
                      <th>1–30 gün</th>
                      <th>31–60 gün</th>
                      <th>61–90 gün</th>
                      <th>90+ gün</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summaries.map((s) => (
                      <tr key={`${s.direction}-${s.currencyCode}`}>
                        <td>{directionLabel(s.direction)}</td>
                        <td>{s.currencyCode}</td>
                        <td className="num">{s.invoiceCount}</td>
                        <td className="num">{amount(s.outstandingAmount)}</td>
                        <td className="num">{amount(s.notDue)}</td>
                        <td className="num">{amount(s.days1To30)}</td>
                        <td className="num">{amount(s.days31To60)}</td>
                        <td className="num">{amount(s.days61To90)}</td>
                        <td className="num">{amount(s.over90Days)}</td>
                      </tr>
                    ))}
                    {summaries.length === 0 && (
                      <tr>
                        <td colSpan={9} className="table-empty">
                          {emptyResults("Açık vadeli fatura bulunmuyor.")}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </FinanceStudioGrid>
            </NativeListWorkspace>
          </section>

          <section ref={invoiceSection} className="maturity-grid-section" aria-label="Açık faturalar">
            <h2>Açık faturalar</h2>
            <NativeListWorkspace embedded title="Açık faturalar" className="maturity-native-grid"
              commands={<div className="page-shell-bar maturity-invoice-tools">
                <NativeListSearch label="Fatura veya cari ara" placeholder="Fatura no veya cari adı" value={query} onChange={onQueryChange} />
                <button type="button" className="page-shell-action page-shell-action--normal secondary"
                  title={exportDisabledReason} disabled={!!exportDisabledReason} onClick={exportExcel}>
                  <FileSpreadsheet size={15} aria-hidden="true" />Excel
                </button>
              </div>}>
              <FinanceStudioGrid
                token={token}
                screenKey="finance-maturities"
                defaults={financeGridDefaults["finance-maturities"]}
                nativeReport={{ pager: true, footer: { loading }, appearanceActions:
                  <button type="button" className="maturity-control" disabled={!!exportDisabledReason}
                    onClick={exportCsv}>CSV</button>,
                }}
                enableRowSelection={false}
                hideSearch
                hideExport
              >
                <table className="customer-table tenant-page-grid-table" aria-label="Açık faturalar tablosu">
                  <thead>
                    <tr>
                      <th>Fatura</th>
                      <th>Cari</th>
                      <th>Yön</th>
                      <th>Fatura tarihi</th>
                      <th>Vade tarihi</th>
                      <th>Kalan tutar</th>
                      <th>Vade durumu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((i) => (
                      <tr key={`${i.direction}-${i.invoiceId}`}>
                        <td>
                          <span className="customer-code">{i.invoiceCode}</span>
                        </td>
                        <td>{i.counterpartyName}</td>
                        <td>{directionLabel(i.direction)}</td>
                        <td>{date(i.invoiceDate)}</td>
                        <td>{date(i.dueDate)}</td>
                        <td className="num">
                          {amount(i.outstandingAmount)} {i.currencyCode}
                        </td>
                        <td>
                          {i.daysOverdue > 0 ? (
                            <StatusTag tone={i.daysOverdue > 90 ? "bad" : "warn"}>{i.daysOverdue} gün gecikmiş</StatusTag>
                          ) : (
                            <StatusTag tone="off">{i.dueDate === asOf ? "Bugün vadeli" : "Vadesi gelmedi"}</StatusTag>
                          )}
                        </td>
                      </tr>
                    ))}
                    {items.length === 0 && (
                      <tr>
                        <td colSpan={7} className="table-empty">
                          {emptyResults(maturity?.items.length ? "Filtrelere uygun açık fatura bulunmuyor." : "Açık fatura bulunmuyor.")}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </FinanceStudioGrid>
            </NativeListWorkspace>
          </section>
        </div>
      </div>
    </div>
  );
}
