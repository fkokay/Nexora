import { initialOptionalListFiltersOpen } from "../../list-page/listWorkspaceGeometry";
import { countActiveFilters } from "../../list-page/FilterCountBadge";
import { useEffect, useId, useRef, useState } from "react";
import AdvancedDataGrid, { type GridExportActions } from "../../AdvancedDataGrid";
import { NativeListSearch, NativeListWorkspace } from "../../list-page/NativeListWorkspace";
import { activeBooleanCell } from "../../list-page/BooleanCell";
import { WorkspaceFilterSelect } from "../../custom-page/WorkspaceFilterSelect";
import ScreenViewGroupHeader from "../../ScreenViewGroupHeader";
import { screenViewGridDefaults } from "../../screenViewGridLayout";
import "../../custom-page/data-table-grid.css";
import "../finance-accounts.css";
import type { BuiltInScreenLayoutField, FinancialAccount } from "../../erp-types";
import { PageCommandsSlot } from "../../commands/PageCommandsSlot";
import { csvExportCommand, focusedRecordId } from "../../commands/gridCommands";
import type { MenuCommand, PageCommands } from "../../commands/types";
export const accountMoney = (value: number, currency: string) =>
  `${value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;

/** Why an account cannot be deleted (null = it can): today's rule, an account with movements is deactivated instead. */
export const accountDeleteBlock = (transactionCount: number) =>
  transactionCount > 0 ? "Hareketi olan hesap silinemez; pasifleştirin." : null;

const NUMBER_FIELDS = new Set(["balance", "transactionCount"]);
const CODE_FIELDS = new Set(["code"]);
const WIDTHS: Record<string, number> = { code: 120, name: 260, type: 90, currencyCode: 80, balance: 160, transactionCount: 90, status: 100 };

type Props = {
  kind: "Cash" | "Bank";
  title: string;
  description: string;
  settingsOwner?: string | null;
  /** The list is the visible screen (no statement or form over it). */
  active: boolean;
  loading: boolean;
  busy: boolean;
  /** Every cash and bank account (a transfer needs another active one). */
  allAccounts: FinancialAccount[];
  accounts: FinancialAccount[];
  fields: BuiltInScreenLayoutField[];
  query: string;
  appliedQuery: string;
  status: "all" | "active" | "inactive";
  onQueryChange: (value: string) => void;
  onStatusChange: (value: "all" | "active" | "inactive") => void;
  onApplyQuery: (value: string) => void;
  onResetQuery: () => void;
  onRefresh: () => void;
  onCreate: () => void;
  onOpen: (account: FinancialAccount) => void;
  onEdit: (account: FinancialAccount) => void;
  onToggle: (account: FinancialAccount) => void;
  onDelete: (account: FinancialAccount) => void;
  onNewMovement: (account: FinancialAccount) => void;
  onNewTransfer: (account: FinancialAccount) => void;
};

export function FinanceAccountsList({
  kind,
  title,
  description,
  settingsOwner,
  active,
  loading,
  busy,
  allAccounts,
  accounts,
  fields,
  query,
  appliedQuery,
  status,
  onQueryChange,
  onStatusChange,
  onApplyQuery,
  onResetQuery,
  onRefresh,
  onCreate,
  onOpen,
  onEdit,
  onToggle,
  onDelete,
  onNewMovement,
  onNewTransfer,
}: Props) {
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [negativeOnly, setNegativeOnly] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(initialOptionalListFiltersOpen);
  const filterId = useId();
  const gridExportRef = useRef<GridExportActions | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => onApplyQuery(query), 250);
    return () => window.clearTimeout(timer);
  }, [query, onApplyQuery]);
  const shown = negativeOnly ? accounts.filter((account) => account.balance < 0) : accounts;
  const current = shown.find((account) => account.id === currentId) ?? null;
  const otherActive = (account: FinancialAccount) => allAccounts.some((row) => row.id !== account.id && row.isActive);

  const selectReason = "Önce bir kayıt seçin";
  const more: MenuCommand[] = [
    ...(current ? [{ id: "account-status", label: current.isActive ? "Pasifleştir" : "Etkinleştir", disabledReason: busy ? "İşlem sürüyor…" : undefined, run: () => onToggle(current) }] : []),
    csvExportCommand(gridExportRef),
  ];
  const deleteBlock = current ? accountDeleteBlock(current.transactionCount) : selectReason;
  const commands: PageCommands = {
    new: { primary: true, disabledReason: busy ? "İşlem sürüyor…" : undefined, run: onCreate },
    open: {
      disabledReason: !current ? selectReason : busy ? "İşlem sürüyor…" : undefined,
      run: () => (current ? onEdit(current) : undefined),
    },
    view: {
      disabledReason: current ? undefined : selectReason,
      run: () => {
        const id = focusedRecordId() ?? current?.id;
        const account = shown.find((row) => row.id === id);
        if (account) onOpen(account);
      },
    },
    delete: {
      disabledReason: deleteBlock ?? (busy ? "İşlem sürüyor…" : undefined),
      run: () => (current ? onDelete(current) : undefined),
    },
    more,
    barItems: [
      ...(kind === "Cash" ? [{
        id: "cash-account-statement", label: "Hareketler",
        disabledReason: !current ? selectReason : busy ? "İşlem sürüyor…" : undefined,
        run: () => { if (current && !busy) onOpen(current); },
      }] : []),
      { id: "account-movement", label: "Manuel hareket", disabledReason: !current ? selectReason : busy ? "İşlem sürüyor…" : !current.isActive ? "Pasif hesaba hareket girilemez" : undefined, run: () => (current ? onNewMovement(current) : undefined) },
      { id: "account-transfer", label: "Transfer / döviz", disabledReason: !current ? selectReason : busy ? "İşlem sürüyor…" : !current.isActive ? "Pasif hesaptan transfer yapılamaz" : !otherActive(current) ? "Transfer için başka aktif hesap yok" : undefined, run: () => (current ? onNewTransfer(current) : undefined) },
    ],
  };

  const renderCell = (field: BuiltInScreenLayoutField, account: FinancialAccount) => {
    switch (field.key) {
      case "code":
        return (
          <button
            type="button"
            className="erp-link-button customer-code"
            aria-label={`${account.code} hesap ekstresini aç`}
            onClick={(event) => {
              event.stopPropagation();
              onOpen(account);
            }}
          >
            {account.code}
          </button>
        );
      case "name":
        return account.name;
      case "type":
        return account.type === "Cash" ? "Kasa" : "Banka";
      case "currencyCode":
        return account.currencyCode;
      case "balance":
        return <span className={account.balance < 0 ? "fin-acc-negative" : undefined}>{accountMoney(account.balance, account.currencyCode)}</span>;
      case "transactionCount":
        return account.transactionCount.toLocaleString("tr-TR");
      case "status":
        return activeBooleanCell(account.isActive);
      default:
        return null;
    }
  };

  const cellClass = (key: string) => NUMBER_FIELDS.has(key) ? "nx-num" : CODE_FIELDS.has(key) ? "nx-code" : undefined;
  const statusChoices = [{ value: "all", label: "Tümü" }, { value: "active", label: "Aktif" }, { value: "inactive", label: "Pasif" }] as const;
  return <>
    {active && <PageCommandsSlot commands={commands} />}
    <NativeListWorkspace title={title} description={description}
      search={<NativeListSearch label="Hesap ara" placeholder="Kod, ad veya döviz ile ara" value={query} onChange={onQueryChange} onApply={() => onApplyQuery(query)} />}
      filters={{ count: countActiveFilters(status !== "all", kind === "Bank" && negativeOnly),
        id: filterId, label: "Filtre", open: filtersOpen, leadingToggle: () => setFiltersOpen(open => !open),
        reset: { label: "Sıfırla", enabled: active && !busy && Boolean(query || appliedQuery || status !== "all" || negativeOnly),
          run: () => { onResetQuery(); onStatusChange("all"); setNegativeOnly(false); setCurrentId(null); } },
        content: <>
          <WorkspaceFilterSelect id={filterId + "-status"} label="Durum" value={status} choices={statusChoices} placeholder="Tümü" clearable={false}
            onChange={(value) => { if (value === "all" || value === "active" || value === "inactive") onStatusChange(value); }} />
          {kind === "Bank" && <WorkspaceFilterSelect id={filterId + "-negative"} label="Eksi bakiyeli hesap" value={String(negativeOnly)}
            choices={[{ value: "true", label: "Evet" }, { value: "false", label: "Hayır" }]} placeholder="Hayır" clearable={false}
            onChange={(value) => setNegativeOnly(value === "true")} />}
        </>,
      }}>
      <section className="tenant-page-data-grid fin-acc-list">
        <AdvancedDataGrid className="customer-table tenant-page-grid-table" gridId={`studio-finance-finance-accounts-${kind === "Cash" ? "cash" : "bank"}-v2`}
          settingsOwner={settingsOwner} {...screenViewGridDefaults(fields, field => WIDTHS[field.key])}
          workspaceSettings hideSearch hideFilters hideExport hidePivot exportActionsRef={gridExportRef}
          aria-label={kind === "Cash" ? "Kasa hesapları" : "Banka hesapları"}
          enableRowSelection={false} selectable currentRowKey={currentId} onCurrentRowChange={setCurrentId}
          bulkActions={active ? [{ id: "export-selected", label: "Excel (seçilenler)", run: () => void gridExportRef.current?.exportExcel() }] : undefined}
          clientWorkspaceFooter={{ refresh: { id: "refresh", label: "Yenile", kind: "normal", run: onRefresh }, loading }}>
          <thead><ScreenViewGroupHeader fields={fields} /><tr>
            {fields.map(field => <th key={field.key} className={cellClass(field.key)}>{field.label}</th>)}
          </tr></thead>
          <tbody>{!loading && shown.length ? shown.map(account => <tr key={account.id} data-record-id={account.id} tabIndex={0}
            onDoubleClick={event => {
              if ((event.target as HTMLElement).closest("button,input,select,a,.advanced-grid-select-cell")) return;
              onOpen(account);
            }}
            onKeyDown={event => {
              if (event.target !== event.currentTarget || event.defaultPrevented || event.key !== "Enter") return;
              event.preventDefault(); onOpen(account);
            }}>
            {fields.map(field => <td key={field.key} className={cellClass(field.key)}>{renderCell(field, account)}</td>)}
          </tr>) : <tr><td colSpan={fields.length} className="table-empty">
            {loading ? "Hesaplar yükleniyor…" : "Filtreye uygun kasa veya banka hesabı yok."}
          </td></tr>}</tbody>
        </AdvancedDataGrid>
      </section>
    </NativeListWorkspace>
  </>;
}
