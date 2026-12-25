import { initialOptionalListFiltersOpen } from "../../list-page/listWorkspaceGeometry";
import { countActiveFilters } from "../../list-page/FilterCountBadge";
import { Download, Plus } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import { PagedTableFooter } from "../../custom-page/PagedTableFooter";
import AdvancedDataGrid from "../../AdvancedDataGrid";
import { NativeListSearch, NativeListWorkspace } from "../../list-page/NativeListWorkspace";
import { WorkspaceFilterSelect } from "../../custom-page/WorkspaceFilterSelect";
import { PageDialog } from "../../custom-page/PageDialog";
import { DetailTabs } from "../../document-detail/DocumentDetailLayout";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";
import SalesRowActionsMenu from "../../sales/components/SalesRowActionsMenu";
import {
  dateLabel,
  contractSortColumns,
  type ContractSort,
  type Page,
  type Contract,
  type ContractStatus,
  type ContractType,
  type Detail,
  type Translate,
} from "../types";

export type ContractTab = "summary" | "history";

export const contractStatuses: ContractStatus[] = [
  "Draft",
  "Active",
  "Suspended",
  "Completed",
  "Terminated",
  "Cancelled",
];

/** Status changes the API accepts from each status (unchanged from the former detail modal). */
export function availableTransitions(status: ContractStatus): ContractStatus[] {
  return status === "Draft"
    ? ["Active", "Cancelled"]
    : status === "Active"
      ? ["Suspended", "Completed", "Terminated"]
      : status === "Suspended"
        ? ["Active", "Completed", "Terminated"]
        : [];
}

/** Terminating and cancelling are kept out of the visible buttons, in the "…" menu. */
const isMenuTransition = (status: ContractStatus) =>
  status === "Terminated" || status === "Cancelled";

const isOpenStatus = (status: ContractStatus) =>
  status === "Draft" || status === "Active" || status === "Suspended";

const ENDING_SOON_DAYS = 30;

const day = (value: string) => value.slice(0, 10);

/** Whole calendar days between two yyyy-mm-dd dates (b - a). */
function daysBetween(a: string, b: string) {
  return Math.round(
    (Date.parse(`${day(b)}T00:00:00Z`) - Date.parse(`${day(a)}T00:00:00Z`)) / 86_400_000,
  );
}

function stateClass(status: ContractStatus) {
  return status === "Active" ? " is-active" : status === "Suspended" ? " is-warning" : "";
}

type Props = {
  result: Page | null;
  page: number;
  pageSize: number;
  sort: ContractSort;
  onPage: (page: number) => void;
  onPageSize: (pageSize: number) => void;
  onSort: (sort: ContractSort) => void;
  exporting: boolean;
  notices?: ReactNode;
  settingsOwner: string | null;
  onExportXlsx: () => void;
  onExportCsv: () => void;
  selected: Contract | null;
  /** Detail of the selected contract; null while it is loading. */
  detail: Detail | null;
  detailLoading: boolean;
  loading: boolean;
  today: string;
  tab: ContractTab;
  search: string;
  typeFilter: ContractType | "";
  statusFilter: ContractStatus | "";
  labels: Record<ContractStatus, string>;
  en: boolean;
  canEdit: boolean;
  busy: boolean;
  tx: Translate;
  onSearchChange: (value: string) => void;
  onTypeFilterChange: (value: ContractType | "") => void;
  onStatusFilterChange: (value: ContractStatus | "") => void;
  onRefresh: () => void;
  onSelect: (contract: Contract) => void;
  onClearSelection: () => void;
  onTabChange: (tab: ContractTab) => void;
  onTransition: (status: ContractStatus) => void;
  onClearFilters: () => void;
  onCreate: () => void;
};

