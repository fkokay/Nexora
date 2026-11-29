import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Gauge, Shapes } from "lucide-react";
import ErpCanvasFrame, { DESKTOP_CANVAS_WIDTH, fitCanvasScale } from "./ErpCanvasFrame";
import LayersTree, { layerSubtitle, type LayerItem } from "./LayersTree";
import LeftPanel, { type PaletteEntry } from "./LeftPanel";
import VariablesPanel from "./VariablesPanel";
import { LEFT_TAB_LABELS } from "./leftPanelModel";
import { isHiddenComponent, layerLabelOf, layerSectionOf } from "./layerLabels";
import { SourceDetailPanel } from "./SourceDetailPanel";
import SourcesPanel from "./SourcesPanel";
import { filterSources, sourceDetail, sourceName, type SourceEntry } from "./sourcesModel";
import { sourceUserIds } from "./sourceUsage";
import { bindingPhrase, humanTitle } from "./bindingPhrases";
import { consultantUnavailableText } from "./panel/consultantPalette";
import { ComponentMenu } from "./panel/ComponentMenu";
import { DialogsSection } from "./panel/DialogsSection";
import { IndicatorPanel } from "./panel/IndicatorPanel";
import { TemplateInspector } from "./panel/TemplateInspector";
import type { ModelComponent, ModelDefinition } from "./panel/listPanelModel";

const html = (node: React.ReactElement) => renderToString(node).replace(/<!-- -->/g, "");

describe("tuval ölçeği", () => {
  it("orta alana sığar: 816 px alan 1150 px tuvali küçültür, geniş alanda 1 kalır", () => {
    expect(fitCanvasScale(780)).toBeCloseTo(780 / DESKTOP_CANVAS_WIDTH, 5);
    expect(fitCanvasScale(2000)).toBe(1);
    expect(fitCanvasScale(0)).toBe(1);
    expect(fitCanvasScale(10)).toBe(0.25);
  });
  it("dış sarmal küçültülmüş genişlik ve yüksekliği taşır; tuval tek tip scale kullanır", () => {
    const out = html(<ErpCanvasFrame platformOrigin="https://erp.test" token="t" tenant={{ id: "1", name: "F", slug: "f", role: "r" }} target={{ previewId: "p" }}
      revision={0} device="desktop" desktopScale={0.5} topLevelIds={[]} selectedId={null} interactive={false} onSelect={() => {}} onUnavailable={() => {}} onError={() => {}}/>);
    expect(out).toContain("width:575px");
    expect(out).toContain("scale(0.5)");
    expect(out).not.toContain("scaleX");
  });
});

describe("katman ağacı", () => {
  const item = (over: Partial<LayerItem> & { id: string; label: string }): LayerItem => ({ typeLabel: "Gösterge", icon: Gauge, children: [], ...over });
  it("göstergeleri tek başlık altında toplar, gizliyi soluk ve göz kapalı işaretler, ad ile aynı türü tekrarlamaz", () => {
    const out = html(<LayersTree items={[item({ id: "a", label: "İşlem çubuğu", typeLabel: "İşlem çubuğu", detail: "Eylem alanı" }), item({ id: "m1", label: "Stok değeri", section: "Göstergeler" }),
      item({ id: "m2", label: "Minimum altı", section: "Göstergeler" }), item({ id: "k", label: "Negatif stok kuralı", typeLabel: "Bilgi kutusu", hidden: true })]}
      search="" canEdit selectedId={null} onSelect={() => {}} dropTarget={null} onDragStart={() => {}} onDragEnd={() => {}} onDragOver={() => {}} onDrop={() => {}} onMove={() => {}} onVisibility={() => {}}/>);
    expect(out).toContain("Göstergeler");
    expect(out).toContain("2 bileşen");
    expect(out).toContain("is-hidden");
    expect(out).toContain('data-hidden="true"');
    expect(out).toContain("3 bileşen · tüm sayfa");
    expect(layerSubtitle({ label: "İşlem çubuğu", typeLabel: "İşlem çubuğu" })).toBe("");
    expect(layerSubtitle({ label: "İşlem çubuğu", typeLabel: "İşlem çubuğu", detail: "Eylem alanı" })).toBe("Eylem alanı");
  });
  it("insan adı: ham bağlama ve iç ad ad olmaz; sabit false koşullu bileşen gizlidir", () => {
    expect(layerLabelOf({ type: "contextPanel", props: { title: "{{liste.seciliSatir.balance.name}}" } }, "Detay kartı")).toBe("Detay kartı");
    expect(layerLabelOf({ type: "text", props: { text: "Bu çok uzun bir açıklama metnidir ve katman adı olarak kullanılmamalıdır." } }, "Metin")).toBe("Bu çok uzun…");
    expect(layerLabelOf({ type: "metric", props: { title: "Stok değeri" } }, "Gösterge")).toBe("Stok değeri");
    expect(isHiddenComponent({ type: "alert", props: { visibleWhen: "false" } })).toBe(true);
    expect(isHiddenComponent({ type: "alert", props: {} })).toBe(false);
    expect(layerSectionOf("metric")).toBe("Göstergeler");
    expect(layerSectionOf("dialog")).toBe("Pencereler");
  });
});

