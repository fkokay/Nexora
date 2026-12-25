import { initialOptionalListFiltersOpen } from "../../list-page/listWorkspaceGeometry";
import { countActiveFilters } from "../../list-page/FilterCountBadge";
import { useId, useState } from "react";
import type { BankStatement, BuiltInScreenLayoutField } from "../../erp-types";
import { sessionPreferenceOwner } from "../../authApi";
import { PageCommandsSlot } from "../../commands/PageCommandsSlot";
import { focusedRecordId } from "../../commands/gridCommands";
import type { MenuCommand, PageCommands } from "../../commands/types";
import { NativeListSearch, NativeListWorkspace } from "../../list-page/NativeListWorkspace";
import { WorkspaceFilterSelect } from "../../custom-page/WorkspaceFilterSelect";
import { StatusTag } from "../../list-page/StatusTag";
import SalesDocumentGrid from "../../sales/components/SalesDocumentGrid";
import { financePageTitles } from "../../financeCatalog";
import { formatDate } from "../../document-detail/DocumentDetailLayout";
import "../../sales/sales-list-v2.css";
import "../finance-accounts.css";
import "../bank-statements.css";

export type BankStatementStatusFilter = "" | BankStatement["status"];

export const bankStatementStatusLabel = (status: BankStatement["status"]) =>
  status === "Reconciled" ? "Mutabık" : "Bekliyor";

/** Statements matching the free-text search (code, account, currency or period). */
export function searchBankStatements(statements: BankStatement[], query: string) {
  const normalized = query.trim().toLocaleLowerCase("tr-TR");
  if (!normalized) return statements;
  return statements.filter((statement) =>
    [
      statement.code,
      statement.accountName,
      statement.currencyCode,
      statement.startDate,
      statement.endDate,
      formatDate(statement.startDate),
      formatDate(statement.endDate),
    ].some((value) => value.toLocaleLowerCase("tr-TR").includes(normalized)),
  );
}

export function filterBankStatements(
  statements: BankStatement[],
  query: string,
  status: BankStatementStatusFilter,
) {
  return searchBankStatements(statements, query).filter(
    (statement) => !status || statement.status === status,
  );
}

