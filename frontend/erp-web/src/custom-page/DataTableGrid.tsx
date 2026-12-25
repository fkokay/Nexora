import { useRecordPanelHeight } from "./useRecordPanelHeight";
import { useInlineDefinitionGrid, type InlineDefinitionGrid } from "./useInlineDefinitionGrid";
import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AlertCircle, CalendarClock, CalendarX, RotateCw } from "lucide-react";
import AdvancedDataGrid, { type GridExportActions, type GridToolbarToggle } from "../AdvancedDataGrid";
import { BooleanCell } from "../list-page/BooleanCell";
import type { BulkAction } from "../list-page/BulkActionBar";
import { columnTotal, formatCell, isRightAligned, parseColumnFormats, toneFor, type ColumnFormat, type Tone } from "./cellFormat";
import { displayText } from "./pageBindings";
import { PagedTableFooter } from "./PagedTableFooter";
import { fitRowActions, useRowActionSpace } from "./rowActionFit";
import type { QueryState } from "./usePageQueries";
import type { ActionStatus } from "./PageDialog";
import type { RowAction, TablePaging } from "../TenantCustomPage";
import { ListGridExcelContext, ListModeContext, ListWorkspaceRefreshContext, ShellSearchContext, cardFields, visibleColumns } from "../page-templates/listResponsive";
import type { ShellAction } from "../page-templates/PageShell";
import { RowActionsMenu } from "../page-templates/RowActionsMenu";
import "./data-table-grid.css";

/**
 * Sayfa tasarımcısının `dataTable` bileşeni: yerleşik ERP listeleriyle (Stok Kartları) aynı gelişmiş ızgara.
 * Sütun filtreleri, sütun seçici, sıralama, pivot, satır onay kutuları ve kullanıcının görünüm ayarları
 * (`nexora.grid.<gridId>`) gelir. Ham `QueryTable` ile aynı özellikleri alır; sayfa seçimi (`<tablo>.seciliSatir`)
 * ızgaranın güncel satırıdır, onay kutuları ise yalnız ızgara içi çoklu seçimdir.
 */
/** Tasarımcıdaki tablo araçları: kaydedilmemişse açıktır (false = gizli). */
export type GridTools = { search: boolean; filters: boolean; columns: boolean; export: boolean; pivot: boolean;
  /** `export` açıkken ızgaranın CSV düğmesi (XLSX kalır). */
  csv: boolean;
  /** Seçim varken yüzen çubuktaki "Excel (seçilenler)" (eski listeler gibi; `export` kapalıyken de çalışır). */
  selectedExport: boolean };
export const ALL_GRID_TOOLS: GridTools = { search: true, filters: true, columns: true, export: true, pivot: true, csv: true, selectedExport: true };
/** Araçsız ızgara: serbest gövdenin salt okunur Listesi (5c Karar 7: arama, süzgeç, kolon seçici, pivot ve dışa aktarım yok). */
export const NO_GRID_TOOLS: GridTools = { search: false, filters: false, columns: false, export: false, pivot: false, csv: false, selectedExport: false };
/**
 * dataTable props → araçlar: `showGridSearch`, `showColumnFilters`, `showColumnChooser`, `showExport`, `showPivot`,
 * `showCsv`, `showSelectedExport`.
 */
export function gridToolsOf(props: Record<string, unknown> | undefined): GridTools {
  const on = (key: string) => props?.[key] !== false;
  return { search: on("showGridSearch"), filters: on("showColumnFilters"), columns: on("showColumnChooser"), export: on("showExport"), pivot: on("showPivot"),
    csv: on("showCsv"), selectedExport: on("showSelectedExport") };
}
/** Eski listelerin toplu işlemi: seçili satırları ızgaranın Excel aktarımıyla indirir (görünen sütunlar ve biçimler). */
export const SELECTED_EXPORT_LABEL = "Excel (seçilenler)";
/** `dataTable.bulkDeleteQuery`: işaretli satırları silen toplu işlem. */
export const SELECTED_DELETE_LABEL = "Seçilenleri sil";
/**
 * Toplu silme: `run` işaretli satırlarla çağrılır (onay, satır başına silme ve özet sayfadadır); silme çalıştıysa true döner
 * ve ızgaranın işaretleri kalkar (liste yeniden yüklenince aynı anahtarlar başka satırları gösterir). Vazgeçilirse işaretler kalır.
 */
