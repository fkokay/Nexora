import { validPrintPanelMembers } from "./printPanel";
import { isApprovedSourceSelection, type SourceSelection } from "./approvedReportSources";
import { validSourceRules, type SourceRules } from "./approvedSourceRules";
import { roundPrintPercent, type PrintMeasureUnit } from "./printMeasure";
import { isPrintDataField, type PrintDataField } from "./printDataFields";
import { validVerticalPrint, type VerticalPrint } from "./printVerticalRows";
import { validVatPrintDetail, type VatPrintDetail } from "./printVatDetail";
import { validPageBands, type PrintPageBands } from "./printPageBands";
import { validPrintToolbox, type PrintToolboxItem } from "./printToolbox";
import { isPrintCalculation, isPrintFormula, isSharedPrintFormulaId, validSharedPrintFormulas, type PrintCalculation, type PrintFormula, type SharedPrintFormula, type SharedPrintFormulaId } from "./printCalculatedFields";
import { isPrintGroupField, isPrintSummary, type PrintGroupField, type PrintSummary } from "./printRowGrouping";
import { validPrintVisibility, type PrintVisibilityRule } from "./printVisibility";
import { validFulfillmentDetail, type FulfillmentDetail } from "./printFulfillmentDetail";
import { validReservationDetail, type ReservationDetail } from "./printReservationDetail";
import { validTemplateAppendix, type TemplateAppendix } from "./printTemplateAppendix";
import { validReportBands, type PrintReportBands } from "./printReportBands";
import { validPrintContentsPage, type PrintContentsPage } from "./printContentsPage";
import { validCrossBands, type CrossBand } from "./printCrossBands";
import { validPrintPageBreaks, type PrintPageBreakSection } from "./printPageBreaks";
import { minRunningFooterMarginMm, validRunningFooter } from "./printRunningFooter";
import { minRunningHeaderMarginMm, validPrintContinuationHeader, type PrintContinuationHeader } from "./printRunningHeader";
import { isPrintPageNumbering, minPageNumberMarginMm, type PrintPageNumbering } from "./printPageNumbering";
import { validPrintGroups } from "./printComponentGroups";
import { defaultPrintLayerIds } from "./printLayerOrder";
import { validPrintShapes, type PrintShape } from "./printShapes";
import { validRowsLayout, type PrintRowsLayout } from "./printRowsLayout";
import { validPrintDocumentStyle, type PrintDocumentFieldStyles } from "./printDocumentFieldStyle";
import { validNamedPrintStyles, type NamedPrintStyle } from "./printNamedStyles";
import { validPrintSectionHeights, type PrintSectionHeights } from "./printSectionHeights";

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
  ...salesOrderFields,
  customerName: "Müşteri değeri", customerLabel: "Müşteri başlığı",
  currency: "Para birimi değeri", currencyLabel: "Para birimi başlığı",
  subtotal: "Ara toplam değeri", subtotalLabel: "Ara toplam başlığı",
  discountTotal: "İskonto değeri", discountTotalLabel: "İskonto başlığı",
  taxTotal: "KDV değeri", taxTotalLabel: "KDV başlığı",
  grandTotal: "Genel toplam değeri", grandTotalLabel: "Genel toplam başlığı",
  documentTitle: "Baskı başlığı", copyStatus: "Nüsha bilgisi",
  subtitle: "Alt başlık", notes: "Açıklama", footer: "Alt bilgi", linkedOrder: "Bağlı sipariş",
} as const;
export type SalesOrderPageField = keyof typeof salesOrderPageFields;
const printFieldCaptions = {
  customerName: "customerLabel", currency: "currencyLabel", subtotal: "subtotalLabel",
  discountTotal: "discountTotalLabel", taxTotal: "taxTotalLabel", grandTotal: "grandTotalLabel",
} as const;
export type PairedPrintValue = keyof typeof printFieldCaptions;
type PrintFieldCaption = typeof printFieldCaptions[PairedPrintValue];
const pairedValues = Object.keys(printFieldCaptions) as PairedPrintValue[];
export const printCaptionFor = (id: SalesOrderPageField): PrintFieldCaption | undefined =>
  Object.hasOwn(printFieldCaptions, id) ? printFieldCaptions[id as PairedPrintValue] : undefined;
