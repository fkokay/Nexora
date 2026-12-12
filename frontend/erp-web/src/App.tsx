import { WorkspaceAuthPage } from "./WorkspaceAuthPage";
import { PlatformAdminShellPage } from "./PlatformAdminShellPage";
import { EmbeddedStudioWaitingPage } from "./EmbeddedStudioWaitingPage";
import DesignerCanvasHost from "./designer-canvas/DesignerCanvasHost";
import { readCanvasParams } from "./designer-canvas/canvasProtocol";
import { type GlobalSearchResult, type Locale } from "./WorkspaceComponents";
import { WorkspaceShellPage } from "./WorkspaceShellPage";
import { ModuleLauncher } from "./ModuleLauncherPage";
import type { ErpDashboardSummary } from "./dashboard/types";
import type { ExchangeRate } from "./exchange-rates/types";
import type { FinancialAccount } from "./erp-types";
import { CommandProvider } from "./commands/CommandProvider";
import { useWorkspaceTabs } from "./useWorkspaceTabs";
import { useWorkspaceGlobalCommands } from "./useWorkspaceGlobalCommands";
import { useWorkspaceSearch } from "./useWorkspaceSearch";
import type { ModuleMenuSelection } from "./ModuleMarketplacePage";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./service-status.css";
import "./erp-redesign.css";
import "./inventory-management.css";
import "./finance-workbench.css";
import "./sales-purchasing-workbench.css";
import "./security-workbench.css";
import "./screen-design-system.css";
import "./erp-navigation.css";
import { api } from "./erpApi";
import { setPageParams } from "./pageNavigation";
import {
  tokenKey,
  refreshTokenKey,
  activeTenantKey,
  platformAdminAvailableKey,
  platformSessionKey,
  workspaceStorageKey,
} from "./workspace-storage";

import { financePageTitles } from "./financeCatalog";
import { useSystemPageMap } from "./system-pages/useSystemPageMap";
import {
  shellText,
  inventoryPageTitles,
  inventoryPageTitle,
  manufacturingPageTitles,
  manufacturingPageTitle,
  salesNavigationPages,
  purchasingNavigationPages,
  salesPageTitle,
  standalonePageTitle,
} from "./workspace-navigation";
import type {
  Theme,
  Tenant,
  Dashboard,
  InventoryPageKey,
  ManufacturingPageKey,
} from "./erp-types";
export type * from "./erp-types";

const defaultGlobalQuickMenuPages = [
  "customers",
  "customer-ledger",
  "sales-invoices",
  "sales-purchase-invoices",
  "sales-orders",
  "inventory-stock",
  "finance-accounts",
  "finance-maturities",
  "reports",
];

export default function App() {
  return (
    <CommandProvider>
      <AppContent />
    </CommandProvider>
  );
}