/** Downloads the listed statements as XLSX or CSV (same columns as the former list grid). */
export async function exportBankStatements(
  statements: BankStatement[],
  format: "xlsx" | "csv",
  today: string,
) {
  const rows: (string | number)[][] = [
    ["Ekstre", "Hesap", "Döviz", "Başlangıç", "Bitiş", "Açılış", "Kapanış", "Eşleşen satır", "Satır", "Durum"],
    ...statements.map((statement) => [
      statement.code,
      statement.accountName,
      statement.currencyCode,
      statement.startDate,
      statement.endDate,
      statement.openingBalance,
      statement.closingBalance,
      statement.matchedLineCount,
      statement.lineCount,
      bankStatementStatusLabel(statement.status),
    ]),
  ];
  const fileName = `banka-ekstreleri-${today}`;
  if (format === "csv") {
    const cell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
    const content = "﻿" + rows.map((row) => row.map(cell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${fileName}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    return;
  }
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Banka ekstreleri");
  XLSX.writeFile(book, `${fileName}.xlsx`);
}

export const statementAmount = (value: number, currency?: string) =>
  `${value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${currency ? ` ${currency}` : ""}`;

export function BankStatementStatusTag({ status }: { status: BankStatement["status"] }) {
  return <StatusTag tone={status === "Reconciled" ? "ok" : "warn"}>{bankStatementStatusLabel(status)}</StatusTag>;
}

const FIELDS: BuiltInScreenLayoutField[] = [
  { key: "code", label: "Ekstre", visible: true, position: 0 },
  { key: "account", label: "Hesap", visible: true, position: 1 },
  { key: "currencyCode", label: "Döviz", visible: true, position: 2 },
  { key: "period", label: "Dönem", visible: true, position: 3 },
  { key: "openingBalance", label: "Açılış", visible: true, position: 4 },
  { key: "closingBalance", label: "Kapanış", visible: true, position: 5 },
  { key: "matched", label: "Eşleşen satır", visible: true, position: 6 },
  { key: "status", label: "Durum", visible: true, position: 7 },
];
const NUMBER_FIELDS = new Set(["openingBalance", "closingBalance", "matched"]);
const CODE_FIELDS = new Set(["code"]);
const WIDTHS: Record<string, number> = { code: 104, account: 142, currencyCode: 77, period: 160, openingBalance: 95, closingBalance: 95, matched: 104, status: 83 };

type Props = {
  token?: string;
  description?: string;
  /** The list is the visible screen (no statement or import form over it). */
  active: boolean;
  loading: boolean;
  busy: boolean;
  statements: BankStatement[];
  visibleStatements: BankStatement[];
  search: string;
  status: BankStatementStatusFilter;
  onSearchChange: (value: string) => void;
  onStatusChange: (value: BankStatementStatusFilter) => void;
  onRefresh: () => void;
  onOpen: (statement: BankStatement) => void;
  onImport: () => void;
  /** Writes the listed statements, or only `ids` (the ticked rows) when given. */
  onExport: (format: "xlsx" | "csv", ids?: string[]) => void;
};

/**
 * The bank statement list uses the standard workspace. A click makes a statement current; double click / Enter / Aç / the
 * code opens it for reconciliation. Yeni imports a statement; Excel / CSV write the listed statements (same columns).
 */
export function BankStatementList({
  token,
  description,
  active,
  loading,
  busy,
  statements,
  visibleStatements,
  search,
  status,
  onSearchChange,
  onStatusChange,
  onRefresh,
  onOpen,
  onImport,
  onExport,
}: Props) {
  const filtersId = useId();
  const [filtersOpen, setFiltersOpen] = useState(initialOptionalListFiltersOpen);
  const [resetVersion, setResetVersion] = useState(0);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const current = visibleStatements.find((statement) => statement.id === currentId) ?? null;

  const allPending = statements.filter((statement) => statement.status === "Imported");
  const openLines = allPending.reduce((sum, statement) => sum + Math.max(0, statement.lineCount - statement.matchedLineCount), 0);

  const selectReason = "Önce bir kayıt seçin";
  const emptyReason = "Listede ekstre yok";
  const more: MenuCommand[] = [
    {
      id: "export-csv",
      label: "CSV olarak dışa aktar",
      disabledReason: visibleStatements.length === 0 ? emptyReason : undefined,
      run: () => onExport("csv"),
    },
  ];
  const commands: PageCommands = {
    new: { primary: true, disabledReason: busy ? "İşlem sürüyor…" : undefined, run: onImport },
    open: {
      disabledReason: current ? undefined : selectReason,
      run: () => {
        const id = focusedRecordId() ?? current?.id;
        const statement = visibleStatements.find((row) => row.id === id);
        if (statement) onOpen(statement);
      },
    },
    delete: { disabledReason: "Aktarılan banka ekstresi silinemez" },
    export: { disabledReason: visibleStatements.length === 0 ? emptyReason : undefined, run: () => onExport("xlsx") },
    more,
  };

  const renderCell = (field: BuiltInScreenLayoutField, statement: BankStatement) => {
    switch (field.key) {
      case "code":
        return (
          <button
            type="button"
            className="erp-link-button customer-code"
            aria-label={`${statement.code} ekstresini aç`}
            onClick={(event) => {
              event.stopPropagation();
              onOpen(statement);
            }}
          >
            {statement.code}
          </button>
        );
      case "account":
        return statement.accountName;
      case "currencyCode":
        return statement.currencyCode;
      case "period":
        return `${formatDate(statement.startDate)} – ${formatDate(statement.endDate)}`;
      case "openingBalance":
        return statementAmount(statement.openingBalance);
      case "closingBalance":
        return statementAmount(statement.closingBalance);
      case "matched":
        return (
          <span className={statement.matchedLineCount < statement.lineCount ? "bst-open-lines" : undefined}>
            {statement.matchedLineCount.toLocaleString("tr-TR")} / {statement.lineCount.toLocaleString("tr-TR")}
          </span>
        );
      case "status":
        return <BankStatementStatusTag status={statement.status} />;
      default:
        return null;
    }
  };

  return (
    <NativeListWorkspace title={financePageTitles["finance-statements"]} description={description}
      search={<NativeListSearch label="Banka ekstresi ara" placeholder="Ekstre, hesap veya döviz" value={search} onChange={onSearchChange} />}
      filters={{ count: countActiveFilters(Boolean(status)), id: filtersId, label: "Filtre", open: filtersOpen,
        leadingToggle: () => setFiltersOpen(value => !value),
        reset: { label: "Sıfırla", enabled: Boolean(search || status), run: () => {
          onSearchChange("");
          onStatusChange("");
          setCurrentId(null);
          setTicked([]);
          setResetVersion(version => version + 1);
        } },
        content: <WorkspaceFilterSelect id={filtersId + "-status"} label="Durum" value={status}
          placeholder="Tümü" choices={[{value: "Imported", label: "Bekliyor"}, {value: "Reconciled", label: "Mutabık"}]}
          onChange={value => onStatusChange(value as BankStatementStatusFilter)} />,
      }}>
      {active && <PageCommandsSlot commands={commands} />}
      <section className="tenant-page-data-grid bst-list" aria-label="Banka ekstreleri">
          <SalesDocumentGrid
            key={resetVersion}
            gridId="studio-finance-bank-statements-v2"
            hideExport
            fields={FIELDS}
            items={visibleStatements}
            loading={loading}
            loadingMessage="Ekstreler yükleniyor…"
            emptyMessage={
              statements.length === 0
                ? "Henüz banka ekstresi aktarılmadı. Yeni (F2) ile CSV dosyasından içe aktarın."
                : "Filtreye uygun banka ekstresi bulunamadı."
            }
            search=""
            searchEmptyMessage=""
            renderCell={renderCell}
            ariaLabel="Banka ekstreleri"
            columnWidths={WIDTHS}
            numberFields={NUMBER_FIELDS}
            codeFields={CODE_FIELDS}
            selection={{
              currentId,
              onCurrentChange: setCurrentId,
              onTickedChange: setTicked,
              // The ticks feed the selected-rows export (as on Kasalar / Bankalar).
              bulkActions: active ? [{ id: "export-selected", label: "Excel (seçilenler)", run: () => onExport("xlsx", ticked) }] : undefined,
              onOpen: (id) => {
                const statement = visibleStatements.find((row) => row.id === id);
                if (statement) onOpen(statement);
              },
            }}
            workspace={{
              settingsOwner: token ? sessionPreferenceOwner(token) : undefined,
              refresh: { id: "refresh", kind: "normal", label: "Yenile", run: onRefresh, disabled: busy },
              meta: [
                { label: "Mutabakat bekleyen", value: loading ? "—" : allPending.length.toLocaleString("tr-TR") },
                { label: "Eşleşmemiş satır", value: loading ? "—" : openLines.toLocaleString("tr-TR") },
              ],
            }}
          />
      </section>
    </NativeListWorkspace>
  );
}
