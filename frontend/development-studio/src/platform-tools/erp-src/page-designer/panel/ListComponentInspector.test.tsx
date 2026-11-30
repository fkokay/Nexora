import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ListComponentInspector, LIST_INSPECTOR_FIELDS } from "./ListComponentInspector";
import type { ModelComponent } from "./listPanelModel";

const TYPES = ["actionBar", "button", "metric", "filterBar", "dataTable", "contextPanel", "card", "dialog", "editableGrid", "customFieldsBlock", "badge", "text", "alert"] as const;

// Liste sözlüğündeki (tür, prop) kapsamının sabit test tablosu. Sözlük değiştiğinde bu tablo da açıkça güncellenir.
const SCOPE: Record<(typeof TYPES)[number], string[]> = {
  actionBar: ["newInputs", "saveQuery", "deleteQuery", "focusInput", "printEnabled", "exportTable", "exportCsv", "moreButtons", "formDialog", "titleCount", "newButton", "openButton", "afterSaveButton", "newAction", "newPageCode", "newTarget", "openAction", "openPageCode", "openTarget", "openTable", "openParams", "afterSaveAction", "afterSavePageCode", "afterSaveTarget", "afterSaveRefresh", "hiddenCommands", "commandWhen", "saveAndNew", "deleteConfirmText", "barLook", "hideOnMobile"],
  button: ["text", "actionType", "workflowId", "queryId", "dialogId", "href", "pageKey", "pageCode", "target", "params", "queryText", "legacyScreen", "assignments", "confirmEnabled", "confirmText", "successMessage", "errorMessage", "refreshQueries", "saveSequence", "stopOnError", "sequenceWhen", "promptLabel", "promptRequired", "promptText", "promptMaxLength", "saveAndNew", "disabledWhen", "disabledReason", "visibleWhen", "hideOnMobile"],
  metric: ["title", "value", "description", "compareValue", "query", "trendQuery", "filterInput", "filterValue", "countWhen", "format", "variant", "icon", "size", "descriptionFormat", "hideOnMobile"],
  filterBar: ["table", "searchPlaceholder", "searchColumns", "filters", "searchParam", "search"],
  dataTable: ["title", "columns", "columnLabels", "columnFormats", "columnUnits", "valueLabels", "toneMap", "footerMeta", "totals", "emptyText", "pageSize", "paging", "pageParam", "pageSizeParam", "showGridSearch", "searchInput", "searchParam", "showColumnFilters", "showColumnChooser", "showExport", "showPivot", "showCsv", "showSelectedExport", "exportCsv", "rowActions", "rowOpenAction", "openParam", "rowActionsEnabled", "rowActionWorkflowId", "rowActionLabel", "bulkDeleteQuery", "detailToggleInput", "cellLinks", "density", "striped", "hideOnMobile"],
  contextPanel: ["title", "fields", "relatedTitle", "facetCounts"],
  card: ["title", "description", "text", "items", "dismissible", "variant", "columns", "backgroundColor", "textColor", "borderRadius", "hideOnMobile"],
  dialog: ["title", "contains", "presentation", "size", "saveQuery", "saveLabel", "closeOnSave", "resetOnOpen", "backdropClose", "refreshQueries", "assignOnSave", "height", "fit", "hideOnMobile"],
  editableGrid: ["title", "description", "gridColumns", "addLabel", "fillQuery", "minRows", "maxRows", "width", "margin", "padding"],
  customFieldsBlock: ["title", "columns"],
  badge: ["text", "variant", "icon", "toneMap", "hideOnMobile"],
  text: ["title", "text", "label", "value", "description", "textAlign", "hideOnMobile"],
  alert: ["title", "text", "variant", "icon", "dismissible", "hideOnMobile"],
};

describe("Liste bileşenleri ortak özellik paneli", () => {
  it("sözlük kapsamındaki her sabit (tür, prop) çiftini panel denetimine bağlar", () => {
    for (const type of TYPES) {
      expect(LIST_INSPECTOR_FIELDS[type].map(({ key }) => key).sort(), type).toEqual([...SCOPE[type]].sort());
      const props = Object.fromEntries(SCOPE[type].map((key) => [key, `örnek ${key}`]));
      const html = renderToString(<ListComponentInspector component={{ id: "id", type, props } as ModelComponent}/>);
      for (const key of SCOPE[type]) expect(html, `${type}.${key}`).toContain(`data-inspector-control="${type}.${key}"`);
    }
  });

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
