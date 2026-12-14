import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const css = readFileSync(resolve(process.cwd(), "src/page-templates/page-templates.css"), "utf8").replace(/\s+/g, " ");
const listCss = readFileSync(resolve(process.cwd(), "src/page-templates/list-workspace.css"), "utf8").replace(/\s+/g, " ");

// jsdom yerleşim ölçmez; ritim ve yükseklik kuralları CSS metninden doğrulanır.
describe("kalıp dikey ritmi ve denetim yüksekliği", () => {
  it("uses the same compact heading gap for native and embedded standard list shells", () => {
    const shell = '#root .app-shell :is(.tenant-custom-page, .native-list-page):is([data-flat-standard-list="customers"], [data-flat-standard-list="inventory-stock"], [data-flat-standard-list="standard-list"]) .list-template[data-list-workspace] > .page-shell';
    expect(listCss).toContain(shell + " { row-gap: 8px; }");
    expect(listCss).toContain(shell + " > .nx-page-heading { padding-block-end: 6px; }");
    expect(listCss).toContain(shell + " > .page-shell-body > :is(.list-template-above, .list-template-below):empty { display: none; }");
  });
  it("caps ordinary grid height without making short lists fill unused vertical space", () => {
    expect(css).toMatch(/\.advanced-grid:not\(\.is-fullscreen\) \.advanced-grid-scroll:not\(\.is-virtualized\) \{ height: auto; max-height: var\(--list-fill-h\); \}/);
    expect(css).toMatch(/\.advanced-grid:not\(\.is-fullscreen\) \.advanced-grid-scroll\.is-virtualized \{ height: var\(--list-fill-h\); max-height: var\(--list-fill-h\); \}/);
  });
  it("ortak değişkenleri tanımlar", () => {
    expect(css).toMatch(/:root \{ --nx-page-pad: 20px; --nx-section-gap: 12px; --nx-tpl-control-h: var\(--nx-control-h, 31px\); \}/);
  });
  it("sayfa iç boşluğu dört yanda tek değerdir", () => {
    expect(css).toMatch(/\.content:has\(\.page-shell, \.belge-template-page\) \{ padding: var\(--nx-page-pad\); \}/);
  });
  it("kalıp bölümleri tek gap ile ayrılır", () => {
    expect(css).toMatch(/\.page-shell \{ gap: var\(--nx-section-gap\); \}/);
    expect(css).toMatch(/\.page-shell-body \{ display: flex; flex-direction: column; gap: var\(--nx-section-gap\); \}/);
    expect(css).toMatch(/\.list-template-indicators \{ gap: var\(--nx-section-gap\); \}/);
    expect(css).toMatch(/\.belge-template-page \{ display: flex; flex-direction: column; gap: var\(--nx-section-gap\); \}/);
    expect(css).toMatch(/\.belge-head \{ margin-bottom: 0; \}/);
  });
  it("işlem çubuğu düğmeleri ve süzgeç denetimleri aynı yüksekliği kullanır", () => {
    expect(css).toMatch(/\.page-shell-action \{[^}]*height: var\(--nx-tpl-control-h\)/);
    expect(css).toMatch(/\.list-template-filters :is\(.*?select.*?\) \{ box-sizing: border-box; height: var\(--nx-tpl-control-h\)/);
    expect(css).toMatch(/\.list-template-control-row :is\(.*?select.*?\)(, #root[^{]*)? \{ box-sizing: border-box; height: var\(--nx-tpl-control-h\)/);
  });
});
