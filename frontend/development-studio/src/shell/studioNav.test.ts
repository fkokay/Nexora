import { describe, expect, it } from "vitest";
import { degradedMenu, menuFor, sectionTitle, showTopRequestButton, menuRolesFromApi, resolveDegradedRoute, resolveRoute, roleLabel, type StudioSection } from "./studioNav";

describe("menuFor", () => {
  it("lists the consultant menu", () => {
    expect(menuFor("consultant").map((i) => i.label)).toEqual(["Ana sayfa", "Sayfa tasarımcısı", "Özel alanlar", "Kurallar", "Menüler", "Taleplerim", "Yayınlar"]);
  });
  it("lists the developer menu", () => {
    expect(menuFor("developer").map((i) => i.label)).toEqual(["Ana sayfa", "Gelen talepler", "Firma modülü", "Sayfa tasarımcısı", "Kurallar", "Yayınlar"]);
    expect(menuFor("developer").some((i) => i.section === "company-module")).toBe(true);
  });
  it("lists the admin menu", () => {
    expect(menuFor("admin").map((i) => i.label)).toEqual(["Ana sayfa", "Kişiler ve roller", "Modül pazaryeri", "Bağlantılar", "Yapay zekâ", "Yayınlar"]);
  });
  it("maps sections in order", () => {
    expect(menuFor("admin").map((i) => i.section)).toEqual(["home", "people", "marketplace", "connections", "ai", "publications"]);
  });
});

describe("menuRolesFromApi", () => {
  it("maps known roles and drops unknown", () => {
    expect(menuRolesFromApi(["Admin", "X"])).toEqual(["admin"]);
    expect(menuRolesFromApi(["Admin", "Developer", "Consultant"])).toEqual(["admin", "developer", "consultant"]);
  });
});

describe("roleLabel", () => {
  it("returns Turkish labels", () => {
    expect(roleLabel("consultant")).toBe("Danışman");
    expect(roleLabel("developer")).toBe("Yazılımcı");
    expect(roleLabel("admin")).toBe("Yönetici");
  });
});

// Rol, menüsünde bölümü olan rol olarak seçilir; tablodaki beklenen yer ilk tutan rolde açılır.
const legacyCases: [string, StudioSection, string | undefined][] = [
  ["", "home", undefined],
  ["overview", "home", undefined],
  ["analytics", "home", undefined],
  ["projects", "company-module", "code"],
  ["tool-source-workspaces", "company-module", "code"],
  ["tool-custom-data", "company-module", "data-models"],
  ["building-blocks", "company-module", "catalog"],
  ["requests", "my-requests", undefined],
  ["adaptation", "screens", "pages"],
  ["tool-custom-pages", "screens", "pages"],
  ["tool-custom-forms", "screens", "forms"],
  ["tool-reports", "screens", "reports"],
  ["tool-workflows", "rules", "workflows"],
  ["tool-business-rules", "rules", "business-rules"],
  ["tool-custom-menus", "menus", undefined],
  ["marketplace", "marketplace", undefined],
  ["tool-modules", "marketplace", undefined],
  ["tool-settings", "ai", undefined],
];

describe("resolveRoute legacy hashes", () => {
  it.each(legacyCases)("consultant active, holds all: %s", (hash, section, tab) => {
    const r = resolveRoute(hash === "" ? "" : `#${hash}`, "consultant", ["consultant", "developer", "admin"]);
    expect(r.route.section).toBe(section);
    expect(r.route.tab).toBe(tab);
    expect(menuFor(r.role).some((i) => i.section === section)).toBe(true);
  });
  it.each(legacyCases)("without leading hash: %s", (hash, section, tab) => {
    const r = resolveRoute(hash, "consultant", ["consultant", "developer", "admin"]);
    expect(r.route).toEqual(tab ? { section, tab } : { section });
  });
  it("requests goes to incoming-requests for developer", () => {
    expect(resolveRoute("#requests", "developer", ["developer"])).toEqual({ role: "developer", route: { section: "incoming-requests" } });
  });
  it("requests falls back to home when the role has no requests menu", () => {
    expect(resolveRoute("#requests", "admin", ["admin"]).route.section).toBe("home");
  });
});

describe("resolveRoute", () => {
  it("falls back to home when no held role has the section", () => {
    expect(resolveRoute("#people", "consultant", ["consultant"])).toEqual({ role: "consultant", route: { section: "home" } });
  });
  it("switches to the first holding role", () => {
    const r = resolveRoute("#company-module", "consultant", ["admin", "developer", "consultant"]);
    expect(r.role).toBe("developer");
    expect(r.route.section).toBe("company-module");
  });
  it("keeps active role when it has the section", () => {
    expect(resolveRoute("#publications", "developer", ["admin", "developer"]).role).toBe("developer");
  });
  it("parses section/tab", () => {
    expect(resolveRoute("#screens/forms", "developer", ["developer"])).toEqual({ role: "developer", route: { section: "screens", tab: "forms" } });
  });
  it("unknown hash goes home", () => {
    expect(resolveRoute("#bilinmeyen", "developer", ["developer"])).toEqual({ role: "developer", route: { section: "home" } });
  });
});

describe("degraded menu", () => {
  it("keeps only the ERP-backed sections", () => {
    expect(degradedMenu().map((i) => i.label)).toEqual(["Ana sayfa", "Sayfa tasarımcısı", "Kurallar", "Menüler"]);
  });
  it("resolves open sections and tabs", () => {
    expect(resolveDegradedRoute("#screens/forms")).toEqual({ role: "consultant", route: { section: "screens", tab: "forms" } });
    expect(resolveDegradedRoute("#tool-workflows")).toEqual({ role: "consultant", route: { section: "rules", tab: "workflows" } });
    expect(resolveDegradedRoute("#menus").route).toEqual({ section: "menus" });
  });
  it.each(["#my-requests", "#incoming-requests", "#company-module", "#publications", "#people", "#marketplace", "#connections", "#ai", "#requests", "#projects", "#bilinmeyen", ""])(
    "sends hidden section %s home",
    (hash) => {
      expect(resolveDegradedRoute(hash)).toEqual({ role: "consultant", route: { section: "home" } });
    },
  );
});

describe("section titles", () => {
  it("uses the sidebar label as the single page title for every section", () => {
    for (const role of ["consultant", "developer", "admin"] as const) {
      for (const item of menuFor(role)) expect(sectionTitle(item.section)).toBe(item.label);
    }
  });
  it("shows the top bar request button except on Taleplerim, which has its own header action", () => {
    expect(showTopRequestButton("home", true)).toBe(true);
    expect(showTopRequestButton("my-requests", true)).toBe(false);
    expect(showTopRequestButton("home", false)).toBe(false);
  });
});
