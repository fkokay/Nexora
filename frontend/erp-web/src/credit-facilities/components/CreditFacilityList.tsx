import { countActiveFilters } from "../../list-page/FilterCountBadge";
import { useId, type MutableRefObject, type ReactNode } from "react";
import type { GridExportActions } from "../../AdvancedDataGrid";
import type { BuiltInScreenLayoutField } from "../../erp-types";
import { NativeListSearch, NativeListWorkspace } from "../../list-page/NativeListWorkspace";
import { WorkspaceFilterSelect } from "../../custom-page/WorkspaceFilterSelect";
import { ListFooter } from "../../list-page/ListFooter";
import { StatusTag } from "../../list-page/StatusTag";
import { formatAmount, formatDate } from "../../document-detail/DocumentDetailLayout";
import SalesDocumentGrid from "../../sales/components/SalesDocumentGrid";
import { drawnShare, facilityTypeLabel } from "./CreditFacilityDetail";
import type { CurrencySummary, Facility } from "../types";

type Props = {
  facilities: Facility[];
  visibleFacilities: Facility[];
  currentId: string | null;
  onCurrentChange: (id: string | null) => void;
  onOpen: (facility: Facility) => void;
  /** The grid's export functions (İşlemler › CSV). */
  exportActionsRef: MutableRefObject<GridExportActions | null>;
  loading: boolean;
  notices?: ReactNode;
  settingsOwner: string | null;
  filtersOpen: boolean;
  onToggleFilters: () => void;
  admin: boolean;
  busy: boolean;
  search: string;
  statusFilter: string;
  currencyFilter: string;
  currencies: string[];
  onSearchChange: (value: string) => void;
  onStatusChange: (value: string) => void;
  onCurrencyChange: (value: string) => void;
  onRefresh: () => void;
  /** One total per currency; amounts are never summed across currencies. */
  summaries: CurrencySummary[];
  /** Facilities behind the summaries; their planned instalments feed the 30-day note. */
  tileFacilities: Facility[];
  today: string;
  /** today + 30 days, yyyy-mm-dd. */
  horizon: string;
};

const FIELDS: BuiltInScreenLayoutField[] = [
  { key: "code", label: "Kredi", visible: true, position: 0 },
  { key: "facilityType", label: "Tür", visible: true, position: 1 },
  { key: "currencyCode", label: "Para birimi", visible: true, position: 2 },
  { key: "approvedLimit", label: "Onaylı limit", visible: true, position: 3 },
  { key: "totalDrawdown", label: "Kullandırım", visible: true, position: 4 },
  { key: "usage", label: "Kullanım", visible: true, position: 5 },
  { key: "outstandingPrincipal", label: "Açık anapara", visible: true, position: 6 },
  { key: "openScheduleCount", label: "Açık taksit", visible: true, position: 7 },
  { key: "maturityDate", label: "Vade", visible: true, position: 8 },
  { key: "status", label: "Durum", visible: true, position: 9 },
];
const NUMBER_FIELDS = new Set(["approvedLimit", "totalDrawdown", "usage", "outstandingPrincipal", "openScheduleCount"]);
const WIDTHS: Record<string, number> = {
  code: 145,
  facilityType: 74,
  currencyCode: 72,
  approvedLimit: 88,
  totalDrawdown: 88,
  usage: 68,
  outstandingPrincipal: 94,
  openScheduleCount: 76,
  maturityDate: 88,
  status: 70,
};

const percent = (value: number) => `%${(value * 100).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`;

