import { printTableStyle } from "./printRowsLayout";
import { printBlockBoundary, validPrintOrder, type PrintBlock, type PrintOrderItem } from "./printBlockOrder";
import { canvasHeightMm, defaultPrintPaper, isExtraSalesOrderColumn, isSalesOrderDesign, printAreaMm, printMarginKeys, printPaperMargins, printRectangleStyle, salesOrderColumnIds, salesOrderColumns, salesOrderFields, salesOrderPageFields, type SalesOrderPageField, type ExtraSalesOrderColumn, type SalesOrderColumn, type SalesOrderDesign, type SalesOrderField } from "./salesOrderDesign";

export const printKinds = ["sales-request", "sales-order", "sales-delivery", "sales-invoice", "purchase-request", "purchase-order", "purchase-delivery", "purchase-invoice"] as const;
export type PrintKind = typeof printKinds[number];
export type PrintLayout = "classic" | "modern" | "compact";
export type PrintTemplate = { id: string; name: string; title: string; subtitle: string; footer: string; accentColor: string; layout: PrintLayout; showLogo: boolean; showNotes: boolean; blockOrder?: PrintOrderItem[] | null; salesOrderDesign?: SalesOrderDesign | null };
export type TemplateCollection = { kind: PrintKind; defaultTemplateId: string | null; templates: PrintTemplate[] };
type Line = { item: string; description: string; quantity: string; unit: string; price: string; priceUnit: string; total: string; extra?: Partial<Record<ExtraSalesOrderColumn, string>> };
export type PrintableDocument = { kind: PrintKind; code: string; date: string; due: string; party: string; company: string; project: string; currency: string; notes: string; status: string; orderCode: string; hasPrices: boolean; lines: Line[]; totals: [string, string][] };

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
const numeric = (...values: unknown[]) => {
  const value = values.find((entry): entry is number => typeof entry === "number" && Number.isFinite(entry));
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
    status: text(record.status), hasPrices, orderCode: text(record.purchaseOrderCode, record.orderCode),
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
        ...(kind === "sales-order" ? { extra: {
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
  switch (field) {
    case "currencyLabel": return "Para birimi";
    case "documentTitle": return template.title;
    case "copyStatus": return printStatus(record.kind, record.status);
    case "subtitle": return template.subtitle;
    case "notes": return template.showNotes ? record.notes : "";
    case "footer": return template.footer;
    case "linkedOrder": return record.orderCode;
    default: return salesOrderFieldValue(record, field, template);
  }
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

export function buildCommercePrintHtml(record: PrintableDocument, template: PrintTemplate, designPreview = false, pageEditor = false) {
  const esc = escaped;
  const accent = /^#[\dA-Fa-f]{6}$/.test(template.accentColor) ? template.accentColor : "#0A192F";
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
  const movedTotalLabels = new Set(salesOrderTotalFields.filter(field => boundFields.includes(field) && salesOrderFieldValue(record, field, template)).map(field => salesOrderFields[field] as string));
  const printedTotals = record.totals.filter(([label]) => !movedTotalLabels.has(label));
  const fieldBand = (fields: readonly SalesOrderField[] | undefined) => {
    const items = fields?.map(field => ({ field, value: salesOrderFieldValue(record, field, template), rect: salesOrderDesign?.positions?.[field] })) ?? [];
    const labelPart = (field: SalesOrderField) => field === "currency" ? currencyCaption() : '<small>' + esc(salesOrderFields[field]) + '</small>';
    const valuePart = (field: SalesOrderField, value: string) => '<p' + (field === "currency" ? mark(field) : "") + '>' + esc(value) + '</p>';
    const fieldMark = (field: SalesOrderField) => field === "currency" ? "" : mark(field);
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
  const shifted = (field: SalesOrderPageField) => Boolean(pagePositions?.[field]);
  const mark = (field: SalesOrderPageField) => pageEditor && (field !== "copyStatus" || canPlaceCopyNotice(record)) ? ' data-editor-field="' + field + '"' : "";
  const markTotal = (label: string) => { const key = salesOrderTotalFields.find(id => salesOrderFields[id] === label); return key ? mark(key) : ""; };
  const valueOnly = new Set(salesOrderDesign?.valueOnlyFields);
  const currencyCaption = () => hidden.has("currencyLabel") || shifted("currencyLabel")
    ? "" : '<small' + mark("currencyLabel") + '>Para birimi</small>';
  const textBoxes = salesOrderDesign?.textBoxes?.filter(box => box.text.trim()) ?? [];
  const fullPage = Object.keys(pagePositions).length > 0 || textBoxes.length > 0;
  const pageFields = fullPage ? '<section class="free-print-page" aria-label="Tam sayfa serbest alanlar">' +
    Object.entries(pagePositions).map(([key, rect]) => {
      const field = key as SalesOrderPageField;
      const { left, top, width, height } = printRectangleStyle(rect);
      return '<div class="free-print-field" data-field="' + esc(field) + '" style="left:' + left + ';top:' + top + ';width:' + width +
        ';height:' + height + '">' + (field === "documentTitle" || field === "copyStatus" || field === "currencyLabel" || valueOnly.has(field) ? "" : field === "currency" ? currencyCaption() : "<small>" + esc(salesOrderPageFields[field]) + "</small>") +
        '<p' + (field === "currency" ? mark(field) : "") + '>' + esc(salesOrderPageFieldValue(record, field, template) || "—") + '</p></div>';
    }).join("") + textBoxes.map(box => {
      const { left, top, width, height } = printRectangleStyle(box.position);
      return '<div class="free-print-field" data-text-box="' + esc(box.id) + '" style="left:' + left + ';top:' + top
        + ';width:' + width + ';height:' + height + '"><p>' + esc(box.text) + '</p></div>';
    }).join("") + "</section>" : "";
  const company = printableCompanyTitle(record, template);
  const companyBlock = template.showLogo && company && !hidden.has("companyName") && !boundFields.includes("companyName") ? `<small${mark("companyName")}>${esc(company)}</small>` : "";
  const subtitleBlock = template.subtitle && !hidden.has("subtitle") && !shifted("subtitle") ? `<p${mark("subtitle")}>${esc(template.subtitle)}</p>` : "";
  const notesBlock = template.showNotes && record.notes && !hidden.has("notes") && !shifted("notes") ? `<section${mark("notes")}><b>Açıklama</b><p>${esc(record.notes)}</p></section>` : "";
  const footerBlock = template.footer && !hidden.has("footer") && !shifted("footer") ? `<footer${mark("footer")}>${esc(template.footer)}</footer>` : "";
  const blockHtml: Record<PrintBlock, string> = { company: companyBlock, subtitle: subtitleBlock, notes: notesBlock, footer: footerBlock };
  const orderedBlocks = (beforeLines: boolean) => {
    if (!customOrder) return "";
    const boundary = customOrder.indexOf(printBlockBoundary);
    return (beforeLines ? customOrder.slice(0, boundary) : customOrder.slice(boundary + 1))
      .map((key) => key === printBlockBoundary || !blockHtml[key] ? "" : `<div>${blockHtml[key]}</div>`).join("");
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
    const data = pageEditor ? ' data-print-cell="' + column + '" data-print-part="' + part + '"' : "";
    return `<${tag}${data}${number ? ' class="num"' : ""} style="${esc(printTableStyle(style))}">${line ? textCell(line, column) : esc(rows?.headers?.[column]?.caption || salesOrderColumns[column])}</${tag}>`;
  };
  const tableHtml = rows ? `<table class="nx-designed-rows"${pageEditor ? ' data-editor-table' : ""} style="width:${rows.width}%;margin-left:${rows.x}%;margin-top:${rows.offsetMm}mm;${esc(printTableStyle(rows.table ?? {}))}">
    <colgroup><col style="width:7%"/>${tableColumns.map(column => {
      const weight = (key: SalesOrderColumn) => rows.weights?.[key] ?? (key === "item" ? 40 : 15);
      return `<col style="width:${93 * weight(column) / tableColumns.reduce((total, key) => total + weight(key), 0)}%"/>`;
    }).join("")}</colgroup>
    <thead${pageEditor ? ' data-editor-columns' : ''}${rows.repeatHeader ? '' : ' style="display:table-row-group"'}><tr style="height:${rows.headerMm}mm"><th style="${esc(printTableStyle(rows.header ?? {}))}">#</th>${tableColumns.map(column => htmlCell(column)).join("")}</tr></thead>
    <tbody>${record.lines.map((line, index) => `<tr style="height:${rows.bodyMm}mm"><td style="${esc(printTableStyle(rows.body ?? {}))}">${index + 1}</td>${tableColumns.map(column => htmlCell(column, line)).join("")}</tr>`).join("")}</tbody></table>`
    : `<table><thead${pageEditor ? " data-editor-columns" : ""}><tr><th>#</th>${columnHeaders}</tr></thead><tbody>${record.lines.map(reorderedColumns ? orderedCells : cells).join("")}</tbody></table>`;
  const designedRowsCss = rows ? ".nx-designed-rows{table-layout:fixed;border-collapse:separate;border-spacing:0}.nx-designed-rows th,.nx-designed-rows td{border:0}.nx-designed-rows tr{break-inside:avoid}.nx-designed-rows thead th{border-bottom:1px solid var(--accent)}" : "";
  const paper = salesOrderDesign?.paper ?? (fullPage || pageEditor || rows ? defaultPrintPaper : undefined);
  const area = printAreaMm(paper);
  const margins = printPaperMargins(paper);
  const padding = printMarginKeys.every(key => margins[key] === margins.topMm)
    ? margins.topMm + "mm" : printMarginKeys.map(key => margins[key] + "mm").join(" ");
  const printPositionEnabled = Object.keys(salesOrderDesign?.positions ?? {}).length > 0;
  const upperBandHtml = fieldBand(salesOrderDesign?.headerFields);
  const paperWidth = paper ? paper.widthMm + "mm" : "210mm";
  const paperMinHeight = paper ? (paper.heightMm - 12) + "mm" : "285mm";
  const pageSize = paper ? paper.widthMm + "mm " + paper.heightMm + "mm" : "A4";
  const geometryCss = paper ? `@media screen{main{width:${paperWidth};max-width:none;min-height:${paper.heightMm}mm;padding:${padding}}.identity{gap:8px}h1{font-size:24px}}@media print{main{width:auto;padding:0;min-height:0;max-width:none}.identity{gap:8px}h1{font-size:24px}}` : "";
  const extraCss = Object.keys(salesOrderDesign?.positions ?? {}).length
    ? `.free-print-plane{position:relative;height:${canvasHeightMm}mm;margin-block:4px;break-inside:avoid}.free-print-field{position:absolute;overflow:visible;padding-inline:2px;overflow-wrap:anywhere}.free-print-field small,.free-print-field p{display:block;margin:0}.free-print-field p{font-weight:600}` : "";
  const pageCss = (fullPage || pageEditor) && paper ? `main{position:relative}.free-print-page{position:absolute;z-index:1;top:${area.topMm}mm;left:${area.leftMm}mm;width:${area.widthMm}mm;height:${area.heightMm}mm;pointer-events:none}.free-print-page .free-print-field{position:absolute;overflow-wrap:anywhere;padding-inline:2px;line-height:1.08}.free-print-page small,.free-print-page p{display:block;margin:0}.free-print-page p{font-weight:600}.free-print-page [data-field="documentTitle"] p{font-size:24px;color:var(--accent);font-weight:700}.free-print-page [data-field="copyStatus"] p{font-weight:700}@media print{.free-print-page{top:0;left:0}}` : "";
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${esc(record.code)} · ${esc(printLabels[record.kind])}</title><style>
  :root{--accent:${accent};font: ${compact ? 11 : 13}px/1.42 Arial,sans-serif;color:#0A192F}*{box-sizing:border-box}body{margin:0;background:#F8F9FA}main{margin:auto;max-width:${paperWidth};min-height:${paperMinHeight};background:white;padding:12mm}header{border-${modern ? "left" : "top"}:3px solid var(--accent);padding:12px 10px;display:flex;justify-content:space-between;gap:20px}h1{margin:0;color:var(--accent);font-size:24px}p{margin:.4em 0;white-space:pre-wrap;overflow-wrap:anywhere}small{font-size:.88em}header div:last-child{text-align:right}.identity{border-block:1px solid #c9d1db;padding:8px 0;margin:12px 0 16px;display:grid;grid-template-columns:1fr 1fr;gap:8px}.flag{font-weight:700}.num{text-align:right;font-variant-numeric:tabular-nums}table{border-collapse:collapse;width:100%;margin-top:10px;font-size:inherit}th,td{padding:${compact ? 4 : 7}px;border-bottom:1px solid #ccd3dc;text-align:left;vertical-align:top;overflow-wrap:anywhere}thead th{color:var(--accent);border-bottom:2px solid var(--accent)}tr{break-inside:avoid}thead{display:table-header-group}.totals{margin:12px 0 12px auto;max-width:320px;break-inside:avoid}.totals div{display:flex;justify-content:space-between;gap:12px;padding:4px 2px;border-bottom:1px solid #ccd3dc}.totals div:last-child{font-weight:700}footer{padding-top:8px;margin-top:14px;border-top:1px solid #ccd3dc;white-space:pre-wrap;overflow-wrap:anywhere}@page{size:${pageSize};margin:${padding}}@media print{body{background:white}main{padding:0;min-height:0;max-width:initial}}@media(max-width:650px){main{padding:12px;min-height:0}.identity{gap:5px}h1{font-size:20px}}
  ${previewCss}${geometryCss}${extraCss}${pageCss}${designedRowsCss}${pageEditor ? 'html{overflow:hidden}' : ''}</style></head><body><main>${pageFields}<header><div>${customOrder ? "" : companyBlock}${shifted("documentTitle") ? "" : `<h1${mark("documentTitle")}>${esc(template.title)}</h1>`}${customOrder ? "" : subtitleBlock}</div><div>${movedField("documentNo") ? "" : `<strong${mark("documentNo")}>${esc(record.code)}</strong>`}${movedField("documentDate") ? "" : `<p${mark("documentDate")}>${esc(record.date)}</p>`}</div></header>${shifted("copyStatus") ? "" : `<p class="flag"${mark("copyStatus")}${pageEditor && !canPlaceCopyNotice(record) ? " data-editor-locked" : ""}>${esc(printStatus(record.kind, record.status))}</p>`}${orderedBlocks(true)}${printPositionEnabled ? upperBandHtml : ""}<section class="identity">${movedField("customerName") ? "" : `<div${mark("customerName")}><small>${record.kind.startsWith("sales-") ? "Müşteri" : "Tedarikçi"}</small><p>${esc(record.party || "—")}</p></div>`}${record.due && !hidden.has("deliveryDate") && !movedField("deliveryDate") ? `<div${mark("deliveryDate")}><small>${record.kind.endsWith("-request") ? "İhtiyaç tarihi" : "Teslim / vade tarihi"}</small><p>${esc(record.due)}</p></div>` : ""}${record.project && !hidden.has("project") && !movedField("project") ? `<div${mark("project")}><small>Proje</small><p>${esc(record.project)}</p></div>` : ""}${record.orderCode && !hidden.has("linkedOrder") && !shifted("linkedOrder") ? `<div${mark("linkedOrder")}><small>Bağlı sipariş</small><p>${esc(record.orderCode)}</p></div>` : ""}${record.currency && priced && !movedField("currency") ? `<div>${currencyCaption()}<p${mark("currency")}>${esc(record.currency)}</p></div>` : ""}</section>${printPositionEnabled ? "" : upperBandHtml}${tableHtml}${printedTotals.length ? `<section class="totals">${printedTotals.map(([label, value]) => `<div${markTotal(label)}><span>${esc(label)}</span><span>${esc(value)} ${esc(record.currency)}</span></div>`).join("")}</section>` : ""}${fieldBand(salesOrderDesign?.footerFields)}${customOrder ? orderedBlocks(false) : notesBlock + footerBlock}</main></body></html>`;
}
