import { validRowsLayout, type PrintRowsLayout } from "./printRowsLayout";

export const salesOrderFields = {
  documentNo: "Belge no", documentDate: "Belge tarihi", customerName: "Müşteri",
  deliveryDate: "Teslim tarihi", project: "Proje", currency: "Para birimi",
  companyName: "Firma Ünvanı", subtotal: "Ara toplam", discountTotal: "İskonto", taxTotal: "KDV", grandTotal: "Genel toplam",
} as const;
export const baseSalesOrderColumns = { item: "Stok / Hizmet", quantity: "Miktar / Birim", price: "Birim fiyat", total: "Tutar" } as const;
export const extraSalesOrderColumns = {
  stockCode: "Stok kodu", stockName: "Stok adı", unit: "Birim", discountPercent: "İskonto (%)",
  vatPercent: "KDV (%)", discountAmount: "İskonto tutarı", taxAmount: "KDV tutarı",
} as const;
export const salesOrderColumns = { ...baseSalesOrderColumns, ...extraSalesOrderColumns } as const;
export type ExtraSalesOrderColumn = keyof typeof extraSalesOrderColumns;
export const extraSalesOrderColumnIds = Object.keys(extraSalesOrderColumns) as ExtraSalesOrderColumn[];
export const isExtraSalesOrderColumn = (value: SalesOrderColumn): value is ExtraSalesOrderColumn =>
  Object.hasOwn(extraSalesOrderColumns, value);
export type SalesOrderField = keyof typeof salesOrderFields;
export const salesOrderPageFields = {
  ...salesOrderFields, currency: "Para birimi değeri", currencyLabel: "Para birimi başlığı", documentTitle: "Baskı başlığı", copyStatus: "Nüsha bilgisi",
  subtitle: "Alt başlık", notes: "Açıklama", footer: "Alt bilgi", linkedOrder: "Bağlı sipariş",
} as const;
export type SalesOrderPageField = keyof typeof salesOrderPageFields;
export const removablePrintFields = ["companyName", "subtitle", "deliveryDate", "project", "linkedOrder", "notes", "footer", "currencyLabel"] as const;
export type RemovablePrintField = typeof removablePrintFields[number];
export const isRemovablePrintField = (field: SalesOrderPageField): field is RemovablePrintField =>
  (removablePrintFields as readonly SalesOrderPageField[]).includes(field);
