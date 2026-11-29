// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActiveCatalog, CatalogAction, CatalogColumn, CatalogDataSource } from "./page-designer/catalogClient";
import { CANVAS_PROTOCOL, CANVAS_VERSION } from "./page-designer/erpCanvasProtocol";
import { newRecordTemplateDefinition } from "./page-designer/pageTemplates";
import type { ModelDefinition } from "./page-designer/panel/listPanelModel";
import { chooseRecordSource, fieldKey, removeField } from "./page-designer/panel/recordModel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const col = (code: string, label: string, extra: Partial<CatalogColumn> = {}): CatalogColumn =>
  ({ code, label, type: "text", key: false, longText: false, required: false, maxLength: null, ...extra });
const cari: CatalogDataSource = {
  code: "cariKart", label: "Cari kartı", source: "sql", erpOperation: null, parameters: [{ name: "kod", type: "text" }], opens: null,
  columns: [col("kod", "Cari kodu", { key: true }), col("unvan", "Unvan"), col("vade", "Vade", { type: "int" })],
};
const ekle: CatalogAction = { code: "cariEkle", label: "Cari ekle", kind: "insert", target: "page", source: "sql", erpOperation: null,
  parameters: [{ name: "kod", type: "text" }, { name: "unvan", type: "text" }], confirmText: null };
const catalog: ActiveCatalog = { version: "1", dataSources: [cari], actions: [ekle] };
const built = chooseRecordSource(newRecordTemplateDefinition() as unknown as ModelDefinition, cari, catalog);
const fieldOf = (def: ModelDefinition, column: string) => def.components.find((component) => component.type === "input" && fieldKey(def, component.id) === column);
// Vade karttan çıkarılmış başlar: sol listeden tıklanınca eklenir ve seçilir.
const start = removeField(built, fieldOf(built, "vade")!.id);

const page = { id: "p1", code: "cari-kart", name: "Cari kartı", description: null, revision: 1, isPublished: false, updatedAt: "2026-11-25T00:00:00Z" };
const saved: unknown[] = [];
const catalogComponents = vi.hoisted(() => ({ list: [] as unknown[], definition: null as unknown }));
const harita = { code: "satisHaritasi", label: "Satış haritası", description: null, height: 240, settings: [] };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
vi.mock("./authApi", () => ({
  authenticatedFetch: async (url: string, _token: string, init?: RequestInit) => {
    if (url === "/api/custom-pages") return json([page]);
    if (url === "/api/custom-pages/p1" && init?.method === "PUT") {
      const body = JSON.parse(String(init.body)) as { definition: unknown };
      saved.push(body.definition);
      return json({ ...page, revision: 2, definitionJson: JSON.stringify(body.definition) });
    }
    if (url === "/api/custom-pages/p1") return json({ ...page, definitionJson: JSON.stringify(catalogComponents.definition ?? start) });
    if (url === "/api/custom-pages/catalog") return json({ version: "1", dataSources: catalog.dataSources, actions: catalog.actions.map((action) => ({ ...action, confirm: null })), components: catalogComponents.list });
    if (url === "/api/low-code/capabilities") return json({ customPages: { canRead: true, canCreate: true, canUpdate: true, canPublish: true, canDelete: true } });
    return json([], 404);
  },
}));
vi.mock("@monaco-editor/react", () => ({ default: () => null }));

let mounted: { root: Root; host: HTMLElement }[] = [];
afterEach(() => { mounted.forEach(({ root, host }) => { act(() => root.unmount()); host.remove(); }); mounted = []; saved.length = 0; catalogComponents.list = []; catalogComponents.definition = null; });
const flush = async () => { for (let index = 0; index < 20; index++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); }); };
const key = async (init: KeyboardEventInit) => { await act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init })); }); };
const count = (host: HTMLElement) => Number(/(\d+) bileşen/.exec(host.querySelector(".pd-canvas-meta")?.textContent ?? "")?.[1]);

async function open() {
  const { default: CustomPagesPage } = await import("./CustomPagesPage");
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  mounted.push({ root, host });
  await act(async () => root.render(<CustomPagesPage token="t" role="TenantAdmin" initialPageId="p1"/>));
  await flush();
  return host;
}
const addVade = async (host: HTMLElement) => {
  const vade = [...host.querySelectorAll<HTMLButtonElement>(".rfl-add")].find((button) => button.textContent === "Vade")!;
  await act(async () => vade.click());
};
const saveNow = async () => { await key({ key: "s", ctrlKey: true }); await flush(); return saved.at(-1) as ModelDefinition; };

