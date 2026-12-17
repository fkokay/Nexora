import { useEffect, useState } from "react";
import { api } from "../erpApi";
import type { GlobalSearchResult, Locale } from "../WorkspaceComponents";

export type ReadyReport = { id: string; group: string; page: string; label: string; englishLabel: string };
const emptyReports: ReadyReport[] = [];
const standardPages = new Set([
  "customer-balance-report", "customer-aging-report", "inventory-stock-balance-report", "inventory-stock-movement-report",
  "warehouse-location-report", "warehouse-transfer-report", "manufacturing-orders", "foreign-trade-reports", "finance-maturities",
]);
export const customerReportPage = (page: string) => page === "customer-balance-report" || page === "customer-aging-report";
export const normalizeReportSearch = (value: string) => value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i").trim().replace(/\s+/g, " ");
const localizedGroups: Record<string, string> = { Cari: "Accounts", "Stok ve Depo": "Stock and Warehouse", "Üretim": "Manufacturing", "Dış Ticaret": "Foreign Trade", Finans: "Finance" };
export const reportGroup = (item: ReadyReport, locale: Locale) => locale === "en" ? localizedGroups[item.group] ?? item.group : item.group;
export const reportLabel = (item: ReadyReport, locale: Locale) => locale === "en" ? item.englishLabel : item.label;
export const reportTerms = (item: ReadyReport) => [item.label, item.englishLabel, item.group, reportGroup(item, "en")];

export function useReadyReportCatalog(token: string, enabled = true, tenantId?: string) {
  const [loaded, setLoaded] = useState<{ token: string; tenantId?: string; items: ReadyReport[]; error?: string }>();
  useEffect(() => {
    if (!enabled || !token) { setLoaded(undefined); return; }
    const abort = new AbortController();
    void api<ReadyReport[]>("/api/reports/ready-catalog", token, { signal: abort.signal }).then((items) => {
      if (!abort.signal.aborted) setLoaded({ token, tenantId, items: Array.isArray(items) ? items : [] });
    }).catch((error: unknown) => {
      if (!abort.signal.aborted) setLoaded({ token, tenantId, items: [], error: error instanceof Error ? error.message : "Raporlar yüklenemedi." });
    });
    return () => abort.abort();
  }, [enabled, token, tenantId]);
  const current = loaded?.token === token && loaded?.tenantId === tenantId ? loaded : undefined;
  return { items: current?.items ?? emptyReports, error: current?.error, loading: enabled && !!token && !current };
}

/** The same-page menu label remains searchable, but canonical reports come exclusively from the server's authorized list. */
export function mergeReportSearchPages(pages: GlobalSearchResult[], reports: ReadyReport[], locale: Locale) {
  const reportPages = new Set([...standardPages, ...reports.map((item) => item.page)]);
  const visible = pages.filter((item) => !item.page || !reportPages.has(item.page));
  const seen = new Set<string>();
  for (const report of reports) {
    if (seen.has(report.page)) continue;
    seen.add(report.page);
    const aliases = pages.filter((item) => item.page === report.page).flatMap((item) => [item.label, ...(item.searchTerms ?? [])]);
    visible.push({ kind: "report", page: report.page, label: reportLabel(report, locale),
      description: reportGroup(report, locale) + " · " + (locale === "en" ? "Report" : "Rapor"),
      searchTerms: [...reportTerms(report), ...aliases] });
  }
  return visible;
}

export function authorizedReportQuickLinks(quickLinks: GlobalSearchResult[], authorizedPages: GlobalSearchResult[]) {
  const reports = new Map(authorizedPages.filter((result) => result.kind === "report").map((result) => [result.page, result]));
  return quickLinks.flatMap((result) => {
    if (!result.page) return [result];
    const report = reports.get(result.page);
    return report ? [report] : standardPages.has(result.page) ? [] : [result];
  });
}
