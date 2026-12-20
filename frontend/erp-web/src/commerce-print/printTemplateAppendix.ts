import { pageBreakAttribute } from "./printPageBreaks";
import type { FulfillmentRow } from "./printFulfillmentDetail";
import type { PrintBandCell } from "./printPageBands";
import { renderReportBands, validReportBands, type PrintReportBands } from "./printReportBands";
import type { PrintTemplate } from "./commercePrint";

export type TemplateAppendix = { templateId: string; includeHeader: boolean; includeFooter: boolean; newPage: boolean };
export type TemplateAppendixSource = { id: string; name: string; reportBands: PrintReportBands };
export const noTemplateAppendixSources: readonly TemplateAppendixSource[] = [];
const templateIdPattern = /^(?!00000000-0000-0000-0000-000000000000$)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function validTemplateAppendix(value: unknown): value is TemplateAppendix {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 4
    || !["templateId", "includeHeader", "includeFooter", "newPage"].every(key => Object.hasOwn(value, key))) return false;
  const { templateId, includeHeader, includeFooter, newPage } = value as TemplateAppendix;
  return typeof templateId === "string" && templateIdPattern.test(templateId) && typeof includeHeader === "boolean"
    && typeof includeFooter === "boolean" && typeof newPage === "boolean" && (includeHeader || includeFooter);
}

export function sameTemplateAppendix(a?: TemplateAppendix, b?: TemplateAppendix) {
  return a?.templateId === b?.templateId && a?.includeHeader === b?.includeHeader && a?.includeFooter === b?.includeFooter && a?.newPage === b?.newPage;
}

// Only the already-authorized collection for this company and print kind is used. The source's
// own appendix, parameter overrides, page settings and data are deliberately not carried across.
export function listTemplateAppendixSources(templates: readonly PrintTemplate[], parentId: string): TemplateAppendixSource[] {
  return templates.flatMap(template => {
    const bands = template.salesOrderDesign?.reportBands;
    return template.id !== parentId && templateIdPattern.test(template.id) && validReportBands(bands)
      ? [{ id: template.id, name: template.name, reportBands: bands }] : [];
  });
}

export function findTemplateAppendixSource(settings: TemplateAppendix | undefined, sources: readonly TemplateAppendixSource[], parentId: string) {
  if (!validTemplateAppendix(settings) || parentId === settings.templateId) return;
  const source = sources.find(item => item.id === settings.templateId);
  if (!source || !validReportBands(source.reportBands) || settings.includeHeader && !source.reportBands.header
    || settings.includeFooter && !source.reportBands.footer) return;
  return source;
}

export function renderTemplateAppendix(config: TemplateAppendix | undefined, sources: readonly TemplateAppendixSource[],
  parentId: string, content: (source: Exclude<PrintBandCell["source"],"text">) => string | undefined,
  fulfillmentRows?: FulfillmentRow[], design = false): string {
  const source = findTemplateAppendixSource(config, sources, parentId);
  if (!source || !config) return "";
  const footer = config.includeFooter && source.reportBands.footer ? { ...source.reportBands.footer } : undefined;
  if (footer) { delete footer.newPage; delete footer.printAtBottom; }
  const output = renderReportBands({
    ...(config.includeHeader ? { header: source.reportBands.header } : {}),
    ...(footer ? { footer } : {}),
  }, content, fulfillmentRows, design);
  const bands = (["header","footer"] as const).filter(key => !!output[key]);
  return bands.map((key, index) => `<section data-nx-report-appendix="${key}"${index === 0 && config.newPage ? " " + pageBreakAttribute : ""}>${output[key]}</section>`).join("");
}
