import { renderApprovedSources, type SourcePrintData } from "./approvedReportSources";
import { renderVerticalPrint, verticalPrintCss } from "./printVerticalRows";
import { readPrintVatRows, renderVatPrintDetail, type PrintVatRow } from "./printVatDetail";
import { renderPageBands } from "./printPageBands";
import { resolvedPrintFieldStyles } from "./printNamedStyles";
import { renderPrintToolboxItem, printToolboxCss } from "./printToolbox";
import { printCalculatedValue, printCalculations, printFormulaCaption, printFormulaValue, type PrintFormulaField } from "./printCalculatedFields";
import { runningFooterCss, runningFooterLayout, runningFooterMarkup } from "./printRunningFooter";
import { groupedPrintRows, printGroupFields, printGroupCss, splitPrintGroupTables, type PrintGroupField, type PrintSummary } from "./printRowGrouping";
import { printComponentVisible } from "./printVisibility";
import { readFulfillmentRows, renderFulfillmentDetail, type FulfillmentRow } from "./printFulfillmentDetail";
import { readReservationRows, renderReservationDetail, type ReservationRow } from "./printReservationDetail";
import { noTemplateAppendixSources, renderTemplateAppendix, type TemplateAppendixSource } from "./printTemplateAppendix";
import { renderReportBands, reportBandCss } from "./printReportBands";
import { contentsPageAttribute } from "./printContentsPage";
import { crossBandsAttribute } from "./printCrossBands";
import { pageBreakAttribute, printPageBreakCss } from "./printPageBreaks";
import { continuationHeaderLabel, runningHeaderCss } from "./printRunningHeader";
import { printPageNumberCss } from "./printPageNumbering";
import { printLayerCss } from "./printLayerOrder";
import { printShapeCss, printShapeMarkup } from "./printShapes";
import { printSectionHeightCss } from "./printSectionHeights";
import { freeRowHeaderField, preserveCustomizedFreeRowHeaders, printTableStyle, type FreeRowFieldId, type PrintRowsLayout, type RowStyle } from "./printRowsLayout";
import { hasVisiblePrintBox, printDocumentFieldStyleCss } from "./printDocumentFieldStyle";
import { printBlockBoundary, validPrintOrder, type PrintBlock, type PrintOrderItem } from "./printBlockOrder";
import { isSalesOrderBandField, printCaptionFor, printValueForCaption, type PairedPrintValue, canvasHeightMm, defaultPrintPaper, isExtraSalesOrderColumn, isSalesOrderDesign, printAreaMm, printMarginKeys, printPaperMargins, printRectangleStyle, salesOrderColumnIds, salesOrderColumns, salesOrderFields, salesOrderPageFields, type SalesOrderPageField, type ExtraSalesOrderColumn, type SalesOrderColumn, type SalesOrderDesign, type SalesOrderField } from "./salesOrderDesign";

export const printKinds = ["sales-request", "sales-order", "sales-delivery", "sales-invoice", "purchase-request", "purchase-order", "purchase-delivery", "purchase-invoice"] as const;
export type PrintKind = typeof printKinds[number];
export type PrintLayout = "classic" | "modern" | "compact";
export type PrintTemplate = { id: string; revision?: string; name: string; title: string; subtitle: string; footer: string; accentColor: string; layout: PrintLayout; showLogo: boolean; showNotes: boolean; blockOrder?: PrintOrderItem[] | null; salesOrderDesign?: SalesOrderDesign | null };
export type TemplateCollection = { kind: PrintKind; defaultTemplateId: string | null; templates: PrintTemplate[] };
type Line = { groupAmount?: number; lineTaxAmount?: number; item: string; description: string; quantity: string; unit: string; price: string; priceUnit: string; total: string; extra?: Partial<Record<ExtraSalesOrderColumn, string>> };
export type PrintableDocument = { approvedSourceData?: SourcePrintData; kind: PrintKind; code: string; date: string; due: string; party: string; company: string; project: string; currency: string; notes: string; status: string; orderCode: string; sourceQuote?: string; hasProject?: boolean; hasPrices: boolean; vatRows?: PrintVatRow[]; fulfillmentRows?: FulfillmentRow[]; reservationRows?: ReservationRow[]; lines: Line[]; formulaAmounts?: Partial<Record<PrintFormulaField, number>>; totals: [string, string][] };

export const printLabels: Record<PrintKind, string> = {
  "sales-request": "Satış talebi", "sales-order": "Satış siparişi", "sales-delivery": "Satış irsaliyesi", "sales-invoice": "Satış faturası",
  "purchase-request": "Satınalma talebi", "purchase-order": "Satınalma siparişi", "purchase-delivery": "Satınalma irsaliyesi", "purchase-invoice": "Satınalma faturası",
};
export const standardPrintTemplate = (kind: PrintKind): PrintTemplate => ({
  id: "", name: "Standart tasarım", title: printLabels[kind], subtitle: "", footer: "",
  accentColor: "#0A192F", layout: "classic", showLogo: true, showNotes: true,
});
export const printTemplatePath = (kind: PrintKind) => "/api/settings/document-print-templates/" + kind;

const raw = (value: unknown) => value && typeof value === "object" ? value as Record<string, unknown> : {};
const text = (...values: unknown[]) => {
  const value = values.find((entry): entry is string => typeof entry === "string" && entry.trim().length > 0);
  return value?.trim() ?? "";
};
const numberValue = (...values: unknown[]) => values.find((entry): entry is number => typeof entry === "number" && Number.isFinite(entry));
const numeric = (...values: unknown[]) => {
  const value = numberValue(...values);
  return value === undefined ? "" : value.toLocaleString("tr-TR", { maximumFractionDigits: 4 });
};
const date = (...dates: unknown[]) => {
  const value = text(...dates);
  return /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value) ? value.slice(0, 10).split("-").reverse().join(".") : value;
};

