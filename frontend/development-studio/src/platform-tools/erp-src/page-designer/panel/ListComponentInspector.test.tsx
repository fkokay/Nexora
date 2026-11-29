import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ListComponentInspector, LIST_INSPECTOR_FIELDS } from "./ListComponentInspector";
import type { ModelComponent } from "./listPanelModel";

const TYPES = ["actionBar", "button", "metric", "filterBar", "dataTable", "contextPanel", "card", "dialog", "editableGrid", "customFieldsBlock", "badge", "text", "alert"] as const;

describe("Liste bileşenleri ortak özellik paneli", () => {
  it.each(TYPES)("%s alanlarını doğru bölümlere koyar ve teknik değerleri Gelişmiş'te tutar", (type) => {
    const props: Record<string, unknown> = {};
    for (const { key } of LIST_INSPECTOR_FIELDS[type]) props[key] = `örnek ${key}`;
    Object.assign(props, { slot: "list", query: "{{kaynak.satirlar}}", visibleWhen: "{{secim.var}}", teknikBag: "{{ham.ifade}}" });
    const component = { id: "teknikBilesenKimligi", type, name: "Örnek", props } as ModelComponent;
    const html = renderToString(<ListComponentInspector component={component}/>);
    const sections = [...html.matchAll(/data-inspector-section="([^"]+)"/g)].map((match) => match[1]);
    expect(sections).toEqual(["what", "behavior", "appearance", "advanced"]);
    const advancedAt = html.indexOf('data-inspector-section="advanced"');
    const advancedHtml = html.slice(advancedAt);
    for (const technical of ["list", "{{kaynak.satirlar}}", "{{secim.var}}", "{{ham.ifade}}", "teknikBag", "teknikBilesenKimligi"])
      expect(advancedHtml).toContain(technical);
    const ordinaryHtml = html.slice(0, advancedAt);
    for (const technical of ["{{kaynak.satirlar}}", "{{secim.var}}", "{{ham.ifade}}", "teknikBag", "list"])
      expect(ordinaryHtml).not.toContain(technical);
    for (const field of LIST_INSPECTOR_FIELDS[type].filter((item) => !["slot", "query", "visibleWhen"].includes(item.key)))
      expect(field.key, `${type}.${field.key} bölüm tanımında olmalı`).toBeTruthy();
  });
});
