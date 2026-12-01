import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dropEmptyParts } from "../TenantCustomPage";

const read = (relative: string) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");
const templateCss = read("./page-templates.css");
const detailCss = read("../list-page/list-page-v2.css");
const compact = (css: string) => css.replace(/\s+/g, " ");

// jsdom yerleşim ölçmez; çizim kuralları CSS metninden doğrulanır.
describe("belge ve kayıt kartı çizimi (K11, K12, K17, K18)", () => {
  it("detay altı satırı boş parçaları atar", () => {
    expect(dropEmptyParts("TEST ·  · EA")).toBe("TEST · EA");
    expect(dropEmptyParts("TEST · Gıda · EA")).toBe("TEST · Gıda · EA");
    expect(dropEmptyParts("· · EA")).toBe("EA");
    expect(dropEmptyParts("Düz metin")).toBe("Düz metin");
  });

  it("detay kartındaki gösterge birimini (açıklama) gösterir", () => {
    const css = compact(detailCss);
    expect(css).toMatch(/\.nx-detail-metrics \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
    expect(css).toMatch(/\.nx-detail-metric > b \{[^}]*overflow-wrap: anywhere;/);
  });

  it("belge alt bölüm başlıkları 'Satırlar' ile aynı stildedir (büyük harf yok)", () => {
    const css = compact(templateCss);
    expect(css).toMatch(/\.belge-activity h3, \.belge-totals h3 \{[^}]*font-size: 13px;[^}]*text-transform: none;/);
  });

  it("sekme şeridinde dikey kaydırma okları çıkmaz", () => {
    const css = compact(templateCss);
    expect(css).toContain(".record-template-page .tenant-page-tablist { overflow-x: auto; overflow-y: hidden;");
  });
});
