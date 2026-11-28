import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { templateFilterOptions, buildCatalogRows, byKind, historyUrl, filterCatalogRows, kindCounts, moduleOptions, NO_MODULE, paginate, rowTemplateText, type CustomPageCatalogItem, type PageCatalogItem, type SystemPageItem } from "./pageCatalogModel";

vi.mock("./authApi", () => ({ authenticatedFetch: vi.fn(() => new Promise(() => {})) }));

const screens: PageCatalogItem[] = [
  { key: "inventory-stock", label: "Stok kartları", fields: [] },
  { key: "inventory-stock-movements", label: "Stok hareket geçmişi", fields: Array.from({ length: 6 }, (_, index) => ({ key: `f${index}`, label: `Alan ${index}`, defaultVisible: true })) },
];
const custom: CustomPageCatalogItem[] = [
  { id: "c1", code: "cari-listesi", name: "Cari hesaplar", isPublished: false, revision: 4, updatedAt: "2026-11-18T10:00:00Z" },
  { id: "c2", code: "qa-sayilar-testi", name: "QA sayılar testi", isPublished: true, revision: 2 },
];
const system: SystemPageItem[] = [
  { screenKey: "inventory-stock", title: "Stok", module: "Stok & Depo", version: 9, stage: "preview", screenViewKeys: ["inventory-stock"], draftId: "d1", newItemCount: 0, canEdit: true },
  { screenKey: "inventory-stock-create", title: "Yeni stok kartı", module: "Stok & Depo", version: 1, stage: "ready", screenViewKeys: [], newItemCount: 0, canEdit: true },
];

describe("sayfa kataloğu modeli", () => {
  const rows = buildCatalogRows(screens, custom, system);

  it("özel, sistem ve yerleşik sayfaları tek listede türleriyle birleştirir", () => {
    expect(rows.map((row) => [row.name, row.kind, row.code])).toEqual([
      ["Cari hesaplar", "custom", "/cari-listesi"],
      ["QA sayılar testi", "custom", "/qa-sayilar-testi"],
      ["Stok kartları", "system", "@inventory-stock"],
      ["Stok hareket geçmişi", "builtIn", "inventory-stock-movements"],
      ["Yeni stok kartı", "system", "@inventory-stock-create"],
    ]);
    expect(rows[2].statuses.map((status) => status.label)).toEqual(["Taslak var", "Önizleme"]);
    expect(rows[2].version).toBe(9);
    expect(rows[3].statuses[0].label).toBe("Görünüm ayarı · 6 alan");
    expect(rows[4].statuses[0].label).toBe("Standart");
    expect(rows[4].version).toBe(1);
    expect(historyUrl(rows[0])).toBe("/api/custom-pages/c1/history");
    expect(historyUrl(rows[2])).toBe("/api/system-pages/inventory-stock/history");
    expect(historyUrl(rows[3])).toBeNull();
    expect(historyUrl(rows[4])).toBeNull();
  });

  it("arama ad ve kodda çalışır; durum ve modül süzer; sayaçlar türe göre", () => {
    expect(filterCatalogRows(rows, { search: "qa-say", status: "all", module: "all" }).map((row) => row.name)).toEqual(["QA sayılar testi"]);
    expect(filterCatalogRows(rows, { search: "", status: "draft", module: "all" }).map((row) => row.name)).toEqual(["Cari hesaplar", "Stok kartları"]);
    expect(filterCatalogRows(rows, { search: "", status: "all", module: NO_MODULE }).length).toBe(3);
    expect(kindCounts(rows)).toEqual({ all: 5, custom: 2, system: 2, builtIn: 1 });
    expect(byKind(rows, "system").length).toBe(2);
    expect(moduleOptions(rows)).toEqual(["Stok & Depo"]);
  });

  it("25'lik sayfalara böler ve taşan sayfayı sona sıkıştırır", () => {
    const items = Array.from({ length: 103 }, (_, index) => index);
    expect(paginate(items, 1)).toMatchObject({ page: 1, pageCount: 5, from: 1, to: 25 });
    expect(paginate(items, 9)).toMatchObject({ page: 5, from: 101, to: 103 });
    expect(paginate([], 1)).toMatchObject({ page: 1, pageCount: 1, from: 0, to: 0 });
  });
});

// Tasarımcı modülü büyük: soğuk dinamik içe aktarma yüklü makinede 5 sn sınırını aşabilir.
describe("sayfa tasarımcısı girişi", { timeout: 30_000 }, () => {
  it("araç sekme şeridi yok; tek satır başlık ve Yeni sayfa düğmesi var", async () => {
    const { default: LowCodeDesignerPage } = await import("./LowCodeDesignerPage");
    const html = renderToString(<LowCodeDesignerPage token="t" role="TenantAdmin" initialSection="custom-pages" />);
    expect(html).not.toContain("low-code-designer-tabs");
    expect(html).not.toContain("LOW-CODE STUDIO");
    expect(html).toContain('href="#screens"');
    expect(html).toContain("Sayfa tasarımcısı");
    expect(html).toContain("Yeni sayfa");
  });

  it("diğer araçlar kendi başlığıyla açılır, sayfa listesi araç çubuğu olmadan", async () => {
    const { default: LowCodeDesignerPage } = await import("./LowCodeDesignerPage");
    const html = renderToString(<LowCodeDesignerPage token="t" role="TenantAdmin" initialSection="reports" />);
    expect(html).toContain("Rapor oluşturucu");
    expect(html).not.toContain("Sayfalarda ara");
  });
});