describe("CustomPagesPage on a record card", () => {
  it("Ctrl+D on a record part does nothing and Delete removes a field through the record model", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const host = await open();
    expect(host.querySelector(".rfl")).not.toBeNull();
    await addVade(host);
    const before = count(host);
    await key({ key: "d", ctrlKey: true });
    expect(count(host)).toBe(before);
    await key({ key: "Delete" });
    expect(count(host)).toBe(before - 1);
    const def = await saveNow();
    expect(fieldOf(def, "vade")).toBeUndefined();
    // Bölümde artık olmayan alanın kimliği kalmaz.
    const ids = new Set(def.components.map((component) => component.id));
    for (const section of def.components.filter((component) => component.props.slot === "section"))
      for (const id of section.props.inputs as string[]) expect(ids.has(id), id).toBe(true);
  }, 30_000);

  it("extra area add list offers Yazılımcı bileşeni only when the catalog has components", async () => {
    const extraOptions = (host: HTMLElement) => [...host.querySelectorAll<HTMLSelectElement>('select[aria-label="Ek alan ekle"] option')].map((option) => option.textContent);
    const plain = await open();
    expect(extraOptions(plain)).not.toContain("Yazılımcı bileşeni");
    mounted.forEach(({ root, host }) => { act(() => root.unmount()); host.remove(); }); mounted = [];

    catalogComponents.list = [harita];
    const host = await open();
    expect(extraOptions(host)).toContain("Yazılımcı bileşeni");
    const select = host.querySelector<HTMLSelectElement>('select[aria-label="Ek alan ekle"]')!;
    const value = [...select.options].find((option) => option.textContent === "Yazılımcı bileşeni")!.value;
    await act(async () => { select.value = value; select.dispatchEvent(new Event("change", { bubbles: true })); });
    const def = await saveNow();
    const added = def.components.filter((component) => component.type === "code");
    expect(added).toHaveLength(1);
    expect(added[0].props).toEqual({ slot: "below", catalogComponent: "satisHaritasi" });
  });

  it("legacy canvas draws a catalog code as a placeholder named after the component", async () => {
    catalogComponents.definition = { schemaVersion: 2, queries: [], components: [{ id: "y1", type: "code", props: { catalogComponent: "satisHaritasi" } }] };
    catalogComponents.list = [harita];
    const host = await open();
    expect(host.querySelector(".custom-page-code-placeholder")?.textContent).toContain("Satış haritası");
    expect(host.querySelector(".custom-page-code-preview")).toBeNull();
    mounted.forEach(({ root, host: other }) => { act(() => root.unmount()); other.remove(); }); mounted = [];

    catalogComponents.list = [];
    const missing = await open();
    expect(missing.querySelector(".custom-page-code-placeholder")?.textContent).toContain("Bu bileşen katalogda yok.");
  });

  it("Delete on window content removes it and the window's contains drops it", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    catalogComponents.definition = { ...start, components: [...start.components,
      { id: "pencere", type: "dialog", name: "pencere", props: { slot: "dialogs", presentation: "dialog", title: "Not penceresi", contains: ["pencereNotu", "pencereUyari"] } },
      { id: "pencereNotu", type: "text", name: "pencereNotu", props: { slot: "dialog", text: "Pencere notu" } },
      { id: "pencereUyari", type: "alert", name: "pencereUyari", props: { slot: "dialog", text: "Dikkat" } }] };
    // Kayıt kartında bileşen ERP tuvalinden seçilir: pencere notunun kutusuna tıklanır.
    const { default: CustomPagesPage } = await import("./CustomPagesPage");
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    mounted.push({ root, host });
    await act(async () => root.render(<CustomPagesPage token="t" role="TenantAdmin" initialPageId="p1" platformOrigin="http://erp.test"
      tenant={{ id: "11111111-1111-1111-1111-111111111111", name: "A", slug: "a", role: "TenantAdmin" }}/>));
    await flush();
    const frame = host.querySelector<HTMLIFrameElement>("iframe.pd-erp-canvas-frame")!;
    await act(async () => {
      for (const data of [{ nx: CANVAS_PROTOCOL, v: CANVAS_VERSION, type: "ready", revision: 0 },
        { nx: CANVAS_PROTOCOL, v: CANVAS_VERSION, type: "layout", revision: 1, height: 400, blocks: [{ id: "pencereNotu", x: 0, y: 0, width: 600, height: 90 }] }])
        window.dispatchEvent(new MessageEvent("message", { origin: "http://erp.test", source: frame.contentWindow, data }));
    });
    await act(async () => host.querySelector(".pd-erp-canvas-overlay")!.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 10, clientY: 10 })));
    await key({ key: "Delete" });
    const def = await saveNow();
    expect(def.components.some((component) => component.id === "pencereNotu")).toBe(false);
    expect(def.components.find((component) => component.id === "pencere")!.props.contains).toEqual(["pencereUyari"]);
  }, 30_000);
});
