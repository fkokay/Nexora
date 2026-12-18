import { useState } from "react";
import { PagedTableFooter } from "../../custom-page/PagedTableFooter";
import "../../custom-page/data-table-grid.css";
import "../../page-templates/list-workspace.css";
import "./report-results-workspace.css";
import { BooleanCell } from "../../list-page/BooleanCell";
import { ArrowLeft } from "lucide-react";
import AdvancedDataGrid from "../../AdvancedDataGrid";
import { localizedCatalogLabel, localizedText as tx } from "../../locale";
import type { Column, Definition, Result, Source } from "../reportTypes";

type Props = {
  result: Result;
  standardGrid?: boolean;
  source?: Source;
  columns: Column[];
  resultGroupingFields: string[];
  isGrouped: boolean;
  drilldownBase: Definition | null;
  busy: boolean;
  locale: string;
  groupValue: (value: unknown, field: string) => string;
  onReturnToGroups: () => void;
  onDrillIntoGroup: (values: unknown[]) => void;
  onPageChange: (page: number) => void;
};

export function ReportResults({
  result,
  standardGrid = false,
  source,
  columns,
  resultGroupingFields,
  isGrouped,
  drilldownBase,
  busy,
  locale,
  groupValue,
  onReturnToGroups,
  onDrillIntoGroup,
  onPageChange,
}: Props) {
  const [settingsHost, setSettingsHost] = useState<HTMLDivElement | null>(null);
  const resultWidths = isGrouped
    ? [...resultGroupingFields.map(() => 156), 112, ...(result.aggregate === "count" ? [] : [124])]
    : result.columns.map(column => {
      if (column.dataType === "boolean") return 96;
      if (column.dataType === "date" || column.dataType === "number" || column.dataType === "decimal") return 124;
      if (/name|description|address/i.test(column.code)) return 184;
      if (/code|currency|status/i.test(column.code)) return 122;
      return 148;
    });
  const localizeValue = (value: unknown) => {
    if (typeof value !== "string" || locale.toLocaleLowerCase().startsWith("en"))
      return value;
    const labels: Record<string, string> = {
      Customer: "Müşteri",
      Supplier: "Tedarikçi",
      Both: "Müşteri & Tedarikçi",
      Dealer: "Bayi",
      Employee: "Personel",
    };
    return labels[value] ?? value;
  };
  return (
    <section
      className="report-result"
      aria-label={tx("Rapor önizlemesi", "Report preview")}
    >
      <div className="report-result-heading">
        <div>
          <h3>
            {drilldownBase
              ? tx("Grup ayrıntıları", "Group details")
              : tx("Sonuçlar", "Results")}
          </h3>
          <p>
            {isGrouped
              ? `${(result.totalGroups ?? 0).toLocaleString(locale)} ${tx("grup", "groups")} · ${result.totalCount.toLocaleString(locale)} ${tx("kayıt", "records")} · ${tx("sayfa", "page")} ${result.page}`
              : `${result.totalCount.toLocaleString(locale)} ${tx("kayıt", "records")} · ${tx("sayfa", "page")} ${result.page}`}
          </p>
        </div>
        <div className="report-result-actions">
          {drilldownBase && (
            <button
              className="secondary small-button"
              onClick={onReturnToGroups}
              disabled={busy}
            >
              <ArrowLeft size={14} /> {tx("Gruplara dön", "Back to groups")}
            </button>
          )}
        </div>
      </div>
      <div
        className={standardGrid ? "report-results-grid tenant-page-data-grid tenant-page-data-grid--single-frame tenant-page-embedded-grid" : "report-table-wrap"}
        role={standardGrid ? undefined : "region"}
        tabIndex={standardGrid ? undefined : 0}
        aria-label={!standardGrid ? tx(
          "Rapor sonuçları; yatay kaydırmak için ok tuşlarını kullanın",
          "Report results; use arrow keys to scroll horizontally",
        ) : undefined}
      >
        <AdvancedDataGrid externalPagination enableRowSelection={false} {...(standardGrid ? {
          "aria-label": tx("Rapor sonuçları", "Report results"), className: "customer-table tenant-page-grid-table",
          workspaceSettings: true, retainWorkspaceToolbar: true, settingsContainer: settingsHost, hideFooter: true, fillColumns: true,
          initialColumnWidths: resultWidths,
        } : {})}>
          <caption className="report-visually-hidden">
            {tx("Rapor sonuçları", "Report results")}
          </caption>
          <thead>
            <tr>
              {isGrouped ? [
                ...resultGroupingFields.map(field => (
                  <th scope="col" key={field}>{localizedCatalogLabel(columns.find(c => c.code === field)?.label ?? field)}</th>
                )),
                <th scope="col" key="group-count">{tx("Kayıt sayısı", "Record count")}</th>,
                ...(result.aggregate === "count" ? [] : [<th scope="col" key="group-aggregate">
                  {localizedCatalogLabel(source?.aggregates.find(option => option.code === result.aggregate)?.label ?? tx("Değer", "Value"))}
                </th>]),
              ] : (
                result.columns.map((c) => (
                  <th scope="col" key={c.code}>
                    {localizedCatalogLabel(c.label)}
                  </th>
                ))
              )}
            </tr>
          </thead>
          <tbody>
            {isGrouped
              ? (result.groups ?? []).map((group, index) => {
                  const values = group.groupValues ?? [group.groupValue];
                  return (
                    <tr key={index}>
                      {resultGroupingFields.map((field, fieldIndex) => {
                        const value = values[fieldIndex];
                        return (
                          <td key={field}>
                            {value === undefined ? (
                              "—"
                            ) : (
                              <button
                                type="button"
                                className="report-group-drill"
                                onClick={() => onDrillIntoGroup(values)}
                                title={tx(
                                  "Bu grubun kayıt ayrıntılarını aç",
                                  "Open this group’s record details",
                                )}
                              >
                                {groupValue(value, field)}
                              </button>
                            )}
                          </td>
                        );
                      })}
                      <td>{group.rowCount.toLocaleString(locale)}</td>
                      {result.aggregate !== "count" && (
                        <td>
                          {group.value?.toLocaleString(locale, {
                            maximumFractionDigits: 2,
                          }) ?? "—"}
                        </td>
                      )}
                    </tr>
                  );
                })
              : result.rows.map((row, index) => (
                  <tr key={index}>
                    {result.columns.map((c) => (
                      <td key={c.code}>
                        {typeof row[c.code] === "boolean"
                          ? <BooleanCell value={row[c.code] === true}>{row[c.code] ? tx("Aktif", "Active") : tx("Pasif", "Inactive")}</BooleanCell>
                          : row[c.code] === null
                            ? "—"
                            : c.dataType === "date" && row[c.code]
                              ? new Date(
                                  String(row[c.code]),
                                ).toLocaleDateString(locale)
                            : String(localizeValue(row[c.code]))}
                      </td>
                    ))}
                  </tr>
                ))}
            {(isGrouped ? !result.groups?.length : !result.rows.length) && (
              <tr>
                <td
                  colSpan={
                    isGrouped
                      ? resultGroupingFields.length +
                        1 +
                        (result.aggregate === "count" ? 0 : 1)
                      : Math.max(result.columns.length, 1)
                  }
                  className={standardGrid ? "table-empty" : "report-empty"}
                >
                  <span className={standardGrid ? "embedded-grid-empty-text" : undefined}>{tx(
                    "Filtreye uygun kayıt bulunamadı.",
                    "No records match the filters.",
                  )}</span>
                </td>
              </tr>
            )}
          </tbody>
        </AdvancedDataGrid>
        {standardGrid && <PagedTableFooter workspace page={result.page} pageSize={result.pageSize}
          total={isGrouped ? result.totalGroups ?? 0 : result.totalCount} meta={[]} onPage={onPageChange} loading={busy}
          locale={locale.startsWith("en") ? "en" : "tr"}
          settings={<div ref={setSettingsHost} className="list-workspace-settings" />} />}
      </div>
      {!standardGrid && <nav
        className="report-pagination"
        aria-label={tx("Sonuç sayfaları", "Result pages")}
      >
        <span>
          {isGrouped
            ? `${result.totalGroups ? (result.page - 1) * result.pageSize + 1 : 0}–${Math.min(result.page * result.pageSize, result.totalGroups ?? 0)} / ${result.totalGroups ?? 0} ${tx("grup", "groups")}`
            : result.totalCount
              ? `${(result.page - 1) * result.pageSize + 1}–${Math.min(result.page * result.pageSize, result.totalCount)} / ${result.totalCount}`
              : tx("0 kayıt", "0 records")}
        </span>
        <div>
          <button
            type="button"
            className="secondary small-button"
            disabled={busy || result.page <= 1}
            onClick={() => onPageChange(result.page - 1)}
          >
            {tx("Önceki", "Previous")}
          </button>
          <button
            type="button"
            className="secondary small-button"
            disabled={
              busy ||
              result.page * result.pageSize >=
                (isGrouped ? (result.totalGroups ?? 0) : result.totalCount)
            }
            onClick={() => onPageChange(result.page + 1)}
          >
            {tx("Sonraki", "Next")}
          </button>
        </div>
      </nav>}
    </section>
  );
}
