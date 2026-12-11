import { describe, expect, it } from "vitest";
import { designerInternals } from "./CustomPagesPage";
import { COLUMN_STATIC_OPTION, columnEntries, gridColumnText, parseGridColumn } from "./page-designer/gridColumns";
import { conditionProblem } from "./page-designer/conditions";
import { BELGE_PAGE_PARAM, BELGE_PART_TYPES, belgeParts } from "./page-designer/panel/belgeModel";
import type { ModelDefinition } from "./page-designer/panel/listPanelModel";
import listJson from "../../../../../src/Hosts/AIERP.Api/SystemPages/Standards/inventory-transfers.json?raw";
import documentJson from "../../../../../src/Hosts/AIERP.Api/SystemPages/Standards/inventory-transfer-document.json?raw";
import legacyDialogsJson from "../../../../../tests/IntegrationTests/Fixtures/inventory-transfers-dialogs.json?raw";

type Component = { id: string; type: string; name?: string; props: Record<string, unknown> };
type Definition = { template?: { name: string; document?: string }; components: Component[]; queries: { id: string; name: string; kind: string }[] };
const list = JSON.parse(listJson).definition as Definition;
const document = JSON.parse(documentJson) as { screenKey: string; definition: Definition };
const legacy = JSON.parse(legacyDialogsJson) as Definition;
const { reconcileDefinition, managedKeys, contentFields, palette } = designerInternals;
const reconcile = (definition: Definition, components = definition.components, queryEditable = false) => reconcileDefinition(
  { ...definition, schemaVersion: 2, components: structuredClone(components) } as never, { catalog: { status: "loading" }, queryEditable });
const byIdOf = (definition: { components: unknown[] }) => new Map((definition.components as Component[]).map((component) => [component.id, component]));

describe("Depolar arası transferlerin liste ve belge standardı", () => {
  it("liste bileşenleri ve özellikleri tanınır; slot kalıp panelinde yönetilir", () => {
    expect(list.template).toEqual({ name: "list" });
    for (const component of list.components) {
      expect(contentFields, component.type).toHaveProperty(component.type);
      expect(palette.some((item) => item.type === component.type), component.type).toBe(true);
      for (const key of Object.keys(component.props)) expect(managedKeys.has(key) || key === "slot", component.id + "." + key).toBe(true);
    }
  });

  for (const queryEditable of [false, true]) it("liste ve belge özellikleri korunur (sorgu düzenleme: " + queryEditable + ")", () => {
    for (const definition of [list, document.definition]) {
      const reconciled = reconcile(definition, definition.components, queryEditable);
      const after = byIdOf(reconciled);
      for (const component of definition.components) {
        const next = after.get(component.id);
        expect(next, component.id).toBeDefined();
        for (const [key, value] of Object.entries(component.props)) expect(next!.props[key], component.id + "." + key).toEqual(value);
      }
      expect(reconciled.template).toEqual(definition.template);
      expect(reconciled.queries).toEqual(definition.queries);
    }
  });

  it("liste yeni kayıt ve seçili kaydı stok transferi belgesine açar", () => {
    const byId = byIdOf(list);
    const pageCode = "@" + document.screenKey;
    const selectedId = BELGE_PAGE_PARAM + "={{liste.seciliSatir.id}}";
    expect(byId.get("komutlar")!.props).toMatchObject({
      newAction: "page", newPageCode: pageCode, newTarget: "newTab",
      openAction: "page", openPageCode: pageCode, openTarget: "newTab", openTable: "liste", openParams: [selectedId],
    });
    expect(byId.get("liste")!.props.rowOpenAction).toBe("acDugmesi");
    expect(byId.get("acDugmesi")!.props).toMatchObject({ actionType: "page", pageCode, target: "newTab", params: [selectedId] });
    expect(document.definition.template).toEqual({ name: "belge", document: "stok.transfer" });
  });

  it("belge başlığı, düzenlenen kalemler ve özet belge panelinde okunur", () => {
    expect(new Set(document.definition.components.map((component) => component.type))).toEqual(BELGE_PART_TYPES);
    expect(belgeParts(document.definition as unknown as ModelDefinition)).toEqual({
      fields: ["code", "transferDate", "fromWarehouseId", "toWarehouseId", "projectId"],
      fieldLabels: { fromWarehouseId: "Kaynak depo", toWarehouseId: "Hedef depo" },
      columns: ["stockItemId", "quantity", "unitCode"], columnLabels: {}, density: "normal", vatBreakdown: false, activity: true,
    });
  });

  it("kesinleşmiş transferin iptali gerekçe ister; istem kaldırılırsa açıklama ve sınır kalkar", () => {
    const original = byIdOf(list).get("iptalDugmesi")!;
    expect(original.props).toMatchObject({
      actionType: "query", queryId: "transferIptal", promptLabel: "İptal nedeni", promptRequired: true, promptMaxLength: 160,
      visibleWhen: "liste.seciliSatir.status == 'Posted'", refreshQueries: ["transferler"],
    });
    expect(original.props.promptText).toEqual(expect.stringContaining("{{liste.seciliSatir.code}}"));
    expect(list.queries.find((query) => query.id === original.props.queryId)?.kind).toBe("update");
    const noPrompt = list.components.map((component) => {
      if (component !== original) return component;
      const props = { ...component.props };
      delete props.promptLabel;
      return { ...component, props };
    });
    const button = byIdOf(reconcile(list, noPrompt)).get("iptalDugmesi")!;
    expect(button.props).not.toHaveProperty("promptText");
    expect(button.props).not.toHaveProperty("promptMaxLength");
    expect(button.props).not.toHaveProperty("promptRequired");
  });
});

