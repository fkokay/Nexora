import type { GlobalSearchResult, Locale } from "./WorkspaceComponents";
import type { LowCodeCapabilities } from "./useLowCodeCapabilities";
import { moduleMenus, SUBROUTE_PARENTS, subNavRows } from "./shell/moduleMenus";
import { workbenchRailItems } from "./shell/railItems";
import { knownPageTitle } from "./workspace-navigation";

export type StandardSearchMenu = {
  revision: number;
  items: { page: string; label: string | null; hidden?: boolean }[];
};

// Existing launchable New actions; unlike record views/actions these do not need an ID.
const standaloneActions = [
  "crm-opportunity-create",
  "hr-employee-create",
  "fixed-asset-create",
  "finance-account-create",
  "finance-credit-facility-create",
  "finance-journal-voucher-document",
  "manufacturing-order-create",
  "manufacturing-work-center-create",
  "manufacturing-recipe-document",
  "purchase-order-document",
  "purchase-invoice-document",
] as const;

const adminPages = [
  "audit", "access", "company-settings", "settings-members", "license-settings", "settings-series",
  "address-definitions", "custom-lists", "integrations", "settings-e-transactions",
  "settings-notifications", "settings-storage", "settings-system", "ai-settings",
] as const;

const customTools = [
  ["custom-forms", "customForms"],
  ["workflows", "workflows"],
  ["business-rules", "businessRules"],
  ["custom-menus", "customMenus"],
  ["screen-views", "screenViews"],
] as const;

type Options = {
  tenantRole?: string;
  locale: Locale;
  labels: readonly GlobalSearchResult[];
  standardMenu: StandardSearchMenu | null;
  lowCode?: LowCodeCapabilities;
  activatedModules?: readonly GlobalSearchResult[];
  customMenus?: readonly GlobalSearchResult[];
};

/** Index the same standalone routes as the workspace menus, not every URL that the router can handle. */
export function buildWorkspaceMenuSearch({
  tenantRole, locale, labels, standardMenu, lowCode, activatedModules = [], customMenus = [],
}: Options): GlobalSearchResult[] {
  if (!tenantRole) return [];
  const english = locale === "en";
  const isAdmin = tenantRole === "TenantAdmin";
  const adminSet = new Set<string>(adminPages);
  const settingByPage = new Map(standardMenu?.items.map((item, index) => [item.page, { ...item, index }]));
  const hidden = new Set(standardMenu?.items.filter((item) => item.hidden).map((item) => item.page));
  const registered = new Map(labels.flatMap((entry) => entry.page ? [[entry.page, entry] as const] : []));
  const allowedRails = workbenchRailItems.filter((rail) => !("adminOnly" in rail && rail.adminOnly) || isAdmin);
  const builtIn = new Map<string, GlobalSearchResult>();
  const groups = new Map<string, string>();
  const generalGroup = english ? "Workspace" : "Çalışma alanı";
  const settingsGroup = english ? "Settings" : "Ayarlar";
  const customizationGroup = english ? "Platform Customization" : "Platform Uyarlama";
  const allowed = (page: string) =>
    !hidden.has(page) && !(page === "launcher" && hidden.has("dashboard")) && (!adminSet.has(page) || isAdmin);

  const add = (page: string, group: string, fallback?: string, parentPage?: string) => {
    if (builtIn.has(page) || !allowed(page) || (parentPage && !allowed(parentPage))) return;
    const source = registered.get(page);
    const canonical = source?.label || knownPageTitle(page, locale) || fallback;
    if (!canonical) return;
    const rename = (settingByPage.get(page) ?? (page === "launcher" ? settingByPage.get("dashboard") : undefined))?.label?.trim();
    builtIn.set(page, {
      page,
      label: rename || canonical,
      description: source?.description || group,
      ...(rename && rename !== canonical ? { searchTerms: [canonical] } : {}),
      ...(parentPage ? { parentPage } : {}),
    });
    groups.set(page, group);
  };

  // Start with the secondary menus: a rail icon does not rename its target list (e.g. Satış → Satış Faturaları).
  for (const menu of moduleMenus) {
    if (!allowedRails.some((rail) => rail.id === menu.railId)) continue;
    for (const page of subNavRows(menu, hidden)) add(page, menu.title[english ? 1 : 0]);
  }
  for (const rail of allowedRails) {
    const label = rail.label[english ? 1 : 0];
    add(rail.page, rail.id === "projects" ? label : generalGroup, label, SUBROUTE_PARENTS[rail.page]);
  }

  add("settings", settingsGroup);
  add("modules", generalGroup);
  if (isAdmin) for (const page of adminPages) add(page, settingsGroup);
  for (const [page, capability] of customTools) if (lowCode?.[capability]?.canRead) add(page, customizationGroup);

  // Keep existing usable action shortcuts with their owning screen; omit data-driven editors and legacy redirects.
  for (const page of standaloneActions) {
    const parent = SUBROUTE_PARENTS[page];
    if (parent && builtIn.has(parent)) add(page, groups.get(parent) || generalGroup, undefined, parent);
  }

  const pages = [...builtIn.values()];
  if (standardMenu?.revision) {
    const byGroup = new Map<string, GlobalSearchResult[]>();
    for (const item of pages) {
      const group = item.description;
      byGroup.set(group, [...(byGroup.get(group) ?? []), item]);
    }
    for (const items of byGroup.values()) items.sort((a, b) =>
      (settingByPage.get(a.page!)?.index ?? Number.MAX_SAFE_INTEGER) -
      (settingByPage.get(b.page!)?.index ?? Number.MAX_SAFE_INTEGER));
    for (let index = 0; index < pages.length; index++) pages[index] = byGroup.get(pages[index].description)!.shift()!;
  }
  // These responses are already tenant-scoped and permission-filtered by their menu endpoints.
  // Walk duplicates once; distinct permitted shortcuts can keep their separate names.
  const dynamicKeys = new Set<string>();
  const dynamic = [...activatedModules, ...customMenus]
    .map((item) => item.page === "dashboard" && allowed("dashboard") ? { ...item, page: "launcher" } : item)
    .filter((item) => {
      const target = item.page;
      if (!target || !allowed(target)) return false;
      if (item.selection ? !target.startsWith("module:") : item.kind !== "custom-menu") return false;
      if (!item.selection && !target.startsWith("custom-page:") && !builtIn.has(target)) return false;
      if (!item.selection && builtIn.get(target)?.label === item.label) return false;
      const key = [target, item.label].join("\u0000");
      if (dynamicKeys.has(key)) return false;
      dynamicKeys.add(key);
      return true;
    });
  return [...pages, ...dynamic];
}
