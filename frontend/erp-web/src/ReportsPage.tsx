import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { authenticatedFetch } from "./authApi";
import { ArrowRight, Database, Play, Plus, Search, X } from "lucide-react";
import { ActionBarSlot, useSlotBreadcrumb } from "./action-bar/ActionBarSlot";
import { usePageCommands } from "./commands/CommandProvider";
import type { MenuCommand } from "./commands/types";
import { isInPopup, openDialogs, useWindowKeyDown } from "./record-form/recordFormKeys";
import {
  isEnglishLocale,
  localizedCatalogLabel,
  localizedText as tx,
  subscribeLocale,
} from "./locale";
import { localDateString } from "./dateUtils";
import "./reports.css";
import { ReportFilters, operatorLabel } from "./reports/components/ReportFilters";
import { ReportResults } from "./reports/components/ReportResults";
import { SavedReportsPanel } from "./reports/components/SavedReportsPanel";
import type {
  Source,
  FilterRow,
  Definition,
  SavedReport,
  SavedReportRevision,
  Result,
  SqlCompany,
  SqlSchemaTable,
} from "./reports/reportTypes";
import { confirmDialog } from "./confirmDialog";
import { problemDetail } from "./erpApi";

const defaultDefinition: Definition = {
  source: "customers",
  columns: ["code", "name", "type", "currencyCode", "isActive"],
  filters: [],
  sortBy: "code",
  descending: false,
  page: 1,
  pageSize: 50,
};

const reportTemplates: { id: string; label: [string, string]; source: string; columns: string[]; sortBy: string; descending?: boolean; filters?: FilterRow[]; groupByFields?: string[]; aggregate?: string }[] = [
  { id: "sales-customer", label: ["Satış özeti · müşteriye göre", "Sales summary · by customer"], source: "salesInvoices", columns: ["customerCode", "customerName", "currencyCode", "grandTotal"], sortBy: "customerName", groupByFields: ["customerName", "currencyCode"], aggregate: "sumGrandTotal" },
  { id: "sales-period", label: ["Satış özeti · döneme göre", "Sales summary · by period"], source: "salesInvoices", columns: ["invoiceDate", "currencyCode", "grandTotal"], sortBy: "invoiceDate", groupByFields: ["invoiceDate", "currencyCode"], aggregate: "sumGrandTotal" },
  { id: "purchase-summary", label: ["Satın alma özeti", "Purchase summary"], source: "purchaseOrders", columns: ["supplierCode", "supplierName", "currencyCode", "grandTotal"], sortBy: "supplierName", groupByFields: ["supplierName", "currencyCode"], aggregate: "sumGrandTotal" },
  { id: "open-sales-orders", label: ["Açık satış siparişleri", "Open sales orders"], source: "salesOrders", columns: ["code", "customerCode", "customerName", "orderDate", "currencyCode", "status", "grandTotal"], sortBy: "orderDate", descending: true, filters: [{ field: "status", operator: "equals", value: "Open" }] },
  { id: "collection-payment-list", label: ["Kasa-banka hareketleri · tahsilat ve ödemeler dahil", "Cash and bank activity · including collections and payments"], source: "financialAccountTransactions", columns: ["transactionDate", "direction", "currencyCode", "amount", "sourceType", "sourceCode", "reference", "description"], sortBy: "transactionDate", descending: true },
];