function AppContent() {
  const searchParams = new URLSearchParams(window.location.search);
  const standaloneStudio = searchParams.get("app") === "studio";
  const embeddedStudioTool = searchParams.get("embeddedStudio") === "1";
  const canvasParams = readCanvasParams(window.location.search);
  const trustedStudioOrigin = (() => {
    const configuredStudioUrl =
      import.meta.env.VITE_STUDIO_URL ||
      (import.meta.env.DEV
        ? "http://localhost:5174/"
        : "https://nexorastudio.ozgurteknolojiyazilim.com/");
    try {
      return new URL(configuredStudioUrl, window.location.origin).origin;
    } catch {
      return "https://nexorastudio.ozgurteknolojiyazilim.com";
    }
  })();
  useEffect(() => {
    document.documentElement.classList.toggle(
      "embedded-studio-tool",
      embeddedStudioTool,
    );
    return () =>
      document.documentElement.classList.remove("embedded-studio-tool");
  }, [embeddedStudioTool]);
  const [locale, setLocale] = useState<Locale>(() =>
    localStorage.getItem("aierp.locale") === "en" ? "en" : "tr",
  );
  const [theme, setTheme] = useState<Theme>(() => {
    const initialTheme =
      localStorage.getItem("aierp.theme") === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = initialTheme;
    return initialTheme;
  });
  const tx = (key: string) => shellText[locale][key] ?? key;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("aierp.theme", theme);
  }, [theme]);
  useEffect(() => {
    const addFormLine = (event: KeyboardEvent) => {
      if (!(event.ctrlKey && event.shiftKey && event.key === "Enter")) return;
      const activeElement = document.activeElement;
      const form = activeElement instanceof Element ? activeElement.closest("form") : null;
      const addButton = form?.querySelector<HTMLButtonElement>("[data-line-add-shortcut]");
      if (!addButton || addButton.disabled) return;
      event.preventDefault();
      addButton.click();
    };
    window.addEventListener("keydown", addFormLine);
    return () => window.removeEventListener("keydown", addFormLine);
  }, []);
  useEffect(() => {
    if (locale !== "en") return;
    let active = true;
    let observer: MutationObserver | undefined;
    const root = document.getElementById("root") ?? document.body;
    void import("./locale").then(async ({ localizeMountedUi, loadEnglishDictionaries }) => {
      await loadEnglishDictionaries();
      if (!active) return;
      const apply = () => localizeMountedUi(root, locale);
      apply();
      observer = new MutationObserver(apply);
      observer.observe(root, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: [
          "placeholder",
          "title",
          "aria-label",
          "aria-description",
          "alt",
        ],
      });
    });
    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [locale]);
  function changeLocale(next: Locale) {
    setLocale(next);
    localStorage.setItem("aierp.locale", next);
    window.dispatchEvent(new Event("aierp:localechange"));
  }
  const studioUrl =
    import.meta.env.VITE_STUDIO_URL ||
    (import.meta.env.DEV ? "http://localhost:5174/" : "");
  const [token, setToken] = useState(localStorage.getItem(tokenKey) || "");
  const loadDashboardSummary = useCallback(
    () => api<ErpDashboardSummary>("/api/dashboard/erp-summary", token),
    [token],
  );
  const loadDashboardExchangeRates = useCallback(
    () => api<ExchangeRate[]>("/api/finance/exchange-rates", token),
    [token],
  );
  const loadDashboardFinancialAccounts = useCallback(
    () => api<FinancialAccount[]>("/api/finance/accounts/", token),
    [token],
  );
  const [tenant, setTenant] = useState<Tenant | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(activeTenantKey) || "null");
    } catch {
      return null;
    }
  });
  // Tasarımcı tuvali yalnız bu belgede Studio'dan geçerli NEXORA_STUDIO_AUTH geldikten sonra çizilir; localStorage'daki
  // (başka firmaya ait olabilecek) belirteçle sayfa yüklenmez.
  const [studioAuthReceived, setStudioAuthReceived] = useState(false);
  const [canvasTenantError, setCanvasTenantError] = useState("");
  const studioAuthResolving = useRef(false);
  // System page runtime map: fetched once per tenant selection; page keys stay unchanged.
  const systemPages = useSystemPageMap(token, tenant?.id ?? "");
  useEffect(() => {
    if (!embeddedStudioTool) return;
    const receiveStudioSession = (event: MessageEvent<unknown>) => {
      if (
        event.origin !== trustedStudioOrigin ||
        event.source !== window.parent ||
        !event.data ||
        typeof event.data !== "object"
      )
        return;
      const message = event.data as {
        type?: unknown;
        token?: unknown;
        tenant?: unknown;
      };
      if (
        message.type !== "NEXORA_STUDIO_AUTH" ||
        typeof message.token !== "string" ||
        !message.token.trim() ||
        !message.tenant ||
        typeof message.tenant !== "object"
      )
        return;
      if (studioAuthResolving.current) return;
      const nextTenant = message.tenant as Partial<Tenant>;
      if (
        typeof nextTenant.id !== "string" ||
        typeof nextTenant.name !== "string" ||
        typeof nextTenant.slug !== "string" ||
        typeof nextTenant.role !== "string"
      )
        return;
      studioAuthResolving.current = true;
      const studioTenant = {
        id: nextTenant.id,
        name: nextTenant.name,
        slug: nextTenant.slug,
        role: nextTenant.role,
      };
      void (async () => {
        try {
          let sessionToken = message.token as string;
          let selectedTenant = studioTenant;
          if (canvasParams?.studioTenantId && canvasParams.studioTenantId !== studioTenant.id) {
            const selection = await api<{ accessToken: string; tenant: Tenant }>("/api/auth/select-tenant", sessionToken, {
              method: "POST",
              body: JSON.stringify({ tenantId: canvasParams.studioTenantId }),
            });
            sessionToken = selection.accessToken;
            selectedTenant = selection.tenant;
          }
          setCanvasTenantError("");
          setToken(sessionToken);
          setTenant(selectedTenant);
          setStudioAuthReceived(true);
        } catch {
          setCanvasTenantError("Tuval, ERP'de bu firmayı seçince açılır.");
        }
      })();
    };
    window.addEventListener("message", receiveStudioSession);
    return () => window.removeEventListener("message", receiveStudioSession);
  }, [embeddedStudioTool, trustedStudioOrigin, canvasParams?.studioTenantId]);
  const [tenants, setTenants] = useState<Tenant[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("aierp.tenants") || "[]");
    } catch {
      return [];
    }
  });
  const [platformAdminAvailable, setPlatformAdminAvailable] = useState(
    localStorage.getItem(platformAdminAvailableKey) === "true",
  );
  const [platformSession, setPlatformSession] = useState(
    localStorage.getItem(platformSessionKey) === "true",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [platformStatus, setPlatformStatus] = useState<
    "checking" | "ready" | "unavailable"
  >("checking");
  const [globalQuickMenuEditMode, setGlobalQuickMenuEditMode] = useState(false);
  const globalQuickMenuStorageKey = `aierp.quick-menu.${encodeURIComponent((localStorage.getItem("aierp.user") || "user").trim().toLocaleLowerCase("tr-TR"))}`;
  const [globalQuickMenuPageIds, setGlobalQuickMenuPageIds] = useState<
    string[]
  >(() => {
    try {
      const saved = localStorage.getItem(globalQuickMenuStorageKey);
      return saved === null
        ? defaultGlobalQuickMenuPages
        : (JSON.parse(saved) as string[]);
    } catch {
      return defaultGlobalQuickMenuPages;
    }
  });
  const [pendingPurchaseSupplier, setPendingPurchaseSupplier] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [selectedModuleMenu, setSelectedModuleMenu] =
    useState<ModuleMenuSelection | null>(null);
  const [tenantModuleSearchItems, setTenantModuleSearchItems] = useState<
    GlobalSearchResult[]
  >([]);
  const [customMenuSearchItems, setCustomMenuSearchItems] = useState<
    GlobalSearchResult[]
  >([]);
  const [tenantModuleSearchReady, setTenantModuleSearchReady] = useState(false);
  const [developerModeOpen, setDeveloperModeOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [standardMenu, setStandardMenu] = useState<{ revision: number; items: { page: string; label: string | null; hidden?: boolean }[] } | null>(null);
  useEffect(() => {
    let active = true;
    setStandardMenu(null);
    if (!token || !tenant?.id) return;
    const load = () => void api<{ revision: number; items: { page: string; label: string | null; hidden?: boolean }[] }>("/api/custom-menus/standard/", token)
      .then(layout => { if (active) setStandardMenu(layout); })
      .catch(() => { if (active) setStandardMenu(null); });
    load();
    window.addEventListener("focus", load);
    return () => { active = false; window.removeEventListener("focus", load); };
  }, [token, tenant?.id]);
  const hiddenMenuPages = useMemo(
    () => new Set((standardMenu?.items ?? []).filter((item) => item.hidden).map((item) => item.page)),
    [standardMenu],
  );
  useEffect(() => {
    let active = true;
    setCustomMenuSearchItems([]);
    if (!token || !tenant?.id) return;
    void api<Array<{ id: string; label: string; targetPage: string }>>(
      "/api/custom-menus/",
      token,
    )
      .then((entries) => {
        if (!active) return;
        setCustomMenuSearchItems(
          entries.map((entry) => ({
            kind: "custom-menu",
            page: entry.targetPage,
            label: entry.label,
            description: locale === "en" ? "Custom menus" : "Özel Menüler",
          })),
        );
      })
      .catch(() => {
        if (active) setCustomMenuSearchItems([]);
      });
    return () => {
      active = false;
    };
  }, [token, tenant?.id, locale]);
  const globalSearchPages: GlobalSearchResult[] = useMemo(() => {
    const pageResults: GlobalSearchResult[] = [
      {
        page: "customers",
        label: tx("customers"),
        description: "Cari",
      },
      {
        page: "customer-create",
        label: locale === "en" ? "New customer card" : "Yeni Cari Kart",
        description: "Cari",
      },
      {
        page: "customer-ledger",
        label: locale === "en" ? "Customer account movements" : "Cari Hesap Hareketleri",
        description: "Cari",
      },
      {
        page: "customer-balance-report",
        label: locale === "en" ? "Customer balance list" : "Cari Bakiye Listesi",
        description: "Cari",
      },
      {
        page: "customer-aging-report",
        label: locale === "en" ? "Receivables and payables aging" : "Vade Yaşlandırma",
        description: "Cari",
      },
      {
        page: "customer-groups",
        label: locale === "en" ? "Customer groups" : "Cari Grupları",
        description: "Cari",
      },
      {
        page: "customer-payment-terms",
        label: locale === "en" ? "Payment terms" : "Ödeme vadeleri",
        description: "Cari",
      },
      {
        page: "finance-account-create",
        label: locale === "en" ? "New cash register" : "Yeni Kasa Tanımla",
        description: tx("finance"),
      },
      {
        page: "crm-opportunities",
        label: tx("crm"),
        description: "Cari",
      },
      {
        page: "crm-opportunity-create",
        label: locale === "en" ? "New opportunity" : "Yeni fırsat",
        description: "Cari",
      },
      // The card view opens with a record id from Stok Kartları; it is not a launchable screen on its own.
      ...Object.keys(inventoryPageTitles).filter((key) => key !== "inventory-stock-card").map((key) => ({
        page: key,
        label: inventoryPageTitle(key as InventoryPageKey, locale),
        description: tx("inventory"),
      })),
      ...salesNavigationPages.map((key) => ({
        page: key,
        label: salesPageTitle(key, locale),
        description: tx("sales"),
      })),
      ...purchasingNavigationPages
        .filter((key) => !salesNavigationPages.includes(key))
        .map((key) => ({
          page: key,
          label: salesPageTitle(key, locale),
          description: tx("purchasing"),
        })),
      ...Object.entries(financePageTitles).map(([key, label]) => ({
        page: key,
        label:
          locale === "en"
            ? (
                {
                  "finance-accounts": "Cash registers",
                  "finance-banks": "Bank accounts",
                  "finance-statements": "Bank statements",
                  "finance-cash-flow": "Cash flow",
                  "finance-fx": "FX & valuation",
                  "finance-ledger": "General ledger",
                  "finance-ledger-chart": "Chart of accounts",
                  "finance-ledger-mappings": "Account mappings",
                  "finance-journal-voucher-document": "Journal voucher document",
                  "finance-trial-balance": "Trial balance",
                  "finance-balance-sheet": "Balance sheet",
                  "finance-journal-ledger": "Journal ledger",
                  "finance-transfer-sources": "Transferable subledger sources",
                  "finance-budget": "Budget planning",
                  "finance-cash-budget": "Direct cash budget",
                  "finance-exposure": "FX exposure",
                  "finance-maturities": "Maturity tracking",
                  "finance-instruments": "Checks & promissory notes",
                  "finance-credit-facilities": "Loans & financing",
                } as Record<string, string>
              )[key]
            : label,
        description: [
          "finance-ledger",
          "finance-ledger-chart",
          "finance-ledger-mappings",
          "finance-balance-sheet",
          "finance-journal-ledger",
          "finance-transfer-sources",
        ].includes(key)
          ? locale === "en"
            ? "General ledger"
            : "Genel Muhasebe"
          : tx("finance"),
      })),
      // Built-in modules without their own page-title map; they were reachable only by URL/tab.
      {
        page: "hr-employees",
        label: locale === "en" ? "Employees" : "Personel",
        description: locale === "en" ? "Human resources" : "İnsan Kaynakları",
      },
      {
        page: "hr-employee-create",
        parentPage: "hr-employees",
        label: locale === "en" ? "New employee card" : "Yeni personel kartı",
        description: locale === "en" ? "Human resources" : "İnsan Kaynakları",
      },
      {
        page: "hr-leave-requests",
        label: locale === "en" ? "Leave requests" : "İzin talepleri",
        description: locale === "en" ? "Human resources" : "İnsan Kaynakları",
      },
      {
        page: "hr-attendance",
        label: locale === "en" ? "Attendance" : "Puantaj",
        description: locale === "en" ? "Human resources" : "İnsan Kaynakları",
      },
      {
        page: "hr-period-summary",
        label: locale === "en" ? "Period summary" : "Dönem özeti",
        description: locale === "en" ? "Human resources" : "İnsan Kaynakları",
      },
      {
        page: "human-resources",
        label: locale === "en" ? "Payroll and pay" : "Bordro ve ücret",
        description: locale === "en" ? "Human resources" : "İnsan Kaynakları",
      },
      {
        page: "fixed-assets",
        label: locale === "en" ? "Fixed assets" : "Duran Varlıklar",
        description: tx("finance"),
      },
      {
        page: "fixed-asset-create",
        parentPage: "fixed-assets",
        label: locale === "en" ? "New fixed asset acquisition" : "Yeni edinim",
        description: locale === "en" ? "Fixed assets" : "Duran Varlık",
      },
      {
        page: "foreign-trade",
        label: locale === "en" ? "Foreign trade" : "Dış Ticaret",
        description: locale === "en" ? "Foreign trade" : "Dış Ticaret",
      },
      {
        page: "modules",
        label: locale === "en" ? "Module marketplace" : "Modül pazaryeri",
        description: locale === "en" ? "Module marketplace" : "Modül pazaryeri",
      },
      ...Object.keys(manufacturingPageTitles).map((key) => ({
        page: key,
        label: manufacturingPageTitle(key as ManufacturingPageKey, locale),
        description: tx("manufacturing"),
      })),
      {
        page: "reports",
        label: tx("reports"),
        description:
          locale === "en" ? "Platform Customization" : "Platform Uyarlama",
      },
      {
        page: "audit",
        label: tx("audit"),
        description: locale === "en" ? "Management" : "Yönetim",
      },
      {
        page: "access",
        label: tx("access"),
        description: locale === "en" ? "Management" : "Yönetim",
      },
      {
        page: "settings",
        label: tx("settings"),
        description: locale === "en" ? "Management" : "Yönetim",
      },
      {
        page: "ai-settings",
        label:
          locale === "en" ? "AI provider settings" : "AI sağlayıcı ayarları",
        description:
          locale === "en" ? "Platform Customization" : "Platform Uyarlama",
      },
    ];
    // Screens opened from a module sub-menu or the settings panel; without these rows search cannot find them.
    const adminPages = ["company-settings", "settings-members", "license-settings", "settings-series", "address-definitions", "custom-lists", "integrations", "settings-e-transactions", "settings-notifications", "settings-storage", "settings-system"];
    const listed = (pages: string[], description: string) =>
      pages.map((key) => ({ page: key, label: standalonePageTitle(key, locale) ?? key, description }));
    pageResults.push(
      ...listed(["fixed-asset-depreciation-run", "fixed-asset-assignments", "fixed-asset-depreciation-report", "fixed-asset-categories"], locale === "en" ? "Fixed assets" : "Duran Varlık"),
      ...listed(["hr-workplace-calendar"], locale === "en" ? "Human resources" : "İnsan Kaynakları"),
      ...listed(["foreign-trade-reports"], locale === "en" ? "Foreign trade" : "Dış Ticaret"),
      ...listed(["ready-reports"], tx("reports")),
      ...listed(adminPages, tx("settings")),
    );
    const visible = [...pageResults, ...tenantModuleSearchItems, ...customMenuSearchItems].filter(
      (result) =>
        !["audit", "access", "settings", ...adminPages].includes(result.page || "") ||
        tenant?.role === "TenantAdmin",
    );
    if (!standardMenu || standardMenu.revision === 0) return visible;
    const settings = new Map(standardMenu.items.map((item, index) => [item.page, { ...item, index }]));
    const renamed = visible.map(item => {
      const setting = item.page ? settings.get(item.page) : undefined;
      return item.kind !== "custom-menu" && setting?.label
        ? { ...item, label: setting.label }
        : item;
    });
    // Reorder within existing groups while preserving their positions and permission filtering.
    const groups = new Map<string, GlobalSearchResult[]>();
    for (const item of renamed) {
      const key = item.description;
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    for (const items of groups.values()) items.sort((a, b) =>
      (settings.get(a.page ?? "")?.index ?? Number.MAX_SAFE_INTEGER) - (settings.get(b.page ?? "")?.index ?? Number.MAX_SAFE_INTEGER));
    return renamed.map(item => groups.get(item.description)!.shift()!);
  }, [locale, tenant?.role, tenantModuleSearchItems, customMenuSearchItems, standardMenu]);
  const {
    page,
    setActivePage,
    setPage,
    moduleTabs,
    workCenterRail,
    setModuleTabs,
    dirtyTabs,
    setDirtyTabs,
    notice,
    closeModuleTab,
    closeTabForBlockedOpen,
    dismissNotice,
    tabLastUsed,
    confirmCloseModuleTab,
    pendingCloseTab,
    cancelCloseModuleTab,
    moveModuleTab,
    resetWorkspace,
  } = useWorkspaceTabs({
    standaloneStudio,
    embeddedStudioTool,
    tenantId: tenant?.id,
    platformSession,
    locale,
    pageResults: globalSearchPages,
    onSelectModule: setSelectedModuleMenu,
  });
  const globalQuickLinks = useMemo(
    () =>
      [
        ...globalQuickMenuPageIds.map((key) =>
          globalSearchPages.find((result) => result.page === key),
        ),
      ].filter(
        (result, index, array): result is GlobalSearchResult =>
          Boolean(result) &&
          array.findIndex((item) => item?.page === result?.page) === index,
      ).sort((a, b) => {
        if (!standardMenu || standardMenu.revision === 0) return 0;
        const ranks = new Map(standardMenu.items.map((item, index) => [item.page, index]));
        return (ranks.get(a.page ?? "") ?? Number.MAX_SAFE_INTEGER) - (ranks.get(b.page ?? "") ?? Number.MAX_SAFE_INTEGER);
      }),
    [globalSearchPages, globalQuickMenuPageIds, standardMenu],
  );
  const workspaceSearch = useWorkspaceSearch({
    pages: globalSearchPages,
    quickLinks: globalQuickLinks,
    locale,
    token,
    tenant,
    page,
    setPage,
    onSelectModule: setSelectedModuleMenu,
  });
  const {
    activeIndex: globalSearchActiveIndex,
    open: globalSearchOpen,
    setOpen: setGlobalSearchOpen,
    query: globalSearchQuery,
    customerSearch: globalCustomerSearch,
    inputRef: globalSearchInputRef,
    results: globalSearchResults,
    openSearch: openGlobalSearch,
    toggleSearch: toggleGlobalSearch,
    moveActiveIndex,
    changeQuery,
    openResult: runGlobalSearchResult,
    clearQuery: clearGlobalSearchQuery,
  } = workspaceSearch;
  useEffect(() => {
    try {
      const saved = localStorage.getItem(globalQuickMenuStorageKey);
      setGlobalQuickMenuPageIds(
        saved === null
          ? defaultGlobalQuickMenuPages
          : (JSON.parse(saved) as string[]),
      );
    } catch {
      setGlobalQuickMenuPageIds(defaultGlobalQuickMenuPages);
    }
  }, [globalQuickMenuStorageKey]);
  function toggleGlobalQuickMenuPage(pageId: string) {
    setGlobalQuickMenuPageIds((current) => {
      const next = current.includes(pageId)
        ? current.filter((id) => id !== pageId)
        : [...current, pageId];
      localStorage.setItem(globalQuickMenuStorageKey, JSON.stringify(next));
      return next;
    });
  }
  useWorkspaceGlobalCommands({
    page,
    moduleTabs,
    searchOpen: globalSearchOpen,
    searchInputRef: globalSearchInputRef,
    onOpenSearch: openGlobalSearch,
    onToggleSearch: toggleGlobalSearch,
    onCloseSearch: () => setGlobalSearchOpen(false),
    onClearSearch: clearGlobalSearchQuery,
    onSelectTab: setPage,
    onCloseTab: closeModuleTab,
  });
  useEffect(() => {
    if (!tenantModuleSearchReady) return;
    const activeModule = tenantModuleSearchItems.find(
      (item) => item.page === page,
    );
    if (activeModule?.selection) setSelectedModuleMenu(activeModule.selection);
    else if (page.startsWith("module:")) {
      setActivePage("launcher");
      setModuleTabs((current) =>
        current.filter((tab) => !tab.id.startsWith("module:")),
      );
    }
  }, [tenantModuleSearchReady, tenantModuleSearchItems, page]);
  useEffect(() => {
    if (!token) return;
    const onTokenRefreshed = (event: Event) => {
      const refreshedToken = (event as CustomEvent<string>).detail;
      if (refreshedToken) setToken(refreshedToken);
    };
    const onSessionExpired = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== token) return;
      logout();
      setError(
        locale === "en"
          ? "Your session expired. Sign in again."
          : "Oturum süreniz doldu. Lütfen yeniden giriş yapın.",
      );
    };
    window.addEventListener("aierp:token-refreshed", onTokenRefreshed);
    window.addEventListener("aierp:session-expired", onSessionExpired);
    return () => {
      window.removeEventListener("aierp:token-refreshed", onTokenRefreshed);
      window.removeEventListener("aierp:session-expired", onSessionExpired);
    };
  }, [token, locale]);

  function openStudio(contextPage = page, section?: string) {
    if (!studioUrl) {
      setError(
        "AI Development Studio adresi yapılandırılmamış. Üretim ortamında VITE_STUDIO_URL değerini ayarlayın.",
      );
      return;
    }
    const destination = new URL(studioUrl, window.location.origin);
    destination.searchParams.set("contextPage", contextPage);
    destination.searchParams.set("platformOrigin", window.location.origin);
    const labels: Record<string, string> = {
      customers: "Cari Hesaplar",
      "crm-opportunities": "CRM Fırsatları",
      "human-resources": "İnsan Kaynakları",
      "hr-employees": "Personel",
      "hr-employee-create": "Personel kartı",
      "hr-leave-requests": "İzin talepleri",
      "hr-attendance": "Puantaj",
      "hr-period-summary": "Dönem özeti",
      "hr-workplace-calendar": "İşyeri ve takvim",
      "fixed-assets": "Sabit Kıymetler",
      "fixed-asset-create": "Yeni edinim",
      "fixed-asset-card": "Kıymet kartı",
      "fixed-asset-depreciation-run": "Dönem amortismanı",
      "manufacturing-recipe-document": "Üretim Reçetesi",
      "manufacturing-recipes": "Tanımlı Reçeteler",
      "manufacturing-work-centers": "İş Merkezleri",
      "manufacturing-setup-families": "Kurulum aileleri",
      "manufacturing-work-center-create": "İş Merkezi Tanımla",
      "manufacturing-orders": "Üretim Emirleri",
      "manufacturing-operations": "Operasyon kuyruğu",
      "manufacturing-mrp": "Malzeme Planlama",
      "manufacturing-capacity": "Kapasite yükleme",
      "manufacturing-quality": "Kalite kontrol",
      "manufacturing-completions": "Üretim bildirimleri",
      "manufacturing-oee": "Verimlilik (OEE)",
      "inventory-stock": "Stok Kartları",
      "inventory-services": "Hizmet Kartları",
      "inventory-stock-create": "Yeni stok kartı",
      "inventory-categories": "Kategoriler",
      "inventory-units": "Ölçü birimleri",
      "inventory-vat-rates": "KDV oranları",
      "customer-payment-terms": "Ödeme vadeleri",
      "inventory-stock-card": "Stok kartı görüntüleme",
      "customer-card": "Cari hesap görüntüleme",
      "inventory-warehouses": "Depo Yönetimi",
      "sales-quotes": "Satış Teklifleri",
      "sales-quote-create": "Yeni Teklif",
      "sales-orders": "Satış Siparişleri",
      "sales-order-create": "Yeni Sipariş",
      "sales-order-document": "Sipariş Belgesi",
      "sales-quote-document": "Teklif Belgesi",
      "inventory-transfer-document": "Depo Transferi Belgesi",
      "sales-invoice-document": "Fatura Belgesi",
      "sales-campaign-performance": "Kampanya Performansı",
      "sales-delivery-document": "İrsaliye Belgesi",
      "sales-invoices": "Satış Faturaları",
      "sales-deliveries": "Satış İrsaliyeleri",
      "sales-delivery-create": "Yeni İrsaliye",
      "sales-purchase-invoices": "Satınalma Faturaları",
      "sales-purchase-receipts": "Mal Kabulleri",
      "finance-accounts": "Kasalar",
      "finance-banks": "Bankalar",
      "finance-ledger": "Genel Muhasebe",
      "finance-ledger-chart": "Hesap Planı",
      "finance-ledger-mappings": "Hesap Eşleştirmeleri",
      "finance-journal-voucher-document": "Yevmiye Fişi Belgesi",
      "finance-trial-balance": "Mizan",
      "finance-balance-sheet": "Bilanço",
      "finance-journal-ledger": "Yevmiye Defterleri",
      "finance-transfer-sources": "Aktarılabilir Kaynaklar",
      "manufacturing-order-create": "Yeni üretim emri",
      "custom-forms": "Özel Formlar",
      "custom-lists": "Dinamik Listeler",
      "custom-menus": "Özel Menüler",
      workflows: "İş Akışları",
      "business-rules": "İş Kuralları",
      reports: "Raporlar",
    };
    destination.searchParams.set(
      "contextLabel",
      (
        selectedModuleMenu?.entry.label ||
        labels[contextPage] ||
        contextPage
      ).slice(0, 100),
    );
    if (section) destination.hash = section;
    window.open(destination.toString(), "_blank", "noopener,noreferrer");
  }

  function openStudioForModuleStarter(template: {
    code: string;
    moduleCode: string;
    name: string;
  }) {
    if (!studioUrl) {
      setError(
        "AI Development Studio adresi yapılandırılmamış. Üretim ortamında VITE_STUDIO_URL değerini ayarlayın.",
      );
      return;
    }
    const destination = new URL(studioUrl, window.location.origin);
    destination.searchParams.set(
      "contextPage",
      `module:${template.moduleCode}:starter`,
    );
    destination.searchParams.set("contextLabel", template.name);
    destination.searchParams.set("moduleStarter", template.code);
    destination.searchParams.set("platformOrigin", window.location.origin);
    window.open(destination.toString(), "_blank", "noopener,noreferrer");
  }

  useEffect(() => {
    if (token && tenant) void loadTenantData(token);
  }, [token, tenant?.id]);
  async function loadTenantData(access: string) {
    setPlatformStatus("checking");
    setError("");
    try {
      await api<Dashboard>("/api/dashboard", access);
      setPlatformStatus("ready");
    } catch (e) {
      setPlatformStatus("unavailable");
      setError((e as Error).message);
    }
    try {
      const currentAccess = localStorage.getItem(tokenKey) || access;
      const accessibleTenants = await api<Tenant[]>(
        "/api/auth/tenants",
        currentAccess,
      );
      const companyList =
        tenant && !accessibleTenants.some((item) => item.id === tenant.id)
          ? [tenant, ...accessibleTenants]
          : accessibleTenants;
      setTenants(companyList);
      localStorage.setItem("aierp.tenants", JSON.stringify(companyList));
    } catch {
      /* Keep the login-provided list if the membership refresh is temporarily unavailable. */
    }
  }
  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api<{
        accessToken: string;
        displayName: string;
        platformAdminAvailable: boolean;
        tenants: Tenant[];
      }>("/api/auth/login", undefined, {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      localStorage.setItem(tokenKey, result.accessToken);
      localStorage.setItem("aierp.user", result.displayName);
      localStorage.setItem("aierp.tenants", JSON.stringify(result.tenants));
      setToken(result.accessToken);
      setTenants(result.tenants);
      localStorage.setItem(
        platformAdminAvailableKey,
        String(result.platformAdminAvailable),
      );
      setPlatformAdminAvailable(result.platformAdminAvailable);
      setPlatformSession(false);
      localStorage.removeItem(platformSessionKey);
      if (result.tenants.length === 1 && !result.platformAdminAvailable)
        await selectTenant(result.tenants[0], result.accessToken);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function selectTenant(item: Tenant, access = token) {
    setBusy(true);
    setError("");
    try {
      const result = await api<{
        accessToken: string;
        refreshToken: string;
        tenant: Tenant;
      }>("/api/auth/select-tenant", access, {
        method: "POST",
        body: JSON.stringify({ tenantId: item.id }),
      });
      localStorage.setItem(tokenKey, result.accessToken);
      localStorage.setItem(activeTenantKey, JSON.stringify(result.tenant));
      localStorage.setItem(refreshTokenKey, result.refreshToken);
      localStorage.removeItem(platformSessionKey);
      setPlatformSession(false);
      setTenant(result.tenant);
      setToken(result.accessToken);
      setPage("launcher");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function selectPlatformAdmin() {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ accessToken: string }>(
        "/api/auth/platform/select",
        token,
        { method: "POST" },
      );
      if (!result.accessToken) throw new Error("Platform oturum yanıtı eksik.");
      localStorage.setItem(tokenKey, result.accessToken);
      localStorage.removeItem(refreshTokenKey);
      localStorage.removeItem(activeTenantKey);
      localStorage.removeItem("aierp.tenants");
      localStorage.setItem(platformSessionKey, "true");
      setToken(result.accessToken);
      setTenant(null);
      setTenants([]);
      setPlatformSession(true);
      setPage("platform-tenants");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function logout() {
    const refreshToken = localStorage.getItem(refreshTokenKey);
    const isPlatformSession =
      localStorage.getItem(platformSessionKey) === "true";
    if (tenant?.id) sessionStorage.removeItem(workspaceStorageKey(tenant.id));
    localStorage.removeItem(tokenKey);
    localStorage.removeItem(refreshTokenKey);
    localStorage.removeItem(activeTenantKey);
    localStorage.removeItem("aierp.tenants");
    localStorage.removeItem("aierp.user");
    localStorage.removeItem(platformSessionKey);
    localStorage.removeItem(platformAdminAvailableKey);
    if (isPlatformSession)
      void fetch("/api/auth/platform/logout", {
        method: "POST",
        headers: { "X-Platform-Session": "cookie" },
        credentials: "same-origin",
      }).catch(() => {});
    else if (refreshToken)
      void fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      }).catch(() => {});
    setToken("");
    setTenant(null);
    setPlatformStatus("checking");
    setTenants([]);
    setPlatformSession(false);
    setPlatformAdminAvailable(false);
    resetWorkspace();
  }
  if (!embeddedStudioTool && !tenant && platformSession)
    return (
      <PlatformAdminShellPage
        page={page}
        token={token}
        locale={locale}
        onNavigate={setPage}
        onLocaleChange={changeLocale}
        onSignOut={logout}
      />
    );
  if (canvasParams && embeddedStudioTool && canvasTenantError)
    return <main className="embedded-studio-wait"><p role="alert">{canvasTenantError}</p><button type="button" onClick={() => window.open("/", "_blank", "noopener,noreferrer")}>ERP'de firmayı seç</button></main>;
  if (embeddedStudioTool && (!token || !tenant))
    return <EmbeddedStudioWaitingPage />;
  if (canvasParams && embeddedStudioTool && !studioAuthReceived)
    return <EmbeddedStudioWaitingPage />;
  if (canvasParams && embeddedStudioTool)
    return (
      <DesignerCanvasHost
        token={token}
        params={canvasParams}
        studioOrigin={trustedStudioOrigin}
      />
    );
  if (!tenant)
    return (
      <WorkspaceAuthPage
        locale={locale}
        theme={theme}
        onThemeChange={setTheme}
        hasSession={Boolean(token)}
        tenants={tenants}
        busy={busy}
        error={error}
        email={email}
        password={password}
        platformAdminAvailable={platformAdminAvailable}
        onLocaleChange={changeLocale}
        onEmailChange={setEmail}
        onPasswordChange={setPassword}
        onLogin={login}
        onSelectTenant={(tenant) => {
          void selectTenant(tenant);
        }}
        onSelectPlatformAdmin={() => {
          void selectPlatformAdmin();
        }}
        onSignOut={logout}
      />
    );

  if (!embeddedStudioTool && !standaloneStudio && tenant && page === "launcher")
    return (
      <ModuleLauncher
        tenant={tenant}
        token={token}
        tenants={tenants}
        canDefineCompany={platformAdminAvailable}
        actionError={error}
        onSelectTenant={(item) => {
          void selectTenant(item);
        }}
        onDefineCompany={() => {
          void selectPlatformAdmin();
        }}
        userInitial={(localStorage.getItem("aierp.user") || "A")
          .slice(0, 1)
          .toUpperCase()}
        locale={locale}
        query={globalSearchQuery}
        results={globalSearchResults}
        allItems={globalSearchPages}
        quickLinks={globalQuickLinks}
        activeIndex={globalSearchActiveIndex}
        inputRef={globalSearchInputRef}
        onMoveActiveIndex={moveActiveIndex}
        theme={theme}
        onLocaleChange={changeLocale}
        onThemeToggle={() =>
          setTheme((current) => (current === "dark" ? "light" : "dark"))
        }
        onQueryChange={changeQuery}
        onOpenResult={runGlobalSearchResult}
        onShowModules={() => setPage("modules")}
        editMode={globalQuickMenuEditMode}
        quickMenuPageIds={globalQuickMenuPageIds}
        onToggleEditMode={() => setGlobalQuickMenuEditMode((value) => !value)}
        onToggleQuickLink={toggleGlobalQuickMenuPage}
        onSignOut={logout}
        onOpenSettings={() => setPage("settings")}
        loadSummary={loadDashboardSummary}
        loadExchangeRates={loadDashboardExchangeRates}
        loadFinancialAccounts={loadDashboardFinancialAccounts}
      />
    );
  return (
    <WorkspaceShellPage
      page={page}
      token={token}
      tenant={tenant}
      tenants={tenants}
      locale={locale}
      theme={theme}
      standaloneStudio={standaloneStudio}
      developerModeOpen={developerModeOpen}
      moduleTabs={moduleTabs}
      workCenterRail={workCenterRail}
      dirtyTabs={dirtyTabs}
      error={error}
      notice={notice}
      platformStatus={platformStatus}
      selectedModuleMenu={selectedModuleMenu}
      systemPages={systemPages}
      pendingCustomerInvoiceId={null}
      pendingPurchaseSupplier={pendingPurchaseSupplier}
      initialCustomerSearch={globalCustomerSearch}
      globalSearchOpen={globalSearchOpen}
      globalSearchQuery={globalSearchQuery}
      globalSearchResults={globalSearchResults}
      globalSearchPages={globalSearchPages}
      hiddenMenuPages={hiddenMenuPages}
      globalQuickLinks={globalQuickLinks}
      globalSearchActiveIndex={globalSearchActiveIndex}
      globalSearchInputRef={globalSearchInputRef}
      globalQuickMenuEditMode={globalQuickMenuEditMode}
      globalQuickMenuPageIds={globalQuickMenuPageIds}
      onOpenSearch={openGlobalSearch}
      onThemeChange={setTheme}
      onLocaleChange={changeLocale}
      onSelectTenant={selectTenant}
      onSignOut={logout}
      onOpenCompanySettings={() => setPage("company-settings")}
      onOpenDeveloperMode={() => {
        setDeveloperModeOpen(false);
        openStudio(page, "adaptation");
      }}
      onCloseDeveloperMode={() => setDeveloperModeOpen(false)}
      onOpenLicenseSettings={() => {
        setDeveloperModeOpen(false);
        setPage("license-settings");
      }}
      onOpenStudioSource={() => {
        setDeveloperModeOpen(false);
        openStudio(page);
      }}
      onNavigate={setPage}
      onCloseTab={closeModuleTab}
      pendingCloseTab={pendingCloseTab}
      onConfirmCloseTab={confirmCloseModuleTab}
      onCancelCloseTab={cancelCloseModuleTab}
      onMoveTab={moveModuleTab}
      onDismissError={() => setError("")}
      onDismissNotice={dismissNotice}
      tabLastUsed={tabLastUsed}
      onCloseTabForOpen={closeTabForBlockedOpen}
      onFormDirty={(formPage, dirty) => setDirtyTabs((current) => {
        if (current.has(formPage) === dirty) return current;
        const next = new Set(current);
        if (dirty) next.add(formPage); else next.delete(formPage);
        return next;
      })}
      onMarkDirty={(dirtyPage) =>
        setDirtyTabs((current) =>
          current.has(dirtyPage) ? current : new Set(current).add(dirtyPage),
        )
      }
      onSearchItems={(items) => {
        setTenantModuleSearchItems(items);
        setTenantModuleSearchReady(true);
      }}
      onSelectModule={(item) => {
        setSelectedModuleMenu(item);
        setPage(
          `module:${item.moduleCode}:${item.entry.code}`,
          item.entry.label,
        );
      }}
      onInitialInvoiceOpened={() => undefined}
      onInitialSupplierOpened={() => setPendingPurchaseSupplier(null)}
      onOpenSalesInvoice={(id) => {
        // G-S3: the invoice travels as the page param `invoiceId`, read by both the legacy list and the system page.
        setPageParams("sales-invoices", { invoiceId: id });
        setPage("sales-invoices");
      }}
      onOpenPurchaseInvoices={(supplier) => {
        setPendingPurchaseSupplier(supplier);
        setPage("sales-purchase-invoices");
      }}
      onOpenStudio={() => openStudio()}
      onDevelopModuleStarter={openStudioForModuleStarter}
      onQueryChange={changeQuery}
      onMoveActiveIndex={moveActiveIndex}
      onOpenSearchResult={runGlobalSearchResult}
      onCloseSearch={() => setGlobalSearchOpen(false)}
      onToggleEditMode={() => setGlobalQuickMenuEditMode((value) => !value)}
      onToggleQuickLink={toggleGlobalQuickMenuPage}
      onShowMarketplace={() => {
        setGlobalSearchOpen(false);
        setPage("modules");
      }}
      requestApi={api}
    />
  );
}