export function preparePrintableDocument(kind: PrintKind, data: unknown, company = ""): PrintableDocument | null {
  const dataRoot = raw(data);
  const record = { ...raw(dataRoot.values), ...raw(dataRoot.header), ...dataRoot };
  const code = text(record.code, record.documentCode, record.deliveryCode, record.invoiceCode, record.documentNumber, record.invoiceNumber);
  if (!code || !Array.isArray(record.lines)) return null;
  const request = kind.endsWith("-request");
  const delivery = kind.endsWith("-delivery");
  const order = kind.endsWith("-order");
  const totals = raw(record.totals);
  const hasPrices = !delivery || record.lines.some((value) => {
    const line = raw(value);
    return typeof line.unitPrice === "number" || line.isFreeOfCharge === true;
  });
  const party = raw(record.party);
  const descriptions = [text(record.description, record.notes, record.note), text(record.deliveryTerms)];
  return {
    kind, code, company: text(company, record.companyName), party: text(record.customerName, record.supplierName, record.preferredSupplierName, record.partyName, record.counterpartyName, party.name, record.prospectCustomerName),
    date: date(request ? record.requestDate : order ? record.orderDate : delivery ? record.deliveryDate : record.invoiceDate, record.documentDate, record.date, record.createdAt),
    due: date(request ? record.neededByDate : record.dueDate, order ? record.requestedDeliveryDate : undefined, order ? record.expectedReceiptDate : undefined, order ? record.deliveryDate : undefined),
    currency: text(record.currencyCode, totals.currencyCode), project: text(record.projectName, record.projectCode), notes: descriptions.filter(Boolean).join("\n"),
    ...(kind === "sales-order" ? { sourceQuote: text(record.quoteCode), hasProject: !!text(record.projectCode, record.projectName) || !!text(record.projectId).replace(/^00000000-0000-0000-0000-000000000000$/,"") } : {}), status: text(record.status), hasPrices, orderCode: text(record.purchaseOrderCode, record.orderCode),
    ...(kind === "sales-order" ? { formulaAmounts: {
      subtotal: numberValue(record.subtotal, totals.subtotal, totals.netAmount),
      discountTotal: numberValue(record.discountTotal, totals.discountTotal),
      taxTotal: numberValue(record.taxTotal, record.vatTotal, totals.taxTotal, totals.vatTotal),
      grandTotal: numberValue(record.grandTotal, totals.grandTotal, record.totalAmount),
    } } : {}),
    ...(kind === "sales-order" && { fulfillmentRows: readFulfillmentRows(record.lines), reservationRows: readReservationRows(record.lines) }),
    ...(kind === "sales-order" && Array.isArray(totals.vat) ? { vatRows: readPrintVatRows(totals.vat) } : {}),
    lines: record.lines.map((value) => {
      const line = raw(value), stock = raw(line.stockItem);
      const enteredQuantity = numeric(line.enteredQuantity);
      const enteredPrice = numeric(line.enteredUnitPrice);
      const unit = text(line.unitCode, line.unit);
      const enteredUnit = text(line.enteredUnitCode);
      const useEnteredUnit = !!(enteredQuantity && enteredUnit && (request || delivery || enteredPrice));
      return {
        item: text(line.stockCode, line.itemCode, stock.code), description: text(line.stockName, line.itemName, line.description, stock.name, typeof line.orderLineNumber === "number" ? "Sipariş satırı " + line.orderLineNumber : undefined),
        quantity: useEnteredUnit ? enteredQuantity : numeric(line.quantity, line.deliveredQuantity, line.receivedQuantity, line.orderedQuantity),
        unit: useEnteredUnit ? enteredUnit : unit,
        price: line.isFreeOfCharge === true ? "Bedelsiz" : request ? numeric(line.estimatedUnitPrice) : useEnteredUnit && !delivery ? enteredPrice : numeric(line.unitPrice),
        priceUnit: request ? text(line.estimatedPriceUnitCode, useEnteredUnit ? enteredUnit : unit) : "",
        total: request || (delivery && typeof line.unitPrice !== "number" && line.isFreeOfCharge !== true) ? "" : numeric(line.lineTotal, line.grossTotal, line.totalAmount, line.total, line.netLineTotal),
        ...(kind === "sales-order" ? {
          groupAmount: [line.lineTotal, line.grossTotal].find((value): value is number => typeof value === "number" && Number.isFinite(value)),
          lineTaxAmount: numberValue(line.taxAmount, line.vatAmount),
          extra: {
          stockCode: text(line.stockCode, line.itemCode, stock.code),
          stockName: text(line.stockName, line.itemName, stock.name, line.description),
          unit: useEnteredUnit ? enteredUnit : unit,
          discountPercent: numeric(line.discountPercent), vatPercent: numeric(line.vatPercent, line.vatRate),
          discountAmount: numeric(line.discountAmount), taxAmount: numeric(line.taxAmount, line.vatAmount),
        } } : {}),
      };
    }),
    totals: request || !hasPrices ? [] : delivery ? [
      ["Fiyatlı net", numeric(record.pricedNetTotal, totals.subtotal)],
      ["KDV", numeric(record.pricedVatTotal, totals.taxTotal)],
      ["Fiyatlı toplam", numeric(record.pricedGrandTotal, totals.grandTotal)],
    ].filter((row): row is [string, string] => row[1] !== "") : [
      ["Ara toplam", numeric(record.subtotal, totals.subtotal, totals.netAmount)],
      ["İskonto", numeric(record.discountTotal, totals.discountTotal)],
      ["KDV", numeric(record.taxTotal, record.vatTotal, totals.taxTotal, totals.vatTotal)],
      ["Genel toplam", numeric(record.grandTotal, totals.grandTotal, record.totalAmount)],
    ].filter((row): row is [string, string] => row[1] !== ""),
  };
}