export default function ReportsPage({
  token,
  role,
  mode = "report",
  onNavigate,
}: {
  token: string;
  role: string;
  mode?: "report" | "list";
  onNavigate?: (page: string) => void;
}) {
  const [sources, setSources] = useState<Source[]>([]);
  const [companies, setCompanies] = useState<SqlCompany[]>([]);
  const [sqlSchemaTables, setSqlSchemaTables] = useState<SqlSchemaTable[]>([]);
  const [schemaSearch, setSchemaSearch] = useState("");
  const [sqlSchemaOpen, setSqlSchemaOpen] = useState(false);
  const [saved, setSaved] = useState<SavedReport[]>([]);
  const [history, setHistory] = useState<SavedReportRevision[]>([]);
  const [selectedRevision, setSelectedRevision] = useState(0);
  const [definition, setDefinition] = useState<Definition>(defaultDefinition);
  const [fieldSearch, setFieldSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [name, setName] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [drilldownBase, setDrilldownBase] = useState<Definition | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const sqlQueryRef = useRef<HTMLTextAreaElement | null>(null);
  const mounted = useRef(false);
  const loadGeneration = useRef(0);
  const queryGeneration = useRef(0);
  const admin = role === "TenantAdmin";
  const canDesign = admin || role === "TenantDeveloper";
  const english = useSyncExternalStore(
    subscribeLocale,
    isEnglishLocale,
    () => false,
  );
  const locale = english ? "en-US" : "tr-TR";
  const kind = mode === "list" ? "List" : "Report";
  const isList = mode === "list";
  const isSqlQuery = definition.source === "customSql";
  const source = sources.find((x) => x.code === definition.source);
  const columns = source?.columns ?? [];
  const matchingColumns = useMemo(() => {
    const query = fieldSearch.trim().toLocaleLowerCase(english ? "en" : "tr");
    return columns.filter((column) =>
      !query || `${localizedCatalogLabel(column.label)} ${column.code}`.toLocaleLowerCase(english ? "en" : "tr").includes(query),
    );
  }, [columns, english, fieldSearch]);
  const matchingSqlSchema = useMemo(() => {
    const query = schemaSearch.trim().toLocaleLowerCase(english ? "en" : "tr");
    return sqlSchemaTables
      .map((table) => ({
        ...table,
        columns: table.columns.filter((column) =>
          !query || `${table.schema}.${table.name} ${column.name}`.toLocaleLowerCase(english ? "en" : "tr").includes(query),
        ),
      }))
      .filter((table) => table.columns.length > 0)
      .slice(0, 20);
  }, [english, schemaSearch, sqlSchemaTables]);
  const groupingFields =
    definition.groupByFields ??
    (definition.groupBy ? [definition.groupBy] : []);
  const resultGroupingFields =
    result?.groupByFields ?? (result?.groupBy ? result.groupBy.split(",") : []);
  const isGrouped = resultGroupingFields.length > 0;
  const hasCurrencyEqualityFilter = definition.filters.some(
    (filter) =>
      filter.field === "currencyCode" &&
      filter.operator === "equals" &&
      filter.value.trim().length > 0,
  );
  const aggregateOptions = (source?.aggregates ?? []).filter(
    (option) =>
      definition.source !== "salesInvoices" ||
      option.code === "count" ||
      groupingFields.includes("currencyCode") ||
      hasCurrencyEqualityFilter,
  );
  const columnMap = useMemo(
    () => new Map(columns.map((x) => [x.code, x])),
    [columns],
  );
  const request = useCallback(
    async <T,>(url: string, init?: RequestInit): Promise<T> => {
      const response = await authenticatedFetch(url, token, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...init?.headers,
        },
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
          title?: string;
          errors?: Record<string, string[]>;
        } | null;
        throw new Error(
          body?.error ||
            Object.values(body?.errors ?? {})
              .flat()
              .join(" ") ||
            problemDetail(body) ||
            tx(
              `İstek başarısız (${response.status})`,
              `Request failed (${response.status})`,
            ),
        );
      }
      return response.status === 204
        ? (undefined as T)
        : (response.json() as Promise<T>);
    },
    [token],
  );
  const refresh = useCallback(async () => {
    const generation = ++loadGeneration.current;
    setLoading(true);
    setLoadError("");
    setError("");
    try {
      const [catalog, reports, availableCompanies, schemaTables] = await Promise.all([
        request<Source[]>("/api/reports/catalog"),
        request<SavedReport[]>(`/api/reports/?kind=${kind}`),
        request<SqlCompany[]>("/api/reports/companies"),
        request<SqlSchemaTable[]>("/api/reports/sql-schema"),
      ]);
      if (!mounted.current || generation !== loadGeneration.current) return;
      setSources(catalog);
      setSaved(reports);
      setCompanies(availableCompanies);
      setSqlSchemaTables(schemaTables);
    } catch (e) {
      if (!mounted.current || generation !== loadGeneration.current) return;
      const message = (e as Error).message;
      setLoadError(message);
      setError(message);
    } finally {
      if (mounted.current && generation === loadGeneration.current)
        setLoading(false);
    }
  }, [kind, request]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      loadGeneration.current += 1;
      queryGeneration.current += 1;
    };
  }, []);
  useEffect(() => {
    loadGeneration.current += 1;
    queryGeneration.current += 1;
    setBusy(false);
    setResult(null);
    setError("");
  }, [token, kind]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  function update(patch: Partial<Definition>) {
    setDrilldownBase(null);
    setDefinition((current) => ({
      ...current,
      ...patch,
      page: patch.page ?? 1,
    }));
    setResult(null);
  }
  function applyTemplate(id: string) {
    const template = reportTemplates.find((item) => item.id === id);
    if (!template || !sources.some((item) => item.code === template.source)) return;
    setSelectedId(""); setSelectedRevision(0); setHistory([]); setName(template.label[english ? 1 : 0]); setResult(null); setDrilldownBase(null);
    setDefinition({ source: template.source, columns: template.columns, filters: template.filters ?? [], sortBy: template.sortBy, descending: Boolean(template.descending), page: 1, pageSize: 50, groupByFields: template.groupByFields, aggregate: template.aggregate });
    setNotice(tx("Şablon düzenlemeye hazır.", "Template is ready to edit."));
  }
  function insertSqlToken(token: string) {
    const editor = sqlQueryRef.current;
    const query = definition.sqlQuery ?? "";
    const start = editor?.selectionStart ?? query.length;
    const end = editor?.selectionEnd ?? query.length;
    const before = query.slice(0, start), after = query.slice(end);
    const inserted = `${before.length > 0 && !/\s$/.test(before) ? " " : ""}${token}`;
    update({ sqlQuery: `${before}${inserted}${after}` });
    setSqlSchemaOpen(false);
    requestAnimationFrame(() => {
      const cursor = before.length + inserted.length;
      editor?.focus();
      editor?.setSelectionRange(cursor, cursor);
    });
  }
  function newReport() {
    setDrilldownBase(null);
    setSelectedId("");
    setSelectedRevision(0);
    setHistory([]);
    setName("");
    setDefinition(defaultDefinition);
    setResult(null);
    setNotice(
      isList
        ? tx("Yeni liste taslağı hazır.", "New list draft is ready.")
        : tx("Yeni rapor taslağı hazır.", "New report draft is ready."),
    );
  }
  async function openReport(report: SavedReport) {
    const generation = ++queryGeneration.current;
    setDrilldownBase(null);
    setSelectedId(report.id);
    setSelectedRevision(report.definitionRevision);
    setName(report.name);
    setDefinition({ ...report.definition, page: 1, pageSize: 50 });
    setResult(null);
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const revisions = await request<SavedReportRevision[]>(
        `/api/reports/${report.id}/history`,
      );
      if (!mounted.current || generation !== queryGeneration.current) return;
      setHistory(revisions);
      const data = await request<Result>(`/api/reports/${report.id}/run`, {
        method: "POST",
        body: JSON.stringify({ page: 1, pageSize: 50 }),
      });
      if (!mounted.current || generation !== queryGeneration.current) return;
      setResult(data);
      setDefinition({
        ...report.definition,
        page: data.page,
        pageSize: data.pageSize,
      });
    } catch (e) {
      if (mounted.current && generation === queryGeneration.current)
        setError((e as Error).message);
    } finally {
      if (mounted.current && generation === queryGeneration.current)
        setBusy(false);
    }
  }
  async function run(page = 1, query = definition) {
    const generation = ++queryGeneration.current;
    setBusy(true);
    setError("");
    setNotice("");
    setResult(null);
    try {
      const data = await request<Result>("/api/reports/run", {
        method: "POST",
        body: JSON.stringify({ ...query, page }),
      });
      if (!mounted.current || generation !== queryGeneration.current) return;
      setResult(data);
      setDefinition({ ...query, page: data.page });
    } catch (e) {
      if (mounted.current && generation === queryGeneration.current)
        setError((e as Error).message);
    } finally {
      if (mounted.current && generation === queryGeneration.current)
        setBusy(false);
    }
  }
  function drillIntoGroup(values: unknown[]) {
    if (
      !resultGroupingFields.length ||
      values.length !== resultGroupingFields.length ||
      values.some((value) => value === undefined)
    )
      return;
    const base = drilldownBase ?? definition;
    const groupFilters = resultGroupingFields.flatMap(
      (field, index): FilterRow[] => {
        const value = values[index];
        if (value === null) return [{ field, operator: "isNull", value: "" }];
        return field === "invoiceDate" || field === "createdAt"
          ? [
              { field, operator: "gte", value: String(value) },
              { field, operator: "lte", value: String(value) },
            ]
          : [{ field, operator: "equals", value: String(value) }];
      },
    );
    const grouped = new Set(resultGroupingFields);
    const filters = [
      ...base.filters.filter((filter) => !grouped.has(filter.field)),
      ...groupFilters,
    ];
    if (filters.length > 8) {
      setError(
        tx(
          "Grup ayrıntısına inmek için filtre sınırına ulaşıldı. Bir filtreyi kaldırın ve yeniden deneyin.",
          "The filter limit was reached for this group detail. Remove a filter and try again.",
        ),
      );
      return;
    }
    if (!drilldownBase) setDrilldownBase(definition);
    const detail: Definition = {
      ...base,
      filters,
      groupBy: undefined,
      groupByFields: undefined,
      aggregate: undefined,
      page: 1,
    };
    void run(1, detail);
  }
  function returnToGroups() {
    if (!drilldownBase) return;
    const base = drilldownBase;
    setDrilldownBase(null);
    void run(1, base);
  }
  async function save() {
    if (!name.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const report = await request<SavedReport>(
        selectedId ? `/api/reports/${selectedId}` : "/api/reports/",
        {
          method: selectedId ? "PUT" : "POST",
          body: JSON.stringify({
            name,
            definition,
            kind,
            ...(selectedId ? { expectedRevision: selectedRevision } : {}),
          }),
        },
      );
      setSelectedId(report.id);
      setSelectedRevision(report.definitionRevision);
      setName(report.name);
      setHistory(
        await request<SavedReportRevision[]>(
          `/api/reports/${report.id}/history`,
        ),
      );
      await refresh();
      setNotice(
        isList
          ? tx(
              "Liste görünümü tenant alanına kaydedildi.",
              "List view saved to this tenant.",
            )
          : tx(
              "Rapor tanımı tenant alanına kaydedildi.",
              "Report definition saved to this tenant.",
            ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(report: SavedReport) {
    if (
      !(await confirmDialog({
        title: isList
          ? tx("Liste silinsin mi?", "Delete list?")
          : tx("Rapor silinsin mi?", "Delete report?"),
        message: tx(
          `“${report.name}” ${isList ? "listesi" : "raporu"} silinecek.`,
          `${isList ? "List" : "Report"} “${report.name}” will be deleted.`,
        ),
        tone: "danger",
        confirmLabel: tx("Sil", "Delete"),
      }))
    )
      return;
    setBusy(true);
    try {
      await request(`/api/reports/${report.id}`, { method: "DELETE" });
      if (selectedId === report.id) newReport();
      await refresh();
      setNotice(
        isList
          ? tx("Liste silindi.", "List deleted.")
          : tx("Rapor silindi.", "Report deleted."),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function duplicate(report: SavedReport) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const copy = await request<SavedReport>(
        `/api/reports/${report.id}/duplicate`,
        { method: "POST" },
      );
      await refresh();
      await openReport(copy);
      setNotice(
        isList
          ? tx(
              "Listenin kopyası oluşturuldu; şimdi düzenleyebilirsiniz.",
              "A copy of the list was created and is ready to edit.",
            )
          : tx(
              "Raporun kopyası oluşturuldu; şimdi düzenleyebilirsiniz.",
              "A copy of the report was created and is ready to edit.",
            ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function restore(revision: SavedReportRevision) {
    if (!selectedId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const report = await request<SavedReport>(
        `/api/reports/${selectedId}/history/${revision.revision}/restore`,
        {
          method: "POST",
          body: JSON.stringify({ expectedRevision: selectedRevision }),
        },
      );
      setSelectedRevision(report.definitionRevision);
      setName(report.name);
      setDefinition({ ...report.definition, page: 1 });
      setHistory(
        await request<SavedReportRevision[]>(
          `/api/reports/${report.id}/history`,
        ),
      );
      await refresh();
      setNotice(
        tx(
          `Tanım ${revision.revision}. sürümden ${report.definitionRevision}. sürüm olarak geri yüklendi.`,
          `Definition restored from revision ${revision.revision} as revision ${report.definitionRevision}.`,
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function addFilter() {
    if (definition.filters.length < 8)
      update({
        filters: [
          ...definition.filters,
          {
            field: columns[0]?.code ?? "code",
            operator: "contains",
            value: "",
          },
        ],
      });
  }
  function setFilter(index: number, patch: Partial<FilterRow>) {
    update({
      filters: definition.filters.map((row, i) =>
        i === index ? { ...row, ...patch } : row,
      ),
    });
  }
  async function exportCsv() {
    if (!result) return;
    setBusy(true);
    setError("");
    try {
      const response = await authenticatedFetch("/api/reports/export", token, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(definition),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
          title?: string;
        } | null;
        throw new Error(
          body?.error ||
            problemDetail(body) ||
            tx(
              `Dışa aktarma başarısız (${response.status})`,
              `Export failed (${response.status})`,
            ),
        );
      }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `nexora-${isList ? "liste" : "rapor"}-${localDateString()}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function groupValue(value: unknown, field: string) {
    if (value === null) return "—";
    const column = columnMap.get(field);
    if (column?.dataType === "date")
      return new Date(String(value)).toLocaleString(locale);
    if (
      (column?.dataType === "number" || column?.dataType === "decimal") &&
      typeof value === "number"
    )
      return value.toLocaleString(locale, { maximumFractionDigits: 2 });
    return typeof value === "boolean"
      ? value
        ? tx("Aktif", "Active")
        : tx("Pasif", "Inactive")
      : String(value);
  }

  function filterChipText(filter: FilterRow) {
    const column = columnMap.get(filter.field);
    const label = localizedCatalogLabel(column?.label ?? filter.field);
    const operator = operatorLabel(filter.operator);
    if (filter.operator === "isNull") return `${label} ${operator}`;
    const raw = filter.value.trim();
    const value =
      column?.dataType === "boolean" && raw === "true"
        ? tx("Aktif", "Active")
        : column?.dataType === "boolean" && raw === "false"
          ? tx("Pasif", "Inactive")
          : raw;
    return `${label} ${operator} ${value || "…"}`;
  }
  function setGrouping(next: string[]) {
    update({
      groupBy: undefined,
      groupByFields: next.length ? next : undefined,
      aggregate: next.length ? (definition.aggregate ?? "count") : undefined,
    });
  }
  const groupCandidates = columns.filter((column) => !groupingFields.includes(column.code));
  const pageRootRef = useRef<HTMLDivElement | null>(null);
  // The bar sits under the title like the list screens; the breadcrumb then moves into this title block.
  const { slotRef, breadcrumb } = useSlotBreadcrumb();
  const busyReason = loading
    ? tx("Yükleniyor…", "Loading…")
    : busy
      ? tx("İşlem sürüyor…", "Working…")
      : undefined;
  const designReason = canDesign
    ? undefined
    : isList
      ? tx("Liste tasarlama yetkiniz yok", "You are not allowed to design lists")
      : tx("Rapor tasarlama yetkiniz yok", "You are not allowed to design reports");
  const queryReason = isSqlQuery
    ? !definition.sqlQuery?.trim()
      ? tx("Önce SQL sorgusunu yazın", "Write the SQL query first")
      : !definition.companyIds?.length
        ? tx("En az bir firma seçin", "Select at least one company")
        : undefined
    : definition.columns.length === 0
      ? tx("En az bir alan seçin", "Select at least one field")
      : undefined;
  const runReason =
    busyReason ??
    (sources.length === 0 ? tx("Kullanılabilir veri kaynağı yok", "No data sources available") : undefined) ??
    queryReason ??
    (definition.filters.some((x) => x.operator !== "isNull" && !x.value.trim())
      ? tx("Eksik filtre koşullarını tamamlayın", "Complete the unfinished filter conditions")
      : undefined);
  const saveReason =
    designReason ??
    busyReason ??
    (drilldownBase
      ? tx("Grup detayındayken kaydedilemez; önce gruplara dönün", "Return to the groups before saving")
      : undefined) ??
    (!name.trim()
      ? isList
        ? tx("Önce liste adını girin", "Enter a list name first")
        : tx("Önce rapor adını girin", "Enter a report name first")
      : undefined) ??
    queryReason;
  const selectedReport = saved.find((report) => report.id === selectedId);
  const openFirstReason = isList
    ? tx("Önce kayıtlı bir liste açın", "Open a saved list first")
    : tx("Önce kayıtlı bir rapor açın", "Open a saved report first");
  const deleteReason = !admin
    ? tx("Silmek için yönetici yetkisi gerekir", "Deleting requires administrator rights")
    : (busyReason ?? (!selectedReport ? openFirstReason : undefined));
  const exportReason =
    busyReason ??
    (!result
      ? isList
        ? tx("Önce listeyi görüntüleyin", "View the list first")
        : tx("Önce raporu çalıştırın", "Run the report first")
      : !result.rows.length && !result.groups?.length
        ? tx("Dışa aktarılacak satır yok", "No rows to export")
        : undefined);
  const runLabel = isList ? tx("Listeyi görüntüle", "View list") : tx("Raporu çalıştır", "Run report");
  const runReport = () => {
    if (!runReason) void run(1);
  };
  const reportMore: MenuCommand[] = [
    { id: "report-run", label: runLabel, shortcut: "F9", disabledReason: runReason, run: runReport },
  ];
  if (!isList && onNavigate)
    reportMore.push({
      id: "report-ai",
      label: tx("AI ile keşfet", "Explore with AI"),
      run: () => onNavigate("erp-assistant"),
    });
  if (canDesign)
    reportMore.push({
      id: "report-duplicate",
      label: tx("Kopyasını oluştur", "Duplicate"),
      disabledReason: busyReason ?? (!selectedReport ? openFirstReason : undefined),
      run: () => {
        if (selectedReport) void duplicate(selectedReport);
      },
    });
  usePageCommands({
    new: {
      disabledReason: designReason ?? busyReason,
      run: () => {
        setFiltersOpen(false);
        newReport();
      },
    },
    open: {
      disabledReason: isList
        ? tx("Sağdaki kayıtlı listelerden birini seçin", "Choose a saved list on the right")
        : tx("Sağdaki kayıtlı raporlardan birini seçin", "Choose a saved report on the right"),
    },
    save: { primary: canDesign, disabledReason: saveReason, run: () => void save() },
    delete: {
      disabledReason: deleteReason,
      run: () => {
        if (selectedReport) void remove(selectedReport);
      },
    },
    refresh: { disabledReason: runReason, run: runReport },
    filter: {
      disabledReason: isSqlQuery
        ? tx("SQL sorgusunda filtre koşulu kullanılmaz", "SQL queries do not use filter conditions")
        : busyReason,
      run: () => {
        if (definition.filters.length === 0) {
          addFilter();
          setFiltersOpen(true);
        } else setFiltersOpen((open) => !open);
      },
    },
    print: {
      disabledReason: tx(
        isList
          ? "Dinamik listelerde yazdırma yok; sonucu Excel ile indirin"
          : "Rapor oluşturucuda yazdırma yok; sonucu Excel ile indirin",
        isList
          ? "Printing is not available for dynamic lists; download the result with Excel"
          : "Printing is not available in the report builder; download the result with Excel",
      ),
    },
    export: { disabledReason: exportReason, run: () => void exportCsv() },
    more: reportMore,
  });
  // F9 runs the report like the other report screens (LedgerReportFrame); the menu item only shows the shortcut.
  useWindowKeyDown(true, (event) => {
    if (event.key !== "F9" || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
    const root = pageRootRef.current;
    if (event.defaultPrevented || isInPopup(event.target) || !root || root.closest("[hidden]") || openDialogs().length) return;
    event.preventDefault();
    runReport();
  });

  return (
    <div ref={pageRootRef} className={`reports-page report-studio${isList ? " custom-list-mode" : ""}`}>
      {breadcrumb}
      <header className="report-topbar">
        <div className="report-topbar-title">
          <h1>
            {isList
              ? tx("Dinamik liste oluşturucu", "Dynamic list builder")
              : tx("Rapor oluşturucu", "Report builder")}
          </h1>
          <span className="report-topbar-meta" aria-live="polite">
            {loading
              ? tx("Yükleniyor…", "Loading…")
              : `${sources.length.toLocaleString(locale)} ${tx("veri kaynağı", "data sources")} · ${saved.length.toLocaleString(locale)} ${
                  isList
                    ? tx("kayıtlı liste", "saved lists")
                    : tx("kayıtlı rapor", "saved reports")
                }`}
          </span>
        </div>
        {!isList && onNavigate && <button type="button" className="secondary ready-report-open" onClick={() => onNavigate("ready-reports")}>{tx("Hazır raporlar", "Ready-made reports")}</button>}
      </header>
      <ActionBarSlot slotRef={slotRef} />
      {error && (
        <div className="report-alert error" role="alert">
          {error}
          <button
            type="button"
            aria-label={tx(
              "Hata bildirimini kapat",
              "Dismiss error notification",
            )}
            onClick={() => setError("")}
          >
            {tx("Kapat", "Close")}
          </button>
        </div>
      )}
      {notice && (
        <div className="report-alert success" role="status">
          {notice}
          <button
            type="button"
            aria-label={tx(
              "Bilgi bildirimini kapat",
              "Dismiss status notification",
            )}
            onClick={() => setNotice("")}
          >
            {tx("Kapat", "Close")}
          </button>
        </div>
      )}
      <div className="report-workspace" aria-busy={busy || loading}>
        <aside
          className="report-pane report-source-pane"
          aria-labelledby="report-source-pane-title"
        >
          <h2 className="report-pane-title" id="report-source-pane-title">
            {tx("Veri kaynağı ve alanlar", "Data source and fields")}
          </h2>
          <label className="report-template-picker"><span>{tx("Hazır şablon", "Ready-made template")}</span><select aria-label={tx("Hazır şablon", "Ready-made template")} value="" disabled={busy || loading} onChange={(event) => applyTemplate(event.target.value)}><option value="">{tx("Şablon seçin", "Choose a template")}</option>{reportTemplates.filter((template) => sources.some((item) => item.code === template.source)).map((template) => <option key={template.id} value={template.id}>{template.label[english ? 1 : 0]}</option>)}</select><small>{tx("Stok bazında satış tutarı veri kümesinde bulunmuyor. Tahsilat ve ödeme listesi ayrı kaynaklardır; birleştirilmiş tür filtresi olmadığından şablon kasa-banka hareketlerini birlikte gösterir. Özet alanı dönem/gruplama sağlar; özel takvim aralıkları için filtreyi düzenleyin.", "The dataset has no stock-level sales amount. Collections and supplier payments are separate sources; without OR filters, the template shows cash and bank activity together. Period grouping is supported; adjust date filters for custom ranges.")}</small></label>
          <label className="report-pane-field">
            <span>{tx("Veri kaynağı", "Data source")}</span>
            <select
              value={definition.source}
              disabled={busy || loading || sources.length === 0}
              onChange={(e) => {
                const next = sources.find((s) => s.code === e.target.value);
                const nextColumns = next?.columns ?? [];
                setDrilldownBase(null);
                setSelectedId("");
                setFiltersOpen(false);
                setDefinition({
                  ...defaultDefinition,
                  source: e.target.value,
                  columns: e.target.value === "customSql" ? [] : nextColumns.slice(0, 5).map((c) => c.code),
                  sortBy: e.target.value === "customSql" ? "sql" : nextColumns[0]?.code ?? defaultDefinition.sortBy,
                  sqlQuery: e.target.value === "customSql" ? "" : undefined,
                  companyIds: e.target.value === "customSql" ? companies.map((company) => company.id) : undefined,
                });
                setResult(null);
              }}
            >
              {sources.length ? (
                sources.map((x) => (
                  <option value={x.code} key={x.code}>
                    {localizedCatalogLabel(x.label)}
                  </option>
                ))
              ) : (
                <option value="">
                  {loading
                    ? tx("Kaynaklar yükleniyor…", "Loading sources…")
                    : tx("Kullanılabilir kaynak yok", "No sources available")}
                </option>
              )}
            </select>
          </label>
          {isSqlQuery ? (
            <fieldset className="report-field-list report-sql-companies" disabled={busy || loading}>
              <legend>{tx("Sorgunun çalışacağı firmalar", "Companies to query")}</legend>
              <div className="report-field-options">
                {companies.map((company) => (
                  <label key={company.id}>
                    <input
                      type="checkbox"
                      checked={(definition.companyIds ?? []).includes(company.id)}
                      onChange={(event) => update({ companyIds: event.target.checked
                        ? [...new Set([...(definition.companyIds ?? []), company.id])]
                        : (definition.companyIds ?? []).filter((id) => id !== company.id) })}
                    />
                    <span>{company.name}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <>
              <fieldset className="report-field-list" disabled={busy}>
                <legend>
                  {isList
                    ? tx("Görünen alanlar", "Visible fields")
                    : tx("Alanlar", "Fields")}
                  <b className="report-count">{definition.columns.length}/12</b>
                </legend>
                <label className="report-field-search">
                  <Search size={14} aria-hidden="true" />
                  <input
                    className="report-column-search"
                    type="search"
                    aria-label={tx("Alanlarda ara", "Search fields")}
                    placeholder={tx("Alanlarda ara", "Search fields")}
                    value={fieldSearch}
                    onChange={(event) => setFieldSearch(event.target.value)}
                  />
                </label>
                <div className="report-field-options">
                  {matchingColumns.map((column) => (
                    <label key={column.code}>
                      <input
                        type="checkbox"
                        checked={definition.columns.includes(column.code)}
                        disabled={
                          !definition.columns.includes(column.code) &&
                          definition.columns.length >= 12
                        }
                        onChange={(e) =>
                          update({
                            columns: e.target.checked
                              ? [...definition.columns, column.code]
                              : definition.columns.filter(
                                  (x) => x !== column.code,
                                ),
                          })
                        }
                      />
                      <span>{localizedCatalogLabel(column.label)}</span>
                    </label>
                  ))}
                  {matchingColumns.length === 0 && (
                    <p className="report-field-empty">
                      {tx("Eşleşen alan yok.", "No matching fields.")}
                    </p>
                  )}
                </div>
              </fieldset>
              <div className="report-sort-block">
                {groupingFields.length === 0 && (
                  <label className="report-pane-field">
                    <span>{tx("Sıralama alanı", "Sort field")}</span>
                    <select
                      disabled={busy}
                      value={definition.sortBy}
                      onChange={(e) => update({ sortBy: e.target.value })}
                    >
                      {columns.map((x) => (
                        <option key={x.code} value={x.code}>
                          {localizedCatalogLabel(x.label)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="report-pane-field report-sort-direction">
                  <span id="report-sort-direction-label">
                    {groupingFields.length > 0
                      ? tx("Grup sırası", "Group order")
                      : tx("Sıralama yönü", "Sort direction")}
                  </span>
                  <button
                    type="button"
                    className="secondary small-button"
                    disabled={busy}
                    aria-pressed={definition.descending}
                    aria-describedby="report-sort-direction-label"
                    onClick={() => update({ descending: !definition.descending })}
                  >
                    {definition.descending
                      ? tx("Azalan", "Descending")
                      : tx("Artan", "Ascending")}
                  </button>
                </div>
              </div>
            </>
          )}
          <button
            type="button"
            className="secondary report-run-button"
            disabled={!!runReason}
            title={runReason ?? `${runLabel} (F9)`}
            onClick={runReport}
          >
            <Play size={15} aria-hidden="true" />
            <span>
              {busy
                ? tx("Çalıştırılıyor…", "Running…")
                : isList
                  ? tx("Listeyi görüntüle", "View list")
                  : tx("Çalıştır", "Run")}
            </span>
            <kbd>F9</kbd>
          </button>
        </aside>
        <section
          className="report-builder report-pane report-main-pane"
          aria-label={isList ? tx("Liste tasarımı", "List design") : tx("Rapor tasarımı", "Report design")}
        >
          <div className="report-main-head">
            <label className="report-name-field">
              <span>
                {isList
                  ? tx("Liste adı", "List name")
                  : tx("Rapor adı", "Report name")}
              </span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                placeholder={
                  isList
                    ? tx(
                        "Örn. Açık satın alma talepleri",
                        "e.g. Open purchase requests",
                      )
                    : tx("Örn. Aktif müşteriler", "e.g. Active customers")
                }
                disabled={!canDesign || !!drilldownBase || busy}
              />
            </label>
            <small className="report-main-source">
              {source
                ? localizedCatalogLabel(source.label)
                : loading
                  ? tx("Kaynak yükleniyor", "Loading source")
                  : tx("Kaynak kullanılamıyor", "Source unavailable")}
            </small>
          </div>
          {isSqlQuery ? (
            <div className="report-sql-query">
              <label htmlFor="report-sql-query">{tx("SQL sorgusu (salt okunur SELECT)", "SQL query (read-only SELECT)")}</label>
              <textarea
                id="report-sql-query"
                ref={sqlQueryRef}
                rows={11}
                spellCheck={false}
                value={definition.sqlQuery ?? ""}
                placeholder={'SELECT i.Code AS FaturaNo, c.Name AS Cari, c.TaxNumber AS VergiNo, i.GrandTotal\nFROM dbo.SalesInvoices AS i\nJOIN dbo.CustomerAccounts AS c ON c.Id = i.CustomerId'}
                onChange={(event) => update({ sqlQuery: event.target.value })}
              />
              <small>{tx("Sorgu seçtiğiniz firmalarda ayrı ayrı çalıştırılır; sonuçlarda Firma sütunu bulunur. En fazla 500 satır döndürülür.", "The query runs separately for each selected company; results include a Company column and are capped at 500 rows.")}</small>
              <button
                type="button"
                className="report-sql-schema-open secondary"
                onClick={() => setSqlSchemaOpen(true)}
              >
                <Database size={16} />
                {tx("Tablo ve alanları görüntüle", "Browse tables and fields")}
                <span>{sqlSchemaTables.length} {tx("tablo", "tables")}</span>
              </button>
              {sqlSchemaOpen && (
                <div className="report-sql-schema-backdrop" onMouseDown={(event) => {
                  if (event.target === event.currentTarget) setSqlSchemaOpen(false);
                }}>
                  <section className="report-sql-schema-dialog" role="dialog" aria-modal="true" aria-labelledby="report-sql-schema-title">
                    <header>
                      <div className="report-sql-schema-heading-icon"><Database size={19} /></div>
                      <div>
                        <p className="eyebrow">{tx("SORGUNUZ İÇİN", "FOR YOUR QUERY")}</p>
                        <h2 id="report-sql-schema-title">{tx("Tablo ve alanlar", "Tables and fields")}</h2>
                        <p>{tx("Bir tablo veya alan seçin; sorgu alanına eklenir.", "Select a table or field to insert it into the query.")}</p>
                      </div>
                      <button type="button" className="report-sql-schema-close" aria-label={tx("Kapat", "Close")} onClick={() => setSqlSchemaOpen(false)}><X size={18} /></button>
                    </header>
                    <label className="report-sql-schema-search">
                      <Search size={16} />
                      <input
                        autoFocus
                        type="search"
                        aria-label={tx("Tablo ve alan ara", "Search tables and fields")}
                        placeholder={tx("Tablo, alan veya veri türü ara…", "Search table, field, or data type…")}
                        value={schemaSearch}
                        onChange={(event) => setSchemaSearch(event.target.value)}
                      />
                      <span>{matchingSqlSchema.length} / {sqlSchemaTables.length}</span>
                    </label>
                    <div className="report-sql-schema-results">
                      {matchingSqlSchema.map((table) => (
                        <section key={`${table.schema}.${table.name}`}>
                          <button type="button" className="report-sql-schema-table" onClick={() => insertSqlToken(`[${table.schema}].[${table.name}]`)}>
                            <span><small>{table.schema}</small><b>{table.name}</b></span><ArrowRight size={15} />
                          </button>
                          {table.columns.map((column) => (
                            <button type="button" className="report-sql-schema-column" key={column.name} onClick={() => insertSqlToken(`[${column.name}]`)}>
                              <span>{column.name}</span><small>{column.dataType}</small>
                            </button>
                          ))}
                        </section>
                      ))}
                      {matchingSqlSchema.length === 0 && <div className="report-sql-schema-empty">{tx("Eşleşen tablo veya alan yok.", "No matching tables or fields.")}</div>}
                    </div>
                    <footer><span>{tx("Tablo adı eklemek için tablo satırını, alan eklemek için alan adını seçin.", "Choose a table row to insert its name, or a field to insert its column name.")}</span><button className="secondary" type="button" onClick={() => setSqlSchemaOpen(false)}>{tx("Tamam", "Done")}</button></footer>
                  </section>
                </div>
              )}
            </div>
          ) : (
            <div className="report-query-bar">
              <div className="report-query-row" role="group" aria-labelledby="report-filter-bar-label">
                <span className="report-query-label" id="report-filter-bar-label">
                  {tx("Filtre", "Filter")}
                  <b className="report-count">{definition.filters.length}/8</b>
                </span>
                <div className="report-chip-list">
                  {definition.filters.map((filter, index) => {
                    const text = filterChipText(filter);
                    const incomplete = filter.operator !== "isNull" && !filter.value.trim();
                    return (
                      <span className={`report-chip${incomplete ? " incomplete" : ""}`} key={index}>
                        <button
                          type="button"
                          className="report-chip-label"
                          disabled={busy}
                          title={tx("Koşulu düzenle", "Edit condition")}
                          onClick={() => setFiltersOpen(true)}
                        >
                          {text}
                        </button>
                        <button
                          type="button"
                          className="report-chip-remove"
                          aria-label={tx(`Koşulu kaldır: ${text}`, `Remove condition: ${text}`)}
                          disabled={busy}
                          onClick={() =>
                            update({
                              filters: definition.filters.filter((_, i) => i !== index),
                            })
                          }
                        >
                          <X size={12} />
                        </button>
                      </span>
                    );
                  })}
                  <button
                    type="button"
                    className="report-chip-add"
                    disabled={busy || definition.filters.length >= 8}
                    onClick={() => {
                      addFilter();
                      setFiltersOpen(true);
                    }}
                  >
                    <Plus size={13} />
                    {tx("Koşul", "Condition")}
                  </button>
                </div>
                {definition.filters.length > 0 && (
                  <button
                    type="button"
                    className="report-query-toggle"
                    aria-expanded={filtersOpen}
                    aria-controls="report-filter-editor"
                    onClick={() => setFiltersOpen((open) => !open)}
                  >
                    {filtersOpen
                      ? tx("Düzenlemeyi kapat", "Close editor")
                      : tx("Koşulları düzenle", "Edit conditions")}
                  </button>
                )}
              </div>
              {filtersOpen && definition.filters.length > 0 && (
                <div className="report-filter-editor" id="report-filter-editor">
                  <ReportFilters
                    columns={columns}
                    filters={definition.filters}
                    busy={busy}
                    onAdd={addFilter}
                    onChange={setFilter}
                    onRemove={(index) =>
                      update({
                        filters: definition.filters.filter((_, i) => i !== index),
                      })
                    }
                  />
                </div>
              )}
              {!isList && (
                <div className="report-query-row" role="group" aria-labelledby="report-group-bar-label">
                  <span className="report-query-label" id="report-group-bar-label">
                    {tx("Grupla", "Group by")}
                    <b className="report-count">{groupingFields.length}/3</b>
                  </span>
                  <div className="report-chip-list">
                    {groupingFields.map((field) => {
                      const label = localizedCatalogLabel(columnMap.get(field)?.label ?? field);
                      return (
                        <span className="report-chip group" key={field}>
                          <span className="report-chip-label">{label}</span>
                          <button
                            type="button"
                            className="report-chip-remove"
                            aria-label={tx(`Gruplamadan çıkar: ${label}`, `Remove from grouping: ${label}`)}
                            disabled={busy}
                            onClick={() => setGrouping(groupingFields.filter((x) => x !== field))}
                          >
                            <X size={12} />
                          </button>
                        </span>
                      );
                    })}
                    <select
                      className="report-chip-add report-chip-select"
                      aria-label={tx("Gruplama alanı ekle", "Add grouping field")}
                      value=""
                      disabled={busy || groupingFields.length >= 3 || groupCandidates.length === 0}
                      onChange={(e) => {
                        if (e.target.value) setGrouping([...groupingFields, e.target.value]);
                      }}
                    >
                      <option value="">
                        {`+ ${tx("Alan", "Field")} (${groupingFields.length}/3)`}
                      </option>
                      {groupCandidates.map((column) => (
                        <option value={column.code} key={column.code}>
                          {localizedCatalogLabel(column.label)}
                        </option>
                      ))}
                    </select>
                  </div>
                  {groupingFields.length > 0 && (
                    <label className="report-aggregate-field">
                      <span>{tx("Toplama ölçüsü", "Aggregation")}</span>
                      <select
                        disabled={busy}
                        value={
                          aggregateOptions.some(
                            (option) => option.code === definition.aggregate,
                          )
                            ? definition.aggregate
                            : "count"
                        }
                        onChange={(e) => update({ aggregate: e.target.value })}
                      >
                        {aggregateOptions.map((option) => (
                          <option value={option.code} key={option.code}>
                            {localizedCatalogLabel(option.label)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              )}
            </div>
          )}
          {busy && (
            <p className="report-loading" role="status" aria-live="polite">
              {tx("İşlem sürüyor…", "Working…")}
            </p>
          )}
          {loadError && (
            <div className="report-load-error" role="alert">
              <span>
                {tx(
                  "Kayıtlı raporlar veya kaynaklar yüklenemedi.",
                  "Saved reports or sources could not be loaded.",
                )}{" "}
                {loadError}
              </span>
              <button
                type="button"
                className="secondary small-button"
                disabled={loading || busy}
                onClick={() => void refresh().catch(() => undefined)}
              >
                {tx("Yeniden dene", "Try again")}
              </button>
            </div>
          )}
          {!result && busy && (
            <div className="report-preview-placeholder" role="status">
              {tx("Sonuçlar hazırlanıyor…", "Preparing results…")}
            </div>
          )}
          {!result && !busy && !loading && !loadError && !error && (
            <div className="report-preview-placeholder">
              {tx(
                "Önizlemeyi görmek için kaynağı ve alanları seçip raporu çalıştırın.",
                "Choose a source and fields, then run the report to see a preview.",
              )}
            </div>
          )}
          {result && (
            <ReportResults
              result={result}
              source={source}
              columns={columns}
              resultGroupingFields={resultGroupingFields}
              isGrouped={isGrouped}
              drilldownBase={drilldownBase}
              busy={busy}
              locale={locale}
              groupValue={groupValue}
              onReturnToGroups={returnToGroups}
              onDrillIntoGroup={drillIntoGroup}
              onPageChange={(page) => void run(page)}
            />
          )}
          <div className="report-security-note">
            {tx(
              "Yalnızca katalogdaki alanlar sorgulanır. Kayıtlar aktif tenant ile filtrelenir; liste/rapor çalıştırmaları ve tanım değişiklikleri audit kaydına yazılır.",
              "Only catalog fields can be queried. Records are filtered to the active tenant; list/report runs and definition changes are written to the audit log.",
            )}
            {canDesign && !admin && (
              <>
                <br />
                {tx(
                  "Kaydettiğiniz liste ve rapor değişiklikleri firma genelinde hemen etkinleşir.",
                  "Saved list and report changes take effect for the whole company immediately.",
                )}
              </>
            )}
          </div>
        </section>
        <SavedReportsPanel
          isList={isList}
          admin={admin}
          canDesign={canDesign}
          loading={loading}
          busy={busy}
          loadError={loadError}
          saved={saved}
          sources={sources}
          selectedId={selectedId}
          locale={locale}
          onRefresh={() => void refresh().catch(() => undefined)}
          onOpen={(report) => void openReport(report)}
          onDuplicate={(report) => void duplicate(report)}
          onRemove={(report) => void remove(report)}
        >
          {selectedId && (
            <section className="saved-history">
              <div>
                <h3>
                  {tx("Tanım geçmişi", "Definition history")} ·{" "}
                  {selectedRevision}
                </h3>
                <p>
                  {tx(
                    "Eski tanım geri yüklendiğinde yeni bir sürüm oluşturulur.",
                    "Restoring an older definition creates a new revision.",
                  )}
                </p>
              </div>
              {history.map((item) => (
                <article key={item.id}>
                  <span>
                    {tx("Sürüm", "Revision")} {item.revision} ·{" "}
                    {new Date(item.createdAt).toLocaleString(locale)}
                  </span>
                  {admin && item.revision !== selectedRevision && (
                    <button
                      className="secondary small-button"
                      disabled={busy}
                      onClick={() => void restore(item)}
                    >
                      {tx("Bu sürümü geri yükle", "Restore this revision")}
                    </button>
                  )}
                </article>
              ))}
            </section>
          )}
        </SavedReportsPanel>
      </div>
    </div>
  );
}
