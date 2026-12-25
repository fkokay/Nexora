import { FilterCountBadge, filterCountDescription } from "./list-page/FilterCountBadge";
import {
  Children,
  cloneElement,
  isValidElement,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type TableHTMLAttributes,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type DragEvent as ReactDragEvent,
  type MutableRefObject,
} from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, Columns3, Download, FileSpreadsheet, FileText, Filter, Maximize2, Minimize2, MoveHorizontal, Printer, Search, Settings, SlidersHorizontal, Table2, X } from "lucide-react";
import { LIST_SEARCH_SHORTCUT, ListSearchShortcutHint } from "./list-page/ListSearchShortcut";
import "./advanced-data-grid.css";
import { openModals, usePageCommands } from "./commands/CommandProvider";
import { BulkActionBar, type BulkAction } from "./list-page/BulkActionBar";
import { WORKSPACE_SELECTION_COLUMN_WIDTH } from "./list-page/listWorkspaceGeometry";
import { PagedTableFooter } from "./custom-page/PagedTableFooter";
import { CommerceDetailGridContext } from "./document-detail/CommerceDetailGridContext";
import type { ShellAction } from "./page-templates/PageShell";

type Operator =
  | "contains"
  | "notContains"
  | "equals"
  | "startsWith"
  | "endsWith"
  | "greaterThan"
  | "lessThan"
  | "between";
type FilterRule = { operator: Operator; value: string; valueTo: string };
type SortRule = { index: number; direction: "asc" | "desc" };
type GridQuery = {
  search: string;
  page: number;
  pageSize: number;
  sorts: SortRule[];
  filters: Record<number, FilterRule>;
  filterLogic: "and" | "or";
  sensitive: boolean;
};
type ServerData = {
  page: number;
  pageSize: number;
  total: number;
  search?: string;
  loading?: boolean;
  maxPageSize?: number;
  hideFooter?: boolean;
  sortableColumns?: number[];
  supported?: { filters?: boolean; sorting?: boolean };
  onQueryChange: (query: GridQuery) => void;
};
type WorkspaceView = { lines: boolean; alternateColumns: boolean; striped: boolean; hover: boolean };
type ColumnDropMarker = { target: number; side: "before" | "after"; x: number; y: number; height: number };
const workspaceDefaults: WorkspaceView = { lines: true, alternateColumns: false, striped: false, hover: true };

type GridSettings = {
  workspaceView?: WorkspaceView;
  order: number[];
  hidden: number[];
  /** The viewer chose the visible columns: `hidden` wins over the page's `initialHidden` defaults. */
  hiddenSet?: boolean;
  hiddenDefaultsKey?: string;
  widths: Record<number, number>;
  // "none" records that the viewer unpinned a column the tenant layout pins by default.
  pinned: Record<number, "left" | "right" | "none">;
  density: "compact" | "normal" | "comfortable";
  pageSize: number;
};
type ImportedRow = Record<string, unknown>;
type EditedRow = { key: string; values: Record<string, string> };
type Props = TableHTMLAttributes<HTMLTableElement> & {
  children?: ReactNode;
  gridId?: string;
  /** A caller may isolate local layout settings by account; null keeps them in memory only. */
  settingsOwner?: string | null;
  initialColumnWidths?: number[];
  /** Tenant layout defaults for frozen columns, keyed by source column index. */
  initialPinned?: Record<number, "left" | "right">;
  /** Keep the first identity column visible only when sufficient scrolling space remains. */
  responsiveIdentityColumn?: number;
  /** Columns hidden until the viewer shows them from the column chooser (list `optionalColumns`); a saved choice wins. */
  initialHidden?: number[];
  newlyHiddenDefaults?: {
    key: string;
    indexes: number[];
    legacyUtilityIndex?: number;
    /** Earlier migration, used only if the saved settings predate that marker too. */
    prior?: { key: string; indexes: number[] };
  };
  minimumColumnWidths?: number[];
  fillColumns?: boolean;
  /** Fill an embedded document grid without widening its utility columns. */
  stretchDocumentColumns?: boolean;
  externalPagination?: boolean;
  workspaceSettings?: boolean;
  /** Keep the search and grid tools when column settings move to the shared footer. */
  retainWorkspaceToolbar?: boolean;
  /** Caller-owned saved-on-demand lane; stays outside row counts, selection and export. */
  inlineDraftRow?: { replaceKey?: string; requiredColumns: number[]; renderCell: (index: number, isFirst: boolean) => ReactNode; onKeyDown: (event: React.KeyboardEvent<HTMLTableRowElement>) => void };
  /** Compact grid embedded in a record, not a full-page list. */
  embedded?: boolean;
  /** Page-owned leading action; renders in the grid toolbar before grid tools. */
  toolbarLeading?: ReactNode;
  settingsContainer?: HTMLElement | null;
  /** Optional existing view tools to dock in the workspace settings menu instead of a second toolbar. */
  workspaceAppearanceActions?: ReactNode;
  clientWorkspaceFooter?: { refresh?: ShellAction; loading?: boolean; meta?: { label: string; value: string }[]; summary?: ReactNode };
  /** The page fixes the page size (list template `pageSize`): the "Rows per page" choice is hidden. Filters, search and sort still run over all rows before paging. */
  fixedPageSize?: number;
  hideSearch?: boolean;
  /** Move the same grid search into the page heading without changing its query. */
  searchContainer?: HTMLElement | null;
  enableRowSelection?: boolean;
  /**
   * List selection (design language): a checkbox column with a tri-state "Tümünü seç" header, a keyboard current row
   * (↑/↓, Space toggles, Ctrl+A selects the page, Esc clears) and a selection limited to the visible page that resets
   * on page / filter / sort changes. Replaces the inline row checkbox of `enableRowSelection`.
   */
  selectable?: boolean;
  /** With `selectable`: actions of the floating bar shown while rows are selected. */
  bulkActions?: BulkAction[];
  onSelectionChange?: (keys: string[]) => void;
  /** Explicit list reset clears selection and paging without remounting unsaved inline drafts. */
  selectionResetKey?: number;
  /** With `selectable`: the keyboard / clicked current row's key (the row element's key), or null when there is none. */
  onCurrentRowChange?: (key: string | null) => void;
  /**
   * With `selectable`: the page owns the current row (e.g. a definition screen whose form follows it). Arrows and
   * clicks only request a row through `onCurrentRowChange`; the row is current once the page passes its key here
   * (`null` = none), so the page can decline a switch (unsaved changes) or clear it (Esc). Omit to let the grid own it.
   */
  currentRowKey?: string | null;
  /** Keys of the visible page's rows in displayed order (after search, filters and sort); for record navigation. */
  onVisibleRowsChange?: (keys: string[]) => void;
  serverData?: ServerData;
  /** Optional report summary placed after data rows, inside the scrolling area and above the pager. */
  rowsSummary?: ReactNode;
  /** The host already supplies the result status instead of the built-in footer. */
  hideFooter?: boolean;
  onImportRows?: (rows: ImportedRow[]) => void | Promise<void>;
  onEditRows?: (rows: EditedRow[]) => void | Promise<void>;
  /** Renders the toolbar into this element (e.g. a page-level toolbar row) instead of above the table. */
  toolbarContainer?: HTMLElement | null;
  /** A native workspace can share its command row with retained grid tools, while settings remain in the footer. */
  dockWorkspaceToolbar?: boolean;
  /** Optional heading slot for the live result and selection count. Fullscreen keeps its own count. */
  countContainer?: HTMLElement | null;
  /** Opt-in grids keep individual tools visible and wrap the toolbar on narrow layouts. */
  wrapToolbarTools?: boolean;
  /** Hides the grid's own XLSX/CSV buttons when the page offers export elsewhere. */
  hideExport?: boolean;
  /** With the grid's own export shown: hides only its CSV button (XLSX stays). */
  hideCsv?: boolean;
  /** Hides the column filters tool (toolbar and view menu). */
  hideFilters?: boolean;
  /** The page never offered export; do not register a fallback action with the page command bar. */
  hideExportCommand?: boolean;
  /** Render the existing Excel action in the owning workspace's grid toolbar. */
  dockedExcel?: { container: HTMLElement; disabled?: boolean };
  /** Hides the column chooser tool (toolbar and view menu). */
  hideColumnChooser?: boolean;
  /** Hides the pivot view tool (toolbar and view menu). */
  hidePivot?: boolean;
  /** Optional entry point when the toolbar is docked and the parent owns a pivot menu item. */
  pivotToggleRef?: MutableRefObject<(() => void) | null>;
  /** Dock the existing panels into the host toolbar, with entry points in its own actions menu. */
  pageToolsRef?: MutableRefObject<GridPageTools | null>;
  focusPageTools?: () => void;
  /** Receives the grid's export functions while mounted, so the page can offer them (e.g. CSV in the actions menu). */
  exportActionsRef?: MutableRefObject<GridExportActions | null>;
  /**
   * Pressed/unpressed toolbar buttons after the column chooser (e.g. a page's "Detay paneli"). They stay on the toolbar
   * (also in full screen and when the other tools collapse into the view menu); `aria-pressed` reflects `pressed`.
   */
  toolbarToggles?: GridToolbarToggle[];
};
export type GridPageTools = {
  openFilters: () => void;
  openColumns: () => void;
  togglePivot: () => void;
  toggleFullscreen: () => void;
  cycleDensity: () => void;
  clearFilters: () => void;
};
export type GridToolbarToggle = { id: string; label: string; pressed: boolean; onToggle: () => void; icon?: ReactNode };
export type GridExportActions = { exportExcel: () => Promise<void>; exportCsv: () => void;
  /** Clears the row checkboxes (e.g. after a bulk delete: the same keys would point at other rows once the list reloads). */
  clearSelection?: () => void;
  visibleColumnIndexes?: () => readonly number[] };
type Row = {
  element: ReactElement<any>;
  key: string;
  sourceIndex: number;
  cells: ReactElement<any>[];
};