// Eski kaydedilmiş özel sayfalar dialog/kalem tablosu kullanabilir; bileşenin geri uyumluluğu, sunucunun korunan fikstürü üzerinden sınanır.
describe("Eski transfer pencerelerinin geri uyumluluğu", () => {
  const { components, queries } = legacy;
  const pageNames = [...queries.map((query) => query.name), ...components.map((component) => component.name).filter((name): name is string => !!name)];
  const grid = components.find((component) => component.id === "kalemler")!;

  it("seçim sütunları kayıpsız ayrıştırılır ve aynı metne yazılır; sorguları sayfadaki okuma sorgularıdır", () => {
    const readIds = new Set(queries.filter((query) => query.kind === "read").map((query) => query.id));
    const raw = grid.props.gridColumns as string[];
    const parsed = raw.map((text) => parseGridColumn(text));
    for (const [index, result] of parsed.entries()) {
      expect(result.ok, raw[index]).toBe(true);
      if (!result.ok) continue;
      expect(gridColumnText(result.column)).toBe(raw[index]);
      if (result.column.lookup) expect(readIds.has(result.column.lookup.query), raw[index]).toBe(true);
    }
    const lookups = parsed.flatMap((result) => result.ok && result.column.inputType === "lookup" ? [result.column.code] : []);
    expect(lookups).toEqual(["stockItemId", "unitCode", "fromStorageLocationId", "toStorageLocationId"]);
    expect(parsed[0].ok && parsed[0].column.lookup).toEqual({ query: "stoklar", valueColumn: "id", labelColumn: "code", descriptionColumn: "name" });
    // Sütun ayarları yalnız seçim sütunlarına; koşullar satir kökünü kullanır, sabit seçenekler değer=Etiket biçimindedir.
    for (const entry of columnEntries(grid.props.columnOptionsWhen)) {
      expect(lookups, entry.code).toContain(entry.code);
      expect(conditionProblem("columnOptionsWhen", entry.rest, [...pageNames, "satir"]), entry.code).toBeNull();
    }
    expect(columnEntries(grid.props.columnStaticOptions)).toEqual([{ code: "unitCode", rest: "=Ana birim" }]);
    for (const entry of columnEntries(grid.props.columnStaticOptions)) expect(COLUMN_STATIC_OPTION.test(entry.rest)).toBe(true);
  });

  it("girişlerin seçenek koşulları ve bağımlı temizleme hedefleri geçerlidir", () => {
    const inputs = components.filter((component) => component.type === "input");
    for (const input of inputs) expect(conditionProblem("optionsWhen", input.props.optionsWhen, [...pageNames, "satir"]), input.id).toBeNull();
    const gridCodes = (grid.props.gridColumns as string[]).map((text) => text.split("|")[0]);
    for (const input of inputs) for (const target of (input.props.clearsOnChange as string[] | undefined) ?? []) {
      const [gridName, code] = target.split(".");
      expect(gridName, `${input.id} → ${target}`).toBe(grid.name);
      expect(gridCodes, `${input.id} → ${target}`).toContain(code);
    }
    expect(components.find((component) => component.id === "istekKimligi")!.props).toMatchObject({ hidden: true, autoId: true });
  });

  it("silinen tablo sütunu bağımlı temizlemeden, seçim türünden çıkan sütun sütun ayarlarından kalkar", () => {
    const withoutFrom = components.map((component) => component.id !== "kalemler" ? component : { ...component, props: { ...component.props,
      gridColumns: (component.props.gridColumns as string[]).filter((text) => !text.startsWith("fromStorageLocationId|")) } });
    const byId = byIdOf(reconcile(legacy, withoutFrom));
    expect(byId.get("kaynakDepo")!.props.clearsOnChange).toBeUndefined();
    expect(byId.get("hedefDepo")!.props.clearsOnChange).toEqual(["kalemler.toStorageLocationId"]);
    expect(byId.get("kalemler")!.props.columnOptionsWhen).toEqual(["stockItemId=satir.isActive == true", "unitCode=satir.isActive == true", "toStorageLocationId=satir.isActive == true"]);
    const unitAsText = components.map((component) => component.id !== "kalemler" ? component : { ...component, props: { ...component.props,
      gridColumns: (component.props.gridColumns as string[]).map((text) => text.startsWith("unitCode|") ? "unitCode|Birim|text|upperCase" : text) } });
    const grid2 = byIdOf(reconcile(legacy, unitAsText)).get("kalemler")!;
    expect(grid2.props.columnStaticOptions).toBeUndefined();
    expect(grid2.props.columnOptionsWhen).not.toContain("unitCode=satir.isActive == true");
  });

  it("varyant kipinde en az satır ve sütun ayarları kalkar", () => {
    const matrix = components.map((component) => component.id !== "kalemler" ? component : { ...component, props: { ...component.props, gridMode: "matrix" } });
    const after = byIdOf(reconcile(legacy, matrix)).get("kalemler")!;
    for (const key of ["minRows", "columnOptionsWhen", "columnStaticOptions"]) expect(after.props[key], key).toBeUndefined();
  });
});
