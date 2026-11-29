import { useState, type MutableRefObject } from "react";
import AdvancedDataGrid, { type GridExportActions } from "../../AdvancedDataGrid";
import ScreenViewGroupHeader from "../../ScreenViewGroupHeader";
import { screenViewGridDefaults } from "../../screenViewGridLayout";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";
import { StatusTag } from "../../list-page/StatusTag";
import type { DistributionPage, Need, ScreenField } from "./types";

/** Default [initial, minimum] widths per column key, used when the tenant layout sets none. */
const defaultColumnWidths: Record<string, [number, number]> = {
  stock: [160, 130],
  openDemand: [95, 80],
  onHand: [105, 85],
  activeReserved: [100, 85],
  available: [105, 85],
  uncovered: [105, 90],
  openOrderCount: [80, 70],
};

type Props = {
  page: DistributionPage | null;
  busy: boolean;
  visibleFields: ScreenField[];
  pageNumber: number;
  selectedStockId: string;
  selected: Need | null;
  onSelectStock: (stockId: string) => void;
  /** Page-level toolbar element that hosts the grid's column and pivot tools. */
  toolbarContainer?: HTMLElement | null;
  /** Receives the grid's export functions; its XLSX/CSV header buttons are then hidden. */
  exportActionsRef?: MutableRefObject<GridExportActions | null>;
  onPreviousPage: () => void;
  onNextPage: () => void;
};

function fieldValue(item: Need, key: string) {
  return key === "stock" ? (
    <>
      <b>{item.stockName}</b>
      <small className="cell-subtitle list-v2-name-code">{item.stockCode}</small>
    </>
  ) : key === "openDemand" ? (
    `${item.openDemand.toLocaleString("tr-TR")} ${item.unitCode}`
  ) : key === "onHand" ? (
    `${item.onHand.toLocaleString("tr-TR")} ${item.unitCode}`
  ) : key === "activeReserved" ? (
    `${item.activeReserved.toLocaleString("tr-TR")} ${item.unitCode}`
  ) : key === "available" ? (
    `${item.available.toLocaleString("tr-TR")} ${item.unitCode}`
  ) : key === "uncovered" ? (
    // A shortfall is marked (warning colour + weight via the class) instead of the former bold tag.
    item.uncovered > 0 ? (
      <span className="sales-distribution-short">
        {item.uncovered.toLocaleString("tr-TR")} {item.unitCode}
      </span>
    ) : (
      `${item.uncovered.toLocaleString("tr-TR")} ${item.unitCode}`
    )
  ) : (
    item.openOrderCount
  );
}

/** Quantity columns: right-aligned tabular numbers. */
const numericKeys = new Set(["openDemand", "onHand", "activeReserved", "available", "uncovered", "openOrderCount"]);
const numClass = (key: string) => (numericKeys.has(key) ? "nx-num" : undefined);