describe("veri kaynakları", () => {
  const entries: SourceEntry[] = [
    { id: "a", name: "Stok bakiyeleri", detail: "Liste · 9 sütun · sayfalı", write: false, usedBy: [{ id: "x", label: "Stok listesi" }] },
    { id: "b", name: "Hareket ekle", detail: "Kayıt işlemi", write: true, usedBy: [{ id: "y", label: "Pencere" }] },
    { id: "c", name: "Birimler", detail: "Liste · 2 sütun", write: false, usedBy: [] },
  ];
  it("insan adı katalog etiketinden gelir; ham ad görünmez", () => {
    expect(sourceName({ operationLabel: "Stok bakiyeleri", write: false })).toBe("Stok bakiyeleri");
    expect(sourceName({ write: false })).toBe("Veri kaynağı");
    expect(sourceDetail({ shape: "list", columns: 9, paged: true, write: false })).toBe("Liste · 9 sütun · sayfalı");
  });
  it("süzgeç çipleri ve arama", () => {
    expect(filterSources(entries, "read", "").map((entry) => entry.id)).toEqual(["a", "c"]);
    expect(filterSources(entries, "write", "").map((entry) => entry.id)).toEqual(["b"]);
    expect(filterSources(entries, "unused", "").map((entry) => entry.id)).toEqual(["c"]);
    expect(filterSources(entries, "all", "bakiye").map((entry) => entry.id)).toEqual(["a"]);
    const out = html(<SourcesPanel entries={entries} selectedId={null} onSelect={() => {}} search=""/>);
    for (const text of ["Tümü", "Okuma", "Yazma", "Kullanılmayan", "1 bileşen", "Kullanılmıyor", "Stok bakiyeleri"]) expect(out).toContain(text);
    expect(out).not.toContain("Bekleme süresi");
  });
  it("kullanan bileşenler adla, kimlikle ve bağlama içinde bulunur", () => {
    const components = [{ id: "l", props: { query: "bakiye" } }, { id: "m", props: { value: "{{bakiye.meta.x}}" } }, { id: "t", props: { text: "Depo bakiyesi" } }];
    expect(sourceUserIds(components, { id: "q1", name: "bakiye" })).toEqual(["l", "m"]);
  });
  it("Kaynak ayrıntısı bölümleri ve ham adlar yalnız Gelişmiş'te", () => {
    const out = html(<SourceDetailPanel canEdit onSelectUser={() => {}} onEdit={() => {}} onClose={() => {}} source={{ name: "Stok bakiyeleri", write: false, detail: "Liste · 9 sütun", columns: ["Stok kodu", "Stok adı"],
      parameters: [{ label: "Depo", required: true, from: "Süzgeç › Depo" }], runText: "Sayfa açılınca", users: [{ id: "l", label: "Stok listesi" }],
      preview: { columns: ["Kod"], rows: [["STK-1"]] }, advanced: { operation: "stok.bakiye.listele", parameterNames: ["warehouseId"] } }}/>);
    for (const text of ["Kaynak ayrıntısı", "Ne döndürür", "Parametreler", "← Süzgeç › Depo", "Ne zaman çalışır", "Kullanan bileşenler", "Stok listesi", "Önizleme", "STK-1", "Gelişmiş"]) expect(out).toContain(text);
    expect(out.indexOf("stok.bakiye.listele")).toBeGreaterThan(out.indexOf("Gelişmiş"));
  });
});

describe("kullanılabilir veriler", () => {
  it("Türkçe etiketler ve gruplar; ASCII etiket yok", () => {
    const out = html(<VariablesPanel embedded suggestions={[
      { path: "bugun", label: "Bugün", detail: "Bugünün tarihi", group: "Oturum" }, { path: "tarih.ayBasi", detail: "Ay başı", group: "Oturum" },
      { path: "tarih.ucAyOnce", detail: "x", group: "Oturum" }, { path: "tarih.yilBasi", detail: "x", group: "Oturum" }]}/>);
    for (const text of ["Bugün", "Ay başı", "Üç ay önce", "Yıl başı", "Firma (Oturum)", "4 alan · 1 kaynak"]) expect(out).toContain(text);
    for (const ascii of ["Bugun", "Ay Basi", "Uc Ay Once", "Yil Basi"]) expect(out).not.toContain(ascii);
  });
  it("bağlama insan ifadesine çevrilir", () => {
    expect(bindingPhrase("{{suzgec.warehouseId}}")).toBe("Süzgeç › Depo");
    expect(bindingPhrase("{{liste.sayfa}}")).toBe("Liste sayfalaması");
    expect(bindingPhrase("{{liste.seciliSatir.balance.code}}", () => "Stok kodu")).toBe("Seçili satır › Stok kodu");
  });
});