export default function ContractRegister(props: Props) {
  const { selected, today, tx, labels, en, loading } = props;
  const records = props.result?.items ?? [];
  const [settingsHost, setSettingsHost] = useState<HTMLDivElement | null>(null);
  const refresh = { id: "refresh", label: tx("Yenile"), kind: "normal" as const, run: props.onRefresh };
  const [filtersOpen, setFiltersOpen] = useState(initialOptionalListFiltersOpen);
  const [resetRevision, setResetRevision] = useState(0);
  const filtersId = useId();
  const detailsId = useId();
  const opener = useRef<HTMLButtonElement | null>(null);
  const filterActive = Boolean(props.search || props.typeFilter || props.statusFilter);
  const headers = ["Sözleşme", "Tür", "Cari hesap", "Geçerlilik", "Döviz", "Durum"];
  const contractType = (type: ContractType) => type === "Sales" ? tx("Satış") : tx("Satın alma");
  const exportDisabled = loading || props.exporting || !props.result?.total;
  return <>
    <NativeListWorkspace title={tx("Ticari sözleşmeler")} notices={props.notices}
      description={tx("Müşteri ve tedarikçi sözleşmelerini firma kapsamında izleyin; durum değişiklikleri geçmişe kaydedilir.")}
      search={<NativeListSearch label={tx("Sözleşme ara")} placeholder={tx("Kod veya cari ara")} value={props.search} onChange={props.onSearchChange} />}
      commands={<div className="page-shell-bar" role="toolbar" aria-label={tx("İşlemler")}><div className="page-shell-bar-left">
        {props.canEdit && <button type="button" className="page-shell-action page-shell-action--normal" onClick={props.onCreate}>
          <Plus size={15} aria-hidden="true" /> {tx("Yeni sözleşme")}
        </button>}
        <button type="button" className="page-shell-action page-shell-action--normal" disabled={exportDisabled}
          title={tx("Listelenen sözleşmeleri XLSX olarak indir")} onClick={props.onExportXlsx}>
          <Download size={15} aria-hidden="true" /> Excel
        </button>
        <button type="button" className="page-shell-action page-shell-action--normal" disabled={exportDisabled}
          title={tx("Listelenen sözleşmeleri CSV olarak indir")} onClick={props.onExportCsv}>CSV</button>
      </div></div>}
      filters={{ count: countActiveFilters(Boolean(props.typeFilter), Boolean(props.statusFilter)), id: filtersId, label: tx("Filtre"), open: filtersOpen, leadingToggle: () => setFiltersOpen(!filtersOpen),
        reset: { label: tx("Sıfırla"), enabled: filterActive && !props.busy, run: () => {
           props.onClearFilters(); props.onClearSelection(); setResetRevision((revision) => revision + 1);
         } },
        content: <>
          <WorkspaceFilterSelect id={filtersId + "-type"} label={tx("Tür filtresi")} value={props.typeFilter}
            onChange={(v) => props.onTypeFilterChange(v as ContractType | "")} placeholder={tx("Tüm türler")}
            choices={[{ value: "Sales", label: tx("Satış") }, { value: "Purchase", label: tx("Satın alma") }]} />
          <WorkspaceFilterSelect id={filtersId + "-status"} label={tx("Durum filtresi")} value={props.statusFilter}
            onChange={(v) => props.onStatusFilterChange(v as ContractStatus | "")} placeholder={tx("Tümü")}
            choices={contractStatuses.map((status) => ({ value: status, label: labels[status] }))} />
        </> }}>
      <div className="tenant-page-data-grid" aria-busy={loading}>
        <AdvancedDataGrid key={resetRevision} gridId="commercial-contracts-register" aria-label={tx("Sözleşme listesi")} settingsOwner={props.settingsOwner}
          workspaceSettings hideSearch hideFilters hideExport hideExportCommand hidePivot enableRowSelection={false}
          hideFooter settingsContainer={settingsHost}
          serverData={{ page: props.page, pageSize: props.pageSize, total: props.result?.total ?? 0, search: props.search, loading,
            sortableColumns: contractSortColumns.map((_, index) => index), supported: { filters: false, sorting: true },
            onQueryChange: ({ sorts }) => {
              const selectedSort = sorts.at(-1);
              const field = selectedSort && contractSortColumns[selectedSort.index];
              const next: ContractSort = field && selectedSort ? { field, direction: selectedSort.direction } : { field: "createdAt", direction: "desc" };
              if (next.field !== props.sort.field || next.direction !== props.sort.direction) props.onSort(next);
            },
          }}
          initialColumnWidths={[132,95,218,195,82,103]} fillColumns>
          <thead><tr>{headers.map((label) => <th key={label}>{tx(label)}</th>)}</tr></thead>
          <tbody>{records.length ? records.map((contract) => <tr key={contract.id}>
            <td><button type="button" className="tenant-page-code-open" onClick={(event) => { opener.current = event.currentTarget; props.onSelect(contract); }}>
              {contract.code}
            </button></td>
            <td>{contractType(contract.type)}</td>
            <td>{contract.counterpartyName}</td>
            <td>{dateLabel(contract.effectiveFrom, en)} – {dateLabel(contract.effectiveThrough, en)}
              {isOpenStatus(contract.status) && <small className="cell-subtitle">{validityText(contract, today, tx, en)}</small>}</td>
            <td>{contract.currencyCode}</td>
            <td><span className={`cf-state${stateClass(contract.status)}`}>{labels[contract.status]}</span></td>
          </tr>) : <tr><td className="advanced-grid-empty" colSpan={headers.length}>{tx(loading ? "Sözleşmeler yükleniyor…" : !props.result ? (en ? "Records are unavailable." : "Kayıt bilgisi yok.") : filterActive ? "Seçili filtrelerle eşleşen sözleşme bulunamadı." : "Henüz sözleşme bulunmuyor.")}</td></tr>}</tbody>
        </AdvancedDataGrid>
        <PagedTableFooter workspace locale={en ? "en" : "tr"} page={props.page} pageSize={props.pageSize}
          total={props.result?.total ?? 0} meta={[]} onPage={props.onPage} onPageSize={props.onPageSize} loading={loading}
          unavailable={!props.result} refresh={refresh} settings={<div className="list-workspace-settings" ref={setSettingsHost} />} />
      </div>
    </NativeListWorkspace>
    {selected && <PageDialog id={detailsId} title={tx("Sözleşme ayrıntısı")} open presentation="dialog" size="lg" trapFocus hideCloseFooter status={null}
      returnFocus={opener.current} onClose={props.onClearSelection} ids={["contract-read"]} renderOwned={() => <ContractDetail {...props} contract={selected} />} />}
  </>;
}
/** "N gün kaldı" inside the validity window, otherwise when it starts or that it has ended. */
function validityText(contract: Contract, today: string, tx: Translate, en: boolean) {
  if (day(contract.effectiveFrom) > today) {
    const days = daysBetween(today, contract.effectiveFrom);
    return en ? `starts in ${days} days` : `${days} gün sonra başlıyor`;
  }
  const daysLeft = daysBetween(today, contract.effectiveThrough);
  if (daysLeft < 0) return tx("süresi doldu");
  if (daysLeft === 0) return tx("bugün bitiyor");
  return en ? `${daysLeft} days left` : `${daysLeft} gün kaldı`;
}

