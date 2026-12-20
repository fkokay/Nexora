import { useEffect, useState } from "react";
import { api } from "./erpApi";
import type { GlobalSearchResult, Locale } from "./WorkspaceComponents";
import type { ModuleManifest, ModuleMenuSelection } from "./module-marketplace/types";
import type { LowCodeCapabilities } from "./useLowCodeCapabilities";
import type { StandardSearchMenu } from "./workspaceMenuSearch";
import { CUSTOM_MENUS_CHANGED } from "./custom-menus/changeEvent";

export type ActiveModuleMenuItem = {
  page: string;
  label: string;
  description: string;
  selection: ModuleMenuSelection;
};
type ActivatedModule = { moduleCode: string; version: string; runtimeStatus: string; manifest: ModuleManifest | string };
type CustomMenu = { label: string; targetPage: string };
type MenuState = {
  scope: string;
  standardMenu: StandardSearchMenu | null;
  activated: ActiveModuleMenuItem[];
  activatedReady: boolean;
  custom: GlobalSearchResult[];
  lowCode?: LowCodeCapabilities;
};

const empty = (scope = ""): MenuState => ({
  scope, standardMenu: null, activated: [], activatedReady: false, custom: [],
});
const unavailable = empty();

/** The launcher and sidebar use the same tenant- and permission-filtered menu responses. */
export function useWorkspaceMenuData(token: string, tenantId: string, locale: Locale) {
  const [state, setState] = useState<MenuState>(unavailable);
  const scope = token && tenantId ? JSON.stringify([tenantId, token, locale]) : "";

  useEffect(() => {
    if (!scope) return;
    let active = true;
    const controller = new AbortController();
    const init = { signal: controller.signal };
    const update = (patch: Partial<MenuState>) => {
      if (!active) return;
      setState((current) => ({ ...(current.scope === scope ? current : empty(scope)), ...patch }));
    };
    const requests = new Map<string, number>();
    function read<T>(path: string, done: (value: T) => void, failed: () => void) {
      const version = (requests.get(path) ?? 0) + 1;
      requests.set(path, version);
      const isLatest = () => active && requests.get(path) === version;
      void api<T>(path, token, init)
        .then((value) => { if (isLatest()) done(value); })
        .catch(() => { if (isLatest()) failed(); });
    }
    const loadStandard = () => read<StandardSearchMenu>("/api/custom-menus/standard/",
      (standardMenu) => update({ standardMenu }), () => update({ standardMenu: null }));
    const loadActivated = () => read<ActivatedModule[]>("/api/tenant/modules/",
      (modules) => update({
        activatedReady: true,
        activated: modules.filter((module) => module.runtimeStatus === "Ready").flatMap((module) => {
          try {
            const manifest: ModuleManifest = typeof module.manifest === "string" ? JSON.parse(module.manifest) : module.manifest;
            return (manifest.menuEntries ?? []).map((entry) => ({
              page: `module:${module.moduleCode}:${entry.code}`,
              label: entry.label,
              description: module.moduleCode,
              selection: { moduleCode: module.moduleCode, version: module.version, entry },
            }));
          } catch { return []; }
        }),
      }),
      () => update({ activated: [], activatedReady: true }));
    const loadCustom = () =>
      read<CustomMenu[]>("/api/custom-menus/",
        (items) => update({ custom: items.map((entry) => ({
          kind: "custom-menu", page: entry.targetPage, label: entry.label,
          description: locale === "en" ? "Custom menus" : "Özel menüler",
        })) }),
        () => update({ custom: [] }));
    const loadLowCode = () =>
      read<LowCodeCapabilities>("/api/low-code/capabilities",
        (lowCode) => update({ lowCode }), () => update({ lowCode: undefined }));
    const refresh = () => { loadStandard(); loadActivated(); loadCustom(); loadLowCode(); };
    refresh();
    window.addEventListener("aierp-modules-changed", loadActivated);
    window.addEventListener(CUSTOM_MENUS_CHANGED, loadCustom);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      controller.abort();
      window.removeEventListener("aierp-modules-changed", loadActivated);
      window.removeEventListener(CUSTOM_MENUS_CHANGED, loadCustom);
      window.removeEventListener("focus", refresh);
    };
  }, [scope, token, locale]);

  // Ignore a late response or previous tenant's entries from the first render after switching.
  return scope && state.scope === scope ? state : unavailable;
}
