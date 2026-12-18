import { useContext, useEffect, useId, useRef, useState } from "react";
import { ChevronDown, FileSpreadsheet, Filter, PanelLeftClose, Play, SlidersHorizontal } from "lucide-react";
import { localDateString } from "../../erpApi";
import type { MaturityReport } from "../../erp-types";
import { FinanceStudioGrid } from "../../FinanceStudioGrid";
import { financeGridDefaults } from "../../financeCatalog";
import { ActionBarSlot, useSlotBreadcrumb } from "../../action-bar/ActionBarSlot";
import { PageCommandsSlot } from "../../commands/PageCommandsSlot";
import { useOptionalCommandRegistry, ViewKeyContext } from "../../commands/CommandProvider";
import { ListChipGroup } from "../../list-page/ListToolbar";
import { NativeListSearch } from "../../list-page/NativeListWorkspace";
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
  const [agingTools, setAgingTools] = useState<HTMLDivElement | null>(null);
  const [agingSettings, setAgingSettings] = useState<HTMLDivElement | null>(null);
  const [invoiceTools, setInvoiceTools] = useState<HTMLDivElement | null>(null);
  const { slotRef, breadcrumb } = useSlotBreadcrumb();
  const registry = useOptionalCommandRegistry();
  const viewKey = useContext(ViewKeyContext);
  const asOf = maturity?.asOfDate ?? localDateString();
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
  const exportDisabledReason = maturity ? (items.length ? undefined : "Gösterilecek fatura yok") : "Rapor henüz hazır değil";
  const exportExcel = () => {
    if (!exportDisabledReason) void downloadXlsx(`${fileBase}.xlsx`, "Vade takibi", exportRows());
  };

  useEffect(() => registry?.claimMoreMenu(viewKey, () => {
    const details = invoiceTools?.querySelector("details");
    if (!details?.isConnected) return;
    details.open = !details.open;
    details.querySelector("summary")?.focus();
  }), [invoiceTools, registry, viewKey]);

  useWindowKeyDown(true, (event) => {
    if (event.defaultPrevented || event.altKey || event.metaKey || isInPopup(event.target) ||
      !root.current || root.current.closest("[hidden]") || openDialogs().length) return;
    if (event.key === "F9" && !event.ctrlKey && !event.shiftKey) {
      event.preventDefault();
      onRun();
    } else if (event.key === "." && event.ctrlKey && !event.shiftKey) {
      event.preventDefault();
      setParamsOpen(open => !open);
    }
  });

  return (
    <div ref={root} className="maturity-workspace">
      <PageCommandsSlot commands={{
        shell: true,
        refresh: { run: onRun },
        export: { disabledReason: exportDisabledReason, run: exportExcel },
        filter: { run: () => {
          const input = root.current?.querySelector<HTMLInputElement>(".maturity-invoice-tools input");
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
          <button type="button" className="maturity-control maturity-run" aria-keyshortcuts="F9" onClick={onRun}>
            <Play size={15} aria-hidden="true" />Raporu çalıştır <kbd aria-hidden="true">F9</kbd>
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
            <span>Rapor tarihi: <b>{date(asOf)}</b></span>
            <span>Yön: <b>{direction === "all" ? "Alacak ve borç" : directionLabel(direction)}</b></span>
            {maturity && overdueCount > 0 && <StatusTag tone="warn">Rapor genelinde {overdueCount} faturanın vadesi geçmiş</StatusTag>}
            {loading && <span role="status">Yükleniyor…</span>}
          </div>
          <section className="maturity-section" aria-label="Yaşlandırma">
            <div className="maturity-section-head">
              <h2>Yaşlandırma</h2>
              <p>Satış vadesi cari ödeme gününden hesaplanır.</p>
            </div>
            <div className="maturity-grid tenant-page-data-grid tenant-page-data-grid--single-frame">
              <div className="maturity-grid-tools">
                <span>{summaries.length.toLocaleString("tr-TR")} kayıt</span>
                <div className="maturity-views">
                  <span className="maturity-scroll-hint">Sütunlar kaydırılabilir</span>
                  <details className="maturity-aging-view" onKeyDown={event => {
                    if (event.key !== "Escape" || !event.currentTarget.open) return;
                    event.preventDefault();
                    event.currentTarget.open = false;
                    event.currentTarget.querySelector("summary")?.focus();
                  }}>
                    <summary className="maturity-control"><SlidersHorizontal size={15} aria-hidden="true" />Görünüm <ChevronDown size={14} aria-hidden="true" /></summary>
                    <div className="maturity-aging-popover">
                      <div ref={setAgingTools} />
                      <div className="maturity-aging-settings" ref={setAgingSettings} />
                    </div>
                  </details>
                </div>
              </div>
              <FinanceStudioGrid
                key={canPivotAging ? "one-currency" : "separate-currencies"}
                token={token}
                screenKey="finance-maturity-aging"
                defaults={financeGridDefaults["finance-maturity-aging"]}
                toolbarContainer={agingTools}
                workspaceSettingsContainer={agingSettings}
                nativeReport={{ retainTools: true, allowPivot: canPivotAging }}
                enableRowSelection={false}
                externalPagination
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
                          Açık vadeli fatura bulunmuyor.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </FinanceStudioGrid>
            </div>
          </section>

          <section className="maturity-section" aria-label="Açık faturalar">
            <div className="maturity-section-head">
              <h2>Açık faturalar</h2>
              <span className="maturity-scroll-hint">Sütunlar kaydırılabilir</span>
            </div>
            <div className="maturity-grid tenant-page-data-grid tenant-page-data-grid--single-frame">
              <div className="maturity-grid-tools maturity-invoice-tools">
                <NativeListSearch label="Fatura veya cari ara" placeholder="Fatura no veya cari adı" value={query} onChange={onQueryChange} />
                <div className="maturity-views">
                  <button type="button" className="maturity-control" title={exportDisabledReason} disabled={!!exportDisabledReason}
                    onClick={exportExcel}><FileSpreadsheet size={15} aria-hidden="true" />Excel</button>
                  <div className="maturity-invoice-settings" ref={setInvoiceTools} />
                </div>
              </div>
              <FinanceStudioGrid
                token={token}
                screenKey="finance-maturities"
                defaults={financeGridDefaults["finance-maturities"]}
                workspaceSettingsContainer={invoiceTools}
                nativeReport={{ pager: true, appearanceActions:
                  <button type="button" className="maturity-control" disabled={!!exportDisabledReason}
                    onClick={() => downloadCsv(`${fileBase}.csv`, exportRows())}>CSV</button>,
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
                          {maturity?.items.length ? "Filtrelere uygun açık fatura bulunmuyor." : "Açık fatura bulunmuyor."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </FinanceStudioGrid>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
