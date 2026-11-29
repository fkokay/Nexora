// @vitest-environment jsdom
// Taslak 19/20 farkları B3 (Süzgeç alanı), B5 (İşlem çubuğu), D1 (katalog uyarısı yalnız gerektiğinde).
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import type { ActiveCatalog } from "../catalogClient";
import { conditionProblem } from "../conditions";
import { newRecordTemplateDefinition } from "../pageTemplates";
import type { ErpOperation } from "../erpOperations";
import { buttonHidden, moreButtons, moveMoreButton, setButtonHidden } from "./commandsModel";
import { FILTER_NO_MORE_PARAMS, FILTER_SERVER_SEARCH, FilterBarInspector } from "./FilterBarInspector";
import type { ModelComponent, ModelDefinition } from "./listPanelModel";
import { RecordFieldList } from "./RecordFieldList";
import { operationBackedRecord } from "./recordModel";
import { RecordPanel, RECORD_OPERATION_BACKED, RECORD_SUMMARY_OPERATION_BACKED } from "./RecordPanel";
import { actionBarSummary, TemplateInspector } from "./TemplateInspector";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; });
function mount(node: React.ReactElement) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(node));
  return host;
}
const click = (element: Element | null | undefined) => { expect(element).toBeTruthy(); act(() => (element as HTMLElement).click()); };
const byLabel = (container: Element, label: string) => container.querySelector(`[aria-label="${label}"]`);

const operation = {
  name: "stok.bakiye.sayfa", label: "Stok bakiyeleri", module: "Stok", kind: "read", pageKind: "read", method: "GET", route: "/stok",
  parameters: [
    { name: "warehouseId", in: "query", type: "guid", required: false }, { name: "q", in: "query", type: "text", required: false },
    { name: "belowMinimumOnly", in: "query", type: "bool", required: false }, { name: "includeInactive", in: "query", type: "bool", required: false },
    { name: "page", in: "query", type: "int", required: false }, { name: "pageSize", in: "query", type: "int", required: false },
  ],
  result: { shape: "list", columns: [{ code: "code", label: "Kod", dataType: "text" }, { code: "name", label: "Stok adı", dataType: "text" }, { code: "available", label: "Kullanılabilir", dataType: "decimal" }] },
} as unknown as ErpOperation;
const operationOf = (name: string | null) => (name === operation.name ? operation : undefined);

const button = (id: string, text: string, visibleWhen?: string): ModelComponent => ({ id, type: "button", props: { slot: "actions", text, ...(visibleWhen ? { visibleWhen } : {}) } });
const stockList = (filterProps: Record<string, unknown> = {}): ModelDefinition => ({
  schemaVersion: 2, template: { name: "list", version: 1 },
  queries: [{ id: "bakiye", name: "bakiye", kind: "read", operation: operation.name, parameters: [], runOn: "load" }],
  components: [
    { id: "komutlar", type: "actionBar", props: { slot: "commands", hiddenCommands: ["save", "print"], moreButtons: ["hareketGir", "hareketler", "devreDisi"] } },
    { id: "suzgec", name: "suzgec", type: "filterBar", props: { slot: "filters", table: "liste", ...filterProps } },
    { id: "liste", name: "liste", type: "dataTable", props: { slot: "list", query: "bakiye", paging: "server" } },
    button("hareketGir", "Hareket gir", "liste.seciliSatir.stockItem.id != null"), button("hareketler", "Hareketler"), button("devreDisi", "Devre dışı bırak"),
  ],
} as unknown as ModelDefinition);