function transitionLabel(next: ContractStatus, current: ContractStatus, tx: Translate) {
  return next === "Active"
    ? current === "Suspended"
      ? tx("Yeniden etkinleştir")
      : tx("Etkinleştir")
    : next === "Suspended"
      ? tx("Askıya al")
      : next === "Completed"
        ? tx("Tamamlandı olarak işaretle")
        : next === "Terminated"
          ? tx("Feshet")
          : tx("İptal et");
}

function sourceLabel(contract: Contract, tx: Translate) {
  if (contract.salesQuoteId) return { kind: tx("Satış teklifi"), id: contract.salesQuoteId };
  if (contract.salesOrderId) return { kind: tx("Satış siparişi"), id: contract.salesOrderId };
  if (contract.purchaseSupplierQuoteId)
    return { kind: tx("Tedarikçi teklifi"), id: contract.purchaseSupplierQuoteId };
  if (contract.purchaseOrderId) return { kind: tx("Satın alma siparişi"), id: contract.purchaseOrderId };
  return null;
}

function ContractDetail({
  contract: listContract,
  detail,
  detailLoading,
  today,
  tab,
  labels,
  en,
  canEdit,
  busy,
  tx,
  onTabChange,
  onTransition,
  onClearSelection,
}: Props & { contract: Contract }) {
  // The loaded detail is authoritative once it belongs to the selected contract.
  const ready = detail?.contract.id === listContract.id;
  const c = ready ? detail.contract : listContract;
  const transitions = ready ? detail.transitions : [];
  const next = availableTransitions(c.status);
  const buttons = next.filter((status) => !isMenuTransition(status));
  const menu = next.filter(isMenuTransition);
  const actionsDisabled = busy || !ready || detailLoading;
  const source = sourceLabel(c, tx);
  const open = isOpenStatus(c.status);
  return (
    <RecordDetailPanel ariaLabel={tx("Sözleşme ayrıntısı")} className="cf-detail" code={c.code}
      kind={c.type === "Sales" ? tx("Satış sözleşmesi") : tx("Satın alma sözleşmesi")} title={c.counterpartyName}
      tags={<><span>{labels[c.status]}</span>{open && daysBetween(today, c.effectiveThrough) >= 0 && daysBetween(today, c.effectiveThrough) <= ENDING_SOON_DAYS && <span>{tx("Yenileme")} {dateLabel(c.effectiveThrough, en)}</span>}</>}
      facts={[
        { label: tx("Başlangıç"), value: dateLabel(c.effectiveFrom, en) },
        { label: tx("Bitiş"), value: dateLabel(c.effectiveThrough, en) },
        { label: tx("Karşı taraf"), value: c.counterpartyName },
        { label: tx("İmza durumu"), value: c.status === "Active" || c.status === "Completed" ? tx("İmzalı") : undefined },
      ]}
      showClose={false} onClose={onClearSelection}>
      <header className="cf-detail-head">
        <div className="cf-detail-title">
          <h2 id={`contract-${c.id}`}>{c.code}</h2>
          <span className={`cf-state ctr-state-lg${stateClass(c.status)}`}>
            {labels[c.status]} · v{c.revision}
          </span>
        </div>
        <p className="cf-detail-sub">
          {c.type === "Sales" ? tx("Satış sözleşmesi") : tx("Satın alma sözleşmesi")} · {c.currencyCode}
        </p>
        {canEdit && next.length > 0 && (
          <div className="cf-detail-actions">
            {buttons.map((status) => (
              <button
                type="button"
                key={status}
                className="secondary"
                disabled={actionsDisabled}
                onClick={() => onTransition(status)}
              >
                {transitionLabel(status, c.status, tx)}
              </button>
            ))}
            {menu.length > 0 && (
              <SalesRowActionsMenu label={c.code}>
                {menu.map((status) => (
                  <button
                    type="button"
                    role="menuitem"
                    key={status}
                    className="sales-row-menu-item danger-action"
                    disabled={actionsDisabled}
                    onClick={() => onTransition(status)}
                  >
                    {transitionLabel(status, c.status, tx)}
                  </button>
                ))}
              </SalesRowActionsMenu>
            )}
          </div>
        )}
      </header>
      <DetailTabs<ContractTab>
        label={tx("Sözleşme ayrıntıları")}
        value={tab}
        onChange={onTabChange}
        tabs={[
          { key: "summary", label: tx("Özet") },
          {
            key: "history",
            label: tx("Durum geçmişi"),
            ...(ready ? { count: transitions.length } : {}),
          },
        ]}
      />
      <div className="cf-tabbody" role="tabpanel" aria-busy={detailLoading}>
        {tab === "summary" && (
          <>
            <dl className="cf-info">
              <div className="is-emphasis">
                <dt>{tx("Cari hesap")}</dt>
                <dd>{c.counterpartyName}</dd>
              </div>
              <div>
                <dt>{tx("Geçerlilik")}</dt>
                <dd>
                  {dateLabel(c.effectiveFrom, en)} – {dateLabel(c.effectiveThrough, en)}
                  {open && <small className="ctr-dd-note">{validityText(c, today, tx, en)}</small>}
                </dd>
              </div>
              <div>
                <dt>{tx("Para birimi")}</dt>
                <dd>{c.currencyCode}</dd>
              </div>
              <div>
                <dt>{tx("Sürüm")}</dt>
                <dd>v{c.revision}</dd>
              </div>
              <div>
                <dt>{tx("Kaynak belge")}</dt>
                <dd>
                  {source ? (
                    <>
                      {source.kind}
                      <small className="ctr-dd-note ctr-mono" title={source.id}>
                        {source.id}
                      </small>
                    </>
                  ) : (
                    tx("Bağlı teklif veya sipariş yok")
                  )}
                </dd>
              </div>
            </dl>
            {!canEdit && next.length > 0 && (
              <p className="ctr-hint">
                {tx("Oluşturma ve durum değiştirme işlemleri firma yöneticisine açıktır.")}
              </p>
            )}
          </>
        )}
        {tab === "history" &&
          (!ready ? (
            <p className="ctr-hint" role="status">
              {detailLoading ? tx("Kayıtlar alınıyor…") : tx("Durum geçmişi alınamadı.")}
            </p>
          ) : transitions.length === 0 ? (
            <p className="ctr-hint">{tx("Henüz durum değişikliği yapılmadı.")}</p>
          ) : (
            <ol className="ctr-history" aria-label={tx("Sözleşme durum değişiklikleri")}>
              {transitions.map((item) => (
                <li key={item.id}>
                  <span className="ctr-history-dot" aria-hidden="true" />
                  <div>
                    <b>
                      {labels[item.fromStatus as ContractStatus] || item.fromStatus} →{" "}
                      {labels[item.toStatus as ContractStatus] || item.toStatus}
                    </b>
                    <small>
                      <time dateTime={item.changedAt}>
                        {new Date(item.changedAt).toLocaleString(en ? "en-US" : "tr-TR")}
                      </time>
                      {item.reason ? ` · ${item.reason}` : ""}
                    </small>
                  </div>
                </li>
              ))}
            </ol>
          ))}
      </div>
    </RecordDetailPanel>
  );
}
