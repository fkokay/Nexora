import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (relative: string) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");
const explorerCss = read("./workspace-explorer.css");
const studioCss = read("../studio.css");
const testDialog = read("./TestDiscoveryDialog.tsx");
const mapDialog = read("./ProjectMapDialog.tsx");

const compact = (css: string) => css.replace(/\s+/g, " ");

// jsdom yerleşim ölçmez; ızgara alanı atamaları ve sınıf yapısı kuralın metninden doğrulanır (canlıda 1440×900 ölçüldü).
describe("çalışma alanı ızgarası (K1)", () => {
  const css = compact(explorerCss);
  it("adım şeridi ve talep kartı kendi ızgara satırına yerleşir", () => {
    expect(css).toContain('grid-template-rows: 46px auto auto auto minmax(0, 1fr) auto;');
    expect(css).toContain('"header header header" "flow flow flow" "summary summary summary" "error error error" "activity sidebar workbench" "footer footer footer"');
    expect(css).toMatch(/\.wx-flow\{grid-area:flow;/);
    expect(css).toMatch(/\.wx-request-summary\{grid-area:summary;/);
  });
  it("dar ekranda da aynı alanlar vardır ve etkinlik çubuğu çalışma satırlarına yayılır", () => {
    expect(css).toContain('grid-template-rows: 46px auto auto auto auto minmax(56dvh, 1fr) auto;');
    expect(css).toContain('"header header" "flow flow" "summary summary" "error error" "activity sidebar" "activity workbench" "footer footer"');
    expect(css).toContain("grid-row: 5 / 7;");
  });
});

describe("Test ve build penceresi (K2, K3)", () => {
  it("başlık degradesiz ve süslemesizdir", () => {
    const css = compact(studioCss);
    expect(css).toMatch(/studio-test-discovery-modal>\.studio-test-discovery-header\{[^}]*background:var\(--ns-code-panel/);
    expect(css).toMatch(/studio-test-discovery-header:after\{display:none\}/);
  });
  it("hedef kartında sıra: hedef, Hedefi değiştir, onay etiketi, Testleri çalıştır; bozuk karakter yok", () => {
    expect(testDialog).not.toContain("hedef ?");
    expect(testDialog).toContain("Önerilen hedef · değişikliklerinle eşleşiyor");
    const card = testDialog.slice(testDialog.indexOf('className="wx-recommended-target"'), testDialog.indexOf("</article>}"));
    const order = ["<strong>", "wx-target-toggle", "executionConfirmed", "Testleri çalıştır"].map((part) => card.indexOf(part));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it("proje haritası ve test penceresi kaynak metinlerinde bozuk '?' yok", () => {
    for (const source of [testDialog, mapDialog]) expect(source).not.toMatch(/>[^<{}]*[a-zçğıöşü]\?[a-zçğıöşü][^<{}]*</);
  });
});