function GridExportCommand({ run }: { run: () => Promise<void> }) {
  usePageCommands({ export: { run } }, "grid");
  return null;
}
/** Width of the `selectable` checkbox column (approved list draft). */
const legacySelectColumnWidth = 34;
const defaultSettings: GridSettings = {
  order: [],
  hidden: [],
  widths: {},
  pinned: {},
  density: "normal",
  pageSize: 25,
};
const operators: Operator[] = [
  "contains",
  "notContains",
  "equals",
  "startsWith",
  "endsWith",
  "greaterThan",
  "lessThan",
  "between",
];
// Keep workbook parsing disabled until ZIP expansion is bounded before parsing.
const excelImportEnabled = false;
const trLabels = {
  search: "Tüm sütunlarda ara",
  columns: "Sütunlar",
  filters: "Sütun filtreleri",
  export: "Dışa aktar",
  print: "Yazdır / PDF",
  density: "Satır yoğunluğu",
  compact: "Kompakt",
  normal: "Normal",
  comfortable: "Rahat",
  reset: "Görünümü sıfırla",
  selected: "seçili",
  rows: "kayıt",
  page: "Sayfa",
  of: "/",
  previous: "Önceki",
  next: "Sonraki",
  all: "Tümü",
  selectAll: "Görünen satırları seç",
  selectAllPage: "Tümünü seç",
  selectRow: "Satırı seç",
  row: "Satır",
  noRows: "Filtrelerle eşleşen kayıt yok.",
  clear: "Filtreleri temizle",
  and: "Tümü (AND)",
  or: "Herhangi biri (OR)",
  contains: "İçerir",
  notContains: "İçermez",
  equals: "Eşittir",
  startsWith: "İle başlar",
  endsWith: "İle biter",
  greaterThan: "Büyüktür",
  lessThan: "Küçüktür",
  between: "Arasında",
  pinLeft: "Sola sabitle",
  pinRight: "Sağa sabitle",
  unpin: "Sabitlemeyi kaldır",
  asc: "Artan sıralama",
  desc: "Azalan sıralama",
  exportCsv: "CSV indir",
  exportExcel: "Excel indir",
  importExcel: "Excel içe aktar",
  importDisabled:
    "Güvenli ZIP açılım sınırları eklenene kadar içe aktarma kapalıdır.",
  pivot: "Pivot görünümü",
  fullscreen: "Tam ekran",
  exitFullscreen: "Tam ekrandan çık",
  sensitive: "Türkçe karakter duyarlı",
  loading: "Kayıtlar yükleniyor…",
  importPreview: "İçe aktarma önizlemesi",
  importRows: "satır algılandı",
  importApply: "İçe aktar",
  importClose: "Kapat",
  importNeedHandler:
    "Bu liste için içe aktarma kaydetme bağlantısı yapılandırılmamış.",
  rowField: "Satır alanı",
  columnField: "Sütun alanı",
  valueField: "Değer alanı",
  aggregate: "Hesaplama",
  sum: "Toplam",
  count: "Adet",
  average: "Ortalama",
  pivotEmpty: "Pivot için en az iki sütun gerekir.",
  virtualized: "Sanallaştırma açık",
  view: "Görünüm",
  densityShort: "Yoğunluk",
  downloadXlsx: "XLSX indir",
  downloadCsv: "CSV indir",
};
const enLabels: typeof trLabels = {
  search: "Search all columns",
  columns: "Columns",
  filters: "Column filters",
  export: "Export",
  print: "Print / PDF",
  density: "Row density",
  compact: "Compact",
  normal: "Normal",
  comfortable: "Comfortable",
  reset: "Reset view",
  selected: "selected",
  rows: "records",
  page: "Page",
  of: "of",
  previous: "Previous",
  next: "Next",
  all: "All",
  selectAll: "Select visible rows",
  selectAllPage: "Select all",
  selectRow: "Select row",
  row: "Row",
  noRows: "No records match these filters.",
  clear: "Clear filters",
  and: "All (AND)",
  or: "Any (OR)",
  contains: "Contains",
  notContains: "Does not contain",
  equals: "Equals",
  startsWith: "Starts with",
  endsWith: "Ends with",
  greaterThan: "Greater than",
  lessThan: "Less than",
  between: "Between",
  pinLeft: "Pin left",
  pinRight: "Pin right",
  unpin: "Unpin",
  asc: "Sort ascending",
  desc: "Sort descending",
  exportCsv: "Download CSV",
  exportExcel: "Download Excel",
  importExcel: "Import Excel",
  importDisabled:
    "Excel import is disabled until safe ZIP expansion limits are implemented.",
  pivot: "Pivot view",
  fullscreen: "Full screen",
  exitFullscreen: "Exit full screen",
  sensitive: "Turkish character sensitive",
  loading: "Loading records…",
  importPreview: "Import preview",
  importRows: "rows detected",
  importApply: "Import",
  importClose: "Close",
  importNeedHandler: "Import persistence is not configured for this list.",
  rowField: "Row field",
  columnField: "Column field",
  valueField: "Value field",
  aggregate: "Aggregation",
  sum: "Sum",
  count: "Count",
  average: "Average",
  pivotEmpty: "At least two columns are required for a pivot.",
  virtualized: "Virtualization on",
  view: "View",
  densityShort: "Density",
  downloadXlsx: "Download XLSX",
  downloadCsv: "Download CSV",
};
function readSettings(key: string | null): GridSettings {
  if (key === null) return defaultSettings;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) || "null");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return {
        ...defaultSettings,
        widths: {},
        pinned: {},
        order: [],
        hidden: [],
      };
    const saved = parsed as Partial<GridSettings>;
    const indexes = (value: unknown) =>
      Array.isArray(value)
        ? [
            ...new Set(
              value.filter(
                (item): item is number =>
                  Number.isInteger(item) && item >= 0 && item < 1000,
              ),
            ),
          ]
        : [];
    const numericRecord = (value: unknown) =>
      value && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    const widths = Object.fromEntries(
      Object.entries(numericRecord(saved.widths))
        .filter(
          ([key, value]) =>
            /^\d+$/.test(key) &&
            Number(key) < 1000 &&
            typeof value === "number" &&
            Number.isFinite(value),
        )
        .map(([key, value]) => [
          key,
          Math.max(72, Math.min(640, Math.round(value as number))),
        ]),
    ) as Record<number, number>;
    const pinned = Object.fromEntries(
      Object.entries(numericRecord(saved.pinned)).filter(
        ([key, value]) =>
          /^\d+$/.test(key) &&
          Number(key) < 1000 &&
          (value === "left" || value === "right" || value === "none"),
      ),
    ) as Record<number, "left" | "right" | "none">;
    const density: GridSettings["density"] =
      saved.density === "compact"
        ? "compact"
        : saved.density === "comfortable"
          ? "comfortable"
          : "normal";
    const pageSize = [10, 25, 50, 100, 250, 500, 1000].includes(
      Number(saved.pageSize),
    )
      ? Number(saved.pageSize)
      : defaultSettings.pageSize;
    const rawView = saved.workspaceView as Partial<WorkspaceView> | undefined;
    const workspaceView = rawView && typeof rawView === "object" ? {
      lines: rawView.lines !== false, alternateColumns: rawView.alternateColumns === true, striped: rawView.striped === true, hover: rawView.hover !== false,
    } : undefined;
    return {
      workspaceView,
      order: indexes(saved.order),
      hidden: indexes(saved.hidden),
      hiddenSet: saved.hiddenSet === true || indexes(saved.hidden).length > 0,
      hiddenDefaultsKey: typeof saved.hiddenDefaultsKey === "string" ? saved.hiddenDefaultsKey : undefined,
      widths,
      pinned,
      density,
      pageSize,
    };
  } catch {
    return {
      ...defaultSettings,
      widths: {},
      pinned: {},
      order: [],
      hidden: [],
    };
  }
}
function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean")
    return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(" ");
  if (!isValidElement(node)) return "";
  const props = node.props as {
    children?: ReactNode;
    value?: unknown;
    title?: string;
    ["aria-label"]?: string;
  };
  if (props.children !== undefined) return textOf(props.children);
  if (props.value !== undefined) return String(props.value);
  return props["aria-label"] || props.title || "";
}
function normalized(value: string, sensitive: boolean, locale: string) {
  const lower = value.toLocaleLowerCase(locale);
  return sensitive
    ? lower
    : lower.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
function compareValues(a: string, b: string, locale: string) {
  const left = a.trim().replace(/\s/g, "").replace(",", ".");
  const right = b.trim().replace(/\s/g, "").replace(",", ".");
  const an = Number(left),
    bn = Number(right);
  if (left && right && Number.isFinite(an) && Number.isFinite(bn))
    return an - bn;
  return new Intl.Collator(locale, {
    numeric: true,
    sensitivity: "base",
  }).compare(a, b);
}
function asElement(node: ReactNode): node is ReactElement<any> {
  return isValidElement(node);
}
function isCell(node: ReactNode): node is ReactElement<any> {
  return asElement(node) && (node.type === "td" || node.type === "th");
}
function stableRowKey(key: React.Key | null, fallback: number) {
  if (key === null) return String(fallback);
  const value = String(key),
    segment = value.slice(value.lastIndexOf(":") + 1);
  return segment
    .replace(/^\.?\$?/, "")
    .replace(/=2/g, ":")
    .replace(/=0/g, "=");
}
function applyRule(
  value: string,
  rule: FilterRule,
  sensitive: boolean,
  locale: string,
) {
  if (!rule.value && !rule.valueTo) return true;
  const source = normalized(value, sensitive, locale),
    needle = normalized(rule.value, sensitive, locale);
  if (rule.operator === "contains") return source.includes(needle);
  if (rule.operator === "notContains") return !source.includes(needle);
  if (rule.operator === "equals") return source === needle;
  if (rule.operator === "startsWith") return source.startsWith(needle);
  if (rule.operator === "endsWith") return source.endsWith(needle);
  const compared = compareValues(value, rule.value, locale);
  if (rule.operator === "greaterThan") return compared > 0;
  if (rule.operator === "lessThan") return compared < 0;
  return (
    compareValues(value, rule.value, locale) >= 0 &&
    compareValues(value, rule.valueTo, locale) <= 0
  );
}

const collapsedToolsClass = "is-tools-collapsed";
/** The line the toolbar has to fit on: the nearest wrapping flex row around an external toolbar, else the toolbar itself. */
function findToolbarRow(toolbar: HTMLElement, external: boolean): HTMLElement {
  if (!external) return toolbar;
  let node = toolbar.parentElement;
  for (let depth = 0; node && depth < 5; depth += 1, node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.display.includes("flex") && style.flexWrap !== "nowrap") return node;
  }
  return toolbar;
}
function isRendered(element: Element) {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 || rect.height > 0;
}
/**
 * True when, with every tool shown inline, some toolbar item sits below the row's first line:
 * either the whole tool group wrapped under the page's search/chips, or the tools wrapped among themselves.
 */
function toolbarWraps(toolbar: HTMLElement, row: HTMLElement) {
  const items = Array.from(toolbar.children).filter(
    (element) =>
      !element.classList.contains("advanced-grid-view-menu") &&
      isRendered(element),
  );
  if (!items.length) return false;
  let reference: Element | undefined = Array.from(row.children).find(isRendered);
  if (!reference || reference.contains(toolbar)) reference = items[0];
  const lineBottom = reference.getBoundingClientRect().bottom;
  return items.some((element) => {
    const rect = element.getBoundingClientRect();
    return (rect.top + rect.bottom) / 2 > lineBottom;
  });
}

type DocumentInputGridProps = TableHTMLAttributes<HTMLTableElement> & {
  columnWidths?: readonly number[];
  minimumColumnWidths?: readonly number[];
};

/**
 * The native editor variant of the workspace grid. Its rows contain caller-owned
 * inputs, validation and command rows, so never project, paginate, sort or
 * flatten the supplied DOM tree as the read-only grid does.
 */
export function DocumentInputGrid({
  children, columnWidths, minimumColumnWidths, className, style, ...tableProps
}: DocumentInputGridProps) {
  const widths = Array.from({ length: Math.max(columnWidths?.length ?? 0, minimumColumnWidths?.length ?? 0) },
    (_, col) => Math.max(columnWidths?.[col] ?? 0, minimumColumnWidths?.[col] ?? 0));
  const width = widths.reduce((sum, value) => sum + value, 0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollWidth, setScrollWidth] = useState(0);
  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    if (!scroll) return;
    const measure = () => setScrollWidth(scroll.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    // Observe the frame, not the table: the table is allowed to exceed it.
    const observer = new ResizeObserver(measure);
    observer.observe(scroll);
    return () => observer.disconnect();
  }, []);
  const spare = Math.max(0, scrollWidth - width);
  // Only descriptive/picker columns absorb spare space, not line numbers, dates, totals or actions.
  const growable = widths.filter(value => value >= 160).length;
  let growableSoFar = 0;
  let painted = widths.map(value => value >= 160
    ? Math.min(Math.max(480, value), value + Math.floor(spare * ++growableSoFar / growable) - Math.floor(spare * (growableSoFar - 1) / growable))
    : value);
  const paintedWidth = painted.reduce((sum, value) => sum + value, 0);
  const remaining = Math.max(0, scrollWidth - paintedWidth);
  if (remaining > 0) {
    // Keep compact controls (e.g. the row action) fixed; spread the remaining room across data columns.
    const weight = painted.reduce((sum, value) => value >= 80 ? sum + value : sum, 0);
    let used = 0;
    if (weight > 0) painted = painted.map(value => {
      if (value < 80) return value;
      const previous = used;
      used += value;
      return value + Math.floor(remaining * used / weight) - Math.floor(remaining * previous / weight);
    });
  }
  return <div className="advanced-grid compact advanced-grid-document-editor" data-commerce-detail="true">
    <div className="advanced-grid-scroll" ref={scrollRef} tabIndex={0} role="region"
      aria-label={tableProps["aria-label"] || "Belge satırları"}>
      <table {...tableProps} className={`advanced-grid-table ${className ?? ""}`.trim()}
        style={{ ...style, ...(width ? { minWidth: width, width: paintedWidth + remaining } : {}) }}>
        {painted.length > 0 && <colgroup>{painted.map((value, index) =>
          <col key={index} style={value ? { width: value } : undefined} />)}</colgroup>}
        {children}
      </table>
    </div>
  </div>;
}