export const salesOrderPageFieldIds = Object.keys(salesOrderPageFields) as SalesOrderPageField[];
export function isSalesOrderBandField(id: SalesOrderPageField): id is SalesOrderField {
  return Object.hasOwn(salesOrderFields, id);
}
export type SalesOrderColumn = keyof typeof salesOrderColumns;
export type SalesOrderFieldBand = "headerFields" | "footerFields";
export type PrintRectangle = { x: number; y: number; width: number; height: number };
export type PrintMargins = { topMm: number; rightMm: number; bottomMm: number; leftMm: number };
export type PrintPaper = { widthMm: number; heightMm: number; margins?: PrintMargins };
export type PrintTextBox = { id: string; text: string; position: PrintRectangle };
export const maxPrintTextBoxes = 20;
export const maxPrintTextLength = 200;
export type SalesOrderDesign = {
  version: 1; headerFields: SalesOrderField[]; footerFields: SalesOrderField[]; lineColumns: SalesOrderColumn[];
  positions?: Partial<Record<SalesOrderField, PrintRectangle>>;
  pagePositions?: Partial<Record<SalesOrderPageField, PrintRectangle>>;
  paper?: PrintPaper;
  hiddenFields?: RemovablePrintField[];
  valueOnlyFields?: SalesOrderPageField[];
  textBoxes?: PrintTextBox[];
  companyTitle?: string;
  rowsLayout?: PrintRowsLayout;
};
export const defaultPrintPaper: PrintPaper = { widthMm: 210, heightMm: 297 };
export const defaultPrintMargins: Readonly<PrintMargins> = { topMm: 12, rightMm: 12, bottomMm: 12, leftMm: 12 };
export const printMarginKeys = ["topMm", "rightMm", "bottomMm", "leftMm"] as const;
export const minimumPrintableMm = 50;
export const maximumPrintMarginMm = 100;
export const printPaperMargins = (paper?: PrintPaper) => paper?.margins ?? defaultPrintMargins;
export function printAreaMm(paper = defaultPrintPaper) {
  const { topMm, rightMm, bottomMm, leftMm } = printPaperMargins(paper);
  return { leftMm, topMm, widthMm: paper.widthMm - leftMm - rightMm, heightMm: paper.heightMm - topMm - bottomMm };
}
export const canvasHeightMm = 34;
export const printPaperSizes = {
  A5: { short: 148, long: 210 },
  A4: { short: 210, long: 297 },
  A3: { short: 297, long: 420 },
  Letter: { short: 216, long: 279 },
} as const;
export const defaultPrintRectangle: PrintRectangle = { x: 0, y: 0, width: 48, height: 28 };
const integerBetween = (value: unknown, low: number, high: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= low && value <= high;
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const exactKeys = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
export function isPrintPaper(value: unknown): value is PrintPaper {
  if (!isRecord(value) || !integerBetween(value.widthMm, 100, 594) || !integerBetween(value.heightMm, 100, 594)) return false;
  if (!Object.hasOwn(value, "margins")) return exactKeys(value, ["widthMm", "heightMm"]);
  const margins = value.margins;
  if (!exactKeys(value, ["widthMm", "heightMm", "margins"]) || !isRecord(margins)
    || !exactKeys(margins, printMarginKeys) || !printMarginKeys.every(key => integerBetween(margins[key], 0, maximumPrintMarginMm))) return false;
  const area = printAreaMm(value as PrintPaper);
  return area.widthMm >= minimumPrintableMm && area.heightMm >= minimumPrintableMm;
}
export function isPrintRectangle(value: unknown): value is PrintRectangle {
  return isRecord(value) && exactKeys(value, ["x", "y", "width", "height"]) &&
    integerBetween(value.x, 0, 88) && integerBetween(value.y, 0, 90) &&
    integerBetween(value.width, 12, 100 - value.x) && integerBetween(value.height, 10, 100 - value.y);
}
const bound = (value: number, low: number, high: number) =>
  Number.isFinite(value) ? Math.min(high, Math.max(low, Math.round(value))) : low;
export function clampPrintRectangle(value: PrintRectangle): PrintRectangle {
  const width = bound(value.width, 12, 100);
  const height = bound(value.height, 10, 100);
  return { x: bound(value.x, 0, 100 - width), y: bound(value.y, 0, 100 - height), width, height };
}
const minPageHeight = (paper: PrintPaper) => Math.max(3, Math.ceil(720 / printAreaMm(paper).heightMm));
function isPageRectangle(value: unknown, paper: PrintPaper): value is PrintRectangle {
  return isRecord(value) && exactKeys(value, ["x", "y", "width", "height"]) &&
    integerBetween(value.x, 0, 94) && integerBetween(value.y, 0, 100 - minPageHeight(paper)) &&
    integerBetween(value.width, 6, 100 - value.x) && integerBetween(value.height, minPageHeight(paper), 100 - value.y);
}
export function clampPageRectangle(value: PrintRectangle, paper = defaultPrintPaper): PrintRectangle {
  const width = bound(value.width, 6, 100);
  const height = bound(value.height, minPageHeight(paper), 100);
  return { x: bound(value.x, 0, 100 - width), y: bound(value.y, 0, 100 - height), width, height };
}
export type PrintAlignment = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";
export function alignPrintRectangles(rectangles: readonly PrintRectangle[], alignment: PrintAlignment, paper = defaultPrintPaper) {
  if (rectangles.length < 2) return rectangles.map(rect => ({ ...rect }));
  const left = Math.min(...rectangles.map(rect => rect.x));
  const right = Math.max(...rectangles.map(rect => rect.x + rect.width));
  const top = Math.min(...rectangles.map(rect => rect.y));
  const bottom = Math.max(...rectangles.map(rect => rect.y + rect.height));
  return rectangles.map(rect => {
    switch (alignment) {
      case "left": return clampPageRectangle({ ...rect, x: left }, paper);
      case "hcenter": return clampPageRectangle({ ...rect, x: (left + right - rect.width) / 2 }, paper);
      case "right": return clampPageRectangle({ ...rect, x: right - rect.width }, paper);
      case "top": return clampPageRectangle({ ...rect, y: top }, paper);
      case "vcenter": return clampPageRectangle({ ...rect, y: (top + bottom - rect.height) / 2 }, paper);
      case "bottom": return clampPageRectangle({ ...rect, y: bottom - rect.height }, paper);
    }
  });
}
export function distributePrintRectangles(rectangles: readonly PrintRectangle[], axis: "horizontal" | "vertical"): PrintRectangle[] | null {
  if (rectangles.length < 3) return null;
  const key = axis === "horizontal" ? "x" : "y";
  const extent = axis === "horizontal" ? "width" : "height";
  const ordered = rectangles.map((rect, index) => ({ rect, index }))
    .sort((a, b) => a.rect[key] - b.rect[key]);
  const first = ordered[0].rect, last = ordered[ordered.length - 1].rect;
  const occupied = rectangles.reduce((sum, rect) => sum + rect[extent], 0);
  const gap = (last[key] + last[extent] - first[key] - occupied) / (ordered.length - 1);
  if (gap < 0) return null; // Keeping the endpoints fixed would require overlap.
  const result = rectangles.map(rect => ({ ...rect }));
  let edge = first[key] + first[extent];
  for (const { rect, index } of ordered.slice(1, -1)) {
    // Stored coordinates are whole percentages. Round cumulative positions so error never drifts.
    result[index][key] = Math.round(edge + gap);
    edge += gap + rect[extent];
  }
  return result;
}
export const printRectangleStyle = ({x, y, width, height}: PrintRectangle) => ({
  left: x + "%", top: y + "%", width: width + "%", height: height + "%",
});
export const salesOrderFieldIds = Object.keys(salesOrderFields) as SalesOrderField[];
export const salesOrderColumnIds = Object.keys(baseSalesOrderColumns) as SalesOrderColumn[];
const designKeys = ["version", "headerFields", "footerFields", "lineColumns"];
const optionalKeys = ["positions", "pagePositions", "paper", "companyTitle", "hiddenFields", "valueOnlyFields", "textBoxes", "rowsLayout"];
export const newSalesOrderDesign = (): SalesOrderDesign => ({ version: 1, headerFields: [], footerFields: [], lineColumns: [...salesOrderColumnIds] });

export function isSalesOrderDesign(value: unknown): value is SalesOrderDesign {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  if (!designKeys.every(key => keys.includes(key)) || !keys.every(key => designKeys.includes(key) || optionalKeys.includes(key))) return false;
  const design = value as Partial<SalesOrderDesign>;
  if (design.version !== 1 || !Array.isArray(design.headerFields) || !Array.isArray(design.footerFields)
    || !Array.isArray(design.lineColumns) || design.lineColumns.length > Object.keys(salesOrderColumns).length) return false;
  const fields = [...design.headerFields, ...design.footerFields];
  if (keys.includes("hiddenFields") && (!Array.isArray(design.hiddenFields)
    || new Set(design.hiddenFields).size !== design.hiddenFields.length
    || !design.hiddenFields.every(id => isRemovablePrintField(id) && !fields.includes(id as SalesOrderField)
      && !Object.hasOwn(design.pagePositions ?? {}, id)))) return false;
  if (keys.includes("paper") && !isPrintPaper(design.paper)) return false;
  if (keys.includes("companyTitle") &&
    (typeof design.companyTitle !== "string" || !design.companyTitle.trim() || design.companyTitle.length > 200 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(design.companyTitle))) return false;
  if (keys.includes("positions") && (!isRecord(design.positions) ||
    !Object.entries(design.positions).every(([id, rectangle]) =>
      fields.includes(id as SalesOrderField) && isPrintRectangle(rectangle)))) return false;
  if (keys.includes("pagePositions") && (!isRecord(design.pagePositions) ||
    !Object.entries(design.pagePositions).every(([id, rectangle]) =>
      salesOrderPageFieldIds.includes(id as SalesOrderPageField) && !fields.includes(id as SalesOrderField) && isPageRectangle(rectangle, design.paper ?? defaultPrintPaper)))) return false;
  if (keys.includes("valueOnlyFields") && (!Array.isArray(design.valueOnlyFields)
    || new Set(design.valueOnlyFields).size !== design.valueOnlyFields.length
    || !design.valueOnlyFields.every(id => typeof id === "string" && Object.hasOwn(design.pagePositions ?? {}, id)))) return false;
  if (keys.includes("textBoxes")) {
    const boxes = design.textBoxes;
    if (!Array.isArray(boxes) || boxes.length > maxPrintTextBoxes || !boxes.every(box =>
      isRecord(box) && exactKeys(box, ["id", "text", "position"])
      && typeof box.id === "string" && /^text-(?:[1-9]|1[0-9]|20)$/.test(box.id)
      && typeof box.text === "string" && box.text.length <= maxPrintTextLength && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(box.text)
      && isPageRectangle(box.position, design.paper ?? defaultPrintPaper))
      || new Set(boxes.map(box => box.id)).size !== boxes.length) return false;
  }
  return fields.length <= salesOrderFieldIds.length && new Set(fields).size === fields.length
    && fields.every(field => salesOrderFieldIds.includes(field))
    && (!keys.includes("rowsLayout") || validRowsLayout(design.rowsLayout, design.lineColumns))
    && new Set(design.lineColumns).size === design.lineColumns.length &&
    design.lineColumns.every(column => Object.hasOwn(salesOrderColumns, column)) &&
    salesOrderColumnIds.every(column => design.lineColumns!.includes(column));
}

export function moveSalesOrderItem<T>(order: readonly T[], item: T, before: T | null): T[] {
  if (item === before) return [...order];
  const result = order.filter(candidate => candidate !== item);
  const index = before === null ? -1 : result.indexOf(before);
  if (index < 0) result.push(item);
  else result.splice(index, 0, item);
  return result;
}