describe("B5 · İşlem çubuğu", () => {
  it("Diğer menüsü sırası ↑ ↓ ile değişir; uçta tanım aynen döner", () => {
    const def = stockList();
    expect(moreButtons(moveMoreButton(def, "hareketler", -1))).toEqual(["hareketler", "hareketGir", "devreDisi"]);
    expect(moveMoreButton(def, "hareketGir", -1)).toBe(def);
    expect(moveMoreButton(def, "devreDisi", 1)).toBe(def);
  });
  it("göz düğmenin koşulunu korur: gizlemek sarar, göstermek geri açar", () => {
    const def = stockList();
    const hidden = setButtonHidden(def, "hareketGir", true);
    const component = hidden.components.find((item) => item.id === "hareketGir")!;
    expect(component.props.visibleWhen).toBe("false && (liste.seciliSatir.stockItem.id != null)");
    expect(buttonHidden(component)).toBe(true);
    const shown = setButtonHidden(hidden, "hareketGir", false).components.find((item) => item.id === "hareketGir")!;
    expect(shown.props.visibleWhen).toBe("liste.seciliSatir.stockItem.id != null");
    // Sarılmış koşul kayıttaki koşul denetiminden geçer.
    expect(conditionProblem("visibleWhen", component.props.visibleWhen, ["liste"])).toBeNull();
    expect(conditionProblem("visibleWhen", "false", [])).toBeNull();
    const plain = setButtonHidden(def, "hareketler", true).components.find((item) => item.id === "hareketler")!;
    expect(plain.props.visibleWhen).toBe("false");
    expect("visibleWhen" in setButtonHidden(setButtonHidden(def, "hareketler", true), "hareketler", false).components.find((item) => item.id === "hareketler")!.props).toBe(false);
  });
  it("çubuğu seçince kendi paneli açılır; bağlamsal komutlar sırayla, göz ve ↑ ↓ tanımı değiştirir", () => {
    let def = stockList();
    const changes: ModelDefinition[] = [];
    const render = () => <TemplateInspector component={def.components[0]} legacy={null} tokens={[]} onPlace={() => {}} page={{ name: "Stok kartları", pages: [] }}
      list={{ definition: def, catalog: null, catalogStatus: "ready", operationOf, isTenantAdmin: true, onChange: (next) => { changes.push(next); def = next; act(() => root!.render(render())); } }}/>;
    const out = mount(render());
    expect(out.querySelector('[data-inspector-section="what"]')!.textContent).toContain("Diğer menüsü: Hareket gir, Hareketler, Devre dışı bırak");
    const rows = [...out.querySelectorAll('[data-part="more-buttons"] li')].map((row) => row.querySelector("b")!.textContent);
    expect(rows).toEqual(["Hareket gir", "Hareketler", "Devre dışı bırak"]);
    expect(out.textContent).toContain("Komutların yeri kabuk kuralıyla belirlenir");
    expect(out.textContent).not.toContain("Danışman sırayı değiştirmez");
    expect((byLabel(out, "Hareket gir yukarı taşı") as HTMLButtonElement).disabled).toBe(true);
    click(byLabel(out, "Devre dışı bırak yukarı taşı"));
    expect(moreButtons(def)).toEqual(["hareketGir", "devreDisi", "hareketler"]);
    click(byLabel(out, "Hareketler gizle"));
    expect(def.components.find((item) => item.id === "hareketler")!.props.visibleWhen).toBe("false");
    expect(actionBarSummary(def).more).toEqual(["Hareket gir", "Devre dışı bırak"]);
    expect(byLabel(out, "Hareketler göster")).toBeTruthy();
    expect(changes).toHaveLength(2);
  });
});

describe("B3 · Süzgeç alanı", () => {
  const filters = ["warehouseId|select|row|warehouseId|Depo|depolar:id:name", "includeInactive|toggle|row|includeInactive|Pasifler"];
  it("teknik adlar yalnız Gelişmiş'te; satırlar etiket · tür · varsayılan", () => {
    const def = stockList({ filters, search: true, searchParam: "q", searchPlaceholder: "Kod veya stok adıyla ara" });
    const out = mount(<FilterBarInspector component={def.components[1]} definition={def} catalog={null} operationOf={operationOf} onChange={() => {}}/>);
    const main = `${out.querySelector('[data-inspector-section="what"]')!.textContent}${out.querySelector('[data-inspector-section="behavior"]')!.textContent}`;
    for (const raw of ["warehouseId", "includeInactive", "belowMinimumOnly"]) expect(main).not.toContain(raw);
    expect(main).toContain("Depo");
    expect(main).toContain("Seçici · Varsayılan: Tümü");
    expect(main).toContain("Pasifler");
    expect(main).toContain("Anahtar · Varsayılan: kapalı");
    expect(main).toContain(FILTER_SERVER_SEARCH);
    const advanced = out.querySelector('[data-inspector-section="advanced"]')!.textContent!;
    expect(advanced).toContain("warehouseId");
    expect(advanced).toContain("includeInactive");
    expect(advanced).toContain("Arama parametresi: q");
  });
  it("+ Alan ekle veri kaynağının süzülebilir parametrelerinden seçer; tür parametre türünden gelir", () => {
    let def = stockList({ filters, search: true, searchParam: "q" });
    const render = () => <FilterBarInspector component={def.components[1]} definition={def} catalog={null} operationOf={operationOf}
      onChange={(next) => { def = next; act(() => root!.render(render())); }}/>;
    const out = mount(render());
    click([...out.querySelectorAll("button")].find((item) => item.textContent === "+ Alan ekle"));
    const options = [...out.querySelectorAll('[data-part="filter-add"] b')].map((item) => item.textContent);
    // Kullanılanlar (Depo, Pasifler), arama parametresi (q) ve sayfalama (page, pageSize) listelenmez.
    expect(options).toEqual(["Minimum altı"]);
    click(byLabel(out, "Minimum altı ekle"));
    expect(def.components[1].props.filters).toContain("belowMinimumOnly|toggle|row|belowMinimumOnly|Minimum altı");
    click([...out.querySelectorAll("button")].find((item) => item.textContent === "+ Alan ekle"));
    expect(out.querySelector('[data-part="filter-add-empty"]')!.textContent).toBe(FILTER_NO_MORE_PARAMS);
  });
  it("yerel aramada yalnız metin sütunları çip olur", () => {
    const def = stockList({ search: true });
    const out = mount(<FilterBarInspector component={def.components[1]} definition={def} catalog={null} operationOf={operationOf} onChange={() => {}}/>);
    const chips = [...out.querySelectorAll(".cpanel-chip")].map((chip) => chip.textContent);
    expect(chips).toEqual(["Kod", "Stok adı"]);
  });
});