describe("sayfa kataloğu kalıbı", () => {
  it("Belge kalıbını süzer ve satın alma modül adını tekilleştirir", () => {
    const documentPage: CustomPageCatalogItem = { id: "doc", code: "belge", name: "Belge", isPublished: false, revision: 1, template: "belge" };
    const row = buildCatalogRows([], [documentPage], [])[0];
    expect(rowTemplateText(row)).toBe("Belge");
    expect(templateFilterOptions.some((option) => option.value === "belge" && option.label === "Belge")).toBe(true);
    expect(filterCatalogRows([row], { search: "", status: "all", module: "all", template: "belge" })).toEqual([row]);
    expect(moduleOptions([
      { ...row, module: "Sat?n Alma" },
      { ...row, key: "doc-2", module: "Satın Alma" },
    ])).toEqual(["Satın Alma"]);
  });

  const withTemplate: CustomPageCatalogItem[] = [
    { id: "t1", code: "liste-1", name: "Liste 1", isPublished: false, revision: 1, template: "list", templateLevel: 1 },
    { id: "t2", code: "liste-2", name: "Liste 2", isPublished: false, revision: 1, template: "list", templateLevel: 2 },
    { id: "t3", code: "eski", name: "Eski", isPublished: true, revision: 1, template: null, templateLevel: null },
  ];
  const rows = buildCatalogRows(screens, withTemplate, system);

  it("catalog row shows only the template name", () => {
    expect(rowTemplateText(rows[0])).toBe("Liste");
    expect(rowTemplateText(rows[1])).toBe("Liste");
  });

  it("keeps a publication date available as the last-change fallback", () => {
    const page: CustomPageCatalogItem = { id: "p1", code: "cari", name: "Cari", isPublished: true, revision: 2, publishedAt: "2026-11-20T12:00:00Z" };
    const row = buildCatalogRows([], [page], [])[0];
    expect(row.updatedAt).toBeNull();
    expect(row.publishedAt).toBe("2026-11-20T12:00:00Z");
  });

  it("legacy row shows Kalıpsız", () => {
    expect(rowTemplateText(rows[2])).toBeNull();
    expect(rowTemplateText(rows.find((row) => row.kind === "builtIn")!)).toBeNull();
  });

  it("kalıp süzgeci Liste ve Kalıpsız satırları ayırır", () => {
    const query = { search: "", status: "all" as const, module: "all" };
    expect(filterCatalogRows(rows, { ...query, template: "list" }).map((row) => row.name)).toEqual(["Liste 1", "Liste 2"]);
    expect(filterCatalogRows(rows, { ...query, template: "none" }).map((row) => row.name)).toContain("Eski");
    expect(filterCatalogRows(rows, { ...query, template: "none" }).map((row) => row.name)).not.toContain("Liste 1");
  });

  it("catalog filter has Kayıt kartı", () => {
    expect(templateFilterOptions.map((option) => option.label)).toEqual(["Belge", "Tümü", "Liste", "Kayıt kartı", "Serbest", "Kalıpsız"]);
    const records: CustomPageCatalogItem[] = [{ id: "r1", code: "cari-karti", name: "Cari kartı", isPublished: false, revision: 1, template: "record", templateLevel: 2 }];
    const all = buildCatalogRows(screens, [...withTemplate, ...records], system);
    const query = { search: "", status: "all" as const, module: "all" };
    expect(filterCatalogRows(all, { ...query, template: "record" }).map((row) => row.name)).toEqual(["Cari kartı"]);
    expect(filterCatalogRows(all, { ...query, template: "list" }).map((row) => row.name)).not.toContain("Cari kartı");
    expect(filterCatalogRows(all, { ...query, template: "none" }).map((row) => row.name)).not.toContain("Cari kartı");
    expect(rowTemplateText(all.find((row) => row.name === "Cari kartı")!)).toBe("Kayıt kartı");
  });

  it("catalog row shows Serbest without its level", () => {
    const free: CustomPageCatalogItem[] = [{ id: "f1", code: "pano", name: "Satış panosu", isPublished: false, revision: 1, template: "free", templateLevel: 3 }];
    const all = buildCatalogRows(screens, [...withTemplate, ...free], system);
    const query = { search: "", status: "all" as const, module: "all" };
    expect(rowTemplateText(all.find((row) => row.name === "Satış panosu")!)).toBe("Serbest");
    // Basamak sunucudan gelmese de serbest gövde her zaman 3. basamaktır.
    expect(rowTemplateText({ ...all.find((row) => row.name === "Satış panosu")!, templateLevel: null })).toBe("Serbest");
    expect(filterCatalogRows(all, { ...query, template: "free" }).map((row) => row.name)).toEqual(["Satış panosu"]);
    expect(filterCatalogRows(all, { ...query, template: "none" }).map((row) => row.name)).not.toContain("Satış panosu");
    expect(filterCatalogRows(all, { ...query, template: "list" }).map((row) => row.name)).not.toContain("Satış panosu");
  });
});