function StockNeedsTable({
  page,
  busy,
  visibleFields,
  selectedStockId,
  onSelectStock,
  toolbarContainer,
  exportActionsRef,
}: Pick<
  Props,
  | "page"
  | "busy"
  | "visibleFields"
  | "selectedStockId"
  | "onSelectStock"
  | "toolbarContainer"
  | "exportActionsRef"
>) {
  return (
    <div className="sales-distribution-table-wrap">
      <AdvancedDataGrid
        gridId="sales-distribution-plan-v2"
        hideSearch
        externalPagination
        toolbarContainer={toolbarContainer}
        hideExport={Boolean(exportActionsRef)}
        exportActionsRef={exportActionsRef}
        enableRowSelection={false}
        className="compact"
        {...screenViewGridDefaults(
          visibleFields,
          (field) => defaultColumnWidths[field.key]?.[0],
        )}
        minimumColumnWidths={visibleFields.map(
          (field) => defaultColumnWidths[field.key]?.[1] ?? 70,
        )}
      >
        <thead>
          <ScreenViewGroupHeader fields={visibleFields} />
          <tr>
            {visibleFields.map((field) => (
              <th key={field.key} className={numClass(field.key)}>
                {field.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {page?.items.map((item) => (
            <tr
              key={item.stockItemId}
              tabIndex={0}
              aria-selected={selectedStockId === item.stockItemId}
              onClick={() => onSelectStock(item.stockItemId)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelectStock(item.stockItemId);
                }
              }}
            >
              {visibleFields.map((field) => (
                <td key={field.key} className={numClass(field.key)}>
                  {fieldValue(item, field.key)}
                </td>
              ))}
            </tr>
          ))}
          {page?.items.length === 0 && (
            <tr>
              <td
                colSpan={Math.max(1, visibleFields.length)}
                className="sales-distribution-empty"
              >
                Açık satış siparişlerinde eşleşen ihtiyaç bulunamadı.
              </td>
            </tr>
          )}
          {!page && !busy && (
            <tr>
              <td
                colSpan={Math.max(1, visibleFields.length)}
                className="sales-distribution-empty"
              >
                İhtiyaçları görmek için depo seçin.
              </td>
            </tr>
          )}
        </tbody>
      </AdvancedDataGrid>
    </div>
  );
}

function SelectedStockDetail({ selected }: { selected: Need | null }) {
  const [open, setOpen] = useState(true);
  if (!open) return <aside className="sales-distribution-detail is-empty" aria-label={"Stok ihtiya\u00e7 \u00f6zeti"}><button type="button" onClick={() => setOpen(true)}>{"Detay panelini a\u00e7"}</button></aside>;
  if (!selected) return <aside className="sales-distribution-detail is-empty" aria-label={"Stok ihtiya\u00e7 \u00f6zeti"}><b>{"Stok sat\u0131r\u0131 se\u00e7in"}</b><span>{"Kar\u015f\u0131lanabilir miktar ve a\u00e7\u0131k ihtiya\u00e7 \u00f6zeti burada g\u00f6sterilir."}</span></aside>;
  const quantity = (value: number) => `${value.toLocaleString("tr-TR")} ${selected.unitCode}`;
  return <RecordDetailPanel
    className="sales-distribution-detail"
    ariaLabel={"Stok ihtiya\u00e7 \u00f6zeti"}
    code={selected.stockCode}
    kind={`Stok kart\u0131 \u00b7 ${selected.unitCode}`}
    title={selected.stockName}
    tags={<StatusTag tone={selected.uncovered > 0 ? "warn" : "ok"}>{selected.uncovered > 0 ? `Eksik ${quantity(selected.uncovered)}` : "Yeterli"}</StatusTag>}
    metrics={[
      { label: "Kar\u015f\u0131lanmam\u0131\u015f", value: quantity(selected.uncovered), tone: selected.uncovered > 0 ? "warn" : "default" },
      { label: "Kullan\u0131labilir", value: quantity(selected.available) },
    ]}
    facts={[
      { label: "A\u00e7\u0131k talep", value: quantity(selected.openDemand) },
      { label: "Depo mevcudu", value: quantity(selected.onHand) },
      { label: "Rezervasyon", value: quantity(selected.activeReserved) },
      { label: "Sipari\u015f", value: selected.openOrderCount },
    ]}
    note={"Bu g\u00f6r\u00fcn\u00fcm ihtiya\u00e7 analizidir; rezervasyon veya sipari\u015f de\u011fi\u015ftirmez."}
    onClose={() => setOpen(false)}
  />;
}

function DistributionPagination({
  page,
  busy,
  pageNumber,
  onPreviousPage,
  onNextPage,
}: Pick<
  Props,
  "page" | "busy" | "pageNumber" | "onPreviousPage" | "onNextPage"
>) {
  return (
    <footer className="sales-distribution-pagination">
      <span>
        Sayfa {pageNumber} /{" "}
        {Math.max(
          1,
          Math.ceil((page?.totalCount ?? 0) / (page?.pageSize ?? 25)),
        )}
        {busy ? " · Yükleniyor…" : page?.method ? ` · ${page.method}` : ""}
      </span>
      <div>
        <button
          className="secondary"
          disabled={busy || pageNumber <= 1}
          onClick={onPreviousPage}
        >
          Önceki
        </button>
        <button
          className="secondary"
          disabled={
            busy || !page || pageNumber * page.pageSize >= page.totalCount
          }
          onClick={onNextPage}
        >
          Sonraki
        </button>
      </div>
    </footer>
  );
}

export default function DistributionPlanPanel({
  page,
  busy,
  visibleFields,
  pageNumber,
  selectedStockId,
  selected,
  onSelectStock,
  toolbarContainer,
  exportActionsRef,
  onPreviousPage,
  onNextPage,
}: Props) {
  return (
    <section
      className="sales-distribution-panel list-v2-list"
      aria-label="Stok ihtiyaçları"
      aria-busy={busy}
    >
      <div className="sales-distribution-workspace">
        <StockNeedsTable
          page={page}
          busy={busy}
          visibleFields={visibleFields}
          selectedStockId={selectedStockId}
          onSelectStock={onSelectStock}
          toolbarContainer={toolbarContainer}
          exportActionsRef={exportActionsRef}
        />
        <SelectedStockDetail selected={selected} />
      </div>
      <DistributionPagination
        page={page}
        busy={busy}
        pageNumber={pageNumber}
        onPreviousPage={onPreviousPage}
        onNextPage={onNextPage}
      />
    </section>
  );
}