export type BulkDelete = { disabledReason: string | null; run: (rows: Record<string, unknown>[]) => Promise<boolean> };
export type BulkGridSelection = { rows: Record<string, unknown>[]; clear: () => void };
export type DataTableGridProps = {
  tools?: GridTools;
  /** Görünüm ayarlarının anahtarı: `custom-page.<sayfaKodu>.<bileşenId>`. */
  gridId: string;
  /** Omit for legacy settings; null means this session has no identifiable preference owner. */
  gridSettingsOwner?: string | null;
  state: QueryState; columns: string[]; title: string; description: string; style: CSSProperties;
  inlineDefinition?: InlineDefinitionGrid;
  countInHeading?: boolean; initialWidthsByCode?: Record<string, number>; wrapToolbarTools?: boolean;
  valueLabels?: Record<string, Record<string, string>>;
  columnLabels?: Record<string, string>; columnUnits?: Record<string, string>; columnSubtexts?: Record<string, string>; positiveToneColumns?: string[];
  cellLinks?: string[]; onCellLink?: (row: Record<string, unknown>) => void;
  /** A visible, enabled row action attached to a specific cell instead of the entire row. */
  cellAction?: (columnCode: string, row: Record<string, unknown>) => Pick<RowAction, "label" | "run"> | undefined;
  /** Optional decoration only; values used for sorting and export remain unchanged. */
  cellLeading?: (columnCode: string, row: Record<string, unknown>) => ReactNode;
  /** Non-textual status cue; keep the underlying cell value intact for sorting and export. */
  expiryCue?: (row: Record<string, unknown>) => "expired" | "near" | undefined;
  /** `columns` içinde olup varsayılan olarak gizli sütunlar; kullanıcı Sütunlar seçicisinden açar, kayıtlı seçimi üstündür. */
  optionalColumns?: string[];
  optionalColumnsRollout?: string[];
  registerVisibleColumns?: (read: () => string[] | undefined) => (() => void);
  selected?: Record<string, unknown> | null; onSelect?: (row: Record<string, unknown> | null, options?: { user?: boolean }) => void;
  /** Optional checked-row binding for operations that accept a list. */
  onSelectedRowsChange?: (rows: Record<string, unknown>[]) => void;
  /** Satırı aç (çift tıklama veya Enter); verilmezse Enter yalnız seçimi değiştirir. */
  onOpenRow?: (row: Record<string, unknown>) => void;
  /** Keep row opening by double-click/Enter and render the code as plain text. */
  hideOpenCodeLink?: boolean;
  formats?: Record<string, ColumnFormat>; toneMap?: { key: string; tone: Tone }[]; totals?: string[]; density?: "dense" | "comfort";
  rowsSummary?: ReactNode;
  paging?: TablePaging;
  /** Hide only the grid's built-in footer; a server-paged table keeps its own controls. */
  hideFooter?: boolean;
  hideExportCommand?: boolean;
  dockWorkspaceExcel?: { allowed: boolean; pending: boolean };
  viewportEmptyMessage?: boolean;
  rowActions?: RowAction[];
  /** Opt-in to one compact menu instead of inline row buttons, including wide layouts. */
  rowActionsMenuOnly?: boolean;
  listWorkspace?: boolean;
  embedded?: { refresh: () => void; keepExport?: boolean; leading?: ReactNode | ((actions: { current: GridExportActions | null }) => ReactNode); hideHeading?: boolean; fillViewport?: boolean };
  recordGridFrame?: boolean;
  /** Shared grid presentation for bound result/detail tables without an extra tool strip. */
  workspaceTable?: "result" | "detail";
  /** Read-only report: native toolbar and footer around the same applied result. */
  reportWorkspace?: { refresh: ShellAction; toolbar: ReactNode; notes?: ReactNode };
  singleOuterFrame?: boolean;
  /** A dedicated row-menu column is not a user-configurable data column; its header scrolls vertically. */
  dedicatedRowMenuColumn?: boolean;
  /** Opt in to a visible heading on the fixed row-menu column. */
  showRowActionsHeading?: boolean;
  /** `bulkDeleteQuery` bağlıysa İşlemler çubuğunda "Seçilenleri sil". */
  bulkDelete?: BulkDelete;
  onBulkSelectionChange?: (selection: BulkGridSelection | null) => void;
  emptyText?: string;
  /** Elle çalışan sorgu henüz çalışmadığında gösterilen ileti. */
  idleText?: string;
  limit?: number;
  status?: ActionStatus | null;
  /** `detailToggleInput`: ızgara araç çubuğunda, Sütunlar'ın yanında basılı/bırakılmış düğme (ör. "Detay paneli"). */
  toolbarToggles?: GridToolbarToggle[];
  /** Liste kalıbında sunucu sayfalaması olmadan sayfa boyutu (10/25/50/100): istemci sayfalaması. Kalıp dışında yok sayılır. */
  clientPageSize?: number;
};

const MANUAL_QUERY_IDLE = "Bu sorgu elle çalıştırılır.";
const neverRan = (state: QueryState) => !state.ran && !state.loading && !state.error;

/** Satırın kimliği (yenilemede aynı kaydı bulmak için); TenantCustomPage `rowIdentity` ile aynı kural. */
function rowIdentity(row: Record<string, unknown>): string | null {
  const scalar = (value: unknown) => (typeof value === "string" || typeof value === "number") && value !== "";
  if (scalar(row.id)) return `id=${String(row.id)}`;
  const parts: string[] = [];
  for (const [key, value] of Object.entries(row)) {
    if (value !== null && typeof value === "object" && !Array.isArray(value) && scalar((value as Record<string, unknown>).id)) parts.push(`${key}.id=${String((value as Record<string, unknown>).id)}`);
    else if (key.endsWith(".id") && scalar(value) && !(key.slice(0, -3) in row)) parts.push(`${key}=${String(value)}`);
  }
  return parts.length > 0 ? parts.sort().join("|") : null;
}

const ledgerAmountColumns = new Set(["ledgerBalanceText", "ledgerDebitText", "ledgerCreditText"]);

const labeledCell = (labels: Record<string, Record<string, string>>, code: string, value: unknown, format?: ColumnFormat, dataType?: string) => {
  const own = labels[code];
  const key = value == null ? "" : typeof value === "object" ? null : String(value);
  return own && key !== null && Object.prototype.hasOwnProperty.call(own, key) ? own[key] : formatCell(value, format, dataType);
};

