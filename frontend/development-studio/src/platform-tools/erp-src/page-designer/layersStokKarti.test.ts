import { describe, expect, it } from "vitest";
import { layerLabelOf, layerSectionOf } from "./layerLabels";
import { consultantLayerLabel } from "./panel/consultantPalette";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (relative: string) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");
const leftPanelCss = read("./left-panel.css");
const panelCss = read("./panel/component-panel.css");

describe("Katmanlar (K4)", () => {
  it("negatif stok rozetleri göstergelerden ayrı 'Başlık rozetleri' grubunda ve türü Rozet", () => {
    expect(layerSectionOf("badge", "above")).toBe("Başlık rozetleri");
    expect(layerSectionOf("metric", "indicators")).toBe("Göstergeler");
    expect(layerSectionOf("dialog", "dialogs")).toBe("Pencereler");
    expect(consultantLayerLabel({ id: "b", type: "badge", props: { slot: "above" } } as never)).toBe("Rozet");
  });
  it("detay kartı 'Detay kartı' adını alır (bağlı başlık ad olmaz)", () => {
    const type = consultantLayerLabel({ id: "k", type: "card", props: { slot: "detail", title: "{{liste.seciliSatir.balance.name}}" } } as never);
    expect(type).toBe("Detay kartı");
    expect(layerLabelOf({ type: "card", props: { title: "{{liste.seciliSatir.balance.name}}" } }, type!)).toBe("Detay kartı");
  });
  it("adsız uzun metin ilk sözcüklerinden ad türetir", () => {
    expect(layerLabelOf({ type: "text", props: { text: "Bir stok kartı seçin; ayrıntıları burada görünür" } }, "Metin")).toBe("Bir stok kartı…");
  });
});

describe("Sol panel ve süzgeç alanı satırları (K5, K6)", () => {
  it("palet satırında '+ ekle' her sayfada çizilir", () => {
    expect(leftPanelCss).toContain('.pd-palette-add::after{content:"+ ekle"}');
  });
  it("süzgeç alanı satırında etiket ile tür ayrı satırdadır", () => {
    expect(panelCss).toContain(".cpanel-row>span>b,.cpanel-row>span>small{display:block}");
  });
});