export default function AdvancedDataGrid({
  children,
  gridId,
  settingsOwner,
  initialColumnWidths,
  initialPinned,
  responsiveIdentityColumn,
  initialHidden,
  newlyHiddenDefaults,
  minimumColumnWidths,
  fillColumns = false,
  stretchDocumentColumns = false,
  externalPagination = false,
  workspaceSettings,
  retainWorkspaceToolbar = false,
  embedded = false,
  settingsContainer,
  workspaceAppearanceActions,
  clientWorkspaceFooter,
  fixedPageSize: providedPageSize,
  inlineDraftRow,
  hideSearch: providedHideSearch = false,
  searchContainer,
  enableRowSelection = true,
  selectable = false,
  bulkActions,
  onSelectionChange,
  selectionResetKey,
  onCurrentRowChange,
  currentRowKey,
  onVisibleRowsChange,
  serverData,
  rowsSummary,
  hideFooter,
  onImportRows,
  onEditRows,
  toolbarContainer,
  dockWorkspaceToolbar = false,
  countContainer,
  wrapToolbarTools = false,
  hideExport = false,
  hideCsv = false,
  hideFilters: providedHideFilters = false,
  hideExportCommand = false,
  dockedExcel,
  toolbarLeading,
  hideColumnChooser: providedHideColumnChooser = false,
  hidePivot = false,
  pivotToggleRef,
  pageToolsRef,
  focusPageTools,
  exportActionsRef,
  toolbarToggles,
  ...tableProps
}: Props) {
  const compactDetail = useContext(CommerceDetailGridContext);
  const hideSearch = compactDetail || providedHideSearch;
  const gridSearchRef = useRef<HTMLInputElement>(null);
  const hideFilters = compactDetail || providedHideFilters;
  const hideColumnChooser = compactDetail || providedHideColumnChooser;
  const fixedPageSize = providedPageSize ?? (compactDetail && !serverData ? 25 : undefined);
  const tableElement = Children.toArray(children).find(
    (node) => asElement(node) && node.type === "table",
  ) as ReactElement<any> | undefined;
  const reactId = useId(),
    tableClass =
      typeof tableProps.className === "string"
        ? tableProps.className
        : typeof tableElement?.props.className === "string"
          ? tableElement.props.className
          : "table";
  const settingsGridId = gridId || `${tableClass}.${reactId}`;
  const settingsStorageKey = settingsOwner === null ? null : settingsOwner === undefined
    ? `nexora.grid.${settingsGridId}`
    : `nexora.grid.user.v1:${JSON.stringify([settingsOwner, settingsGridId])}`;
  const storageKey = settingsStorageKey ?? `nexora.grid.session.${reactId}`;
  const [settingsState, setSettingsState] = useState<{
      key: string;
      value: GridSettings;
    }>(() => ({ key: storageKey, value: readSettings(settingsStorageKey) })),
    [query, setQuery] = useState(""),
    [filters, setFilters] = useState<Record<number, FilterRule>>({}),
    [filterLogic, setFilterLogic] = useState<"and" | "or">("and"),
    [sorts, setSorts] = useState<SortRule[]>([]),
    [selected, setSelected] = useState<Set<string>>(() => new Set()),
    // `selectable`: the keyboard current row (arrow keys), shown as aria-current.
    [currentKey, setCurrentKey] = useState<string | null>(null),
    [page, setPage] = useState(1),
    [sensitive, setSensitive] = useState(false),
    [fullscreen, setFullscreen] = useState(false),
    [locale, setLocale] = useState(() =>
      localStorage.getItem("aierp.locale") === "en" ? "en" : "tr",
    ),
    [scrollTop, setScrollTop] = useState(0),
    [pivotOpen, setPivotOpen] = useState(false),
    [pivotRow, setPivotRow] = useState(0),
    [pivotColumn, setPivotColumn] = useState(1),
    [pivotValue, setPivotValue] = useState(2),
    [pivotAggregate, setPivotAggregate] = useState<"sum" | "count" | "average">(
      "count",
    ),
    [importPreview, setImportPreview] = useState<ImportedRow[] | null>(null),
    [importError, setImportError] = useState(""),
    [editedValues, setEditedValues] = useState<
      Record<string, Record<number, string>>
    >({}),
    [undoHistory, setUndoHistory] = useState<
      Record<string, Record<number, string>>[]
    >([]),
    [editingCell, setEditingCell] = useState<{
      key: string;
      column: number;
      value: string;
    } | null>(null),
    [batchOpen, setBatchOpen] = useState(false),
    [batchColumn, setBatchColumn] = useState(0),
    [batchValue, setBatchValue] = useState(""),
    [editError, setEditError] = useState(""),
    [editBusy, setEditBusy] = useState(false),
    [toolsCollapsed, setToolsCollapsed] = useState(false),
    [viewMenuOpen, setViewMenuOpen] = useState(false),
    [viewMenuPosition, setViewMenuPosition] = useState<{
      top: number;
      right: number;
    } | null>(null);
  function pendingHiddenDefaults(value: GridSettings): readonly number[] {
    if (!newlyHiddenDefaults || value.hiddenDefaultsKey === newlyHiddenDefaults.key) return [];
    const earlier = newlyHiddenDefaults.prior;
    return earlier && value.hiddenDefaultsKey !== earlier.key
      ? [...earlier.indexes, ...newlyHiddenDefaults.indexes]
      : newlyHiddenDefaults.indexes;
  }
  function migrateLegacyUtility(value: GridSettings): GridSettings {
    if (!newlyHiddenDefaults || newlyHiddenDefaults.legacyUtilityIndex === undefined || value.hiddenDefaultsKey === newlyHiddenDefaults.key) return value;
    const oldIndex = newlyHiddenDefaults.legacyUtilityIndex;
    const widths = { ...value.widths };
    const pinned = { ...value.pinned };
    // The dedicated menu is fixed on the right. An old width, pin or order at its former
    // slot must never become a preference for the first newly added data column.
    delete widths[oldIndex];
    delete pinned[oldIndex];
    return {
      ...value, widths, pinned, hiddenDefaultsKey: newlyHiddenDefaults.key,
      order: value.order.filter((index) => index !== oldIndex),
      hidden: value.hiddenSet
        ? [...new Set([...value.hidden.filter((index) => index !== oldIndex), ...pendingHiddenDefaults(value)])]
        : value.hidden,
    };
  }
  const settings = migrateLegacyUtility(settingsState.key === storageKey ? settingsState.value : readSettings(settingsStorageKey));
  function setSettings(update: React.SetStateAction<GridSettings>) {
    setSettingsState((current) => {
      const base =
          migrateLegacyUtility(current.key === storageKey ? current.value : readSettings(settingsStorageKey)),
        value = typeof update === "function" ? update(base) : update;
      return { key: storageKey, value };
    });
  }
  const labels = locale === "en" ? enLabels : trLabels;
  const importBusy = false;
  const resizeRef = useRef<{
    index: number;
    startX: number;
    startWidth: number;
  } | null>(null);
  const dragColumnRef = useRef<number | null>(null);
  const [columnDropMarker, setColumnDropMarker] = useState<ColumnDropMarker | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sizeColumnsToFrame = Boolean(((workspaceSettings || (pageToolsRef && fillColumns)) && selectable) || (embedded && (compactDetail || stretchDocumentColumns)));
  const measureGridViewport = sizeColumnsToFrame || responsiveIdentityColumn !== undefined;
  const [gridViewportWidth, setGridViewportWidth] = useState(0);
  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    if (!measureGridViewport || !scroll) return;
    const measure = () => setGridViewportWidth(scroll.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(scroll);
    return () => observer.disconnect();
  }, [measureGridViewport]);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [footerColumns, setFooterColumns] = useState(false);
  const [clientSettingsHost, setClientSettingsHost] = useState<HTMLDivElement | null>(null);
  const cancelEditRef = useRef(false);
  const viewButtonRef = useRef<HTMLButtonElement>(null);
  const viewMenuRef = useRef<HTMLDivElement>(null);
  const filtersMenuRef = useRef<HTMLDetailsElement>(null);
  const columnsMenuRef = useRef<HTMLDetailsElement>(null);
  const pivotDefaultsKey = useRef("");
  useEffect(() => {
    const openFilters = () => {
      if (filtersMenuRef.current?.closest(".workspace-view[hidden]")) return;
      const filterMenu = filtersMenuRef.current;
      if (!filterMenu) return;
      filterMenu.open = true;
    };
    window.addEventListener("nexora:grid-open-filters", openFilters);
    return () => window.removeEventListener("nexora:grid-open-filters", openFilters);
  }, []);
  useEffect(() => {
    const closeMenusOnOutsidePointer = (event: PointerEvent) => {
      const toolbar = toolbarRef.current;
      if (!(event.target instanceof Node)) return;
      const menus = new Set(toolbar?.querySelectorAll<HTMLDetailsElement>(".advanced-grid-menu[open]"));
      if (columnsMenuRef.current?.open) menus.add(columnsMenuRef.current);
      menus.forEach((menu) => {
          if (!menu.contains(event.target as Node)) menu.open = false;
        });
    };
    const closeMenusOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const columnMenu = columnsMenuRef.current;
      const inlineMenu = toolbarRef.current?.querySelector<HTMLDetailsElement>(".advanced-grid-menu[open]");
      const menu = workspaceSettings && inlineMenu ? inlineMenu : columnMenu?.open ? columnMenu : inlineMenu;
      if (!menu) return;
      menu.open = false;
      event.stopPropagation();
      // Opened from the collapsed "Görünüm" menu: hand focus back to its trigger.
      if (pageToolsRef && !fullscreen && focusPageTools) focusPageTools();
      else if (menu.classList.contains("list-workspace-settings-menu")) menu.querySelector("summary")?.focus();
      else if (toolbarRef.current?.classList.contains(collapsedToolsClass)) viewButtonRef.current?.focus();
    };
    document.addEventListener("pointerdown", closeMenusOnOutsidePointer, true);
    document.addEventListener("keydown", closeMenusOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", closeMenusOnOutsidePointer, true);
      document.removeEventListener("keydown", closeMenusOnEscape, true);
    };
  }, [workspaceSettings, pageToolsRef, focusPageTools, fullscreen]);
  const remoteQuery = (overrides: Partial<GridQuery>) =>
    serverData?.onQueryChange({
      search: query,
      page: serverData.page,
      pageSize: serverData.pageSize,
      sorts,
      filters,
      filterLogic,
      sensitive,
      ...overrides,
    });
  useEffect(() => {
    if (settingsState.key !== storageKey)
      setSettingsState({ key: storageKey, value: readSettings(settingsStorageKey) });
  }, [settingsState.key, settingsStorageKey, storageKey]);
  useEffect(() => {
    if (settingsStorageKey === null || settingsState.key !== storageKey) return;
    try {
      localStorage.setItem(settingsStorageKey, JSON.stringify(settingsState.value));
    } catch {}
  }, [settingsState, settingsStorageKey, storageKey]);
  useEffect(() => {
    if (serverData?.search !== undefined) setQuery(serverData.search);
  }, [serverData?.search]);
  useEffect(() => {
    if (!serverData || query === (serverData.search ?? "")) return;
    const timer = window.setTimeout(
      () =>
        serverData.onQueryChange({
          search: query,
          page: 1,
          pageSize: serverData.pageSize,
          sorts,
          filters,
          filterLogic,
          sensitive,
        }),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [
    query,
    serverData?.search,
    serverData?.pageSize,
    serverData?.onQueryChange,
    sorts,
    filters,
    filterLogic,
    sensitive,
  ]);
  useEffect(() => {
    const update = () =>
      setLocale(localStorage.getItem("aierp.locale") === "en" ? "en" : "tr");
    window.addEventListener("aierp:localechange", update);
    return () => window.removeEventListener("aierp:localechange", update);
  }, []);
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  // Call sites may provide a complete <table> or its <thead>/<tbody> sections
  // directly. Normalize both forms before enhancing the grid; rendering section
  // elements outside a table makes browsers collapse the columns unpredictably.
  const tableChildren = tableElement
    ? Children.toArray(tableElement.props.children)
    : Children.toArray(children);
  const thead = tableChildren.find(
    (node) => asElement(node) && node.type === "thead",
  ) as ReactElement<any> | undefined;
  const tbody = tableChildren.find(
    (node) => asElement(node) && node.type === "tbody",
  ) as ReactElement<any> | undefined;
  const headNodes = thead ? Children.toArray(thead.props.children) : [];
  const explicitHeadRows = headNodes.filter(
    (node) => asElement(node) && node.type === "tr",
  ) as ReactElement<any>[];
  const headerRow = explicitHeadRows.at(-1);
  const headerCells = headerRow
    ? (Children.toArray(headerRow.props.children).filter(
        isCell,
      ) as ReactElement<any>[])
    : [];
  const headerComplex = headNodes.some(
    (node) => asElement(node) && node.type !== "tr",
  );
  const columns = headerCells.map((cell, index) => ({
    index,
    label: String(cell.props["aria-label"] || textOf(cell.props.children)).trim() || `${labels.row} ${index + 1}`,
    utility: cell.props["data-grid-utility"] === true || cell.props["data-grid-utility"] === "menu",
    dedicatedMenu: cell.props["data-grid-utility"] === "menu",
  }));
  const utilityColumn = columns.find((column) => column.utility)?.index;
  const configurableColumns = columns.filter((column) => !column.dedicatedMenu);
  const queryColumns = pageToolsRef ? configurableColumns : columns;
  const rows: Row[] = tbody
    ? Children.toArray(tbody.props.children).flatMap((node, sourceIndex) => {
        if (!asElement(node) || node.type !== "tr") return [];
        const rowElement = node as ReactElement<any>;
        const cells = Children.toArray(rowElement.props.children).filter(
          isCell,
        ) as ReactElement<any>[];
        if (
          cells.some((cell) => Number(cell.props.colSpan || 1) > 1) ||
          cells.length === 0
        )
          return [];
        return [
          {
            element: rowElement,
            key: stableRowKey(rowElement.key, sourceIndex),
            sourceIndex,
            cells,
          },
        ];
      })
    : [];
  const cellText = (row: Row, index: number) =>
    editedValues[row.key]?.[index] ?? textOf(row.cells[index]?.props.children);
  // A composed display cell can opt in to sorting by its raw number or identifier.
  const sortText = (row: Row, index: number) => {
    const raw = row.cells[index]?.props["data-grid-sort-value"];
    return editedValues[row.key]?.[index] ?? (typeof raw === "number" || typeof raw === "string" ? String(raw) : cellText(row, index));
  };
  const specialRows: ReactElement<any>[] = tbody
    ? Children.toArray(tbody.props.children).flatMap((node) => {
        if (!asElement(node) || node.type !== "tr") return [];
        const rowElement = node as ReactElement<any>;
        const rowCells = Children.toArray(rowElement.props.children).filter(
          isCell,
        );
        return rowCells.length === 0 ||
          rowCells.some((cell) => Number(cell.props.colSpan || 1) > 1)
          ? [rowElement]
          : [];
      })
    : [];
  const columnOrder = useMemo(() => {
    const valid = settings.order.filter(
      (index, i) =>
        index < columns.length && settings.order.indexOf(index) === i,
    );
    const order = [
      ...valid,
      ...columns.map((x) => x.index).filter((index) => !valid.includes(index)),
    ];
    // The row menu stays last, even if an older layout saved it elsewhere.
    return utilityColumn === undefined ? order : [...order.filter((index) => index !== utilityColumn), utilityColumn];
  }, [settings.order, columns.length, utilityColumn]);
  // Previously saved layouts could hide the menu when it was still in the column chooser.
  const effectiveHidden = (value: GridSettings) => {
    if (!value.hiddenSet) return initialHidden ?? value.hidden;
    const pending = pendingHiddenDefaults(value);
    return pending.length ? [...new Set([...value.hidden, ...pending])] : value.hidden;
  };
  const hiddenIndexes = effectiveHidden(settings).filter((index) => !columns[index]?.dedicatedMenu);
  const visibleColumns = columnOrder.filter(
    (index) => !hiddenIndexes.includes(index) || !!inlineDraftRow?.requiredColumns.includes(index),
  );
  const filterEntries = Object.entries(filters).filter(
    ([, rule]) => rule.value || rule.valueTo,
  );
  const filteredRows = serverData
    ? rows
    : rows.filter((row) => {
        const values = columns.map((col) => cellText(row, col.index));
        if (
          query &&
          !values.some((value) =>
            normalized(value, sensitive, locale).includes(
              normalized(query, sensitive, locale),
            ),
          )
        )
          return false;
        if (filterEntries.length) {
          const results = filterEntries.map(([index, rule]) =>
            applyRule(cellText(row, Number(index)), rule, sensitive, locale),
          );
          if (filterLogic === "and" && !results.every(Boolean)) return false;
          if (filterLogic === "or" && !results.some(Boolean)) return false;
        }
        return true;
      });
  const sortedRows = useMemo(() => {
    const copy = [...filteredRows];
    if (serverData || !sorts.length) return copy;
    return copy.sort((a, b) => {
      for (const rule of sorts) {
        const result = compareValues(
          sortText(a, rule.index),
          sortText(b, rule.index),
          locale,
        );
        if (result) return rule.direction === "asc" ? result : -result;
      }
      return a.sourceIndex - b.sourceIndex;
    });
  }, [filteredRows, sorts, locale, serverData, editedValues]);
  const pageSize = serverData?.pageSize || fixedPageSize || settings.pageSize,
    totalRows = serverData?.total ?? sortedRows.length,
    pageCount = Math.max(1, Math.ceil(totalRows / pageSize)),
    currentPage = serverData?.page ?? Math.min(page, pageCount),
    start = (currentPage - 1) * pageSize,
    pageRows =
      serverData || externalPagination
        ? sortedRows
        : sortedRows.slice(start, start + pageSize),
    pageSizeOptions = serverData
      ? [10, 25, 50, 100].filter(
          (value) => value <= (serverData.maxPageSize || 100),
        )
      : [10, 25, 50, 100, 250, 500, 1000];
  useEffect(() => {
    if (!rows.length || pivotDefaultsKey.current === storageKey) return;
    const numericColumn = columns.find(({ index }) => rows.some((row) => {
      const value = cellText(row, index).trim().replace(/\./g, "").replace(",", ".");
      return /^-?\d+(?:\.\d+)?$/.test(value);
    }));
    if (numericColumn) {
      setPivotValue(numericColumn.index);
      setPivotAggregate("sum");
    } else {
      setPivotAggregate("count");
    }
    pivotDefaultsKey.current = storageKey;
  }, [rows.length, columns.length, storageKey]);
  const visiblePageKeys = pageRows.map((row) => row.key),
    allPageSelected =
      visiblePageKeys.length > 0 &&
      visiblePageKeys.every((key) => selected.has(key));
  const selectedRows = filteredRows.filter((row) => selected.has(row.key));
  const selectedKeySignature = selectedRows.map((row) => row.key).join("|");
  useEffect(() => {
    onSelectionChange?.(selectedKeySignature ? selectedKeySignature.split("|") : []);
  }, [onSelectionChange, selectedKeySignature]);
  // Legacy selection is a checkbox inside the first cell; `selectable` replaces it with its own column.
  const inlineSelection = enableRowSelection && !selectable,
    selectionEnabled = enableRowSelection || selectable,
    selectColumns = selectable ? 1 : 0,
    selectColumnWidth = workspaceSettings ? WORKSPACE_SELECTION_COLUMN_WIDTH : legacySelectColumnWidth,
    selectedPageKeys = visiblePageKeys.filter((key) => selected.has(key)),
    somePageSelected = selectedPageKeys.length > 0 && !allPageSelected;
  // A row the page marks as its current record (aria-current / aria-selected) is the keyboard's starting row
  // until the user moves or clicks.
  const pageMarkedKey = selectable
      ? pageRows.find((row) =>
          [true, "true"].includes(
            row.element.props["aria-current"] ?? row.element.props["aria-selected"],
          ),
        )?.key ?? null
      : null,
    currentControlled = currentRowKey !== undefined,
    activeKey = currentControlled ? currentRowKey : (currentKey ?? pageMarkedKey);
  const currentRowChangeRef = useRef(onCurrentRowChange);
  currentRowChangeRef.current = onCurrentRowChange;
  useEffect(() => {
    if (selectable && !currentControlled) currentRowChangeRef.current?.(activeKey);
  }, [activeKey, selectable, currentControlled]);
  /** Arrow / click target row: kept by the grid, or (controlled) requested from the page. */
  function makeCurrent(key: string) {
    if (!currentControlled) setCurrentKey(key);
    else if (key !== currentRowKey) currentRowChangeRef.current?.(key);
  }
  const visibleRowsChangeRef = useRef(onVisibleRowsChange);
  visibleRowsChangeRef.current = onVisibleRowsChange;
  const visibleRowsSignature = visiblePageKeys.join("\u0000");
  useEffect(() => {
    visibleRowsChangeRef.current?.(visibleRowsSignature ? visibleRowsSignature.split("\u0000") : []);
  }, [visibleRowsSignature]);
  // `selectable` keeps the selection to the visible page: a page, page size, search, filter or sort change
  // clears it, and keys that leave the row set (refresh, external pagination) are dropped. Layout effects, so a
  // stale selection never paints for a frame.
  const viewSignature = selectable
    ? JSON.stringify([
        currentPage,
        pageSize,
        query,
        filters,
        filterLogic,
        sorts,
        sensitive,
      ])
    : "";
  const selectionResetRef = useRef(selectionResetKey);
  useLayoutEffect(() => {
    if (selectionResetRef.current === selectionResetKey) return;
    selectionResetRef.current = selectionResetKey;
    setSelected((current) => current.size ? new Set() : current);
    setCurrentKey(null);
    setPage(1);
  }, [selectionResetKey]);
  const viewSignatureRef = useRef(viewSignature);
  useLayoutEffect(() => {
    if (viewSignatureRef.current === viewSignature) return;
    viewSignatureRef.current = viewSignature;
    if (!selectable) return;
    setSelected((current) => (current.size ? new Set() : current));
    setCurrentKey(null);
  }, [viewSignature, selectable]);
  const pageKeySignature = selectable ? JSON.stringify(visiblePageKeys) : "";
  useLayoutEffect(() => {
    if (!selectable) return;
    const keys = new Set<string>(JSON.parse(pageKeySignature));
    setSelected((current) => {
      const kept = [...current].filter((key) => keys.has(key));
      return kept.length === current.size ? current : new Set(kept);
    });
    setCurrentKey((current) => (current !== null && !keys.has(current) ? null : current));
  }, [pageKeySignature, selectable]);
  const virtualized = pageRows.length > 180;
  const [virtualRowSize, setVirtualRowSize] = useState<{ density: GridSettings["density"]; height: number }>();
  // The token sizes give the initial estimate. Real controls and line heights can make the row taller.
  const singleLineMinimum = settings.density === "compact" ? 26 : settings.density === "comfortable" ? 39 : 35;
  const rowHeight = virtualRowSize?.density === settings.density ? virtualRowSize.height : singleLineMinimum;
  useLayoutEffect(() => {
    if (!virtualized) return;
    const row = scrollRef.current?.querySelector<HTMLTableRowElement>("tbody > tr[data-grid-row]");
    if (!row) return;
    const measure = () => {
      const height = row.getBoundingClientRect().height;
      if (height > 0) {
        setVirtualRowSize((last) => last?.density === settings.density && last.height === height ? last : { density: settings.density, height });
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [virtualized, settings.density]);
  const virtualStart = virtualized
      ? Math.max(
          0,
          Math.min(
            Math.max(0, pageRows.length - 1),
            Math.floor(scrollTop / rowHeight) - 8,
          ),
        )
      : 0,
    virtualEnd = virtualized
      ? Math.min(
          pageRows.length,
          virtualStart + Math.ceil(540 / rowHeight) + 16,
        )
      : pageRows.length,
    renderPageRows = pageRows.slice(virtualStart, virtualEnd);
  const pivotData = useMemo(() => {
    if (columns.length < 2)
      return {
        headers: [] as string[],
        rows: [] as { label: string; values: Record<string, number> }[],
      };
    const rowGroups = new Map<
        string,
        Map<string, { sum: number; count: number }>
      >(),
      columnLabels = new Set<string>();
    for (const row of filteredRows) {
      const rowLabel = cellText(row, pivotRow) || "—",
        columnLabel = cellText(row, pivotColumn) || "—",
        raw = cellText(row, pivotValue),
        number = Number(
          raw
            .replace(/[^\d,.-]/g, "")
            .replace(/\.(?=\d{3}(?:\D|$))/g, "")
            .replace(",", "."),
        );
      columnLabels.add(columnLabel);
      if (!rowGroups.has(rowLabel)) rowGroups.set(rowLabel, new Map());
      const group = rowGroups.get(rowLabel)!,
        cell = group.get(columnLabel) || { sum: 0, count: 0 };
      cell.count++;
      if (Number.isFinite(number)) cell.sum += number;
      group.set(columnLabel, cell);
    }
    const headers = [...columnLabels].sort((a, b) =>
      compareValues(a, b, locale),
    );
    const output = [...rowGroups.entries()]
      .sort(([a], [b]) => compareValues(a, b, locale))
      .map(([label, groups]) => ({
        label,
        values: Object.fromEntries(
          headers.map((header) => {
            const item = groups.get(header);
            return [
              header,
              !item
                ? 0
                : pivotAggregate === "count"
                  ? item.count
                  : pivotAggregate === "average"
                    ? item.sum / item.count
                    : item.sum,
            ];
          }),
        ),
      }));
    return { headers, rows: output };
  }, [
    filteredRows,
    columns.length,
    pivotRow,
    pivotColumn,
    pivotValue,
    pivotAggregate,
    locale,
    editedValues,
  ]);
  const widths = columns.map((column) =>
    Math.max(
      minimumColumnWidths?.[column.index] || 0,
      settings.widths[column.index] ||
        initialColumnWidths?.[column.index] ||
        160,
    ),
  );
  const configuredPin = (index: number) => settings.pinned[index] ?? initialPinned?.[index];
  const identityDefault = responsiveIdentityColumn !== undefined
    && visibleColumns[0] === responsiveIdentityColumn
    && visibleColumns.every(index => index === responsiveIdentityColumn || configuredPin(index) !== "left")
    && gridViewportWidth >= 480
    && gridViewportWidth - widths[responsiveIdentityColumn] - selectColumns * selectColumnWidth
      - visibleColumns.filter(index => index === utilityColumn || configuredPin(index) === "right")
        .reduce((sum, index) => sum + widths[index], 0) >= 240;
  function pinnedSide(index: number): "left" | "right" | undefined {
    if (index === utilityColumn) return "right";
    const side = configuredPin(index);
    if (side === "left" || side === "right") return side;
    if (side === "none") return undefined;
    return identityDefault && index === responsiveIdentityColumn ? "left" : undefined;
  }
  // A 100% table stretches even a width/maxWidth-constrained checkbox column. Put spare pixels in
  // data columns explicitly, leaving the selection and row-action columns fixed. Use those same
  // painted widths for sticky offsets and drag start, but never save the calculated stretch.
  const displayWidths = [...widths];
  const naturalTableWidth = selectColumns * selectColumnWidth + visibleColumns.reduce((sum, index) => sum + widths[index], 0);
  if (sizeColumnsToFrame && gridViewportWidth > naturalTableWidth) {
    const unpinned = visibleColumns.filter(index => !columns[index]?.utility && !pinnedSide(index));
    const automaticallySized = unpinned.filter(index => settings.widths[index] === undefined);
    const expandable = automaticallySized.length ? automaticallySized : unpinned.length ? unpinned : visibleColumns.filter(index => !columns[index]?.utility);
    const totalWeight = expandable.reduce((sum, index) => sum + widths[index], 0);
    const spare = gridViewportWidth - naturalTableWidth;
    let weight = 0;
    for (const index of expandable) {
      const before = Math.floor(spare * weight / totalWeight);
      weight += widths[index];
      displayWidths[index] += Math.floor(spare * weight / totalWeight) - before;
    }
  }
  const paintedTableWidth = selectColumns * selectColumnWidth + visibleColumns.reduce((sum, index) => sum + displayWidths[index], 0);
  function pinStyle(index: number): CSSProperties {
    const side = pinnedSide(index);
    if (!side) return {};
    if (side === "left") {
      const offset = visibleColumns
        .filter(
          (column) =>
            column !== index &&
            pinnedSide(column) === "left" &&
            visibleColumns.indexOf(column) < visibleColumns.indexOf(index),
        )
        .reduce(
          (sum, column) => sum + (displayWidths[column] || 160),
          selectColumns * selectColumnWidth,
        );
      return { position: "sticky", left: offset, zIndex: 3 };
    }
    const offset = visibleColumns
      .filter(
        (column) =>
          pinnedSide(column) === "right" &&
          visibleColumns.indexOf(column) > visibleColumns.indexOf(index),
      )
      .reduce((sum, column) => sum + (displayWidths[column] || 160), 0);
    return { position: "sticky", right: offset, zIndex: 3 };
  }
  function cellStyle(index: number, isHeader = false): CSSProperties {
    return {
      width: displayWidths[index],
      minWidth: displayWidths[index],
      ...(fillColumns ? {} : { maxWidth: displayWidths[index] }),
      ...pinStyle(index),
      // In the workbench, pinned data cells use the same appearance (including row selection) as the rest of the grid.
      ...(pinnedSide(index) && !workspaceSettings
        ? { background: "var(--erp-surface, #fff)" }
        : {}),
      ...(isHeader ? { ...(columns[index]?.dedicatedMenu ? { top: "auto" } : {}), zIndex: pinnedSide(index) ? 5 : 4 } : {}),
      ...(pinnedSide(index) && isHeader
        ? { background: "var(--erp-surface-soft, #f4f6f9)" }
        : {}),
    };
  }
  function getOperatorLabel(value: Operator) {
    return labels[value];
  }
  function resetScroll() {
    setScrollTop(0);
    scrollRef.current?.scrollTo({ top: 0 });
  }
  function canSort(index: number) {
    return !columns[index]?.utility && (!serverData || (serverData.supported?.sorting !== false &&
      (!serverData.sortableColumns || serverData.sortableColumns.includes(index))));
  }
  function toggleSort(index: number, event: ReactMouseEvent) {
    if (!canSort(index)) return;
    const existing = sorts.find((rule) => rule.index === index);
    const next: SortRule | null = workspaceSettings && existing?.direction === "desc"
      ? null
      : { index, direction: existing?.direction === "asc" ? "desc" : "asc" };
    const updated = serverData || !event.shiftKey
      ? next ? [next] : []
      : existing
        ? sorts.flatMap((rule) => rule.index === index ? next ? [next] : [] : [rule])
        : next ? [...sorts, next] : sorts;
    setPage(1);
    setSorts(updated);
    resetScroll();
    remoteQuery({ sorts: updated, page: 1 });
  }
  function beginResize(index: number, event: ReactPointerEvent) {
    event.preventDefault();
    event.stopPropagation();
    resizeRef.current = {
      index,
      startX: event.clientX,
      startWidth: displayWidths[index] || 160,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function resizeMove(event: ReactPointerEvent) {
    const current = resizeRef.current;
    if (!current) return;
    setSettings((previous) => ({
      ...previous,
      widths: {
        ...previous.widths,
        [current.index]: Math.max(
          72,
          Math.min(640, current.startWidth + event.clientX - current.startX),
        ),
      },
    }));
  }
  function finishResize(event: ReactPointerEvent) {
    resizeRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {}
  }
  function moveColumn(from: number, to: number, side: ColumnDropMarker["side"] = "before") {
    if (from === to || headerComplex || from === utilityColumn || to === utilityColumn ||
      !columnOrder.includes(from) || !columnOrder.includes(to)) return;
    const order = columnOrder.filter((index) => index !== from);
    order.splice(order.indexOf(to) + (side === "after" ? 1 : 0), 0, from);
    if (!order.every((index, position) => columnOrder[position] === index)) {
      setSettings((current) => ({ ...current, order }));
    }
  }
  function clearColumnDrag() {
    dragColumnRef.current = null;
    setColumnDropMarker(null);
  }
  function getColumnDropMarker(index: number, event: ReactDragEvent): ColumnDropMarker | null {
    if (dragColumnRef.current === null || dragColumnRef.current === index) return null;
    if (columns[index]?.utility) return null;
    const rect = event.currentTarget.getBoundingClientRect();
    const side = event.clientX < rect.left + rect.width / 2 ? "before" : "after";
    return { target: index, side, x: side === "before" ? rect.left : rect.right, y: rect.top, height: rect.height };
  }
  function toggleColumn(index: number) {
    setSettings((current) => {
      const base = effectiveHidden(current);
      return {
        ...current,
        hiddenSet: true,
        hiddenDefaultsKey: newlyHiddenDefaults?.key ?? current.hiddenDefaultsKey,
        hidden: base.includes(index) ? base.filter((x) => x !== index) : [...base, index],
      };
    });
  }
  function setPin(index: number, value: "left" | "right" | null) {
    if (index === utilityColumn) return;
    setSettings((current) => {
      const pinned = { ...current.pinned };
      if (value) pinned[index] = value;
      else if (initialPinned?.[index] || index === responsiveIdentityColumn) pinned[index] = "none";
      else delete pinned[index];
      return { ...current, pinned };
    });
  }
  function selectCellStyle(isHeader: boolean): CSSProperties {
    return {
      width: selectColumnWidth,
      minWidth: selectColumnWidth,
      maxWidth: selectColumnWidth,
      position: "sticky",
      left: 0,
      zIndex: isHeader ? 6 : 3,
    };
  }
  function toggleRow(key: string, checked = !selected.has(key)) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  }
  function selectPage() {
    setSelected((current) => new Set([...current, ...visiblePageKeys]));
  }
  function clearSelection() {
    setSelected((current) => (current.size ? new Set() : current));
  }
  function moveCurrentRow(step: 1 | -1) {
    if (!visiblePageKeys.length) return;
    const at = activeKey === null ? -1 : visiblePageKeys.indexOf(activeKey),
      index =
        at < 0
          ? step > 0
            ? 0
            : visiblePageKeys.length - 1
          : Math.max(0, Math.min(visiblePageKeys.length - 1, at + step));
    makeCurrent(visiblePageKeys[index]);
    const container = scrollRef.current;
    // Focus left on a row checkbox (after a click) would make Space toggle that row instead of the current one.
    if (
      container &&
      document.activeElement !== container &&
      container.contains(document.activeElement)
    )
      container.focus({ preventScroll: true });
    const element = container?.querySelector<HTMLElement>(
      `tbody > tr[data-grid-row="${index}"]`,
    );
    if (element) element.scrollIntoView?.({ block: "nearest" });
    else if (container) container.scrollTop = index * rowHeight;
  }
  /** `selectable` keys while focus is inside the grid: arrows move the current row, Space toggles it,
   * Ctrl+A selects the visible page, Esc clears the selection. */
  function handleSelectionKey(event: React.KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    // Typing stays native (a row checkbox is not typing, but Space on it toggles natively).
    if (target.closest('textarea,select,[contenteditable="true"],input:not([type="checkbox"])'))
      return;
    // An open row menu ("⋯" details / role=menu) keeps its own arrow and Space handling.
    if (target.closest('details[open],[role="menu"]')) return;
    const grid = event.currentTarget,
      modals = openModals();
    if (modals.length && !modals.some((modal) => modal.contains(grid))) return;
    if (event.altKey) return;
    if (event.ctrlKey || event.metaKey) {
      if (event.shiftKey || (event.key !== "a" && event.key !== "A")) return;
      event.preventDefault();
      selectPage();
      return;
    }
    if (event.key === "Escape") {
      if (!selected.size) return;
      event.preventDefault();
      event.stopPropagation();
      clearSelection();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (event.shiftKey || !visiblePageKeys.length) return;
      event.preventDefault();
      moveCurrentRow(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === " ") {
      if (
        activeKey === null ||
        target.closest('input,button,a[href],summary,[role="button"]')
      )
        return;
      event.preventDefault();
      toggleRow(activeKey);
    }
  }
  function togglePageSelection() {
    setSelected((current) => {
      const next = new Set(current);
      if (allPageSelected) visiblePageKeys.forEach((key) => next.delete(key));
      else visiblePageKeys.forEach((key) => next.add(key));
      return next;
    });
  }
  function csvCell(value: string) {
    const safe = /^[\s\uFEFF]*[=+\-@]/u.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  }
  function exportCsv() {
    const exportColumns = visibleColumns.filter((index) => !["işlemler", "actions"].includes((columns[index]?.label || "").trim().toLocaleLowerCase("tr-TR")));
    const exportRows = selectedRows.length
      ? selectedRows
      : serverData
        ? rows
        : sortedRows;
    const output = [
      exportColumns
        .map((index) => csvCell(columns[index]?.label || ""))
        .join(","),
      ...exportRows.map((row) =>
        exportColumns.map((index) => csvCell(cellText(row, index))).join(","),
      ),
    ].join("\r\n");
    const blob = new Blob(["\uFEFF", output], {
        type: "text/csv;charset=utf-8",
      }),
      url = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = url;
    link.download = `${tableClass.replace(/[^a-z0-9-]+/gi, "-") || "grid"}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  // Refreshed after every render so the page always calls the export over the current rows.
  useLayoutEffect(() => {
    if (!exportActionsRef) return;
    exportActionsRef.current = { exportExcel, exportCsv, clearSelection, visibleColumnIndexes: () => visibleColumns };
  });
  useLayoutEffect(() => {
    if (!exportActionsRef) return;
    return () => {
      exportActionsRef.current = null;
    };
  }, [exportActionsRef]);
  async function exportExcel() {
    const XLSX = await import("xlsx");
    const exportColumns = visibleColumns.filter((index) => !["işlemler", "actions"].includes((columns[index]?.label || "").trim().toLocaleLowerCase("tr-TR")));
    const exportRows = selectedRows.length
      ? selectedRows
      : serverData
        ? rows
        : sortedRows;
    const data = [
      exportColumns.map((index) => columns[index]?.label || ""),
      ...exportRows.map((row) =>
        exportColumns.map((index) => cellText(row, index)),
      ),
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet(data),
      "Veriler",
    );
    XLSX.writeFileXLSX(
      workbook,
      `${tableClass.replace(/[^a-z0-9-]+/gi, "-") || "grid"}.xlsx`,
    );
  }
  async function readExcel(_file: File) {
    if (!excelImportEnabled) setImportError(labels.importDisabled);
  }
  async function applyImport() {
    if (!excelImportEnabled) setImportError(labels.importDisabled);
  }
  function plainText(value: ReactNode): boolean {
    return (
      Boolean(onEditRows) &&
      (typeof value === "string" ||
        typeof value === "number" ||
        (Array.isArray(value) &&
          value.every(
            (item) =>
              typeof item === "string" ||
              typeof item === "number" ||
              item === null,
          )))
    );
  }
  function commitCell(key: string, column: number, value: string) {
    setUndoHistory((history) => [...history.slice(-19), editedValues]);
    setEditedValues((current) => ({
      ...current,
      [key]: { ...current[key], [column]: value },
    }));
    setEditingCell(null);
  }
  function undoEdit() {
    const previous = undoHistory[undoHistory.length - 1];
    if (!previous) return;
    setEditedValues(previous);
    setUndoHistory((history) => history.slice(0, -1));
    setEditError("");
  }
  function applyBatch() {
    if (!selected.size) return;
    setUndoHistory((history) => [...history.slice(-19), editedValues]);
    setEditedValues((current) => {
      const next = { ...current };
      for (const key of selected)
        next[key] = { ...next[key], [batchColumn]: batchValue };
      return next;
    });
    setBatchOpen(false);
    setBatchValue("");
  }
  async function saveEdits() {
    if (!onEditRows) {
      setEditError(
        locale === "en"
          ? "Saving edits is not configured for this list."
          : "Bu liste için düzenlemeleri kaydetme bağlantısı yapılandırılmamış.",
      );
      return;
    }
    setEditBusy(true);
    setEditError("");
    try {
      await onEditRows(
        Object.entries(editedValues).map(([key, values]) => ({
          key,
          values: Object.fromEntries(
            Object.entries(values).map(([index, value]) => [
              columns[Number(index)]?.label || index,
              value,
            ]),
          ),
        })),
      );
      setEditedValues({});
      setUndoHistory([]);
    } catch (error) {
      setEditError((error as Error).message || String(error));
    } finally {
      setEditBusy(false);
    }
  }
  function updateFilter(index: number, key: keyof FilterRule, value: string) {
    const updated = {
      ...filters,
      [index]: {
        operator: filters[index]?.operator || "contains",
        value: filters[index]?.value || "",
        valueTo: filters[index]?.valueTo || "",
        [key]: value,
      },
    };
    setPage(1);
    setFilters(updated);
    resetScroll();
    remoteQuery({ filters: updated, page: 1 });
  }
  function replaceFilters(updated: Record<number, FilterRule>, clearSearch = false) {
    setFilters(updated);
    if (clearSearch) setQuery("");
    setPage(1);
    resetScroll();
    remoteQuery({ filters: updated, ...(clearSearch ? { search: "" } : {}), page: 1 });
  }
  function removeFilter(index: number) {
    const updated = { ...filters };
    delete updated[index];
    replaceFilters(updated);
  }
  function focusFilterTool() {
    if (pageToolsRef && !fullscreen && focusPageTools) { focusPageTools(); return; }
    toolbarRef.current?.querySelector<HTMLElement>(toolsCollapsed ? ".advanced-grid-view-trigger" : ".advanced-grid-filters-menu > summary")?.focus();
  }
  function goPage(next: number) {
    const target = Math.max(1, Math.min(pageCount, next));
    resetScroll();
    if (serverData) remoteQuery({ page: target });
    else setPage(target);
  }
  function updateQuery(value: string) {
    setQuery(value);
    setPage(1);
    resetScroll();
  }
  function updatePageSize(value: number) {
    setSettings((current) => ({ ...current, pageSize: value }));
    setPage(1);
    if (serverData) remoteQuery({ page: 1, pageSize: value });
  }
  function updateSortFromHeader(index: number, event: ReactMouseEvent) {
    toggleSort(index, event);
  }

  // Collapse the grid tools into the "Görünüm" menu when they don't fit on the toolbar line.
  // Each check briefly lays the toolbar out with every tool inline (class removed, layout read,
  // class restored in the same frame, so nothing flickers) and collapses if anything wrapped.
  const externalToolbar = !fullscreen && !!toolbarContainer;
  const hasGridTable = Boolean(thead && tbody);
  // List pages (ListPageHeader) expose an export slot in the page's action row. The grid whose tools
  // live in that page's toolbar moves XLSX/CSV there; the first grid to claim the slot owns it.
  const [exportSlot, setExportSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!externalToolbar || hideExport || !toolbarContainer) {
      setExportSlot(null);
      return;
    }
    const slot = toolbarContainer
      .closest(".list-v2")
      ?.querySelector<HTMLElement>(".list-v2-heading .list-v2-export-slot");
    if (!slot || (slot.dataset.gridOwner && slot.dataset.gridOwner !== storageKey)) {
      setExportSlot(null);
      return;
    }
    slot.dataset.gridOwner = storageKey;
    setExportSlot(slot);
    return () => {
      if (slot.dataset.gridOwner === storageKey) delete slot.dataset.gridOwner;
    };
  }, [externalToolbar, hideExport, toolbarContainer, storageKey]);
  const exportInHeader = Boolean(exportSlot);
  useEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar) return;
    if ((pageToolsRef && !fullscreen) || wrapToolbarTools || (workspaceSettings && !fullscreen && !retainWorkspaceToolbar)) {
      toolbar.classList.remove(collapsedToolsClass);
      setToolsCollapsed(false);
      return;
    }
    let frame = 0;
    const measure = () => {
      frame = 0;
      const row = findToolbarRow(toolbar, externalToolbar);
      toolbar.classList.remove(collapsedToolsClass);
      const wraps = toolbarWraps(toolbar, row);
      toolbar.classList.toggle(collapsedToolsClass, wraps);
      setToolsCollapsed(wraps);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    const resizeObserver = new ResizeObserver(schedule);
    const observeRow = () => {
      resizeObserver.disconnect();
      const row = findToolbarRow(toolbar, externalToolbar);
      resizeObserver.observe(toolbar);
      if (row !== toolbar) {
        resizeObserver.observe(row);
        Array.from(row.children).forEach((child) => resizeObserver.observe(child));
      }
      schedule();
    };
    // Chips or other items added to the page row change the room left for the tools.
    const mutationObserver = new MutationObserver(observeRow);
    const row = findToolbarRow(toolbar, externalToolbar);
    if (row !== toolbar) mutationObserver.observe(row, { childList: true });
    observeRow();
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [toolbarContainer, fullscreen, externalToolbar, hideExport, exportInHeader, locale, hasGridTable, wrapToolbarTools, workspaceSettings, retainWorkspaceToolbar, pageToolsRef]);
  useEffect(() => {
    if (!toolsCollapsed) setViewMenuOpen(false);
  }, [toolsCollapsed]);
  useLayoutEffect(() => {
    if (!viewMenuOpen) return;
    const place = () => {
      const rect = viewButtonRef.current?.getBoundingClientRect();
      if (!rect) return;
      setViewMenuPosition({
        top: Math.round(rect.bottom + 6),
        right: Math.max(8, Math.round(document.documentElement.clientWidth - rect.right)),
      });
    };
    place();
    viewMenuRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]')
      ?.focus();
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        (viewMenuRef.current?.contains(target) ||
          viewButtonRef.current?.contains(target))
      )
        return;
      setViewMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      setViewMenuOpen(false);
      viewButtonRef.current?.focus();
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer, true);
    document.addEventListener("keydown", closeOnEscape, true);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer, true);
      document.removeEventListener("keydown", closeOnEscape, true);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [viewMenuOpen]);
  function moveViewMenuFocus(event: React.KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(
      viewMenuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [],
    );
    if (!items.length) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    if (event.key === "ArrowDown") next = (current + 1) % items.length;
    else if (event.key === "ArrowUp") next = (current - 1 + items.length) % items.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    else if (event.key === "Tab") {
      setViewMenuOpen(false);
      return;
    }
    if (next < 0) return;
    event.preventDefault();
    items[next].focus();
  }
  /** Opens one of the existing filter / column panels from the collapsed menu. */
  function openToolPanel(menu: HTMLDetailsElement | null) {
    setViewMenuOpen(false);
    if (!menu) return;
    menu.open = true;
    window.requestAnimationFrame(() =>
      menu
        .querySelector<HTMLElement>(
          ".advanced-grid-popover select, .advanced-grid-popover input, .advanced-grid-popover button",
        )
        ?.focus(),
    );
  }
  function runViewMenuAction(action: () => void) {
    setViewMenuOpen(false);
    viewButtonRef.current?.focus();
    action();
  }
  const densityOrder: GridSettings["density"][] = ["compact", "normal", "comfortable"];

  if (!thead || !tbody)
    return (
      <div className={`advanced-grid ${fullscreen ? "is-fullscreen" : ""}`}>
        <div className="advanced-grid-fallback">{children}</div>
      </div>
    );
  const renderedHeadRows = headNodes.map((node, nodeIndex) => {
    if (
      selectable &&
      asElement(node) &&
      node.type === "tr" &&
      nodeIndex !== headNodes.indexOf(headerRow!)
    ) {
      const groupRow = node as ReactElement<any>;
      // Upper header rows (column groups) get a filler cell so they stay aligned with the selection column.
      return cloneElement(
        groupRow,
        {},
        <th
          className="advanced-grid-select-cell"
          aria-hidden="true"
          style={selectCellStyle(true)}
        />,
        groupRow.props.children,
      );
    }
    if (
      !asElement(node) ||
      node.type !== "tr" ||
      nodeIndex !== headNodes.indexOf(headerRow!)
    )
      return node;
    const headerElement = node as ReactElement<any>;
    const raw = Children.toArray(headerElement.props.children).filter(
      isCell,
    ) as ReactElement<any>[];
    return cloneElement(
      headerElement,
      {},
      <>
        {selectable && (
          <th
            className="advanced-grid-select-cell"
            style={selectCellStyle(true)}
          >
            <input
              type="checkbox"
              className="nx-check"
              aria-label={labels.selectAllPage}
              aria-checked={somePageSelected ? "mixed" : undefined}
              ref={(input) => {
                if (input) input.indeterminate = somePageSelected;
              }}
              checked={allPageSelected}
              disabled={!visiblePageKeys.length}
              onChange={togglePageSelection}
            />
          </th>
        )}
        {visibleColumns.map((index) => {
          const cell = raw[index];
          if (!cell) return null;
          const sort = canSort(index) ? sorts.find((rule) => rule.index === index) : undefined,
            column = columns[index],
            isFirst = index === visibleColumns[0],
            hasSortButton = canSort(index) && typeof cell.props.children === "string" && !cell.props.onClick;
          const content = (
            <>
              {isFirst && inlineSelection && (
                <span className="advanced-grid-master">
                  <input
                    type="checkbox"
                    aria-label={labels.selectAll}
                    checked={allPageSelected}
                    onClick={(event) => event.stopPropagation()}
                    onChange={togglePageSelection}
                  />
                </span>
              )}
              <span className="advanced-grid-heading">
                {hasSortButton ? (
                  <button
                    className="advanced-grid-sort"
                    type="button"
                    onClick={(event) => { event.stopPropagation(); updateSortFromHeader(index, event); }}
                  >
                    <span>{cell.props.children}</span>
                    {!sort && <ChevronsUpDown size={12} aria-hidden="true" />}
                    {sort && <small aria-hidden="true">{sort.direction === "asc" ? "↑" : "↓"}{sorts.length > 1 ? sorts.indexOf(sort) + 1 : ""}</small>}
                  </button>
                ) : <span>{cell.props.children}</span>}
                {sort && !hasSortButton && (
                  <small aria-hidden="true">
                    {sort.direction === "asc" ? "↑" : "↓"}
                    {sorts.length > 1 ? sorts.indexOf(sort) + 1 : ""}
                  </small>
                )}
              </span>
            </>
          );
          return cloneElement(
            cell,
            {
              className: [
                cell.props.className,
                headerComplex
                  ? "advanced-grid-header-cell-complex"
                  : "advanced-grid-header-cell",
              ]
                .filter(Boolean)
                .join(" "),
              style: { ...cell.props.style, ...cellStyle(index, true) },
              scope: cell.props.scope ?? (cell.type === "th" ? "col" : undefined),
              "aria-label": cell.props["aria-label"] ?? (hasSortButton ? column?.label : undefined),
              draggable: !headerComplex && !column?.utility,
              onDragStart: (event: ReactDragEvent) => {
                if (headerComplex || column?.utility) return;
                if (workspaceSettings) {
                  dragColumnRef.current = index;
                  setColumnDropMarker(null);
                  // The native header preview covers neighbouring labels and repeats their sort icon.
                  // Keep the insertion arrows as the only overlay while moving a column.
                  if (typeof event.dataTransfer.setDragImage === "function") {
                    const empty = document.createElement("canvas");
                    empty.width = empty.height = 1;
                    event.dataTransfer.setDragImage(empty, 0, 0);
                  }
                }
                event.dataTransfer.setData("text/plain", String(index));
                event.dataTransfer.effectAllowed = "move";
              },
              onDragOver: (event: ReactDragEvent) => {
                if (headerComplex) return;
                if (!workspaceSettings) {
                  event.preventDefault();
                  return;
                }
                if (dragColumnRef.current === null) return;
                const marker = getColumnDropMarker(index, event);
                if (marker) {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                }
                setColumnDropMarker((previous) =>
                  previous && marker && previous.target === marker.target &&
                    previous.side === marker.side && previous.x === marker.x &&
                    previous.y === marker.y && previous.height === marker.height ? previous : marker,
                );
              },
              onDragLeave: workspaceSettings ? (event: ReactDragEvent) => {
                if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
                setColumnDropMarker((previous) => previous?.target === index ? null : previous);
              } : undefined,
              onDragEnd: workspaceSettings ? clearColumnDrag : undefined,
              onDrop: (event: ReactDragEvent) => {
                if (!workspaceSettings) {
                  event.preventDefault();
                  moveColumn(Number(event.dataTransfer.getData("text/plain")), index);
                  return;
                }
                const source = dragColumnRef.current;
                const marker = getColumnDropMarker(index, event);
                clearColumnDrag();
                if (source === null || !marker) return;
                event.preventDefault();
                moveColumn(source, marker.target, marker.side);
              },
              onClick: (event: ReactMouseEvent) => {
                cell.props.onClick?.(event);
                if (
                  (event.target as HTMLElement).closest(
                    "button,input,select,a,.advanced-grid-resize",
                  )
                )
                  return;
                updateSortFromHeader(index, event);
              },
              "aria-sort": sort
                ? sort.direction === "asc"
                  ? "ascending"
                  : "descending"
                : undefined,
              title: headerComplex ? undefined : column?.label || labels.asc,
            },
            content,
            <span
              className="advanced-grid-resize"
              role="separator"
              aria-orientation="vertical"
              aria-label={`${column?.label} column width`}
              onPointerDown={(event) => beginResize(index, event)}
              onPointerMove={resizeMove}
              onPointerUp={finishResize}
              onDoubleClick={() =>
                setSettings((current) => ({
                  ...current,
                  widths: { ...current.widths, [index]: 160 },
                }))
              }
            />,
          );
        })}
      </>,
    );
  });
  const renderedHead = cloneElement(thead, {}, renderedHeadRows);
  const renderedRows = renderPageRows.map((row, rowIndex) => {
    if (inlineDraftRow?.replaceKey === row.key) return null;
    const pageIndex = virtualStart + rowIndex,
      rowNumber = start + pageIndex + 1,
      checked = selected.has(row.key);
    // `selectable`: aria-selected is the checkbox. The current row is the keyboard row, or until there is one the
    // page's own marked record (pageMarkedKey), so a page's selected-record highlight is kept.
    const selectionProps = selectable
      ? {
          "aria-selected": checked,
          "aria-current": activeKey === row.key ? "true" : undefined,
          onClick: (event: ReactMouseEvent) => {
            row.element.props.onClick?.(event);
            makeCurrent(row.key);
          },
        }
      : {
          "aria-selected": enableRowSelection
            ? checked
            : row.element.props["aria-selected"],
        };
    return cloneElement(
      row.element,
      {
        ...selectionProps,
        "data-grid-row": pageIndex,
        className:
          `${row.element.props.className || ""}${selectionEnabled && checked ? " advanced-grid-row-selected" : ""}`.trim(),
      },
      <>
        {selectable && (
          <td
            className="advanced-grid-select-cell"
            style={selectCellStyle(false)}
            // Ticking a box makes the row current but is not a click on the record (the page's row click may open it).
            // With a page-owned current row (`currentRowKey`) ticking never changes the open record.
            onClick={(event) => {
              event.stopPropagation();
              if (!currentControlled) makeCurrent(row.key);
            }}
          >
            <input
              type="checkbox"
              className="nx-check"
              aria-label={`${labels.selectRow} ${rowNumber}`}
              checked={checked}
              onChange={(event) => toggleRow(row.key, event.target.checked)}
            />
          </td>
        )}
        {visibleColumns.map((index, columnPosition) => {
          const cell = row.cells[index];
          if (!cell) return null;
          const isFirst = columnPosition === 0,
            number = rowNumber,
            editable = plainText(cell.props.children),
            active =
              editingCell?.key === row.key && editingCell.column === index,
            original = editedValues[row.key]?.[index] ?? cell.props.children;
          const value = active
            ? editingCell.value
            : String(
                editedValues[row.key]?.[index] ?? textOf(cell.props.children),
              );
          const body = active ? (
            <input
              className="advanced-grid-cell-editor"
              autoFocus
              value={value}
              onChange={(event) =>
                setEditingCell((current) =>
                  current ? { ...current, value: event.target.value } : null,
                )
              }
              onBlur={() => {
                if (cancelEditRef.current) {
                  cancelEditRef.current = false;
                  return;
                }
                if (
                  editingCell?.key === row.key &&
                  editingCell.column === index
                )
                  commitCell(row.key, index, value);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
                if (event.key === "Escape") {
                  cancelEditRef.current = true;
                  setEditingCell(null);
                }
              }}
            />
          ) : (
            original
          );
          const content =
            isFirst && inlineSelection ? (
              <>
                <span className="advanced-grid-row-select">
                  <span>{number}</span>
                  <input
                    type="checkbox"
                    aria-label={`${labels.selectRow} ${number}`}
                    checked={selected.has(row.key)}
                    onChange={(event) =>
                      setSelected((current) => {
                        const next = new Set(current);
                        event.target.checked
                          ? next.add(row.key)
                          : next.delete(row.key);
                        return next;
                      })
                    }
                  />
                </span>
                {body}
              </>
            ) : (
              body
            );
          return cloneElement(
            cell,
            {
              style: { ...cell.props.style, ...cellStyle(index) },
              className:
                `${cell.props.className || ""}${pinnedSide(index) ? " advanced-grid-pinned" : ""}${editable ? " advanced-grid-editable" : ""}`.trim(),
              onDoubleClick: (event: ReactMouseEvent) => {
                cell.props.onDoubleClick?.(event);
                if (
                  !editable ||
                  (event.target as HTMLElement).closest("button,input,select,a")
                )
                  return;
                setEditingCell({
                  key: row.key,
                  column: index,
                  value: textOf(original),
                });
              },
              title: editable ? "Double click to edit" : cell.props.title,
            },
            content,
          );
        })}
      </>,
    );
  });
  // A page's own message row (one spanning cell such as "kayıt bulunamadı") counts only the page's columns; stretch
  // it over the grid's real width so the select column is covered too and the row's bottom line reaches the edge.
  const fullSpan = Math.max(1, visibleColumns.length) + selectColumns;
  const special =
    rows.length === 0
      ? specialRows.map((rowElement) => {
          const cellCount = Children.toArray(rowElement.props.children).filter(
            isCell,
          ).length;
          if (cellCount !== 1) return rowElement;
          return cloneElement(
            rowElement,
            {},
            Children.map(rowElement.props.children, (child) =>
              isCell(child)
                ? cloneElement(child as ReactElement<any>, { colSpan: fullSpan })
                : child,
            ),
          );
        })
      : [];
  const bodyChildren: ReactNode[] = renderedRows.length
    ? [
        ...(virtualStart > 0
          ? [
              <tr key="virtual-top" aria-hidden="true">
                <td
                  className="advanced-grid-virtual-spacer"
                  colSpan={Math.max(1, visibleColumns.length) + selectColumns}
                  style={{
                    height: virtualStart * rowHeight,
                    padding: 0,
                    border: 0,
                  }}
                />
              </tr>,
            ]
          : []),
        ...renderedRows,
        ...(virtualEnd < pageRows.length
          ? [
              <tr key="virtual-bottom" aria-hidden="true">
                <td
                  className="advanced-grid-virtual-spacer"
                  colSpan={Math.max(1, visibleColumns.length) + selectColumns}
                  style={{
                    height: (pageRows.length - virtualEnd) * rowHeight,
                    padding: 0,
                    border: 0,
                  }}
                />
              </tr>,
            ]
          : []),
      ]
    : special.length
      ? special.map((row) => {
          if (!workspaceSettings || embedded || serverData?.loading || clientWorkspaceFooter?.loading) return row;
          return cloneElement(row, {}, Children.map(row.props.children, (child) => {
            if (!isCell(child)) return child;
            const cell = child as ReactElement<any>;
            // Only plain data-state cells are compacted. Structured prompts, error and live-status rows retain their layout.
            if (!String(cell.props.className ?? "").split(/\s+/).includes("table-empty")
              || !cell.props.children || typeof cell.props.children !== "string"
              || row.props["aria-hidden"] || row.props.role || cell.props.role) return cell;
            return cloneElement(cell, { className: "nx-workspace-empty-cell" });
          }));
        })
      : [
          <tr key="advanced-grid-empty">
            <td
              colSpan={Math.max(1, visibleColumns.length) + selectColumns}
              className={`advanced-grid-empty${workspaceSettings && !embedded && !serverData?.loading && !clientWorkspaceFooter?.loading ? " nx-workspace-empty-cell" : ""}`}
            >
              {serverData?.loading || clientWorkspaceFooter?.loading ? labels.loading
                : workspaceSettings && !embedded && !query.trim() && !filterEntries.length && !rows.length
                  ? (locale === "en" ? "No data" : "Veri yok") : labels.noRows}
            </td>
          </tr>,
        ];
  const draftLane = inlineDraftRow && <tr key="workspace-inline-draft" className="nx-inline-row" onKeyDown={inlineDraftRow.onKeyDown}>
    {selectable && <td className="advanced-grid-select-cell" style={selectCellStyle(false)} />}
    {visibleColumns.map((index) => <td key={index} style={cellStyle(index)}
      className={pinnedSide(index) ? "advanced-grid-pinned" : undefined}>
      {inlineDraftRow.renderCell(index, index === visibleColumns.find((column) => inlineDraftRow.requiredColumns.includes(column)))}
    </td>)}
  </tr>;
  const renderedBody = cloneElement(tbody, {}, inlineDraftRow ? [draftLane, ...(rows.length ? bodyChildren : [])] : bodyChildren);
  const finalChildren = tableChildren.map((node) =>
    node === thead ? renderedHead : node === tbody ? renderedBody : node,
  );
  // In fullscreen the grid covers the page, so the toolbar must come back inside it.
  const dockSettingsInFooter = workspaceSettings && !fullscreen && !hideColumnChooser;
  const footerSettings = dockSettingsInFooter ? settingsContainer ?? clientSettingsHost : null;
  const toolbarTarget = fullscreen || (dockSettingsInFooter && !dockWorkspaceToolbar) ? null : toolbarContainer ?? null;
  const placeToolbar = (toolbar: ReactElement) =>
    toolbarTarget ? createPortal(toolbar, toolbarTarget) : dockSettingsInFooter && !embedded && !retainWorkspaceToolbar ? null : toolbar;
  const pivotAllowed = !hidePivot && filteredRows.length > 0;
  useImperativeHandle(pageToolsRef, () => ({
    openFilters: () => openToolPanel(filtersMenuRef.current),
    openColumns: () => openToolPanel(columnsMenuRef.current),
    togglePivot: () => { if (pivotAllowed) setPivotOpen((value) => !value); },
    toggleFullscreen: () => setFullscreen((value) => !value),
    cycleDensity: () => setSettings((current) => ({
      ...current, density: densityOrder[(densityOrder.indexOf(current.density) + 1) % densityOrder.length],
    })),
    clearFilters: () => replaceFilters({}, true),
  }));
  useImperativeHandle(pivotToggleRef, () => () => { if (pivotAllowed) setPivotOpen((value) => !value); }, [pivotAllowed]);
  const workspaceView = settings.workspaceView ?? workspaceDefaults;
  const appearanceOptions = workspaceSettings && <div className="list-workspace-view-options">
    {([["lines", "Izgara çizgileri"], ["alternateColumns", "Dönüşümlü sütunlar"], ["striped", "Çizgili satırlar"], ["hover", "Fare üzerine geldiğinde"]] as const)
      .map(([key, label]) => <label key={key}>
        <span>{label}</span>
        <input type="checkbox" role="switch" checked={workspaceView[key]} onChange={(event) => {
          const checked = event.target.checked;
          setSettings((current) => ({ ...current, workspaceView: { ...(current.workspaceView ?? workspaceDefaults), [key]: checked } }));
        }} />
      </label>)}
  </div>;
  const densitySetting = <label className="advanced-grid-density">
    <span>{labels.density}</span>
    <select value={settings.density} onChange={(event) =>
      setSettings((current) => ({ ...current, density: event.target.value as GridSettings["density"] }))}>
      <option value="compact">{labels.compact}</option>
      <option value="normal">{labels.normal}</option>
      <option value="comfortable">{labels.comfortable}</option>
    </select>
  </label>;
  const visibleConfigurableCount = configurableColumns.filter((column) => !hiddenIndexes.includes(column.index)).length;
  const visibilityToggle = (column: typeof columns[number]) => <label key={column.index} title={column.label}>
    <input type="checkbox" checked={!hiddenIndexes.includes(column.index)}
      disabled={!hiddenIndexes.includes(column.index) && visibleConfigurableCount <= 1}
      onChange={() => toggleColumn(column.index)} />
    <span>{column.label}</span>
  </label>;
  const widthAndPin = <>
    <div className="advanced-grid-column-setting-head" aria-hidden="true">
      <span>Sütun</span><span>Genişlik (px)</span><span>Sabitle</span>
    </div>
    {configurableColumns.map((column) => (
      <div className="advanced-grid-column-setting" key={column.index}>
        {visibilityToggle(column)}
        <input className="advanced-grid-column-width" type="number"
          min={Math.max(72, minimumColumnWidths?.[column.index] || 0)}
          max="640" step="8" aria-label={column.label + " sütun genişliği piksel"}
          title="Sütun genişliği (piksel)" value={widths[column.index] || 160}
          onChange={(event) => {
            const minimum = Math.max(72, minimumColumnWidths?.[column.index] || 0);
            const nextWidth = Math.min(640, Math.max(minimum, Number(event.target.value) || minimum));
            setSettings((current) => ({ ...current, widths: { ...current.widths, [column.index]: nextWidth } }));
          }} />
        <select aria-label={column.label + " pin"} value={pinnedSide(column.index) || ""} disabled={column.utility}
          onChange={(event) => setPin(column.index, (event.target.value || null) as "left" | "right" | null)}>
          <option value="">—</option>
          <option value="left">{labels.pinLeft}</option>
          <option value="right">{labels.pinRight}</option>
        </select>
      </div>
    ))}
  </>;
  const resetGridSettings = () => setSettings(defaultSettings);
  const fitVisibleColumns = () => {
    const table = scrollRef.current?.querySelector<HTMLTableElement>("table.advanced-grid-table");
    const header = table?.tHead?.rows[0];
    if (!table || !header) return;
    const renderedRows = Array.from(table.tBodies).flatMap((body) =>
      Array.from(body.rows).filter((row) => row.hasAttribute("data-grid-row") && row.cells.length === header.cells.length));
    const range = table.ownerDocument.createRange();
    const pixels = (value: string) => Number.parseFloat(value) || 0;
    const naturalWidth = (cell: HTMLTableCellElement) => {
      // Text ranges measure intrinsic text even when the cell currently ellipsizes it.
      const textNodes = cell.ownerDocument.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      let textWidth = 0;
      while (textNodes.nextNode()) {
        range.selectNodeContents(textNodes.currentNode);
        textWidth += range.getBoundingClientRect().width;
      }
      const icons = Array.from(cell.querySelectorAll("svg"));
      const iconsWidth = icons.reduce((sum, icon) => sum + icon.getBoundingClientRect().width + 5, 0);
      const style = getComputedStyle(cell);
      return textWidth + iconsWidth + pixels(style.paddingInlineStart) + pixels(style.paddingInlineEnd) + 12;
    };
    const changes: Record<number, number> = {};
    visibleColumns.forEach((index, position) => {
      if (columns[index]?.utility) return;
      const cellIndex = selectColumns + position;
      const cells = [header.cells[cellIndex], ...renderedRows.map((row) => row.cells[cellIndex])];
      const natural = Math.max(0, ...cells.filter(Boolean).map(naturalWidth));
      const minimum = Math.max(72, minimumColumnWidths?.[index] ?? 0);
      changes[index] = Math.min(640, Math.max(minimum, Math.ceil(natural)));
    });
    setSettings((state) => ({ ...state, widths: { ...state.widths, ...changes } }));
    if (columnsMenuRef.current) {
      columnsMenuRef.current.open = false;
      if (pageToolsRef && !fullscreen && focusPageTools) focusPageTools();
      else columnsMenuRef.current.querySelector("summary")?.focus();
    }
  };
  const columnSettings = hideColumnChooser ? null : (
    <details className={footerSettings ? "advanced-grid-menu list-workspace-settings-menu" : "advanced-grid-menu"}
      data-grid-tool={!footerSettings || undefined} ref={columnsMenuRef}
      onToggle={footerSettings ? (event) => {
        if (!event.currentTarget.open) setFooterColumns(false);
      } : undefined}>
      <summary aria-label={footerSettings ? "Görünüm ayarları" : undefined} title={footerSettings ? "Görünüm ayarları" : undefined}>
        {footerSettings ? <><Settings size={16} aria-hidden="true" /><ChevronDown size={13} aria-hidden="true" /></>
          : <><Columns3 size={15} aria-hidden="true" />{labels.columns}</>}
      </summary>
      {footerSettings ? <div className="advanced-grid-popover advanced-grid-columns list-workspace-appearance">
        <header className="list-workspace-appearance-heading" data-overview={!footerColumns || undefined}><h3>{footerColumns ? "Sütunları elle düzenle" : "Görünüm ayarları"}</h3></header>
        <div className="list-workspace-appearance-body">
          <div className="list-workspace-appearance-main" hidden={footerColumns}>
            {appearanceOptions}
            {densitySetting}
            {workspaceAppearanceActions}
            <fieldset className="list-workspace-visible-columns">
              <legend>Görünen sütunlar</legend>
              <div>{configurableColumns.map(visibilityToggle)}</div>
            </fieldset>
            <button className="list-workspace-manual-columns" type="button" onClick={() => setFooterColumns(true)}>
              <SlidersHorizontal size={13} aria-hidden="true" /> Elle düzenle
            </button>
          </div>
          <div className="list-workspace-appearance-detail" hidden={!footerColumns}>
            {footerColumns && <div className="list-workspace-column-detail" role="group" aria-label="Sütun genişliği ve sabitleme">{widthAndPin}</div>}
          </div>
        </div>
        <footer className="list-workspace-appearance-actions">
          <button type="button" onClick={resetGridSettings}>Sıfırla</button>
          {footerColumns
            ? <button type="button" onClick={() => setFooterColumns(false)}><ChevronLeft size={14} aria-hidden="true" /> Görünüme dön</button>
            : <button type="button" onClick={fitVisibleColumns}><MoveHorizontal size={14} aria-hidden="true" /> Sütunları ayarla</button>}
        </footer>
      </div> : <div className="advanced-grid-popover advanced-grid-columns">
        <h3>{labels.columns}</h3>
        {appearanceOptions}
        {densitySetting}
        {widthAndPin}
        <div className="advanced-grid-filter-actions"><button type="button" onClick={resetGridSettings}>{labels.reset}</button></div>
      </div>}
    </details>
  );
  const gridCount = <span className="advanced-grid-count">
    {totalRows} {labels.rows}
    {selectedRows.length > 0 && <b>{selectedRows.length} {labels.selected}</b>}
  </span>;
  const headerExport = exportSlot
    ? createPortal(
        <>
          <button
            type="button"
            className="secondary list-v2-export-action"
            disabled={filteredRows.length === 0}
            onClick={() => void exportExcel()}
            title={labels.exportExcel}
          >
            <Download size={15} aria-hidden="true" />
            XLSX
          </button>
          {!hideCsv && (
          <button
            type="button"
            className="secondary list-v2-export-action"
            disabled={filteredRows.length === 0}
            onClick={exportCsv}
            title={labels.exportCsv}
          >
            <Download size={15} aria-hidden="true" />
            CSV
          </button>
          )}
        </>,
        exportSlot,
      )
    : null;
  const ariaLabel = tableProps["aria-label"] || tableElement?.props["aria-label"] || (locale === "en" ? "Data grid" : "Veri tablosu");
  return (
    <div
      className={`advanced-grid ${settings.density} ${fullscreen ? "is-fullscreen" : ""}`}
      data-commerce-detail={compactDetail || undefined}
      data-workspace-lines={workspaceSettings ? workspaceView.lines : undefined}
      data-workspace-columns={workspaceSettings ? workspaceView.alternateColumns : undefined}
      data-workspace-stripes={workspaceSettings ? workspaceView.striped : undefined}
      data-workspace-hover={workspaceSettings ? workspaceView.hover : undefined}
      data-server-hide-footer={
        serverData?.hideFooter || externalPagination || undefined
      }
      role="region"
      aria-label={ariaLabel}
    >
      {!hideExportCommand && <GridExportCommand run={exportExcel} />}
      {dockedExcel && createPortal(
        <button type="button" className="advanced-grid-action list-workspace-excel-action" disabled={dockedExcel.disabled || filteredRows.length === 0}
          onClick={() => void exportExcel()} title={labels.exportExcel}>
          <FileSpreadsheet size={15} aria-hidden="true" /> Excel
        </button>, dockedExcel.container)}
      {headerExport}
      {workspaceSettings && columnDropMarker && createPortal(
        <span
          aria-hidden="true"
          className="list-workspace-column-drop-marker"
          style={{ left: columnDropMarker.x, top: columnDropMarker.y, height: columnDropMarker.height }}
        />,
        document.body,
      )}
      {footerSettings && columnSettings && createPortal(columnSettings, footerSettings)}
      {!hideSearch && searchContainer && !fullscreen && createPortal(
        <label className="list-workspace-search">
          <Search size={15} aria-hidden="true" />
          <input ref={gridSearchRef} type="search" value={query}
            onChange={(event) => updateQuery(event.target.value)} placeholder={labels.search}
            aria-label={labels.search} aria-keyshortcuts={LIST_SEARCH_SHORTCUT} />
          <ListSearchShortcutHint />
        </label>,
        searchContainer,
      )}
      {!(compactDetail && hideSearch && hideFilters && hideExport && !toolbarLeading && !toolbarToggles?.length && !onImportRows && !onEditRows) && placeToolbar(
      <div
        className={`advanced-grid-toolbar${toolbarTarget ? " is-external" : ""}${pageToolsRef && !fullscreen ? " is-page-tools" : ""}${toolsCollapsed ? ` ${collapsedToolsClass}` : ""}`}
        ref={toolbarRef}
      >
        {toolbarLeading}
        {!hideSearch && (!searchContainer || fullscreen) && (
          <label className="advanced-grid-search">
            <Search size={15} aria-hidden="true" />
            <input
              className="input-field"
              ref={gridSearchRef}
              type="search"
              value={query}
              onChange={(event) => updateQuery(event.target.value)}
              placeholder={labels.search}
              aria-label={labels.search}
            />
            <kbd>/</kbd>
          </label>
        )}
        {!hideFilters && (!serverData || serverData.supported?.filters !== false) && (
          <details className="advanced-grid-menu advanced-grid-filters-menu" data-grid-tool ref={filtersMenuRef}>
            <summary className={filterEntries.length ? "has-filters" : undefined} aria-description={filterCountDescription(filterEntries.length, locale)}>
              <Filter size={15} aria-hidden="true" />
              {labels.filters}
              <FilterCountBadge count={filterEntries.length} />
            </summary>
            <div className="advanced-grid-popover advanced-grid-filters">
              <h3>{labels.filters}</h3>
              <label className="advanced-grid-logic">
                <span>
                  {locale === "en" ? "Combine filters" : "Filtreleri birleştir"}
                </span>
                <select
                  value={filterLogic}
                  onChange={(event) => {
                    const value = event.target.value as "and" | "or";
                    setFilterLogic(value);
                    remoteQuery({ filterLogic: value, page: 1 });
                  }}
                >
                  <option value="and">{labels.and}</option>
                  <option value="or">{labels.or}</option>
                </select>
              </label>
              {queryColumns.map((column) => (
                <label className="advanced-grid-filter" key={column.index}>
                  <span>{column.label}</span>
                  <select
                    value={filters[column.index]?.operator || "contains"}
                    onChange={(event) =>
                      updateFilter(column.index, "operator", event.target.value)
                    }
                  >
                    {operators.map((operator) => (
                      <option value={operator} key={operator}>
                        {getOperatorLabel(operator)}
                      </option>
                    ))}
                  </select>
                  <input
                    value={filters[column.index]?.value || ""}
                    onChange={(event) =>
                      updateFilter(column.index, "value", event.target.value)
                    }
                    aria-label={column.label}
                  />
                  {filters[column.index]?.operator === "between" && (
                    <input
                      value={filters[column.index]?.valueTo || ""}
                      onChange={(event) =>
                        updateFilter(
                          column.index,
                          "valueTo",
                          event.target.value,
                        )
                      }
                      aria-label={`${column.label} ${locale === "en" ? "to" : "bitiş"}`}
                    />
                  )}
                </label>
              ))}
              <div className="advanced-grid-filter-actions">
                <label>
                  <input
                    type="checkbox"
                    checked={sensitive}
                    onChange={(event) => {
                      const value = event.target.checked;
                      setSensitive(value);
                      remoteQuery({ sensitive: value, page: 1 });
                    }}
                  />
                  {labels.sensitive}
                </label>
                <button
                  type="button"
                  onClick={() => replaceFilters({}, true)}
                >
                  {labels.clear}
                </button>
              </div>
            </div>
          </details>
        )}
        {!footerSettings && columnSettings}
        {toolbarToggles?.map((toggle) => (
          <button
            key={toggle.id}
            type="button"
            className={`advanced-grid-action advanced-grid-toggle${toggle.pressed ? " active" : ""}`}
            aria-pressed={toggle.pressed}
            onClick={toggle.onToggle}
          >
            {toggle.icon}
            <span>{toggle.label}</span>
          </button>
        ))}
        {!embedded && (countContainer && !fullscreen
          ? <><span className="advanced-grid-count-spacer" aria-hidden="true" />{createPortal(gridCount, countContainer)}</>
          : gridCount)}
        {onEditRows && selectionEnabled && (
          <>
            <button
              type="button"
              className="advanced-grid-action"
              disabled={!selected.size}
              onClick={() => setBatchOpen((value) => !value)}
            >
              {locale === "en" ? "Batch edit" : "Toplu düzenle"}
              {selected.size ? ` (${selected.size})` : ""}
            </button>
            {Object.keys(editedValues).length > 0 && (
              <>
                <button
                  type="button"
                  className="advanced-grid-action"
                  disabled={!undoHistory.length}
                  onClick={undoEdit}
                >
                  {locale === "en" ? "Undo" : "Geri al"}
                </button>
                <button
                  type="button"
                  className="advanced-grid-action"
                  disabled={editBusy}
                  onClick={() => void saveEdits()}
                >
                  {editBusy
                    ? locale === "en"
                      ? "Saving…"
                      : "Kaydediliyor…"
                    : locale === "en"
                      ? "Save edits"
                      : "Düzenlemeleri kaydet"}
                </button>
              </>
            )}
          </>
        )}
        {!hideExport && !exportInHeader && (
          <>
        <button
          type="button"
          className="advanced-grid-action"
          data-grid-tool
          disabled={filteredRows.length === 0}
          onClick={() => void exportExcel()}
          title={labels.exportExcel}
        >
          <FileSpreadsheet size={15} aria-hidden="true" /> {embedded ? "Excel" : "XLSX"}
        </button>
        {!hideCsv && (
        <button
          type="button"
          className="advanced-grid-action"
          data-grid-tool
          disabled={filteredRows.length === 0}
          onClick={exportCsv}
          title={labels.exportCsv}
        >
          <FileText size={15} aria-hidden="true" /> CSV
        </button>
        )}
          </>
        )}
        {onImportRows && excelImportEnabled && (
          <>
            <button
              type="button"
              className="advanced-grid-action"
              onClick={() => importInputRef.current?.click()}
              title={labels.importExcel}
            >
              {labels.importExcel}
            </button>
            <input
              ref={importInputRef}
              className="advanced-grid-file-input"
              type="file"
              accept=".xlsx,.xls,.xlsm"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void readExcel(file);
                event.target.value = "";
              }}
            />
          </>
        )}
        {!hidePivot && (
        <button
          type="button"
          className={`advanced-grid-action${pivotOpen ? " active" : ""}`}
          data-grid-tool
          disabled={filteredRows.length === 0}
          onClick={() => setPivotOpen((value) => !value)}
          title={labels.pivot}
          aria-pressed={pivotOpen}
        >
          <Table2 size={15} aria-hidden="true" /> {labels.pivot}
        </button>
        )}
        {!embedded && <><button
          type="button"
          className="advanced-grid-action advanced-grid-icon-action"
          data-grid-tool
          onClick={() => window.print()}
          title={labels.print}
          aria-label={labels.print}
        >
          <Printer size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="advanced-grid-action advanced-grid-icon-action"
          data-grid-tool
          onClick={() => setFullscreen((value) => !value)}
          title={fullscreen ? labels.exitFullscreen : labels.fullscreen}
          aria-label={fullscreen ? labels.exitFullscreen : labels.fullscreen}
        >
          {fullscreen ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
        </button>
        </>}
        <div className="advanced-grid-view-menu">
          <button
            ref={viewButtonRef}
            type="button"
            className={`advanced-grid-action advanced-grid-view-trigger${viewMenuOpen || pivotOpen ? " active" : ""}`}
            aria-haspopup="menu"
            aria-expanded={viewMenuOpen}
            aria-controls={viewMenuOpen ? `${reactId}-view-menu` : undefined}
            onClick={() => setViewMenuOpen((value) => !value)}
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span>{labels.view}</span>
            {filterEntries.length > 0 && <b>{filterEntries.length}</b>}
            <ChevronDown size={14} aria-hidden="true" className="advanced-grid-view-chevron" />
          </button>
          {viewMenuOpen && (
            <div
              ref={viewMenuRef}
              id={`${reactId}-view-menu`}
              className="advanced-grid-popover advanced-grid-view-popover"
              role="menu"
              aria-label={labels.view}
              style={
                viewMenuPosition
                  ? { top: viewMenuPosition.top, right: viewMenuPosition.right }
                  : undefined
              }
              onKeyDown={moveViewMenuFocus}
            >
              {!hideFilters && (!serverData || serverData.supported?.filters !== false) && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => openToolPanel(filtersMenuRef.current)}
                >
                  <span>{labels.filters}</span>
                  {filterEntries.length > 0 && <b>{filterEntries.length}</b>}
                </button>
              )}
              {!hideColumnChooser && !footerSettings && (
              <button
                type="button"
                role="menuitem"
                onClick={() => openToolPanel(columnsMenuRef.current)}
              >
                <span>{labels.columns}</span>
              </button>
              )}
              {!hidePivot && (
              <button
                type="button"
                role="menuitem"
                className={pivotOpen ? "is-active" : undefined}
                onClick={() => runViewMenuAction(() => setPivotOpen((value) => !value))}
              >
                <span>{labels.pivot}</span>
                {pivotOpen && <span aria-hidden="true">✓</span>}
              </button>
              )}
              <button
                type="button"
                role="menuitem"
                title={labels.density}
                onClick={() =>
                  setSettings((current) => ({
                    ...current,
                    density:
                      densityOrder[
                        (densityOrder.indexOf(current.density) + 1) % densityOrder.length
                      ],
                  }))
                }
              >
                <span>{labels.densityShort}</span>
                <small>{labels[settings.density]}</small>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => runViewMenuAction(() => window.print())}
              >
                <span>{labels.print}</span>
              </button>
              <div className="advanced-grid-view-divider" role="separator" />
              {!hideExport && !exportInHeader && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runViewMenuAction(() => void exportExcel())}
                  >
                    <span>{labels.downloadXlsx}</span>
                  </button>
                  {!hideCsv && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runViewMenuAction(exportCsv)}
                  >
                    <span>{labels.downloadCsv}</span>
                  </button>
                  )}
                </>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => runViewMenuAction(() => setFullscreen((value) => !value))}
              >
                <span>{fullscreen ? labels.exitFullscreen : labels.fullscreen}</span>
              </button>
            </div>
          )}
        </div>
      </div>,
      )}
      {!hideFilters && (!serverData || serverData.supported?.filters !== false) && filterEntries.length > 0 && (
        <div className="advanced-grid-active-filters" role="group" aria-label={locale === "en" ? "Active column filters" : "Etkin sütun filtreleri"}>
          <span className="advanced-grid-active-label"><Filter size={14} aria-hidden="true" />{locale === "en" ? "Active filters" : "Etkin filtreler"}</span>
          {filterEntries.map(([index, rule], position) => {
            const columnLabel = columns[Number(index)]?.label;
            if (!columnLabel) return null;
            return (
              <span className="advanced-grid-filter-item" key={index}>
                {position > 0 && <span className="advanced-grid-filter-logic">{labels[filterLogic]}</span>}
                <button type="button" className="advanced-grid-filter-chip"
                  aria-label={locale === "en" ? `Remove ${columnLabel} filter` : `${columnLabel} filtresini kaldır`}
                  onClick={(event) => {
                    const band = event.currentTarget.closest(".advanced-grid-active-filters");
                    const chips = Array.from(band?.querySelectorAll<HTMLButtonElement>(".advanced-grid-filter-chip") ?? []);
                    const target = chips[position + 1] ?? chips[position - 1];
                    removeFilter(Number(index));
                    if (target) target.focus();
                    else focusFilterTool();
                  }}
                >
                  <span><strong>{columnLabel}:</strong> {getOperatorLabel(rule.operator)} {rule.value}{rule.operator === "between" && rule.valueTo ? ` – ${rule.valueTo}` : ""}</span>
                  <X size={13} aria-hidden="true" />
                </button>
              </span>
            );
          })}
          <button type="button" className="advanced-grid-clear-filters" onClick={() => {
            replaceFilters({});
            focusFilterTool();
          }}>{labels.clear}</button>
        </div>
      )}
      {importPreview && (
        <section className="advanced-grid-import">
          <header>
            <b>{labels.importPreview}</b>
            <span>
              {importPreview.length} {labels.importRows}
            </span>
            <button
              type="button"
              onClick={() => {
                setImportPreview(null);
                setImportError("");
              }}
            >
              {labels.importClose}
            </button>
          </header>
          {importError && (
            <p className="advanced-grid-import-error" role="alert">
              {importError}
            </p>
          )}
          <div className="advanced-grid-import-preview">
            {importPreview.length ? (
              <table>
                <thead>
                  <tr>
                    {Object.keys(importPreview[0]).map((key) => (
                      <th key={key}>{key}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {importPreview.slice(0, 5).map((row, index) => (
                    <tr key={index}>
                      {Object.keys(importPreview[0]).map((key) => (
                        <td key={key}>{String(row[key] ?? "")}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p>
                {locale === "en"
                  ? "The workbook has no data rows."
                  : "Çalışma sayfasında veri satırı yok."}
              </p>
            )}
          </div>
          {importError || !onImportRows ? (
            <p className="advanced-grid-import-note">
              {importError || labels.importNeedHandler}
            </p>
          ) : (
            <button
              type="button"
              className="advanced-grid-action"
              disabled={importPreview.length === 0}
              onClick={() => void applyImport()}
            >
              {importBusy ? labels.loading : labels.importApply}
            </button>
          )}
        </section>
      )}
      {batchOpen && (
        <section className="advanced-grid-batch">
          <b>
            {locale === "en"
              ? "Apply one value to selected rows"
              : "Seçili satırlara aynı değeri uygula"}
          </b>
          <label>
            {locale === "en" ? "Column" : "Sütun"}
            <select
              value={batchColumn}
              onChange={(event) => setBatchColumn(Number(event.target.value))}
            >
              {visibleColumns.map((index) => (
                <option key={index} value={index}>
                  {columns[index]?.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {locale === "en" ? "New value" : "Yeni değer"}
            <input
              value={batchValue}
              onChange={(event) => setBatchValue(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="advanced-grid-action"
            onClick={applyBatch}
          >
            {locale === "en" ? "Apply draft" : "Taslağı uygula"}
          </button>
          <button
            type="button"
            className="advanced-grid-action"
            onClick={() => setBatchOpen(false)}
          >
            {labels.importClose}
          </button>
        </section>
      )}
      {editError && (
        <p className="advanced-grid-import-error" role="alert">
          {editError}
        </p>
      )}
      <div
        ref={scrollRef}
        className={`advanced-grid-scroll${virtualized ? " is-virtualized" : ""}`}
        style={virtualized ? { maxHeight: 560 } : undefined}
        tabIndex={0}
        role="region"
        aria-label={
          embedded ? `${ariaLabel}: ${locale === "en" ? "Grid rows" : "Tablo satırları"}` :
          tableProps["aria-label"] ||
          tableElement?.props["aria-label"] ||
          (locale === "en" ? "Grid rows" : "Tablo satırları")
        }
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        onKeyDown={(event) => {
          if (event.key === "/" && event.target === event.currentTarget) {
            const search = gridSearchRef.current;
            if (search) {
              event.preventDefault();
              search.focus();
            }
          }
          if (selectable) handleSelectionKey(event);
        }}
      >
        <table
          {...(tableElement?.props || tableProps)}
          className={`${tableClass} erp-table advanced-grid-table`}
          data-density={settings.density}
          style={sizeColumnsToFrame && paintedTableWidth > 0 ? { ...(tableElement?.props.style ?? tableProps.style), width: paintedTableWidth, minWidth: paintedTableWidth } : (tableElement?.props.style ?? tableProps.style)}
        >
          {sizeColumnsToFrame && paintedTableWidth > 0 ? <>
            {finalChildren.filter((node) => asElement(node) && node.type === "caption")}
            <colgroup>{selectable && <col style={{ width: selectColumnWidth }} />}{visibleColumns.map((index) => <col key={index} style={{ width: displayWidths[index] }} />)}</colgroup>
            {finalChildren.filter((node) => !asElement(node) || (node.type !== "caption" && node.type !== "colgroup"))}
          </> : finalChildren}
        </table>
        {!serverData?.loading && rowsSummary}
      </div>
      {selectable && bulkActions?.length && selectedPageKeys.length > 0 ? (
        <BulkActionBar
          selectedKeys={selectedPageKeys}
          actions={bulkActions}
          onClear={() => {
            clearSelection();
            // The bar unmounts with the selection; keep focus in the grid.
            scrollRef.current?.focus();
          }}
        />
      ) : null}
      {serverData?.loading && (
        <div className="advanced-grid-loading" role="status">
          {labels.loading}
        </div>
      )}
      {pivotOpen && !hidePivot && (
        <section className="advanced-grid-pivot">
          <header>
            <b>{labels.pivot}</b>
            {serverData && (
              <small>
                {locale === "en"
                  ? "Current server page only"
                  : "Yalnızca sunucudan yüklenen sayfa"}
              </small>
            )}
          </header>
          <div className="advanced-grid-pivot-controls">
            <label>
              {labels.rowField}
              <select
                value={pivotRow}
                onChange={(event) => setPivotRow(Number(event.target.value))}
              >
                {queryColumns.map((column) => (
                  <option value={column.index} key={column.index}>
                    {column.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {labels.columnField}
              <select
                value={pivotColumn}
                onChange={(event) => setPivotColumn(Number(event.target.value))}
              >
                {queryColumns.map((column) => (
                  <option value={column.index} key={column.index}>
                    {column.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {labels.valueField}
              <select
                value={pivotValue}
                onChange={(event) => setPivotValue(Number(event.target.value))}
              >
                {queryColumns.map((column) => (
                  <option value={column.index} key={column.index}>
                    {column.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {labels.aggregate}
              <select
                value={pivotAggregate}
                onChange={(event) =>
                  setPivotAggregate(
                    event.target.value as "sum" | "count" | "average",
                  )
                }
              >
                <option value="sum">{labels.sum}</option>
                <option value="count">{labels.count}</option>
                <option value="average">{labels.average}</option>
              </select>
            </label>
          </div>
          {columns.length < 2 ? (
            <p>{labels.pivotEmpty}</p>
          ) : (
            <div className="advanced-grid-pivot-table">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>{columns[pivotRow]?.label}</th>
                    {pivotData.headers.map((header) => (
                      <th key={header}>{header}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pivotData.rows.map((row) => (
                    <tr key={row.label}>
                      <th>{row.label}</th>
                      {pivotData.headers.map((header) => (
                        <td key={header}>
                          {row.values[header]?.toLocaleString(
                            locale === "en" ? "en-US" : "tr-TR",
                            { maximumFractionDigits: 2 },
                          ) || 0}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {clientWorkspaceFooter?.summary}
      {clientWorkspaceFooter && !fullscreen && !hideFooter && !serverData && !externalPagination &&
        <PagedTableFooter workspace page={currentPage} pageSize={pageSize} total={totalRows} meta={clientWorkspaceFooter.meta ?? []} onPage={goPage}
          onPageSize={fixedPageSize ? undefined : updatePageSize} refresh={clientWorkspaceFooter.refresh} loading={clientWorkspaceFooter.loading}
          settings={dockSettingsInFooter ? <div className="list-workspace-settings" ref={setClientSettingsHost} /> : undefined} />}
      {(!clientWorkspaceFooter || fullscreen) && !hideFooter && <div className="advanced-grid-footer" hidden={serverData?.hideFooter || externalPagination}>
        <span className="advanced-grid-status" aria-live="polite">
          {totalRows ? start + 1 : 0}–{Math.min(start + pageSize, totalRows)} / {totalRows} {labels.rows}
          {virtualized && <b> · {labels.virtualized}</b>}
        </span>
        {!fixedPageSize && <label className="advanced-grid-page-size">
          <span>
            {locale === "en" ? "Rows per page" : "Sayfa başına kayıt"}
          </span>
          <select
            value={pageSize}
            onChange={(event) => updatePageSize(Number(event.target.value))}
          >
            {pageSizeOptions.map((value) => (
              <option value={value} key={value}>
                {value === 1000 ? labels.all : value}
              </option>
            ))}
          </select>
        </label>}
        <div className="advanced-grid-pagination">
          <button
            type="button"
            className={currentPage <= 1 || serverData?.loading ? "is-disabled" : undefined}
            disabled={currentPage <= 1 || serverData?.loading}
            onClick={() => goPage(currentPage - 1)}
            aria-label={labels.previous}
            title={labels.previous}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <span aria-label={`${labels.page} ${currentPage} ${labels.of} ${pageCount}`}>{currentPage} / {pageCount}</span>
          <button
            type="button"
            className={currentPage >= pageCount || serverData?.loading ? "is-disabled" : undefined}
            disabled={currentPage >= pageCount || serverData?.loading}
            onClick={() => goPage(currentPage + 1)}
            aria-label={labels.next}
            title={labels.next}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>}
    </div>
  );
}