export const printValueForCaption = (id: SalesOrderPageField): PairedPrintValue | undefined =>
  pairedValues.find(key => printFieldCaptions[key] === id);
const printTotalValues = ["subtotal", "discountTotal", "taxTotal", "grandTotal"] as const;
export function isPrintTotalField(id: SalesOrderPageField): boolean {
  return printTotalValues.some(value => id === value || id === printFieldCaptions[value]);
}
export const isPairedPrintField = (id: SalesOrderPageField) => Boolean(printCaptionFor(id) || printValueForCaption(id));
export const removablePrintFields = ["documentTitle", "copyStatus", "companyName", "subtitle", "deliveryDate", "project", "linkedOrder", "notes", "footer",
  ...Object.values(printFieldCaptions)] as const;
export type RemovablePrintField = typeof removablePrintFields[number];
export const isRemovablePrintField = (field: SalesOrderPageField): field is RemovablePrintField =>
  (removablePrintFields as readonly SalesOrderPageField[]).includes(field);
export function canHidePrintComponent(design: SalesOrderDesign, id: string): boolean {
  return id !== "copyStatus" && (Object.hasOwn(salesOrderPageFields, id) || !!design.textBoxes?.some(box => box.id === id)
    || !!design.shapes?.some(shape => shape.id === id && !shape.totalAnchor) || !!design.toolbox?.some(tool => tool.id === id));
}
export const salesOrderPageFieldIds = Object.keys(salesOrderPageFields) as SalesOrderPageField[];
export function isSalesOrderBandField(id: SalesOrderPageField): id is SalesOrderField {
  return Object.hasOwn(salesOrderFields, id);
}
export type SalesOrderColumn = keyof typeof salesOrderColumns;
export type SalesOrderFieldBand = "headerFields" | "footerFields";
export type PrintRectangle = { x: number; y: number; width: number; height: number };
export type PrintMargins = { topMm: number; rightMm: number; bottomMm: number; leftMm: number };
export type PrintPaper = { widthMm: number; heightMm: number; margins?: PrintMargins };
export type PrintLabelHeight = "grow" | "shrink" | "both";
export const isPrintLabelHeight = (value: unknown): value is PrintLabelHeight => value === "grow" || value === "shrink" || value === "both";
export type PrintTextBox = { id: string; text: string; position: PrintRectangle; fitText?: true; autoHeight?: PrintLabelHeight; calculation?: PrintCalculation; binding?: PrintDataField; formula?: PrintFormula; formulaId?: SharedPrintFormulaId };
export const maxPrintTextBoxes = 20;
export const maxPrintTextLength = 200;
export type SalesOrderDesign = {
  version: 1; headerFields: SalesOrderField[]; footerFields: SalesOrderField[]; lineColumns: SalesOrderColumn[];
  positions?: Partial<Record<SalesOrderField, PrintRectangle>>;
  pagePositions?: Partial<Record<SalesOrderPageField, PrintRectangle>>;
  paper?: PrintPaper;
  hiddenFields?: RemovablePrintField[];
  valueOnlyFields?: SalesOrderPageField[];
  measureUnit?: PrintMeasureUnit;
  textBoxes?: PrintTextBox[];
  sharedFormulas?: SharedPrintFormula[];
  shapes?: PrintShape[];
  toolbox?: PrintToolboxItem[];
  hideDefaultTotalRules?: true;
  companyTitle?: string;
  rowsLayout?: PrintRowsLayout;
  fieldStyles?: PrintDocumentFieldStyles;
  namedStyles?: NamedPrintStyle[];
  styleLinks?: Record<string, string>;
  layerOrder?: string[];
  lockedComponents?: string[];
  componentGroups?: string[][];
  visibilityRules?: Record<string, PrintVisibilityRule>;
  rowGrouping?: PrintGroupField;
  innerRowGrouping?: PrintGroupField;
  groupSummary?: PrintSummary;
  repeatGroupHeader?: true;
  startGroupsOnNewPage?: true;
  keepGroupsTogether?: true;
  repeatGroupFooter?: true;
  groupFooterHidden?: true;
  invisibleComponents?: string[];
  pageNumbering?: PrintPageNumbering;
  repeatDocumentNumber?: true;
  continuationHeader?: PrintContinuationHeader;
  runningFooter?: string;
  pageBands?: PrintPageBands;
  vatDetail?: VatPrintDetail;
  fulfillmentDetail?: FulfillmentDetail;
  reservationDetail?: ReservationDetail;
  verticalRows?: VerticalPrint;
  allowSubtitleParameter?: true;
  pageBreaks?: PrintPageBreakSection[];
  crossBands?: CrossBand[];
  contentsPage?: PrintContentsPage;
  reportBands?: PrintReportBands;
  templateAppendix?: TemplateAppendix;
  approvedSources?: SourceSelection;
  approvedSourceRules?: SourceRules;
  sectionHeightsMm?: PrintSectionHeights;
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
export const minimumPrintPageWidth = (field?: SalesOrderPageField) => field && field !== "copyStatus" ? 1 : 6;
export const minimumPrintPageHeight = (paper: PrintPaper, field?: SalesOrderPageField) =>
  field && field !== "copyStatus" ? 1 : Math.max(3, Math.ceil(720 / printAreaMm(paper).heightMm));
const preciseBound = (value: number, min: number, max: number) =>
  Number.isFinite(value) ? roundPrintPercent(Math.min(max, Math.max(min, value))) : min;
const preciseBetween = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max + 1e-8
    && roundPrintPercent(value) === value;
function isPrecisePageRectangle(value: unknown, minWidth: number, minHeight: number): value is PrintRectangle {
  return isRecord(value) && exactKeys(value, ["x", "y", "width", "height"])
    && preciseBetween(value.x, 0, 100 - minWidth) && preciseBetween(value.y, 0, 100 - minHeight)
    && preciseBetween(value.width, minWidth, 100 - value.x) && preciseBetween(value.height, minHeight, 100 - value.y);
}
function isPageRectangle(value: unknown, paper: PrintPaper, field?: SalesOrderPageField): value is PrintRectangle {
  return isPrecisePageRectangle(value, minimumPrintPageWidth(field), minimumPrintPageHeight(paper, field));
}
function clampPreciseRectangle(value: PrintRectangle, minWidth: number, minHeight: number): PrintRectangle {
  const width = preciseBound(value.width, minWidth, 100), height = preciseBound(value.height, minHeight, 100);
  return { x: preciseBound(value.x, 0, 100 - width), y: preciseBound(value.y, 0, 100 - height), width, height };
}
export function clampPageRectangle(value: PrintRectangle, paper = defaultPrintPaper, field?: SalesOrderPageField): PrintRectangle {
  return clampPreciseRectangle(value, minimumPrintPageWidth(field), minimumPrintPageHeight(paper, field));
}
export function clampPrintLabelRectangle(value: PrintRectangle): PrintRectangle {
  return clampPreciseRectangle(value, 1, 1);
}
function isPrintLabelRectangle(value: unknown): value is PrintRectangle { return isPrecisePageRectangle(value, 1, 1); }
export type PrintResizeEdge = "left" | "right" | "top" | "bottom" | "corner" | "top-left" | "top-right" | "bottom-left";
export function printResizeAxes(edge: PrintResizeEdge) {
  return { left: edge.includes("left"), right: edge.includes("right") || edge === "corner",
    top: edge.includes("top"), bottom: edge.includes("bottom") || edge === "corner" };
}
export function resizePrintRectangle(start: PrintRectangle, edge: PrintResizeEdge, dx: number, dy: number,
  clamp: (rect: PrintRectangle) => PrintRectangle = clampPrintRectangle): PrintRectangle {
  const { left, right, top, bottom } = printResizeAxes(edge);
  const maxWidth = left ? start.x + start.width : 100 - start.x;
  const maxHeight = top ? start.y + start.height : 100 - start.y;
  const width = Math.min(maxWidth, Math.max(1, start.width + (left ? -dx : right ? dx : 0)));
  const height = Math.min(maxHeight, Math.max(1, start.height + (top ? -dy : bottom ? dy : 0)));
  const sized = clamp({ ...start, width, height });
  // A minimum-size constraint (for example a barcode) may require more room.
  // Do not move the stationary edge to make an otherwise impossible resize fit.
  if (sized.width > maxWidth + 1e-8 || sized.height > maxHeight + 1e-8) return start;
  return clamp({ ...sized, x: left ? start.x + start.width - sized.width : start.x,
    y: top ? start.y + start.height - sized.height : start.y });
}
export type PrintAlignment = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";
export function alignPrintRectangles(rectangles: readonly PrintRectangle[], alignment: PrintAlignment, paper = defaultPrintPaper,
  fields: readonly (SalesOrderPageField | undefined)[] = []) {
  if (rectangles.length < 2) return rectangles.map(rect => ({ ...rect }));
  const left = Math.min(...rectangles.map(rect => rect.x));
  const right = Math.max(...rectangles.map(rect => rect.x + rect.width));
  const top = Math.min(...rectangles.map(rect => rect.y));
  const bottom = Math.max(...rectangles.map(rect => rect.y + rect.height));
  return rectangles.map((rect, index) => {
    const clamp = (value: PrintRectangle) => clampPageRectangle(value, paper, fields[index]);
    switch (alignment) {
      case "left": return clamp({ ...rect, x: left });
      case "hcenter": return clamp({ ...rect, x: Math.round((left + right - rect.width) / 2) });
      case "right": return clamp({ ...rect, x: right - rect.width });
      case "top": return clamp({ ...rect, y: top });
      case "vcenter": return clamp({ ...rect, y: Math.round((top + bottom - rect.height) / 2) });
      case "bottom": return clamp({ ...rect, y: bottom - rect.height });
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
const optionalKeys = ["measureUnit", "positions", "pagePositions", "paper", "companyTitle", "hiddenFields", "valueOnlyFields", "textBoxes", "sharedFormulas", "rowsLayout", "fieldStyles", "namedStyles", "styleLinks", "sectionHeightsMm", "shapes", "toolbox", "hideDefaultTotalRules", "layerOrder", "lockedComponents", "componentGroups", "pageNumbering", "repeatDocumentNumber", "continuationHeader", "runningFooter", "pageBands", "vatDetail", "fulfillmentDetail", "reservationDetail", "verticalRows", "allowSubtitleParameter", "pageBreaks", "crossBands", "contentsPage", "reportBands", "templateAppendix", "approvedSources", "approvedSourceRules", "visibilityRules", "rowGrouping", "innerRowGrouping", "groupSummary", "repeatGroupHeader", "startGroupsOnNewPage", "keepGroupsTogether", "repeatGroupFooter", "groupFooterHidden", "invisibleComponents"];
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
  if (keys.includes("sectionHeightsMm") && !validPrintSectionHeights(design.sectionHeightsMm)) return false;
  if (keys.includes("companyTitle") &&
    (typeof design.companyTitle !== "string" || !design.companyTitle.trim() || design.companyTitle.length > 200 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(design.companyTitle))) return false;
  if (keys.includes("positions") && (!isRecord(design.positions) ||
    !Object.entries(design.positions).every(([id, rectangle]) =>
      fields.includes(id as SalesOrderField) && isPrintRectangle(rectangle)))) return false;
  if (keys.includes("pagePositions") && (!isRecord(design.pagePositions) ||
    !Object.entries(design.pagePositions).every(([id, rectangle]) =>
      salesOrderPageFieldIds.includes(id as SalesOrderPageField) && !fields.includes(id as SalesOrderField) && isPageRectangle(rectangle, design.paper ?? defaultPrintPaper, id as SalesOrderPageField)))) return false;
  if (keys.includes("valueOnlyFields") && (!Array.isArray(design.valueOnlyFields)
    || new Set(design.valueOnlyFields).size !== design.valueOnlyFields.length
    || !design.valueOnlyFields.every(id => typeof id === "string" && Object.hasOwn(design.pagePositions ?? {}, id)))) return false;
  if (keys.includes("measureUnit") && design.measureUnit !== "mm" && design.measureUnit !== "px") return false;
  if (keys.includes("hideDefaultTotalRules") && design.hideDefaultTotalRules !== true) return false;
  if (keys.includes("shapes") && (!validPrintShapes(design.shapes, position => isPageRectangle(position, design.paper ?? defaultPrintPaper))
    || design.shapes.some(shape => shape.totalAnchor) && !design.hideDefaultTotalRules)) return false;
  if (keys.includes("toolbox") && !validPrintToolbox(design.toolbox, value => isPageRectangle(value, design.paper ?? defaultPrintPaper))) return false;
  if (keys.includes("sharedFormulas") && !validSharedPrintFormulas(design.sharedFormulas)) return false;
  if (keys.includes("textBoxes")) {
    const boxes = design.textBoxes;
    const exactBoxKeys = (box: Record<string, unknown>, keys: string[]) =>
      Object.hasOwn(box, "fitText") ? box.fitText === true && exactKeys(box, [...keys, "fitText"])
        : Object.hasOwn(box, "autoHeight") ? isPrintLabelHeight(box.autoHeight) && exactKeys(box, [...keys, "autoHeight"]) : exactKeys(box, keys);
    if (!Array.isArray(boxes) || boxes.length > maxPrintTextBoxes || !boxes.every(box =>
      isRecord(box) && (Object.hasOwn(box, "formulaId")
        ? exactBoxKeys(box, ["id", "text", "position", "formulaId"]) && isSharedPrintFormulaId(box.formulaId) && design.sharedFormulas?.some(field => field.id === box.formulaId)
        : Object.hasOwn(box, "formula")
        ? exactBoxKeys(box, ["id", "text", "position", "formula"]) && isPrintFormula(box.formula)
        : Object.hasOwn(box, "calculation") ? exactBoxKeys(box, ["id", "text", "position", "calculation"]) && isPrintCalculation(box.calculation)
        : Object.hasOwn(box, "binding")
          ? exactBoxKeys(box, ["id", "text", "position", "binding"]) && isPrintDataField(box.binding)
          : exactBoxKeys(box, ["id", "text", "position"]))
      && typeof box.id === "string" && /^text-(?:[1-9]|1[0-9]|20)$/.test(box.id)
      && typeof box.text === "string" && box.text.length <= maxPrintTextLength && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(box.text)
      && isPrintLabelRectangle(box.position))
      || new Set(boxes.map(box => box.id)).size !== boxes.length) return false;
  }
  if (!validPrintPanelMembers(design as SalesOrderDesign)) return false;
  if (keys.includes("fieldStyles") && (!isRecord(design.fieldStyles)
    || !Object.entries(design.fieldStyles).every(([id, style]) => id !== "copyStatus"
      && (Object.hasOwn(salesOrderPageFields, id) || design.textBoxes?.some(box => box.id === id))
      && validPrintDocumentStyle(style)))) return false;
  if (!validNamedPrintStyles(design, id => id !== "copyStatus" &&
    (Object.hasOwn(salesOrderPageFields, id) || design.textBoxes?.some(box => box.id === id) === true))) return false;
  if (keys.includes("layerOrder")) {
    const layers = design.layerOrder;
    const allowed = defaultPrintLayerIds(design as SalesOrderDesign);
    if (!Array.isArray(layers) || layers.length < 2 || layers.length > allowed.length
      || new Set(layers).size !== layers.length || !layers.every(id => allowed.includes(id))) return false;
  }
  if (keys.includes("lockedComponents")) {
    const locks = design.lockedComponents;
    const allowed = defaultPrintLayerIds(design as SalesOrderDesign);
    if (!Array.isArray(locks) || !locks.length || locks.length > allowed.length
      || new Set(locks).size !== locks.length || !locks.every(id => allowed.includes(id))) return false;
  }
  if (keys.includes("groupFooterHidden") && (design.groupFooterHidden !== true || !isPrintGroupField(design.rowGrouping))) return false;
  if (keys.includes("repeatGroupFooter") && (design.repeatGroupFooter !== true || !isPrintGroupField(design.rowGrouping) || design.groupFooterHidden)) return false;
  if (keys.includes("keepGroupsTogether") && (design.keepGroupsTogether !== true || !isPrintGroupField(design.rowGrouping))) return false;
  if (keys.includes("startGroupsOnNewPage") && (design.startGroupsOnNewPage !== true || !isPrintGroupField(design.rowGrouping))) return false;
  if (keys.includes("repeatGroupHeader") && (design.repeatGroupHeader !== true || !isPrintGroupField(design.rowGrouping))) return false;
  if (keys.includes("groupSummary") && (!isPrintGroupField(design.rowGrouping) || !isPrintSummary(design.groupSummary))) return false;
  if (keys.includes("innerRowGrouping") && (!isPrintGroupField(design.rowGrouping) || !isPrintGroupField(design.innerRowGrouping)
    || design.innerRowGrouping === design.rowGrouping)) return false;
  if (keys.includes("rowGrouping") && !isPrintGroupField(design.rowGrouping)) return false;
  if (keys.includes("invisibleComponents")) {
    const ids = design.invisibleComponents;
    if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length || !ids.every(id => typeof id === "string" && canHidePrintComponent(design as SalesOrderDesign, id))) return false;
  }
  if (keys.includes("visibilityRules") && !validPrintVisibility(design as SalesOrderDesign, design.visibilityRules)) return false;
  if (keys.includes("templateAppendix") && !validTemplateAppendix(design.templateAppendix)) return false;
  if (keys.includes("approvedSources") && !isApprovedSourceSelection(design.approvedSources)) return false;
  if (keys.includes("approvedSourceRules") && !validSourceRules(design.approvedSourceRules, design.approvedSources as SourceSelection | undefined)) return false;
  if (keys.includes("reportBands") && !validReportBands(design.reportBands)) return false;
  if (keys.includes("contentsPage") && !validPrintContentsPage(design.contentsPage)) return false;
  if (keys.includes("crossBands") && !validCrossBands(design.crossBands)) return false;
  if (keys.includes("pageBreaks") && !validPrintPageBreaks(design.pageBreaks)) return false;
  if (keys.includes("allowSubtitleParameter") && design.allowSubtitleParameter !== true) return false;
  if (keys.includes("verticalRows") && !validVerticalPrint(design.verticalRows, design.paper)) return false;
  if (keys.includes("fulfillmentDetail") && !validFulfillmentDetail(design.fulfillmentDetail)) return false;
  if (keys.includes("reservationDetail") && !validReservationDetail(design.reservationDetail)) return false;
  if (keys.includes("vatDetail") && !validVatPrintDetail(design.vatDetail)) return false;
  if (keys.includes("pageBands") && !validPageBands(design.pageBands, design.paper)) return false;
  if (keys.includes("runningFooter") && (!validRunningFooter(design.runningFooter)
    || printPaperMargins(design.paper).bottomMm < minRunningFooterMarginMm)) return false;
  if (keys.includes("continuationHeader") && (!validPrintContinuationHeader(design.continuationHeader)
    || printPaperMargins(design.paper).topMm < minRunningHeaderMarginMm)) return false;
  if (keys.includes("repeatDocumentNumber") && (design.repeatDocumentNumber !== true
    || printPaperMargins(design.paper).topMm < minRunningHeaderMarginMm)) return false;
  if (keys.includes("pageNumbering") && (!isPrintPageNumbering(design.pageNumbering)
    || printPaperMargins(design.paper).bottomMm < minPageNumberMarginMm)) return false;
  if (keys.includes("componentGroups") && !validPrintGroups(design as SalesOrderDesign)) return false;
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