describe("D1 · katalog uyarısı yalnız katalog gereken kartta", () => {
  const standard = (name: string) => JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../../../../../../src/Hosts/AIERP.Api/SystemPages/Standards", `${name}.json`), "utf8")).definition as ModelDefinition;
  const systemCard = standard("inventory-stock-create");
  const catalog: ActiveCatalog = { version: "1", actions: [], dataSources: [{ code: "cariKart", label: "Cari kartı", source: "sql", erpOperation: null, parameters: [{ name: "kod", type: "text" }], opens: null,
    columns: [{ code: "kod", label: "Cari kodu", type: "text", key: true, longText: false, required: true, maxLength: null }] }] };
  const page = (def: ModelDefinition, active: ActiveCatalog | null) => <RecordPanel def={def} catalog={active} catalogStatus="ready" selection={{ kind: "page" }} onChange={() => {}} onSelect={() => {}}/>;
  it("Yeni stok kartı (ERP işlemlerine bağlı) solda ve sayfa panelinde 'Etkin katalog sürümü yok' göstermez; ne yapılacağı söylenir", () => {
    expect(operationBackedRecord(systemCard)).toBe(true);
    const left = mount(<RecordFieldList def={systemCard} catalog={null} catalogStatus="ready" onDragStartColumn={() => {}} onDragStartBlock={() => {}}/>);
    expect(left.textContent).not.toContain("Etkin katalog sürümü yok");
    expect(left.textContent).toContain(RECORD_OPERATION_BACKED);
    act(() => root!.render(page(systemCard, null)));
    expect(left.querySelector('[data-inspector-section="what"], .cpanel')!.textContent).not.toContain("Etkin katalog sürümü yok");
    expect(left.textContent).not.toContain("Etkin katalog sürümü yok");
    expect(left.textContent).toContain(RECORD_OPERATION_BACKED);
    expect(left.textContent).toContain(RECORD_SUMMARY_OPERATION_BACKED);
    expect(left.textContent).not.toContain("Önce hangi kaydın gösterileceğini seçin.");
  });
  it("katalog varken sistem kartında kaynak seçimi kalır", () => {
    const out = mount(page(systemCard, catalog));
    expect(out.querySelector('[aria-label="Kayıt kaynakları"]')!.textContent).toContain("Cari kartı");
  });
  it("katalog kaynağıyla kurulan kartta etkin sürüm yoksa uyarı kalır", () => {
    const blank = newRecordTemplateDefinition() as unknown as ModelDefinition;
    expect(operationBackedRecord(blank)).toBe(false);
    const left = mount(<RecordFieldList def={blank} catalog={null} catalogStatus="ready" onDragStartColumn={() => {}} onDragStartBlock={() => {}}/>);
    expect(left.textContent).toContain("Etkin katalog sürümü yok");
    act(() => root!.render(page(blank, null)));
    expect(left.textContent).toContain("Etkin katalog sürümü yok");
  });
});