/** Satır anahtarı: çizilen listedeki sıra (ızgara seçimi ve güncel satır bununla izlenir). */
const rowKey = (index: number) => `r${index}`;
const keyIndex = (key: string | null) => key && /^r\d+$/.test(key) ? Number(key.slice(1)) : -1;

export function DataTableGrid({ optionalColumns = [], optionalColumnsRollout = [], registerVisibleColumns, positiveToneColumns = [], gridId, gridSettingsOwner, state, inlineDefinition, columns, title, countInHeading, initialWidthsByCode, wrapToolbarTools, description, style, selected, onSelect, onSelectedRowsChange, onOpenRow, formats = parseColumnFormats(undefined), toneMap = [], totals = [], rowsSummary, density = "dense", paging, hideFooter, hideExportCommand, dockWorkspaceExcel, viewportEmptyMessage, rowActions = [], rowActionsMenuOnly = false, listWorkspace = false, embedded, recordGridFrame = false, workspaceTable, reportWorkspace, singleOuterFrame = false, dedicatedRowMenuColumn = false, showRowActionsHeading = false, bulkDelete, onBulkSelectionChange, hideOpenCodeLink = false, emptyText = "", idleText = "", limit, status = null, valueLabels = {}, columnLabels = {}, columnUnits = {}, columnSubtexts = {}, cellLinks = [], onCellLink, cellAction, cellLeading, expiryCue, tools = ALL_GRID_TOOLS, toolbarToggles, clientPageSize }: DataTableGridProps) {
  // Liste kalıbının kutu genişliği kipi; kalıp dışında null: ızgara eskisi gibi çizilir.
  const panelRef = useRecordPanelHeight(embedded?.fillViewport);
  const preferredMode = useContext(ListModeContext);
  const inline = useInlineDefinitionGrid(inlineDefinition);
  const inlineBlocked = state.loading || !!state.error || neverRan(state);
  const insertCommand = inlineDefinition?.canInsert ? inlineDefinition.insertCommand : undefined;
  useLayoutEffect(() => {
    if (!insertCommand) return;
    insertCommand.current = () => { if (!inlineBlocked) inline.start(null, ""); };
    return () => { insertCommand.current = null; };
  }, [insertCommand, inline.start, inlineBlocked]);
  const mode = inline.draft ? "full" : preferredMode;
  // Kabukta arama kutusu varsa ızgara araç çubuğundaki arama gizlenir; diğer araçlar kalır.
  const shellSearch = useContext(ShellSearchContext);
  const workspaceRefresh = useContext(ListWorkspaceRefreshContext);
  const workspaceExcelHost = useContext(ListGridExcelContext);
  const [settingsHost, setSettingsHost] = useState<HTMLDivElement | null>(null);
  const [clientPage, setClientPage] = useState(1);
  const [countSlot, setCountSlot] = useState<HTMLSpanElement | null>(null);
  // Seçilen sütunlar tasarımcının seçim sırasıyla; başlık `columnLabels` ile değişebilir.
  const chosen = columns.length > 0 ? columns.flatMap((code) => state.columns.filter((column) => column.code === code)
    .map((column) => columnLabels[code] ? { ...column, label: columnLabels[code] } : column)) : [];
  const allVisible = (chosen.length > 0 ? chosen : state.columns).slice(0, 20);
  const shownCodes = mode ? visibleColumns(allVisible.map((column) => column.code), mode) : null;
  const visible = shownCodes ? allVisible.filter((column) => shownCodes.includes(column.code)) : allVisible;
  const drawn = limit !== undefined ? state.rows.slice(0, limit) : state.rows;
  const pageSize = mode && !paging && clientPageSize ? clientPageSize : null;
  // Tablo kipinde sayfalamayı ızgara kendisi yapar (süzgeç, arama ve sıralama tüm satırlar üzerinde; satır anahtarları mutlak); yalnız kart kipi kendi sayfasını keser.
  const cardPages = pageSize ? Math.max(1, Math.ceil(drawn.length / pageSize)) : 1;
  const shownPage = Math.min(clientPage, cardPages);
  const cardRows = pageSize ? drawn.slice((shownPage - 1) * pageSize, shownPage * pageSize) : drawn;
  const inlineRowAction: RowAction | undefined = inlineDefinition?.canUpdate ? {
    id: "inline-edit", label: "Düzenle",
    visible: (row) => typeof row.id === "string" && row.id.length > 0,
    disabled: () => inlineBlocked ? "Liste güncelleniyor." : !inline.canStart ? "Açık satır düzenlemesini tamamlayın." : null,
    run: (row, opener) => { if (!inlineBlocked && drawn.includes(row)) inline.start(row, rowKey(drawn.indexOf(row)), opener); },
  } : undefined;
  const effectiveRowActions = inlineRowAction ? [inlineRowAction, ...rowActions] : rowActions;
  const actionsShown = !!inline.draft || effectiveRowActions.some((action) => drawn.some(action.visible));
  const openRow = inlineRowAction ? (row: Record<string, unknown>) => {
    if (inlineRowAction.visible(row) && !inlineRowAction.disabled(row)) inlineRowAction.run(row, null);
  } : onOpenRow;
  // Yeni sonuç gelince aynı kimlikli satır varsa seçim ona geçer, yoksa kalkar (açık kayıt penceresi aynı kaydı izler).
  useEffect(() => {
    if (!selected || state.rows.includes(selected)) return;
    const identity = rowIdentity(selected);
    const same = identity === null ? undefined : state.rows.find((row) => rowIdentity(row) === identity);
    onSelect?.(same ?? null);
  }, [state.rows]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tıklama satırı kendisi seçer/bırakır; ızgaranın aynı tıklamadaki güncel satır isteği yok sayılır (çift seçim olmaz).
  const clickRef = useRef(false);
  const exportRef = useRef<GridExportActions | null>(null);
  // İşaretler satırın sırasıyla (`r<sıra>`) tutulur: satır kümesi değişince (yenileme, kabuk araması, satır işleminden sonra
  // yeniden yükleme) aynı sıra başka bir kaydı gösterebilir. Bayat işaret toplu silmeye ulaşmasın diye işaretler kalkar;
  // layout etkisi, eski işaret bir kare bile boyanmasın.
  const rowsRef = useRef(state.rows);
  useLayoutEffect(() => {
    if (rowsRef.current === state.rows) return;
    rowsRef.current = state.rows;
    exportRef.current?.clearSelection?.();
  }, [state.rows]);
  const reportBulkSelection = useRef(onBulkSelectionChange);
  reportBulkSelection.current = onBulkSelectionChange;
  useLayoutEffect(() => () => reportBulkSelection.current?.(null), [mode]);
  const bulkList: BulkAction[] = [];
  if (tools.selectedExport && !dockWorkspaceExcel) bulkList.push({ id: "export-selected", label: SELECTED_EXPORT_LABEL, run: () => void exportRef.current?.exportExcel() });
  if (bulkDelete) {
    bulkList.push({
      id: "delete-selected", label: SELECTED_DELETE_LABEL, disabledReason: bulkDelete.disabledReason ?? undefined,
      run: (keys) => {
        // Anahtarlar onaydan önce satırlara çevrilir: onay sırasında liste yenilense de seçilen kayıtlar silinir.
        const rows = keys.map((key) => drawn[keyIndex(key)]).filter((row): row is Record<string, unknown> => !!row);
        if (rows.length === 0) return;
        void bulkDelete.run(rows).then((ran) => { if (ran) exportRef.current?.clearSelection?.(); });
      },
    });
  }
  const bulkActions: BulkAction[] | undefined = bulkList.length > 0 ? bulkList : undefined;
  const toggle = (row: Record<string, unknown>) => onSelect?.(selected === row ? null : row, { user: true });
  const selectedIndex = selected ? drawn.indexOf(selected) : -1;
  const currentRowKey = onSelect ? (selectedIndex >= 0 ? rowKey(selectedIndex) : null) : undefined;
  const onCurrentRowChange = onSelect ? (key: string | null) => {
    if (clickRef.current) return;
    const row = drawn[keyIndex(key)];
    if (row && row !== selected) onSelect(row, { user: true });
  } : undefined;

  // Compact content-aware defaults for system-page grids. Text columns keep room to grow;
  // identifiers, dates, numbers, and status chips start at their natural reading width.
  // İsteğe bağlı sütunlar varsayılan gizlidir (en az bir sütun görünür kalır); kullanıcının kayıtlı seçimi bunun yerine geçer.
  const optionalIndexes = visible.flatMap((column, index) => optionalColumns.includes(column.code) ? [index] : []);
  const initialHidden = optionalIndexes.length > 0 && optionalIndexes.length < visible.length ? optionalIndexes : undefined;
  const newLedgerOptionalIndexes = optionalIndexes.filter((index) => ledgerAmountColumns.has(visible[index].code));
  const ledgerDefaults = newLedgerOptionalIndexes.length > 0
    ? { key: "customer-ledger-totals-v10", indexes: newLedgerOptionalIndexes } : undefined;
  const rolloutIndexes = optionalIndexes.filter((index) => optionalColumnsRollout.includes(visible[index].code));
  const legacyUtilityIndex = visible.length - rolloutIndexes.length;
  const migratedHiddenDefaults = rolloutIndexes.length > 0 ? {
    // A stable migration marker for this set, even when the user reorders visible columns.
    key: "optional-columns:" + JSON.stringify([...optionalColumnsRollout].sort()),
    indexes: rolloutIndexes,
    prior: ledgerDefaults,
    // Remap only when all introduced columns were appended to the complete, unprojected grid.
    legacyUtilityIndex: dedicatedRowMenuColumn && visible.length === allVisible.length
      && rolloutIndexes.length === optionalColumnsRollout.length
      && rolloutIndexes.every((index, offset) => index === legacyUtilityIndex + offset) ? legacyUtilityIndex : undefined,
  } : ledgerDefaults;
  const gridColumnCodes = visible.map((column) => column.code);
  const exportVisible = useRef(gridColumnCodes);
  exportVisible.current = gridColumnCodes;
  useLayoutEffect(() => registerVisibleColumns?.(() => exportRef.current?.visibleColumnIndexes?.()
    .flatMap((index) => exportVisible.current[index] ? [exportVisible.current[index]] : [])), [registerVisibleColumns]);
  const columnWidths = visible.map((column) => {
    if (initialWidthsByCode?.[column.code] !== undefined) return initialWidthsByCode[column.code];
    const format = formats[column.code];
    if (ledgerAmountColumns.has(column.code)) return 132;
    if (format === "status") return 128;
    if (format === "code" || format === "date" || format === "datetime" || /date|time/i.test(column.dataType ?? "")) return 116;
    if (isRightAligned(format, column.dataType)) return 104;
    return 176;
  });
  const cellClass = (column: { code: string; dataType?: string }) => {
    const format = formats[column.code];
    const right = ledgerAmountColumns.has(column.code) || isRightAligned(format, column.dataType);
    return [right ? "nx-num" : "", format === "code" ? "code" : ""].filter(Boolean).join(" ") || undefined;
  };
  const renderCell = (column: { code: string; dataType?: string }, row: Record<string, unknown>): ReactNode => {
    const value = labeledCell(valueLabels, column.code, row[column.code], formats[column.code], column.dataType);
    const unit = columnUnits[column.code] ? displayText(row[columnUnits[column.code]]) : "";
    const text = unit && value !== "—" ? `${value} ${unit}` : value;
    if (ledgerAmountColumns.has(column.code) && typeof row[column.code] === "string" && text !== "-") {
      return <span title={text} style={{ display: "block", fontVariantNumeric: "tabular-nums" }}>
        {text.split(" · ").map((amount, index) => <span key={index} style={{ display: "block" }}>{amount}{" "}</span>)}
      </span>;
    }
    if (positiveToneColumns.includes(column.code) && typeof row[column.code] === "number" && (row[column.code] as number) > 0)
      return <span className="tenant-page-tag tone-danger">{text}</span>;
    const action = cellAction?.(column.code, row);
    if (action) return <button type="button" className="tenant-page-cell-link tenant-page-cell-row-action"
      aria-label={`${action.label.replace(/\s*[>\u203a\u00bb]\s*$/, "")}: ${text}`}
      onKeyDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onClick={(event) => { event.stopPropagation(); if (event.detail < 2) action.run(row, event.currentTarget); }}>{text}</button>;
    if (cellLinks.includes(column.code) && typeof row.documentId === "string" && row.documentId && onCellLink)
      return <button type="button" className="tenant-page-cell-link" onClick={(event) => { event.stopPropagation(); onCellLink(row); }}>{text}</button>;
    const cue = column.code === "expiryDate" && text !== "—" ? expiryCue?.(row) : undefined;
    if (cue) {
      const expired = cue === "expired";
      const Icon = expired ? CalendarX : CalendarClock;
      const label = expired ? "Süresi geçti" : "Süresi yaklaşıyor";
      return <span className={`tenant-page-expiry-cue ${expired ? "tone-danger" : "tone-warning"}`} title={label}>
        <span>{text}</span><Icon size={15} role="img" aria-label={label} />
      </span>;
    }
    const raw = row[column.code];
    // Do not interpret string states such as "Aktif" as boolean values.
    if (typeof raw === "boolean" && text !== "—") return <BooleanCell value={raw}>{text}</BooleanCell>;
    if (formats[column.code] !== "status" || text === "—") {
      const leading = cellLeading?.(column.code, row);
      return leading ? <span className="tenant-page-cell-leading">{leading}<span title={text}>{text}</span></span> : text;
    }
    const tone = toneFor(text, toneMap);
    return <span className={`tenant-page-tag${tone ? ` tone-${tone}` : ""}`}>{text}</span>;
  };
  // `columnSubtexts`: tabloda hücrenin altında aynı satırın ikinci sütunu (ör. stok adı altında kod); aradaki boşluk dışa aktarımda ayırır.
  const withSubtext = (column: { code: string; dataType?: string }, row: Record<string, unknown>): ReactNode => {
    const sub = columnSubtexts[column.code] ? displayText(row[columnSubtexts[column.code]]) : "";
    if (!sub || sub === "—") return renderCell(column, row);
    return <span className="tenant-page-cell-two"><b>{renderCell(column, row)}</b>{" "}<small className="code">{sub}</small></span>;
  };
  // Geniş listede işlem sütunu düğmelerine göre boyutlanır; sığmayanlar satırın "⋯" menüsüne taşınır.
  const compactActions = rowActionsMenuOnly || (!!mode && mode !== "full");
  const [wrapRef, actionSpace] = useRowActionSpace(actionsShown && !compactActions);
  const rowVisibleActions = actionsShown ? drawn.map((row) => effectiveRowActions.filter((action) => action.visible(row))) : [];
  const actionFit = actionsShown && !compactActions ? fitRowActions(rowVisibleActions.map((actions) => actions.map((action) => action.label)), actionSpace) : null;
  const actionWidth = actionFit?.width ?? (actionsShown && rowActionsMenuOnly ? (listWorkspace ? 78 : 96) : null);
  // A small menu minimum still honors wider saved widths; only the default becomes compact.
  const actionMinimumWidth = actionFit?.width ?? (actionWidth !== null ? 76 : null);
  const actionWidths: number[] | undefined = actionMinimumWidth === null ? undefined : Object.assign([], { [visible.length]: actionMinimumWidth });
  // Satır işlemi tıklaması satır seçimini değiştirmez; satırı işlem kendisi seçer.
  const actionCell = (row: Record<string, unknown>, index: number) => {
    const actions = rowVisibleActions[index];
    if (!actionFit) return <td className="tenant-page-row-actions" onDoubleClick={(event) => event.stopPropagation()}><RowActionsMenu actions={actions} row={row} /></td>;
    return <td className="tenant-page-row-actions" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
      {actions.slice(0, actionFit.inline[index]).map((action) => {
        const reason = action.disabled(row);
        return <button key={action.id} type="button" className="tenant-page-row-action" disabled={reason !== null} title={reason ?? undefined}
          onClick={(event) => { event.stopPropagation(); action.run(row, event.currentTarget); }}>{action.label}</button>;
      })}
      <RowActionsMenu actions={actions.slice(actionFit.inline[index])} row={row} />
    </td>;
  };
  const colCount = Math.max(1, visible.length + (actionsShown ? 1 : 0));
  const totalColumns = visible.filter((column) => totals.includes(column.code));
  const totalLabel = paging ? `Sayfa toplamı · ${drawn.length} kayıt`
    : state.truncated ? `Toplam · ilk ${drawn.length} satır` : `Toplam · ${drawn.length} kayıt`;
  const gridTotals = totalColumns.length > 0 && drawn.length > 0 && <dl className="tenant-page-grid-totals" aria-label="Toplamlar">
    <dt className="tenant-page-total-label">{totalLabel}</dt>
    {totalColumns.map((column) => {
      const total = columnTotal(drawn, column.code);
      return <div key={column.code}><dt>{column.label || column.code}</dt>
        <dd className="num">{total !== null ? formatCell(total, formats[column.code] === "money" ? "money" : "number") : "—"}</dd></div>;
    })}
  </dl>;
  // Sonuç varken yenileme ızgarayı kaldırmaz: kullanıcının filtre ve sıralaması korunur.
  const numericCodes = new Set(allVisible.filter((column) => isRightAligned(formats[column.code], column.dataType)).map((column) => column.code));
  const fields = cardFields(visible.map((column) => column.code), numericCodes);
  const byCode = (code: string | null) => visible.find((column) => column.code === code);
  const openCodeColumn = hideOpenCodeLink ? -1 : visible.findIndex((column) => formats[column.code] === "code");
  const extraExpiryColumn = expiryCue && ![fields.title, fields.amount, ...fields.sub].includes("expiryDate")
    ? byCode("expiryDate") : undefined;
  // Kart kipi (dar kutu): satır bir kart; başlık, iki alt satır ve sağda tutar.
  // Karta tek dokunuş (ya da Enter) kaydı açar (açma eylemi varsa); yoksa seçer. Dokunmatik ve klavyede çift tıklama yoktur.
  const activate = (row: Record<string, unknown>) => {
    if (openRow) { if (selected !== row) onSelect?.(row, { user: true }); openRow(row); } else toggle(row);
  };
  const workspaceBusy = listWorkspace && state.loading && !state.error;
  const workspaceStarting = workspaceBusy && !state.ran;
  const cards = <ul className={`list-cards${listWorkspace && cardRows.length === 0 && !workspaceBusy ? " is-empty-workspace" : ""}`} role={listWorkspace && cardRows.length === 0 && !workspaceBusy ? "list" : "listbox"} aria-label={title || "Kayıtlar"} inert={workspaceBusy || undefined}>
    {cardRows.length === 0 && !workspaceBusy && <li className={listWorkspace ? "nx-workspace-empty-card" : "table-empty tenant-report-state"}>{emptyText || (listWorkspace ? "Veri yok" : "Gösterilecek kayıt bulunamadı.")}</li>}
    {cardRows.map((row, index) => {
      const titleColumn = byCode(fields.title);
      const amountColumn = byCode(fields.amount);
      const interactive = !!onSelect || !!openRow;
      return <li key={rowKey(index)} role="option" aria-selected={onSelect ? selected === row : undefined} className={`list-card${selected === row ? " is-selected" : ""}`} tabIndex={interactive ? 0 : undefined}
        onClick={interactive ? () => activate(row) : undefined}
        onKeyDown={interactive ? (event) => { if (event.defaultPrevented || event.key !== "Enter") return; event.preventDefault(); activate(row); } : undefined}>
        <div className="list-card-main">
          {titleColumn && <strong className="list-card-title">{renderCell(titleColumn, row)}</strong>}
          {fields.sub.map((code) => { const column = byCode(code); return column ? <span key={code} className="list-card-sub"><span className="list-card-label">{column.label || column.code}: </span>{renderCell(column, row)}</span> : null; })}
          {extraExpiryColumn && typeof row.expiryDate === "string" && row.expiryDate && <span className="list-card-sub"><span className="list-card-label">{extraExpiryColumn.label || extraExpiryColumn.code}: </span>{renderCell(extraExpiryColumn, row)}</span>}
        </div>
        {amountColumn && <span className="list-card-amount"><span className="list-card-label">{amountColumn.label || amountColumn.code}</span><span>{renderCell(amountColumn, row)}</span></span>}
        <RowActionsMenu actions={effectiveRowActions.filter((action) => action.visible(row))} row={row} />
      </li>;
    })}
  </ul>;
  const showGrid = !state.error && !neverRan(state) && (workspaceBusy || !(state.loading && state.rows.length === 0));
  const gridFooterHidden = hideFooter || workspaceTable === "detail" || workspaceTable === "result" && drawn.length === 0;
  // The template has already relocated the bound command out of the toolbar. Keep a
  // visible retry on primary lists when the chosen rendering has no refresh footer.
  const recoveryRefresh = listWorkspace && workspaceTable !== "detail" && !embedded && !paging
    && (!showGrid || mode === "cards" || gridFooterHidden) ? workspaceRefresh : undefined;
  const renderWorkspaceRows = (grid: ReactNode) => listWorkspace ? <div className="list-workspace-data-surface" aria-busy={workspaceBusy}>
    {grid}
    {workspaceBusy && <div className="list-workspace-grid-blocker" data-initial={workspaceStarting || undefined} aria-hidden="true">
      {workspaceStarting && <span className="list-workspace-grid-spinner" />}
    </div>}
  </div> : grid;

  return <section ref={panelRef} className={`tenant-page-block tenant-page-data-grid tenant-page-report-widget${embedded?.fillViewport ? " nx-record-grid-fill" : ""}${embedded || workspaceTable || reportWorkspace ? " tenant-page-embedded-grid" : recordGridFrame ? " nx-record-grid-frame" : ""}${singleOuterFrame ? " tenant-page-data-grid--single-frame" : ""} ${state.error ? "is-error" : ""}`} style={style} data-workspace-table={workspaceTable}>
    {title && !workspaceTable && !reportWorkspace && !embedded?.hideHeading && <h3>{title}{countInHeading && <>{" "}<span className="tenant-page-grid-heading-count" ref={setCountSlot} /></>}</h3>}
    {description && <p>{description}</p>}
    {/* Arama girişi yükleme sırasında da yerinde kalır (yazarken odak kaybolmasın). */}
    {paging?.search && <div className="tenant-page-table-search">{paging.search}</div>}
    {inline.feedback}
    {recoveryRefresh && <div className="list-workspace-recovery-refresh">
      <button type="button" className="secondary" data-command="refresh" aria-keyshortcuts={recoveryRefresh.shortcut}
        title={recoveryRefresh.disabled ? recoveryRefresh.disabledReason : recoveryRefresh.label}
        disabled={recoveryRefresh.disabled || state.loading} onClick={(event) => recoveryRefresh.run(event.currentTarget)}>
        <RotateCw size={15} aria-hidden="true" />{recoveryRefresh.label}
      </button>
    </div>}
    {state.error ? <div className="tenant-custom-page-error tenant-page-query-error" role="alert"><AlertCircle size={16} /><span>{state.error}</span></div>
      : neverRan(state) ? <div className="tenant-report-state" role="status">{idleText || emptyText || MANUAL_QUERY_IDLE}</div>
        : !showGrid ? (mode ? <div className="list-skeleton" role="status"><span className="list-skeleton-text">Yükleniyor…</span>
          {Array.from({ length: 8 }, (_, index) => <div key={index} className="list-skeleton-row" aria-hidden="true" />)}</div>
          : <div className="tenant-report-state" role="status">Yükleniyor…</div>)
          : <>
            {state.loading && !listWorkspace && !reportWorkspace && <div className="tenant-report-state" role="status">Yükleniyor…</div>}
            {workspaceBusy && <span className="page-shell-sr-title" role="status">Kayıtlar yükleniyor…</span>}
            {renderWorkspaceRows(mode === "cards" ? (rowsSummary ? <div className="list-workspace-summary-cards" tabIndex={0}
              role="region" aria-label={title || "Kayıtlar"}>{cards}{rowsSummary}</div> : cards) : <div ref={wrapRef} inert={workspaceBusy || undefined} className={`customer-table-wrap tenant-page-data-grid-wrap${density === "comfort" ? " is-comfort" : ""}`}>
              <AdvancedDataGrid key={gridSettingsOwner ?? gridId} className="customer-table tenant-page-grid-table" gridId={gridId} settingsOwner={gridSettingsOwner} aria-label={title || "Kayıtlar"} countContainer={countSlot} wrapToolbarTools={wrapToolbarTools} initialColumnWidths={actionWidth === null ? columnWidths : [...columnWidths, actionWidth]} minimumColumnWidths={actionWidths} initialHidden={initialHidden}
                newlyHiddenDefaults={migratedHiddenDefaults}
                initialPinned={listWorkspace && actionsShown ? { [visible.length]: "right" } : undefined}
                responsiveIdentityColumn={listWorkspace && gridId === "custom-page.@customers.liste" ? visible.findIndex(column => column.code === "code") : undefined}
                externalPagination={!!paging || workspaceTable === "detail"} hideFooter={gridFooterHidden} rowsSummary={rowsSummary} fixedPageSize={pageSize ?? undefined} enableRowSelection={false} selectable={workspaceTable !== "detail"}
                hideSearch={!tools.search || shellSearch} hideFilters={!tools.filters} hideColumnChooser={!tools.columns} hideExport={!tools.export || !!dockWorkspaceExcel} hideCsv={!tools.csv} hidePivot={!!embedded || !tools.pivot}
                dockedExcel={workspaceExcelHost && tools.export && dockWorkspaceExcel?.allowed ? {
                  container: workspaceExcelHost, disabled: workspaceBusy || dockWorkspaceExcel.pending,
                } : undefined}
                embedded={!!embedded || workspaceTable === "detail"} toolbarLeading={reportWorkspace?.toolbar ?? (typeof embedded?.leading === "function" ? embedded.leading(exportRef) : embedded?.leading)} retainWorkspaceToolbar={!!reportWorkspace} hideExportCommand={hideExportCommand || !!dockWorkspaceExcel || !!embedded && !embedded.keepExport} workspaceSettings={!!embedded || listWorkspace || !!workspaceTable || !!reportWorkspace} settingsContainer={settingsHost}
                clientWorkspaceFooter={!paging && (listWorkspace || embedded || workspaceTable === "result" || reportWorkspace) ? {
                  refresh: reportWorkspace?.refresh ?? (embedded ? { id: "refresh", kind: "normal", label: "Yenile", run: embedded.refresh, disabled: state.loading } : workspaceRefresh),
                  loading: embedded || reportWorkspace ? state.loading : workspaceBusy,
                  summary: reportWorkspace ? <div className="nx-report-grid-summary">{gridTotals}{reportWorkspace.notes}</div> : undefined,
                } : undefined}
                bulkActions={bulkActions} exportActionsRef={exportRef} toolbarToggles={toolbarToggles}
                onSelectionChange={onSelectedRowsChange || onBulkSelectionChange ? (keys) => {
                  const rows = keys.map(keyIndex).map((index) => drawn[index]).filter((row): row is Record<string, unknown> => !!row);
                  onSelectedRowsChange?.(rows);
                  onBulkSelectionChange?.(rows.length ? { rows, clear: () => exportRef.current?.clearSelection?.() } : null);
                } : undefined}
                inlineDraftRow={inline.draft && inlineDefinition ? {
                  replaceKey: inline.draft.original ? rowKey(drawn.findIndex((row) => row.id === inline.draft?.original?.id)) : undefined,
                  requiredColumns: visible.flatMap((column, index) => inlineDefinition.fields.some((field) => field.key === column.code) ? [index] : []),
                  renderCell: (index, first) => {
                    const column = visible[index];
                    return column ? inline.input(column.code, inline.draft?.original ? renderCell(column, inline.draft.original) : null, first)
                      : inline.rowActions;
                  },
                  onKeyDown: inline.keydown,
                } : undefined}
                currentRowKey={currentRowKey} onCurrentRowChange={onCurrentRowChange}>
                <thead><tr>
                  {visible.map((column) => <th key={column.code} data-ledger-amount-column={ledgerAmountColumns.has(column.code) || undefined} className={ledgerAmountColumns.has(column.code) || isRightAligned(formats[column.code], column.dataType) ? "nx-num" : undefined}>{ledgerAmountColumns.has(column.code)
                    ? <span title="Fişleşmiş cari hareketler, döviz bazında">{column.label || column.code}</span>
                    : column.label || column.code}</th>)}
                  {actionsShown && (listWorkspace
                    ? <th className="tenant-page-row-actions" data-grid-utility={dedicatedRowMenuColumn ? "menu" : true} aria-label="İşlemler">{showRowActionsHeading ? "İşlemler" : null}</th>
                    : <th className="tenant-page-row-actions">İşlemler</th>)}
                </tr></thead>
                <tbody>
                  {drawn.length === 0 ? <tr aria-hidden={workspaceBusy || undefined}><td colSpan={Math.max(2, colCount)} className="table-empty tenant-report-state">{!workspaceBusy && (embedded || viewportEmptyMessage ? <span className="embedded-grid-empty-text">{emptyText || "Gösterilecek kayıt bulunamadı."}</span> : emptyText || (listWorkspace ? "Veri yok" : "Gösterilecek kayıt bulunamadı."))}</td></tr>
                    : drawn.map((row, index) => <tr key={rowKey(index)} className={onSelect ? `tenant-page-row-selectable${selected === row ? " is-selected" : ""}` : undefined}
                      onClick={onSelect ? () => { clickRef.current = true; queueMicrotask(() => { clickRef.current = false; }); toggle(row); } : undefined}
                      tabIndex={onSelect || openRow ? 0 : undefined}
                      onDoubleClick={openRow ? () => openRow(row) : undefined}
                      onKeyDown={onSelect || openRow ? (event) => {
                        // Boşluk ızgaranın onay kutusudur. Enter satırı açar (açılamıyorsa seçer); bir sayfa komutu
                        // Enter'ı aldıysa (Aç) seçim değişmez.
                        if (event.defaultPrevented || event.key !== "Enter") return;
                        event.preventDefault();
                        if (openRow) { if (selected !== row) onSelect?.(row, { user: true }); openRow(row); }
                        else toggle(row);
                      } : undefined}>
                      {visible.map((column, columnIndex) => <td key={column.code} className={cellClass(column)}>{openRow && columnIndex === openCodeColumn
                        ? <button type="button" className="tenant-page-code-open" onClick={(event) => {
                          event.stopPropagation();
                          if (selected !== row) onSelect?.(row, { user: true });
                          openRow(row);
                        }}>{renderCell(column, row)}</button>
                        : withSubtext(column, row)}</td>)}
                      {actionsShown && actionCell(row, index)}
                    </tr>)}
                </tbody>
              </AdvancedDataGrid>
            </div>)}
            {!reportWorkspace && gridTotals}
          </>}
    {status && <p className={`tenant-page-action-feedback is-${status.tone}`} role={status.tone === "error" ? "alert" : "status"}>{status.text}</p>}
    {!paging && !state.loading && !state.error && state.truncated && <p className="tenant-page-truncated" role="status">İlk 5.000 satır gösteriliyor.</p>}
    {mode === "cards" && pageSize && showGrid && <PagedTableFooter page={shownPage} pageSize={pageSize} total={drawn.length} meta={[]} onPage={setClientPage} />}
    {paging && (listWorkspace || embedded || (!state.error && !neverRan(state))) && <PagedTableFooter page={paging.page} pageSize={paging.pageSize} total={state.rowCount}
      meta={paging.meta} onPage={paging.onPage} onPageSize={paging.onPageSize} loading={state.loading}
      workspace={!!embedded || workspaceTable === "result"} refresh={embedded ? { id: "refresh", kind: "normal", label: "Yenile", run: embedded.refresh } : listWorkspace ? workspaceRefresh : undefined}
      unavailable={(listWorkspace || !!embedded) && (!showGrid || !!state.error || workspaceStarting)}
      settings={(listWorkspace || embedded) && mode !== "cards" ? <div className="list-workspace-settings" ref={setSettingsHost} /> : undefined} />}
  </section>;
}