describe("sol panel", () => {
  const entry = (type: string, label: string, over: Partial<PaletteEntry> = {}): PaletteEntry => ({ type, label, group: "Bileşenler", icon: Shapes, disabled: false, ...over });
  const panel = html(<LeftPanel canEdit palette={[entry("a", "Gösterge", { title: "Sayı" }), entry("f", "Form", { disabled: true, unavailable: true, title: consultantUnavailableText("form", "Bu bileşen sonraki sürümde gelir.") })]}
    paletteGroups={["Bileşenler"]} paletteHeading="Liste kalıbı" onPaletteDragStart={() => {}} onPaletteDragEnd={() => {}} onPaletteAdd={() => {}} layers={[]} selectedComponentId={null} onSelectComponent={() => {}}
    dropTarget={null} onLayerDragStart={() => {}} onLayerDragEnd={() => {}} onLayerDragOver={() => {}} onLayerDrop={() => {}} onLayerMove={() => {}} componentCount={0}
    queries={[]} selectedQueryId={null} canAddQuery onAddQuery={() => {}} onOpenQuery={() => {}} variables={null} variableCount={0}/>);
  it("kısa sekme etiketleri", () => {
    expect(LEFT_TAB_LABELS).toEqual({ components: "Bileşen", layers: "Katman", queries: "Kaynak", variables: "Veri" });
    for (const label of ["Bileşen", "Katman", "Kaynak", "Veri"]) expect(panel).toContain(`<span>${label}</span>`);
  });
  it("bileşenler kullanılabilir / kullanılamaz gruplanır ve nedeni söylenir", () => {
    expect(panel).toContain("Liste kalıbı · kullanılabilir");
    expect(panel).toContain("Bu kalıpta kullanılamaz");
    expect(panel).toContain("Form → Kayıt kartı kalıbında kullanılabilir.");
    expect(panel).not.toContain("sonraki sürümde");
    expect(panel.indexOf("Bu kalıpta kullanılamaz")).toBeGreaterThan(panel.indexOf("Gösterge"));
  });
});

describe("pencere başlığı", () => {
  it("bağlamalar insan diliyle yazılır", () => {
    expect(humanTitle("Stok hareketi · {{liste.seciliSatir.balance.code}} · {{suzgec.seciliSatir.warehouseId.name}}", () => "Stok kodu"))
      .toBe("Stok hareketi · Seçili satır › Stok kodu · Süzgeç › Depo");
    const def = { schemaVersion: 2, queries: [], components: [{ id: "p", type: "dialog", name: "hareketPenceresi", props: { slot: "dialogs", presentation: "dialog", size: "md",
      title: "Stok hareketi · {{liste.seciliSatir.balance.code}} · {{suzgec.seciliSatir.warehouseId.name}}", contains: [] } }] } as unknown as ModelDefinition;
    const out = html(<DialogsSection def={def} catalog={null} onChange={() => {}}/>);
    expect(out).toContain("Stok hareketi · Seçili satır › Kod · Süzgeç › Depo");
    expect(out).not.toContain("{{");
    expect(out).not.toContain("hareketPenceresi");
  });
});

describe("bileşen paneli başlığı", () => {
  const metric: ModelComponent = { id: "m1", type: "metric", name: "stokDegeri", props: { slot: "indicators", title: "Stok değeri", value: "{{bakiye.meta.pageValuationAmountBase}}" } };
  const def = { schemaVersion: 2, template: { name: "list", version: 1 }, queries: [{ id: "q1", name: "bakiye", kind: "read", operation: "stok.bakiye.listele", parameters: [], runOn: "load" }], components: [metric] } as unknown as ModelDefinition;
  const operation = { name: "stok.bakiye.listele", label: "Stok bakiyeleri", result: { shape: "list", columns: [{ code: "code", label: "Stok kodu", dataType: "text" }] } };
  const list = { definition: def, catalog: null, catalogStatus: "ready" as const, operationOf: () => operation as never, isTenantAdmin: true, onChange: () => {} };
  it("tür rozeti bileşenin türünü söyler ve ⋯ menüsü başlıkta gelir", () => {
    const menu = <ComponentMenu open onToggle={() => {}} items={[{ key: "copy", label: "Kopyala", onClick: () => {} }, { key: "up", label: "Yukarı taşı", onClick: () => {} },
      { key: "down", label: "Aşağı taşı", onClick: () => {} }, { key: "delete", label: "Sil", onClick: () => {} }]}/>;
    const out = html(<TemplateInspector component={metric} legacy={null} list={list} tokens={[]} onPlace={() => {}} menu={menu}/>);
    expect(out).toContain('<span class="cpanel-kind-pill">Gösterge</span>');
    for (const text of ["Bileşen eylemleri", "Kopyala", "Yukarı taşı", "Aşağı taşı", "Sil"]) expect(out).toContain(text);
    expect(out).toContain('class="danger"');
  });
  it("gösterge seçicisi mevcut bağı insan diliyle gösterir; 'katalog yok' uyarısı çıkmaz", () => {
    const out = html(<IndicatorPanel component={metric} definition={def} catalog={null} catalogStatus="ready" operationOf={() => operation as never} onChange={() => {}} onRename={() => {}}/>);
    expect(out).toContain("Stok bakiyeleri › meta › Stok değeri");
    expect(out).not.toContain("Etkin katalog sürümü yok");
    expect(out).not.toContain("pageValuationAmountBase");
  });
});