export function CreditFacilityList(props: Props) {
  const { facilities, visibleFacilities, loading, admin, busy, summaries } = props;
  const filtersId = useId();
  const filterActive = Boolean(props.search || props.statusFilter !== "All" || props.currencyFilter !== "All");
  const dueSoon = new Map<string, number>();
  let dueSoonCount = 0;
  let overdue = 0;
  for (const facility of props.tileFacilities) {
    for (const item of facility.schedule) {
      if (item.status !== "Planned") continue;
      if (item.dueDate < props.today) {
        overdue += 1;
        continue;
      }
      if (item.dueDate > props.horizon) continue;
      dueSoonCount += 1;
      dueSoon.set(
        facility.currencyCode,
        (dueSoon.get(facility.currencyCode) ?? 0) + item.principalAmount + item.interestAmount + item.feeAmount,
      );
    }
  }

  const renderCell = (field: BuiltInScreenLayoutField, f: Facility) => {
    switch (field.key) {
      case "code":
        return (
          <>
            <button
              type="button"
              className="erp-link-button nx-code"
              aria-label={`Aç: ${f.code}`}
              disabled={busy}
              onClick={(event) => {
                event.stopPropagation();
                props.onOpen(f);
              }}
            >
              {f.code}
            </button>
            <small className="cell-subtitle list-v2-name-code">{f.lenderName}</small>
          </>
        );
      case "facilityType":
        return facilityTypeLabel(f.facilityType);
      case "currencyCode":
        return f.currencyCode;
      case "approvedLimit":
        return formatAmount(f.approvedLimit);
      case "totalDrawdown":
        return formatAmount(f.totalDrawdown);
      case "usage":
        return percent(drawnShare(f));
      case "outstandingPrincipal":
        return formatAmount(f.outstandingPrincipal);
      case "openScheduleCount":
        return f.openScheduleCount.toLocaleString("tr-TR");
      case "maturityDate":
        return f.maturityDate ? formatDate(f.maturityDate) : "—";
      case "status":
        return <StatusTag tone={f.status === "Active" ? "ok" : "off"}>{f.status === "Active" ? "Aktif" : "Kapalı"}</StatusTag>;
      default:
        return null;
    }
  };

  return (
    <>
      <NativeListWorkspace title="Krediler ve finansman" notices={props.notices}
        description="Kredi limitlerini, kullandırımları ve ödeme planlarını yönetin."
        search={<NativeListSearch label="Kod, kurum, tür veya notta ara" placeholder="Kod, kurum veya tür"
          value={props.search} onChange={props.onSearchChange} />}
        filters={{ count: countActiveFilters(props.statusFilter !== "All", props.currencies.length > 1 && props.currencyFilter !== "All"),
          id: filtersId, label: "Filtre", open: props.filtersOpen, leadingToggle: props.onToggleFilters,
          reset: { label: "Sıfırla", enabled: filterActive, run: () => {
            props.onSearchChange("");
            props.onStatusChange("All");
            props.onCurrencyChange("All");
          } },
          content: <>
            <WorkspaceFilterSelect id={filtersId + "-status"} label="Durum" placeholder="Tümü"
              value={props.statusFilter === "All" ? "" : props.statusFilter}
              onChange={(value) => props.onStatusChange(value || "All")}
              choices={[{value: "Active", label: "Aktif"}, {value: "Closed", label: "Kapalı"}]} />
            {props.currencies.length > 1 && <WorkspaceFilterSelect id={filtersId + "-currency"} label="Para birimi" placeholder="Tümü"
              value={props.currencyFilter === "All" ? "" : props.currencyFilter}
              onChange={(value) => props.onCurrencyChange(value || "All")}
              choices={props.currencies.map((code) => ({value: code, label: code}))} />}
          </>,
        }}
      >
        <SalesDocumentGrid
          gridId="studio-finance-credit-facilities-v1"
          hideExport
          exportActionsRef={props.exportActionsRef}
          fields={FIELDS}
          items={visibleFacilities}
          loading={loading}
          loadingMessage="Kayıtlar yükleniyor…"
          emptyMessage={
            facilities.length === 0
              ? admin
                ? "Henüz kredi veya finansman kaydı yok. İlk kaydı Yeni ile oluşturabilirsiniz."
                : "Henüz kredi veya finansman kaydı yok."
              : "Filtrelerle eşleşen kayıt bulunamadı."
          }
          search=""
          searchEmptyMessage=""
          workspace={{
            settingsOwner: props.settingsOwner,
            refresh: { id: "refresh", label: "Yenile", kind: "normal", run: props.onRefresh, disabled: loading },
          }}
          renderCell={renderCell}
          ariaLabel="Krediler"
          columnWidths={WIDTHS}
          numberFields={NUMBER_FIELDS}
          selection={{
            currentId: props.currentId,
            onCurrentChange: props.onCurrentChange,
            onTickedChange: noTicks,
            onOpen: (id) => {
              const facility = visibleFacilities.find((row) => row.id === id);
              if (facility && !busy) props.onOpen(facility);
            },
          }}
        />
      </NativeListWorkspace>
      {!loading && (summaries.length > 0 || dueSoonCount > 0 || overdue > 0) && (
        <ListFooter>
          {summaries.map((row) => (
            <span key={row.code} className="cf-footer-currency">
              <b>{row.code}</b> <span>Limit</span> {formatAmount(row.approved)} · <span>Kullanılan</span>{" "}
              {formatAmount(row.drawdown)} · <span>Açık anapara</span> {formatAmount(row.outstanding)}
            </span>
          ))}
          {(dueSoonCount > 0 || overdue > 0) && <span className="cf-footer-currency">
            <b>30 gün içinde taksit:</b> {dueSoonCount}
            {[...dueSoon].map(([code, total]) => <span key={code}> · {formatAmount(total, code)}</span>)}
            {overdue > 0 && <span className="cf-overdue"> · {overdue} gecikmiş</span>}
          </span>}
        </ListFooter>
      )}
    </>
  );
}

const noTicks = () => {};