export function printStatus(kind: PrintKind, status: string) {
  if (["Draft", "Pending", "PendingApproval"].includes(status)) return "TASLAK • Resmî belge değildir";
  if (["Cancelled", "Canceled", "Voided", "Rejected"].includes(status)) return "İPTAL / GEÇERSİZ • Bilgi amaçlı nüsha";
  if (kind.endsWith("-invoice")) return "BİLGİ AMAÇLI NÜSHA • e-Fatura / e-Arşiv belgesi değildir";
  if (kind.endsWith("-delivery")) return "BİLGİ AMAÇLI NÜSHA • e-İrsaliye yerine geçmez";
  return "Bilgi amaçlı nüsha";
}
const escaped = (value: string) => value.replace(/[&<>"']/g, character => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[character]!);

export const salesOrderTotalFields = ["subtotal", "discountTotal", "taxTotal", "grandTotal"] as const;
export function salesOrderFieldValue(record: PrintableDocument, field: SalesOrderField, template?: PrintTemplate): string {
  if (field === "companyName") return template ? printableCompanyTitle(record, template) : record.company;
  if (field === "subtotal" || field === "discountTotal" || field === "taxTotal" || field === "grandTotal") {
    const amount = record.totals.find(([label]) => label === salesOrderFields[field])?.[1];
    return amount ? [amount, record.currency].filter(Boolean).join(" ") : "";
  }
  return ({ documentNo: record.code, documentDate: record.date, customerName: record.party,
    deliveryDate: record.due, project: record.project, currency: record.currency })[field];
}
export const canPlaceCopyNotice = (record: PrintableDocument) =>
  record.kind === "sales-order" && printStatus(record.kind, record.status) === "Bilgi amaçlı nüsha";
export function salesOrderPageFieldValue(record: PrintableDocument, field: SalesOrderPageField, template: PrintTemplate): string {
  const captionValue = printValueForCaption(field);
  if (captionValue) return salesOrderFields[captionValue];
  switch (field) {
    case "documentTitle": return template.title;
    case "copyStatus": return printStatus(record.kind, record.status);
    case "subtitle": return template.subtitle;
    case "notes": return template.showNotes ? record.notes : "";
    case "footer": return template.footer;
    case "linkedOrder": return record.orderCode;
    default: return isSalesOrderBandField(field) ? salesOrderFieldValue(record, field, template) : "";
  }
}
const designDataFieldNames: Partial<Record<SalesOrderPageField, string>> = {
  documentNo: "Belge no", documentDate: "Belge tarihi", customerName: "Müşteri adı", deliveryDate: "Teslim tarihi",
  project: "Proje", currency: "Para birimi değeri", companyName: "Firma Ünvanı", subtotal: "Ara toplam tutarı",
  discountTotal: "İskonto tutarı", taxTotal: "KDV tutarı", grandTotal: "Genel toplam tutarı",
  notes: "Belge açıklaması", linkedOrder: "Bağlı sipariş",
};
export const printBindingPlaceholder = (label: string) => "[" + label + "]";
export function salesOrderDesignFieldText(field: SalesOrderPageField, value: string): string {
  const name = designDataFieldNames[field];
  return name ? printBindingPlaceholder(name) : value;
}
export function salesOrderLineValue(row: Line, id: SalesOrderColumn): string {
  if (isExtraSalesOrderColumn(id)) {
    const value = row.extra?.[id] ?? "";
    return value && (id === "discountPercent" || id === "vatPercent") ? "%" + value : value;
  }
  if (id === "item") return [row.item, row.description].filter(Boolean).join(" · ");
  if (id === "quantity") return [row.quantity, row.unit].filter(Boolean).join(" ");
  return row[id];
}
export const SALES_ORDER_COMPANY_TITLE_MAX = 200;
export function validSalesOrderCompanyTitle(value: unknown): string | null {
  if (typeof value !== "string" || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)) return null;
  const title = value.trim();
  return title.length > 0 && title.length <= SALES_ORDER_COMPANY_TITLE_MAX ? title : null;
}

export function printableCompanyTitle(record: PrintableDocument, template: PrintTemplate) {
  const design = record.kind === "sales-order" && isSalesOrderDesign(template.salesOrderDesign) ? template.salesOrderDesign : null;
  const custom = design ? validSalesOrderCompanyTitle(design.companyTitle) : null;
  return custom ?? record.company;
}

const freeRowsPrintCss = ".nx-free-rows{table-layout:fixed;border-collapse:separate;border-spacing:0}.nx-free-rows .nx-free-row-slot{padding:0;border:0;vertical-align:top}.nx-free-rows tr,.nx-free-row-band{break-inside:avoid;page-break-inside:avoid}.nx-free-row-band{position:relative;overflow:hidden}.nx-free-row-field{position:absolute;display:flex;flex-direction:column;overflow:hidden;min-width:0;line-height:1.2;white-space:normal;overflow-wrap:anywhere}.nx-free-row-field>span{display:block;min-height:0;overflow:hidden;text-overflow:ellipsis}.nx-free-rows thead tr{break-after:avoid}.nx-free-rows thead .nx-free-row-field{font-weight:700}";

function renderFreeRows(record: PrintableDocument, rows: PrintRowsLayout, pageEditor: boolean, priced: boolean, amount: boolean, inspectRows: boolean, grouping?: PrintGroupField, groupSummary?: PrintSummary, groupFooterHidden = false, editorGrouping?: PrintGroupField, innerGrouping?: PrintGroupField, editorInnerGrouping?: PrintGroupField): string {
  if (!rows.freeBand) return "";
  rows = preserveCustomizedFreeRowHeaders(rows);
  const band = rows.freeBand!;
  const esc = escaped;
  const columns = Object.entries(band.fields).flatMap(([key, field]) => {
    const id = key as FreeRowFieldId;
    return field && (id !== "price" || priced) && (id !== "total" || amount) ? [{ id, field }] : [];
  }).sort((a, b) => a.field.x - b.field.x || a.field.y - b.field.y || a.id.localeCompare(b.id));
  if (!columns.length && !pageEditor) return "";
  const dataFieldName = (id: FreeRowFieldId) => id === "description" ? "Açıklama" : salesOrderColumns[rows.cells?.[id]?.source ?? id];
  const fieldLabel = (id: FreeRowFieldId) => id === "description" ? "Açıklama" : rows.headers?.[id]?.caption || salesOrderColumns[id];
  const fieldValue = (id: FreeRowFieldId, line: Line) => {
    if (id === "description") return line.description;
    const style = rows.cells?.[id];
    const key = style?.source ?? id;
    let value = key === "item" ? line.item : salesOrderLineValue(line, key);
    if (style?.format === "number" && (key === "discountPercent" || key === "vatPercent")) value = value.replace(/^%/, "");
    if (style?.format === "currency" && record.currency && value && value !== "Bedelsiz" && ["price", "total", "discountAmount", "taxAmount"].includes(key))
      value += " " + record.currency;
    return value;
  };
  // Apply band strokes once, rather than inheriting them into every positioned field.
  const typography = (s: RowStyle | undefined): RowStyle => ({
    font: s?.font, fontPt: s?.fontPt, color: s?.color, align: s?.align, vertical: s?.vertical, wrap: s?.wrap,
  });
  const fieldStyle = ({ id, field }: typeof columns[number], header: boolean): RowStyle => ({
    ...typography(header ? rows.header : rows.body),
    ...(id !== "description" ? (header ? rows.headers?.[id] : rows.cells?.[id]) : undefined),
    ...(header ? band.headerFields?.[id]?.style : field.style),
  });
  const stroke = (style: RowStyle) => [style.borderPt ?? 1, style.borderStyle ?? "solid", (style.borderColor ?? "#0a192f").toLowerCase()].join(":");
  const renderField = (col: typeof columns[number], line: Line | undefined, header: boolean, mark: boolean) => {
    const { id, field } = col;
    let style = fieldStyle(col, header);
    if (!header && style.edges?.some(edge => edge === "top" || edge === "left")) {
      // Suppress the second copy only for equal strokes along the exact same edge.
      const edges = style.edges.filter(edge => {
        if (edge !== "top" && edge !== "left") return true;
        return !columns.some(neighbor => {
          const other = neighbor.field;
          const match = edge === "top"
            ? other.y + other.height === field.y && other.x === field.x && other.width === field.width
            : other.x + other.width === field.x && other.y === field.y && other.height === field.height;
          if (!match) return false;
          const otherStyle = fieldStyle(neighbor, false);
          return otherStyle.edges?.includes(edge === "top" ? "bottom" : "right") && stroke(otherStyle) === stroke(style);
        });
      });
      style = { ...style, edges };
    }
    const numeric = id !== "description" && !["item", "stockCode", "stockName", "unit"].includes(id);
    const vertical = style.vertical === "middle" ? "center" : style.vertical === "bottom" ? "flex-end" : "flex-start";
    const rect = header ? freeRowHeaderField(band, id, rows.headerMm) ?? field : field;
    const geometry = `left:${rect.x}%;top:${rect.y}mm;width:${rect.width}%;height:${rect.height}mm;justify-content:${vertical}`;
    return `<div class="nx-free-row-field${numeric ? " num" : ""}"${mark ? ' data-editor-row-field="' + id + '"' : pageEditor && header ? ' data-editor-row-header-field="' + id + '"' : ""}${inspectRows && line ? ' data-preflight-row-field="' + id + '"' : ""} style="${geometry};${esc(printTableStyle(style))}"><span>${esc((pageEditor && !header ? printBindingPlaceholder(dataFieldName(id)) : line ? fieldValue(id, line) : fieldLabel(id)) || "—")}</span></div>`;
  };
  const headings = columns.filter(({ id }) => !!freeRowHeaderField(band, id));
  const rowSlot = (line?: Line, index = -1) => {
    const header = index < 0;
    const mark = pageEditor && index === 0;
    const style = printTableStyle(header ? rows.header ?? {} : rows.body ?? {});
    // Pagination is owned by real table rows. The positioned values never affect band height.
    return `<tr><td class="nx-free-row-slot"><div class="nx-free-row-band"${mark ? " data-editor-row-band" : pageEditor && header ? " data-editor-row-header-band" : ""} style="height:${header ? rows.headerMm : band.heightMm}mm;${esc(style)}">${(header ? headings : columns).map(column => renderField(column, line, header, mark)).join("")}</div></td></tr>`;
  };
  const editorHeader = editorGrouping ? `<tr data-print-group-row="head" data-editor-group-header><th scope="row">Grup Başlığı</th></tr>` : "";
  const editorFooter = editorGrouping && !groupFooterHidden ? `<tr data-print-group-row="foot" data-editor-group-footer><td>Grup toplamı (KDV dahil)</td></tr>` : "";
  const innerHeader = editorInnerGrouping ? `<tr data-print-group-row="head" data-print-inner-group="head"><th scope="row">Alt Grup Başlığı · ${printGroupFields[editorInnerGrouping]}</th></tr>` : "";
  const innerFooter = editorInnerGrouping && !groupFooterHidden ? `<tr data-print-group-row="foot" data-print-inner-group="foot"><td>Alt grup toplamı (KDV dahil)</td></tr>` : "";
  return `<table class="nx-free-rows"${pageEditor ? " data-editor-table" : ""} style="width:${rows.width}%;margin-left:${rows.x}%;margin-top:0;${esc(printTableStyle(rows.table ?? {}))}">
    ${headings.length ? `<thead${pageEditor ? " data-editor-columns" : ""}${rows.repeatHeader ? "" : ' style="display:table-row-group"'}>${rowSlot()}</thead>` : ""}
    <tbody>${pageEditor ? editorHeader + innerHeader + rowSlot(record.lines[0], 0) + innerFooter + editorFooter : groupedPrintRows(record.lines, grouping, 1, record.currency, esc, rowSlot, inspectRows, groupSummary, groupFooterHidden, innerGrouping)}</tbody></table>`;
}

export function buildCommercePrintHtml(record: PrintableDocument, template: PrintTemplate, designPreview = false, pageEditor = false, inspectRows = false,
  appendixSources: readonly TemplateAppendixSource[] = noTemplateAppendixSources) {
  const esc = escaped;
  const accent = /^#[\dA-Fa-f]{6}$/.test(template.accentColor) ? template.accentColor : "#0A192F";
  const showNames = pageEditor && record.kind === "sales-order";
  const shown = (field: SalesOrderPageField, value: string) => showNames ? salesOrderDesignFieldText(field, value) : value;
  const compact = template.layout === "compact";
  const previewCss = designPreview && record.kind === "sales-order"
    ? "@media screen and (max-width:400px){th,td{padding-inline:4px}thead th:last-child{white-space:nowrap}}"
    : "";
  const modern = template.layout === "modern";
  const priced = record.hasPrices;
  const amount = !record.kind.endsWith("-request") && priced;
  const customOrder = record.kind === "sales-order" && validPrintOrder(template.blockOrder) ? template.blockOrder : null;
  const salesOrderDesign = record.kind === "sales-order" && isSalesOrderDesign(template.salesOrderDesign) ? template.salesOrderDesign : null;
  const reorderedColumns = salesOrderDesign?.lineColumns.some((column, index) => column !== salesOrderColumnIds[index])
    ? salesOrderDesign.lineColumns.filter(column => column !== "price" || priced).filter(column => column !== "total" || amount) : null;
  const boundFields = [...(salesOrderDesign?.headerFields ?? []), ...(salesOrderDesign?.footerFields ?? []), ...Object.keys(salesOrderDesign?.pagePositions ?? {}) as SalesOrderField[]];
  const fieldBand = (fields: readonly SalesOrderField[] | undefined) => {
    const items = fields?.filter(field => field !== "companyName" || template.showLogo || pageEditor)
      .map(field => ({ field, value: salesOrderFieldValue(record, field, template), rect: salesOrderDesign?.positions?.[field] })) ?? [];
    const labelPart = (field: SalesOrderField) => printCaptionFor(field) ? printCaption(field as PairedPrintValue) : '<small>' + esc(salesOrderFields[field]) + '</small>';
    const valuePart = (field: SalesOrderField, value: string) => '<p' + (printCaptionFor(field) ? mark(field) : "") + '>' + esc(shown(field, value)) + '</p>';
    const fieldMark = (field: SalesOrderField) => printCaptionFor(field) ? "" : mark(field);
    const flowing = items.filter(({ value, rect }) => value && !rect);
    const pinned = items.filter(({ rect }) => rect);
    const placement = pinned.length ? `<section class="free-print-plane" aria-label="Serbest alanlar">${pinned.map(({ field, value, rect }) => {
      const { left, top, width, height } = printRectangleStyle(rect!);
      return `<div class="free-print-field" data-field="${esc(field)}"${fieldMark(field)} style="left:${left};top:${top};width:${width};height:${height}">${labelPart(field)}${valuePart(field, value || "-")}</div>`;
    }).join("")}</section>` : "";
    return (flowing.length ? `<section class="identity">${flowing.map(({ field, value }) => `<div${fieldMark(field)}>${labelPart(field)}${valuePart(field, value)}</div>`).join("")}</section>` : "") + placement;
  };
  const pagePositions = { ...salesOrderDesign?.pagePositions };
  if (!canPlaceCopyNotice(record)) delete pagePositions.copyStatus;
  const movedField = (id: SalesOrderField) => Boolean(salesOrderDesign?.positions?.[id] || pagePositions?.[id]);
  const hidden = new Set<SalesOrderPageField>(salesOrderDesign?.hiddenFields);
  const hideOrdinaryOrderNotice = canPlaceCopyNotice(record) && hidden.has("copyStatus");
  const shifted = (field: SalesOrderPageField) => Boolean(pagePositions?.[field]);
  const fieldStyles = resolvedPrintFieldStyles(salesOrderDesign ?? undefined);
  const invisible = new Set(!pageEditor ? salesOrderDesign?.invisibleComponents : undefined);
  const styleMark = (id: string) => (fieldStyles && Object.hasOwn(fieldStyles, id) ? ' data-print-field-style="' + id + '"' : "")
    + (invisible.has(id) ? ' data-print-invisible aria-hidden="true"' : "");
  const mark = (field: SalesOrderPageField, applyStyle = true) =>
    (pageEditor && (field !== "copyStatus" || canPlaceCopyNotice(record)) ? ' data-editor-field="' + field + '"' : "")
    + (applyStyle ? styleMark(field) : "");
  const valueOnly = new Set(salesOrderDesign?.valueOnlyFields);
  const flowSlot = (tag: "small" | "span" | "p" | "strong" | "footer", value: string, id: SalesOrderPageField) =>
    '<' + tag + ' data-print-flow-slot aria-hidden="true"' + styleMark(id) + '>' + esc(value || " ") + '</' + tag + '>';
  const printCaption = (field: PairedPrintValue, tag: "small" | "span" = "small", label: string = salesOrderFields[field], preserveSlot = false) => {
    const id = printCaptionFor(field)!;
    if (hidden.has(id)) return "";
    if (shifted(id)) return preserveSlot ? flowSlot(tag, label, id) : "";
    return '<' + tag + mark(id) + '>' + esc(label) + '</' + tag + '>';
  };
  const shapes = salesOrderDesign?.shapes?.filter(shape => !invisible.has(shape.id)) ?? [];
  const freeShapes = shapes.filter(shape => !shape.totalAnchor);
  const totalSlot = (value: string, id: SalesOrderPageField) =>
    '<span data-print-flow-slot aria-hidden="true" data-print-total-text="' + esc(value || " ") + '"' + styleMark(id) + '></span>';
  const hasFlowTotals = record.totals.some(([label]) => {
    const field = salesOrderTotalFields.find(id => salesOrderFields[id] === label);
    return !field || !boundFields.includes(field);
  });
  const printedTotals = record.totals.flatMap(([label, value]) => {
    const field = salesOrderTotalFields.find(id => salesOrderFields[id] === label);
    const amount = field && showNames ? shown(field, value) : value + " " + record.currency;
    const anchor = field && salesOrderDesign?.hideDefaultTotalRules && shapes.find(shape => shape.totalAnchor === field);
    const row = (contents: string) => (anchor ? '<div class="nx-anchored-rule-row">' : '<div>') +
      contents + (anchor ? printShapeMarkup(anchor) : "") + '</div>';
    if (field && boundFields.includes(field) && salesOrderFieldValue(record, field, template)) {
      if (!shifted(field) || !hasFlowTotals) return [];
      // Keep the original invisible flow boxes, including styling and size,
      // so resizing one total cannot move the caption or the neighboring totals.
      const caption = printCaptionFor(field)!;
      const heading = hidden.has(caption) ? "" : totalSlot(label, caption);
      return [row(heading + totalSlot(amount, field))];
    }
    const caption = field && printCaptionFor(field);
    const heading = caption && shifted(caption) && !hidden.has(caption) ? totalSlot(label, caption)
      : field ? printCaption(field, "span", label) : '<span>' + esc(label) + '</span>';
    return [row(heading + '<span' + (!heading ? ' style="margin-left:auto"' : "") + (field ? mark(field) : "")
      + '>' + esc(amount) + '</span>')];
  });
  const customerInLegacyBand = boundFields.includes("customerName");
  const customerCaptionEdited = hidden.has("customerLabel") || shifted("customerLabel");
  const customerIdentity = shifted("customerName") ? `<div>${hidden.has("customerLabel") ? "" : flowSlot("small", salesOrderFields.customerName, "customerLabel")}${flowSlot("p", record.party || "-", "customerName")}</div>`
    : movedField("customerName") || (customerInLegacyBand && customerCaptionEdited) ? "" : record.kind === "sales-order"
    // Keep the old unpositioned band copy until edited, but select the canonical band elements.
    ? customerInLegacyBand
      ? `<div><small>Müşteri</small><p>${esc(shown("customerName", record.party || "—"))}</p></div>`
      : `<div>${printCaption("customerName", "small", undefined, true)}<p${mark("customerName")}>${esc(shown("customerName", record.party || "—"))}</p></div>`
    : `<div${mark("customerName")}><small>${record.kind.startsWith("sales-") ? "Müşteri" : "Tedarikçi"}</small><p>${esc(shown("customerName", record.party || "—"))}</p></div>`;
  const visible = (id: string) => pageEditor || (
    (id !== "companyName" || template.showLogo)
    && (id !== "notes" || template.showNotes)
    && (id !== "subtitle" || !salesOrderDesign?.allowSubtitleParameter || !!template.subtitle)
    && printComponentVisible(record, salesOrderDesign?.visibilityRules?.[id], salesOrderDesign?.sharedFormulas)
  );
  const textBoxes = salesOrderDesign?.textBoxes?.filter(box => visible(box.id) && (box.binding || box.calculation || box.formula || box.formulaId || box.text.trim() || hasVisiblePrintBox(fieldStyles?.[box.id]))) ?? [];
  const toolbox = salesOrderDesign?.toolbox?.filter(item => !invisible.has(item.id)) ?? [];
  const fullPage = Object.keys(pagePositions).length > 0 || textBoxes.length > 0 || freeShapes.length > 0 || toolbox.length > 0;
  const pageFields = fullPage ? '<section class="free-print-page" aria-label="Tam sayfa serbest alanlar">' +
    freeShapes.map(printShapeMarkup).join("") + Object.entries(pagePositions).filter(([key]) => visible(key)).map(([key, rect]) => {
      const field = key as SalesOrderPageField;
      const { left, top, width, height } = printRectangleStyle(rect);
      const pair = printCaptionFor(field);
      const caption = field === "documentTitle" || field === "copyStatus" || printValueForCaption(field) || valueOnly.has(field) ? ""
        : pair ? printCaption(field as PairedPrintValue) : "<small>" + esc(salesOrderPageFields[field]) + "</small>";
      // Legacy combined boxes render their caption and value separately. Styling the value must not paint its caption.
      const styleCombinedValue = !!(pair && caption);
      const compactLabel = field !== "copyStatus" && (rect.width < 6 || rect.height < 3);
      return '<div class="free-print-field" data-field="' + esc(field) + '"' + (compactLabel ? ' data-compact-label' : "")
        + (styleCombinedValue ? (fieldStyles?.[field]?.vertical ? ' data-print-legacy-value' : "") : styleMark(field))
        + ' style="left:' + left + ';top:' + top + ';width:' + width + ';height:' + height + '">' + caption +
        '<p' + (pair ? mark(field, styleCombinedValue) : "") + '>' + esc(shown(field, salesOrderPageFieldValue(record, field, template)) || "—") + '</p></div>';
    }).join("") + textBoxes.map(box => {
      const { left, top, width, height } = printRectangleStyle(box.position);
      const shared = box.formulaId ? salesOrderDesign?.sharedFormulas?.find(field => field.id === box.formulaId) : undefined;
      const value = box.binding ? (pageEditor ? printBindingPlaceholder(salesOrderPageFields[box.binding]) : salesOrderPageFieldValue(record, box.binding, template))
        : box.calculation ? (pageEditor ? printBindingPlaceholder(printCalculations[box.calculation]) : printCalculatedValue(record, box.calculation))
        : box.formulaId ? (shared ? pageEditor ? printBindingPlaceholder(shared.name) : printFormulaValue(record, shared.formula) : "—")
        : box.formula ? (pageEditor ? printBindingPlaceholder(printFormulaCaption(box.text)) : printFormulaValue(record, box.formula)) : box.text;
      return '<div class="free-print-field" data-text-box="' + esc(box.id) + '"' + (!pageEditor && box.fitText ? ' data-print-fit-text' : "") + (!pageEditor && box.autoHeight ? ' data-print-label-height="' + box.autoHeight + '"' : "") + (box.position.width < 6 || box.position.height < 3 ? ' data-compact-label' : "") + styleMark(box.id) + ' style="left:' + left + ';top:' + top
        + ';width:' + width + ';height:' + height + '"><p>' + esc(value) + '</p></div>';
    }).join("") + toolbox.map(item => renderPrintToolboxItem(item, record, pageEditor, printAreaMm(salesOrderDesign?.paper).widthMm, printAreaMm(salesOrderDesign?.paper).heightMm,
      field => pageEditor ? printBindingPlaceholder(salesOrderPageFields[field]) : salesOrderPageFieldValue(record, field, template))).join("") + "</section>" : "";
  const company = printableCompanyTitle(record, template);
  const companyBlock = template.showLogo && company && !hidden.has("companyName") ? shifted("companyName")
    ? flowSlot("small", shown("companyName", company), "companyName")
    : !boundFields.includes("companyName") ? `<small${mark("companyName")}>${esc(shown("companyName", company))}</small>` : "" : "";
  const subtitleBlock = template.subtitle && !hidden.has("subtitle") ? shifted("subtitle")
    ? flowSlot("p", template.subtitle, "subtitle") : `<p${mark("subtitle")}>${esc(template.subtitle)}</p>` : "";
  const notesBlock = template.showNotes && record.notes && !hidden.has("notes")
    ? '<section' + (shifted("notes") ? ' data-print-flow-slot aria-hidden="true"' + styleMark("notes") : mark("notes")) +
      '><b>Açıklama</b><p>' + esc(shown("notes", record.notes)) + '</p></section>' : "";
  const footerBlock = template.footer && !hidden.has("footer") ? shifted("footer")
    ? flowSlot("footer", template.footer, "footer") : `<footer${mark("footer")}>${esc(template.footer)}</footer>` : "";
  const identityField = (id: "deliveryDate" | "project" | "linkedOrder", label: string, value: string) =>
    !value || hidden.has(id) ? "" : shifted(id)
      ? '<div data-print-flow-slot aria-hidden="true"' + styleMark(id) + '><small>' + esc(label) + '</small><p>' + esc(shown(id, value)) + '</p></div>'
      : id !== "linkedOrder" && movedField(id) ? "" : '<div' + mark(id) + '><small>' + esc(label) + '</small><p>' + esc(shown(id, value)) + '</p></div>';
  const currencyIdentity = !record.currency || !priced ? "" : shifted("currency")
    ? '<div>' + (hidden.has("currencyLabel") ? "" : flowSlot("small", salesOrderFields.currency, "currencyLabel")) + flowSlot("p", shown("currency", record.currency), "currency") + '</div>'
    : movedField("currency") ? "" : '<div>' + printCaption("currency", "small", undefined, true) +
      '<p' + mark("currency") + '>' + esc(shown("currency", record.currency)) + '</p></div>';
  const footerFields = fieldBand(salesOrderDesign?.footerFields);
  const footerPageRequested = !!salesOrderDesign?.pageBreaks?.includes("footer");
  const breakFooterFields = footerPageRequested && !!footerFields;
  const breakFooterBlock = footerPageRequested && !footerFields && !shifted("footer") && !!footerBlock && !!template.footer.trim()
    && (!customOrder || customOrder.indexOf("footer") > customOrder.indexOf(printBlockBoundary));
  const breakFooter = breakFooterFields || breakFooterBlock;
  const breakBefore = " " + pageBreakAttribute;
  const footerPageBand = (html: string) => '<section' + breakBefore + ' class="nx-print-footer-page">' + html + '</section>';
  const blockHtml: Record<PrintBlock, string> = { company: companyBlock, subtitle: subtitleBlock, notes: notesBlock, footer: footerBlock };
  const orderedBlocks = (beforeLines: boolean) => {
    if (!customOrder) return "";
    const boundary = customOrder.indexOf(printBlockBoundary);
    return (beforeLines ? customOrder.slice(0, boundary) : customOrder.slice(boundary + 1))
      .map((key) => key === printBlockBoundary || !blockHtml[key] ? ""
        : !beforeLines && key === "footer" && breakFooterBlock ? footerPageBand(blockHtml[key]) : `<div>${blockHtml[key]}</div>`).join("");
  };
  const cells = (line: Line, index: number) => `<tr><td>${index + 1}</td><td><b>${esc(line.item)}</b>${line.item && line.description ? "<br>" : ""}${esc(line.description)}</td><td class="num">${esc(line.quantity || "—")} ${esc(line.unit)}</td>${priced ? `<td class="num">${esc(line.price || "—")}${line.price && line.priceUnit ? ` <small>/ ${esc(line.priceUnit)}</small>` : ""}</td>` : ""}${amount ? `<td class="num">${esc(line.total || "—")}</td>` : ""}</tr>`;
  const orderedCells = (line: Line, index: number) => {
    const columns = {
      item: `<td><b>${esc(line.item)}</b>${line.item && line.description ? "<br>" : ""}${esc(line.description)}</td>`,
      quantity: `<td class="num">${esc(line.quantity || "-")} ${esc(line.unit)}</td>`,
      price: `<td class="num">${esc(line.price || "-")}${line.price && line.priceUnit ? ` <small>/ ${esc(line.priceUnit)}</small>` : ""}</td>`,
      total: `<td class="num">${esc(line.total || "-")}</td>`,
    };
    return `<tr><td>${index + 1}</td>${reorderedColumns!.map(column => isExtraSalesOrderColumn(column)
      ? `<td${(["stockCode", "stockName", "unit"].includes(column) ? "" : ' class="num"')}>${esc(salesOrderLineValue(line, column) || "-")}</td>` : columns[column]).join("")}</tr>`;
  };
  const columnHeaders = reorderedColumns
    ? reorderedColumns.map(column => `<th${["item", "stockCode", "stockName", "unit"].includes(column) ? "" : ' class="num"'}>${salesOrderColumns[column]}</th>`).join("")
    : `<th>Stok / Hizmet</th><th class="num">Miktar / Birim</th>${priced ? `<th class="num">${record.kind.endsWith("-request") ? "Tahmini birim fiyat" : "Birim fiyat"}</th>` : ""}${amount ? '<th class="num">Tutar</th>' : ""}`;
  const rows = salesOrderDesign?.rowsLayout;
  const tableColumns = salesOrderDesign?.lineColumns.filter(column => (column !== "price" || priced) && (column !== "total" || amount)) ?? [];
  const textCell = (line: Line, column: SalesOrderColumn) => {
    const style = rows?.cells?.[column];
    const key = style?.source ?? column;
    if (showNames) return esc(printBindingPlaceholder(salesOrderColumns[key]));
    if (key === "item") return `<b>${esc(line.item)}</b>${line.item && line.description ? "<br>" : ""}${esc(line.description)}`;
    let value = salesOrderLineValue(line, key);
    if (style?.format === "number" && (key === "discountPercent" || key === "vatPercent")) value = value.replace(/^%/, "");
    if (style?.format === "currency" && record.currency && value && value !== "Bedelsiz" && ["price", "total", "discountAmount", "taxAmount"].includes(key))
      value += " " + record.currency;
    return esc(value || "—");
  };
  const htmlCell = (column: SalesOrderColumn, line?: Line) => {
    const part = line ? "body" : "header", tag = line ? "td" : "th";
    const number = !["item", "stockCode", "stockName", "unit"].includes(column);
    const style = { ...rows?.[part], ...(line ? rows?.cells?.[column] : rows?.headers?.[column]) };
    const data = (pageEditor ? ' data-print-cell="' + column + '" data-print-part="' + part + '"' : "")
      + (inspectRows ? ' data-preflight-table-column="' + column + '"' : "");
    return `<${tag}${data}${number ? ' class="num"' : ""} style="${esc(printTableStyle(style))}">${line ? textCell(line, column) : esc(rows?.headers?.[column]?.caption || salesOrderColumns[column])}</${tag}>`;
  };
  const grouping = !pageEditor && record.lines.length ? salesOrderDesign?.rowGrouping : undefined;
  const innerGrouping = grouping ? salesOrderDesign?.innerRowGrouping : undefined;
  const groupSummary = grouping ? salesOrderDesign?.groupSummary : undefined;
  const groupFooterHidden = salesOrderDesign?.groupFooterHidden === true;
  const tableHtml = rows?.freeBand ? renderFreeRows(record, rows, pageEditor, priced, amount, inspectRows, grouping, groupSummary, groupFooterHidden, salesOrderDesign?.rowGrouping, innerGrouping, salesOrderDesign?.innerRowGrouping) : rows ? `<table class="nx-designed-rows"${pageEditor ? ' data-editor-table' : ""} style="width:${rows.width}%;margin-left:${rows.x}%;margin-top:0;${esc(printTableStyle(rows.table ?? {}))}">
    <colgroup><col style="width:7%"/>${tableColumns.map(column => {
      const weight = (key: SalesOrderColumn) => rows.weights?.[key] ?? (key === "item" ? 40 : 15);
      return `<col style="width:${93 * weight(column) / tableColumns.reduce((total, key) => total + weight(key), 0)}%"/>`;
    }).join("")}</colgroup>
    <thead${pageEditor ? ' data-editor-columns' : ''}${rows.repeatHeader ? '' : ' style="display:table-row-group"'}><tr style="height:${rows.headerMm}mm"><th style="${esc(printTableStyle(rows.header ?? {}))}">#</th>${tableColumns.map(column => htmlCell(column)).join("")}</tr></thead>
    <tbody>${groupedPrintRows(record.lines, grouping, tableColumns.length + 1, record.currency, esc, (line, index) => `<tr style="height:${rows.bodyMm}mm"><td style="${esc(printTableStyle(rows.body ?? {}))}">${index + 1}</td>${tableColumns.map(column => htmlCell(column, line)).join("")}</tr>`, inspectRows, groupSummary, innerGrouping ? groupFooterHidden : false, innerGrouping)}</tbody></table>`
    : `<table${record.kind === "sales-order" ? ' class="nx-standard-order-rows"' : ""}><thead${pageEditor ? " data-editor-columns" : ""}><tr><th>#</th>${columnHeaders}</tr></thead><tbody>${(showNames ? record.lines.map((_, i) => '<tr><td>' + (i + 1) + '</td>' +
      (reorderedColumns ?? salesOrderColumnIds.filter(id => (id !== "price" || priced) && (id !== "total" || amount)))
        .map(id => '<td' + (["item", "stockCode", "stockName", "unit"].includes(id) ? '' : ' class="num"') + '>' + esc(printBindingPlaceholder(salesOrderColumns[id])) + '</td>').join("") + '</tr>').join("")
      : groupedPrintRows(record.lines, grouping, (reorderedColumns?.length ?? 2 + Number(priced) + Number(amount)) + 1, record.currency, esc, reorderedColumns ? orderedCells : cells, inspectRows, groupSummary, groupFooterHidden, innerGrouping))}</tbody></table>`;
  const vatDetail = renderVatPrintDetail(salesOrderDesign?.vatDetail, record.vatRows, record.currency);
  const fulfillmentDetail = renderFulfillmentDetail(salesOrderDesign?.fulfillmentDetail, record.fulfillmentRows, pageEditor);
  const reservationDetail = renderReservationDetail(salesOrderDesign?.reservationDetail, record.reservationRows, pageEditor);
  const approvedSourceTables = renderApprovedSources(record.code, salesOrderDesign?.approvedSources, record.approvedSourceData, pageEditor, salesOrderDesign?.approvedSourceRules);
  const breakRows = !!record.lines.length && !!salesOrderDesign?.pageBreaks?.includes("rows");
  const breakTotals = !!printedTotals.length && !!salesOrderDesign?.pageBreaks?.includes("totals");
  let measuredTable = tableHtml;
  if (inspectRows && !rows) {
    const columns = reorderedColumns ?? salesOrderColumnIds.filter(id => (id !== "price" || priced) && (id !== "total" || amount));
    let index = 0;
    // Only produced table tags are matched; record values are HTML-escaped.
    measuredTable = tableHtml.replace(/<(tr|th|td)(?=[\s>])/g, (tag, element) => {
      if (element === "tr") { index = 0; return tag; }
      const id = columns[index++ - 1]; // The first cell is the row number.
      return id ? tag + ' data-preflight-table-column="' + id + '"' : tag;
    });
  }
  const keepGroups = !!grouping && !!salesOrderDesign?.keepGroupsTogether && !salesOrderDesign.verticalRows?.enabled;
  const repeatGroupFooter = !!grouping && !!salesOrderDesign?.repeatGroupFooter && !groupFooterHidden && !salesOrderDesign.verticalRows?.enabled;
  const groupedTable = grouping && (salesOrderDesign?.repeatGroupHeader || salesOrderDesign?.startGroupsOnNewPage || keepGroups || repeatGroupFooter)
    ? splitPrintGroupTables(measuredTable, !!salesOrderDesign?.repeatGroupHeader, !!salesOrderDesign?.startGroupsOnNewPage, keepGroups, repeatGroupFooter)
    : measuredTable;
  const vertical = renderVerticalPrint({ config: salesOrderDesign?.verticalRows, paper: salesOrderDesign?.paper,
    lines: record.lines, currency: record.currency, label: id => salesOrderColumns[id],
    value: (line, id) => salesOrderLineValue(line, id), design: pageEditor, firstBreak: breakRows,
    amounts: record.formulaAmounts, grouping: pageEditor ? salesOrderDesign?.rowGrouping : grouping, innerGrouping: pageEditor ? salesOrderDesign?.innerRowGrouping : innerGrouping,
    groupFooterHidden, summary: groupSummary, repeatGroupHeader: salesOrderDesign?.repeatGroupHeader,
    startGroupsOnNewPage: salesOrderDesign?.startGroupsOnNewPage });
  const printedTable = salesOrderDesign?.verticalRows?.enabled ? vertical : (breakRows || grouping
    ? groupedTable.replace(/^<table\b/, "<table" + (breakRows ? breakBefore : "") + (grouping && groupedTable === measuredTable ? " data-print-grouped" : ""))
    : groupedTable);
  const designedRowsCss = rows?.freeBand ? freeRowsPrintCss + (pageEditor
    ? ".nx-free-rows .nx-free-row-field{outline:1px solid #0a192f45;outline-offset:-1px}"
    : "") : rows ? ".nx-designed-rows{table-layout:fixed;border-collapse:separate;border-spacing:0}.nx-designed-rows th,.nx-designed-rows td{border:0}.nx-designed-rows tr{break-inside:avoid}.nx-designed-rows thead th{border-bottom:1px solid var(--accent)}" : "";
  const paper = salesOrderDesign?.paper ?? (fullPage || pageEditor || rows || salesOrderDesign?.pageBands || salesOrderDesign?.reportBands || salesOrderDesign?.templateAppendix || vatDetail || fulfillmentDetail || reservationDetail || vertical || keepGroups || repeatGroupFooter ? defaultPrintPaper : undefined);
  const area = printAreaMm(paper);
  const margins = printPaperMargins(paper);
  const padding = printMarginKeys.every(key => margins[key] === margins.topMm)
    ? margins.topMm + "mm" : printMarginKeys.map(key => margins[key] + "mm").join(" ");
  const printPositionEnabled = Object.keys(salesOrderDesign?.positions ?? {}).length > 0;
  const upperBandHtml = fieldBand(salesOrderDesign?.headerFields);
  const paperWidth = paper ? paper.widthMm + "mm" : "210mm";
  const paperMinHeight = paper ? (paper.heightMm - 12) + "mm" : "285mm";
  const pageSize = paper ? paper.widthMm + "mm " + paper.heightMm + "mm" : "A4";
  const runningHeader = continuationHeaderLabel(salesOrderDesign?.continuationHeader, salesOrderDesign?.repeatDocumentNumber ? record.code : "", paper);
  const runningFooter = runningFooterLayout(salesOrderDesign?.runningFooter, paper, salesOrderDesign?.pageNumbering);
  const geometryCss = paper ? `@media screen{main{width:${paperWidth};max-width:none;min-height:${paper.heightMm}mm;padding:${padding}}.identity{gap:8px}h1{font-size:24px}}@media print{main{width:auto;padding:0;min-height:0;max-width:none}.identity{gap:8px}h1{font-size:24px}}` : "";
  const extraCss = Object.keys(salesOrderDesign?.positions ?? {}).length
    ? `.free-print-plane{position:relative;height:${canvasHeightMm}mm;margin-block:4px;break-inside:avoid}.free-print-field{position:absolute;overflow:visible;padding-inline:2px;overflow-wrap:anywhere}.free-print-field small,.free-print-field p{display:block;margin:0}.free-print-field p{font-weight:600}` : "";
  const pageCss = (fullPage || pageEditor) && paper ? `main{position:relative}.free-print-page{position:absolute;z-index:1;top:${area.topMm}mm;left:${area.leftMm}mm;width:${area.widthMm}mm;height:${area.heightMm}mm;pointer-events:none}.free-print-page .free-print-field{position:absolute;overflow-wrap:anywhere;padding-inline:2px;line-height:1.08}.free-print-page [data-compact-label]{overflow:hidden}.free-print-page [data-print-legacy-value]{display:flex;flex-direction:column}.free-print-page [data-print-legacy-value]>small{flex:none}.free-print-page [data-print-legacy-value]>p{flex:1 1 auto;min-height:0}.free-print-page small,.free-print-page p{display:block;margin:0}.free-print-page p{font-weight:600}.free-print-page [data-field="documentTitle"] p{font-size:24px;color:var(--accent);font-weight:700}.free-print-page [data-field="copyStatus"] p{font-weight:700}.free-print-page [data-field] p{line-height:1.42}.free-print-page [data-field]:not([data-field="documentTitle"],[data-field="documentNo"],[data-field="copyStatus"],[data-field="grandTotal"],[data-field="grandTotalLabel"]) p{font-weight:400}.free-print-page :is([data-field="documentNo"],[data-field="grandTotal"],[data-field="grandTotalLabel"]) p{font-weight:700}.free-print-page :is([data-field="companyName"],[data-field="currencyLabel"],[data-field="customerLabel"]) p{font-size:.88em}[data-print-flow-slot]{visibility:hidden!important}@media print{.free-print-page{top:0;left:0}}` : "";
  // Sales Order bands meet at their edges; paper margins remain independent.
  const flushBandCss = record.kind === "sales-order"
    ? "main>.identity,main>.totals,main>.flag,main>.free-print-plane,main>table,main>[data-nx-vertical-strip],main>.nx-print-vat-sub-band,main footer{margin-block:0}"
    : "";
  const pageBands = renderPageBands(salesOrderDesign?.pageBands, paper, source => source === "documentNo" ? record.code
    : source === "documentDate" ? record.date : source === "customer" ? record.party : company, !!(runningHeader), !!(runningFooter || salesOrderDesign?.pageNumbering),
    record.kind === "sales-order", record.fulfillmentRows, pageEditor);
  const bandValue = (source: "documentNo" | "documentDate" | "customer" | "company") => source === "documentNo" ? record.code
    : source === "documentDate" ? record.date : source === "customer" ? record.party : company;
  const reportBands = renderReportBands(salesOrderDesign?.reportBands, bandValue, record.fulfillmentRows, pageEditor);
  const appendix = renderTemplateAppendix(salesOrderDesign?.templateAppendix, appendixSources, template.id, bandValue, record.fulfillmentRows, pageEditor);
  const crossBands = salesOrderDesign?.crossBands;
  const contentsAttr = salesOrderDesign?.contentsPage ? ` ${contentsPageAttribute}="${esc(JSON.stringify(salesOrderDesign.contentsPage))}"` : "";
  const crossBandAttr = crossBands?.length ? ` ${crossBandsAttribute}="${esc(JSON.stringify(crossBands))}"` : "";
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'${toolbox.some(item => item.type === "picture" && item.dataUrl) ? "; img-src data:" : ""}"><title>${esc(record.code)} · ${esc(printLabels[record.kind])}</title><style>
  :root{--accent:${accent};font: ${compact ? 11 : 13}px/1.42 Arial,sans-serif;color:#0A192F}*{box-sizing:border-box}body{margin:0;background:#F8F9FA}main{margin:auto;max-width:${paperWidth};min-height:${paperMinHeight};background:white;padding:12mm}header{${record.kind === "sales-order" ? "" : `border-${modern ? "left" : "top"}:3px solid var(--accent);`}padding:12px 10px;display:flex;justify-content:space-between;gap:20px}h1{margin:0;color:var(--accent);font-size:24px}p{margin:.4em 0;white-space:pre-wrap;overflow-wrap:anywhere}small{font-size:.88em}header div:last-child{text-align:right}.identity{border-block:1px solid #c9d1db;padding:8px 0;margin:12px 0 16px;display:grid;grid-template-columns:1fr 1fr;gap:8px}.flag{font-weight:700}.num{text-align:right;font-variant-numeric:tabular-nums}table{border-collapse:collapse;width:100%;margin-top:10px;font-size:inherit}th,td{padding:${compact ? 4 : 7}px;border-bottom:1px solid #ccd3dc;text-align:left;vertical-align:top;overflow-wrap:anywhere}thead th{color:var(--accent);border-bottom:2px solid var(--accent)}tr{break-inside:avoid}thead{display:table-header-group}.totals{margin:12px 0 12px auto;max-width:320px;break-inside:avoid}.totals div{display:flex;justify-content:space-between;gap:12px;padding:4px 2px;${record.kind === "sales-order" ? "" : "border-bottom:1px solid #ccd3dc"}}.totals div:last-child{font-weight:700}footer{padding-top:8px;margin-top:14px;border-top:1px solid #ccd3dc;white-space:pre-wrap;overflow-wrap:anywhere}@page{size:${pageSize};margin:${padding}}@media print{body{background:white}main{padding:0;min-height:0;max-width:initial}}@media(max-width:650px){main{padding:12px;min-height:0}.identity{gap:5px}h1{font-size:20px}}
  ${previewCss}${invisible.size ? "[data-print-invisible]{visibility:hidden!important}" : ""}${grouping || pageEditor && salesOrderDesign?.rowGrouping ? printGroupCss : ""}${geometryCss}${extraCss}${pageCss}${printedTotals.some(row => row.includes("data-print-total-text")) ? ".totals [data-print-total-text]::before{content:attr(data-print-total-text)}" : ""}${designedRowsCss}${breakRows || breakTotals || breakFooter || !!reportBands.footer || !!appendix || !!vatDetail || !!fulfillmentDetail || !!reservationDetail || !!vertical || (grouping && salesOrderDesign?.startGroupsOnNewPage) ? printPageBreakCss : ""}${printPageNumberCss(salesOrderDesign?.pageNumbering, paper)}${runningFooterCss(runningFooter)}${runningHeaderCss(runningHeader, paper, salesOrderDesign?.continuationHeader?.align)}${printLayerCss(salesOrderDesign ?? undefined)}${printDocumentFieldStyleCss(fieldStyles)}${printSectionHeightCss(salesOrderDesign?.sectionHeightsMm)}${shapes.length ? printShapeCss : ""}${toolbox.length ? printToolboxCss : ""}${salesOrderDesign?.hideDefaultTotalRules ? ".totals>div{border-bottom-color:transparent}" : ""}${pageEditor ? 'html{overflow:hidden}' : ''}${pageBands.css}${record.kind === "sales-order" ? `.identity{border-block:0}main>table:not([data-nx-approved-source],[data-nx-vat-detail]${fulfillmentDetail ? ",[data-nx-fulfillment-detail]" : ""}${reservationDetail ? ",[data-nx-reservation-detail]" : ""})>thead>tr>th,main>table:not([data-nx-approved-source],[data-nx-vat-detail]${fulfillmentDetail ? ",[data-nx-fulfillment-detail]" : ""}${reservationDetail ? ",[data-nx-reservation-detail]" : ""})>tbody>tr:not([data-print-group-row])>td{border-bottom:0}` : ""}${vertical ? verticalPrintCss : ""}${vatDetail || fulfillmentDetail || reservationDetail ? ".nx-print-vat-detail th:first-child{text-align:left}.nx-print-vat-detail tr{break-inside:avoid}.nx-print-vat-detail [data-vat-caption]{color:var(--accent);font-size:1em;text-align:left;background:#f8f9fa}.nx-print-vat-sub-band{border-left:2px solid var(--accent);padding:2mm;margin:2mm 0;font-size:.92em;break-inside:avoid}" : ""}${flushBandCss}.nx-standard-order-rows>thead>tr>th{overflow-wrap:normal}.nx-standard-order-rows>tbody>tr:not([data-print-group-row])>td:is(:first-child,.num){white-space:nowrap;overflow-wrap:normal}${reportBands.header || reportBands.footer || appendix ? reportBandCss + (appendix ? "[data-nx-report-appendix]{break-inside:avoid}" : "") : ""}</style></head><body><main${crossBandAttr}${contentsAttr}>${pageBands.markup}${pageFields}${reportBands.header}<header><div>${customOrder ? "" : companyBlock}${hidden.has("documentTitle") ? "" : shifted("documentTitle") ? `<div data-print-flow-slot aria-hidden="true"${styleMark("documentTitle")} style="font-size:24px;font-weight:700">${esc(template.title)}</div>` : `<h1${mark("documentTitle")}>${esc(template.title)}</h1>`}${customOrder ? "" : subtitleBlock}</div><div>${shifted("documentNo") ? flowSlot("strong", shown("documentNo", record.code), "documentNo") : movedField("documentNo") ? "" : `<strong${mark("documentNo")}>${esc(shown("documentNo", record.code))}</strong>`}${shifted("documentDate") ? flowSlot("p", shown("documentDate", record.date), "documentDate") : movedField("documentDate") ? "" : `<p${mark("documentDate")}>${esc(shown("documentDate", record.date))}</p>`}</div></header>${hideOrdinaryOrderNotice ? "" : shifted("copyStatus") ? `<p class="flag" data-print-flow-slot aria-hidden="true"${styleMark("copyStatus")}>&#160;</p>` : `<p class="flag"${mark("copyStatus")}${pageEditor && !canPlaceCopyNotice(record) ? " data-editor-locked" : ""}>${esc(printStatus(record.kind, record.status))}</p>`}${orderedBlocks(true)}${printPositionEnabled ? upperBandHtml : ""}<section class="identity">${customerIdentity}${identityField("deliveryDate", record.kind.endsWith("-request") ? "İhtiyaç tarihi" : "Teslim / vade tarihi", record.due)}${identityField("project", "Proje", record.project)}${identityField("linkedOrder", "Bağlı sipariş", record.orderCode)}${currencyIdentity}</section>${printPositionEnabled ? "" : upperBandHtml}${printedTable}${vatDetail}${fulfillmentDetail}${reservationDetail}${printedTotals.length ? `<section class="totals"${breakTotals ? breakBefore : ""}>${printedTotals.join("")}</section>` : ""}${breakFooterFields ? footerPageBand(footerFields) : footerFields}${customOrder ? orderedBlocks(false) : notesBlock + (breakFooterBlock ? footerPageBand(footerBlock) : footerBlock)}${reportBands.footer}${appendix}${approvedSourceTables}${pageEditor && runningFooter ? runningFooterMarkup(runningFooter.label) : ""}</main></body></html>`;
}
