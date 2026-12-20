import { printCrossTabCss, renderPrintCrossTab, validPrintCrossTab, type PrintCrossTab } from "./printCrossTab";
import { printSparklineCss, renderPrintSparkline, validPrintSparkline, type PrintSparkline } from "./printSparkline";
import { printGaugeCss, renderPrintGauge, validPrintGauge, type PrintGauge } from "./printGauge";
import { printChartCss, renderPrintChart, validPrintChart, type PrintChart } from "./printChart";
import { validPrintPanelOptions, type PrintPanel } from "./printPanel";
import { renderPrintRichText, samePrintRichRuns, validPrintRichRuns, type PrintRichText } from "./printRichText";
import { characterCombValue, renderPrintCharacterComb, validPrintCharacterComb, type PrintCharacterComb } from "./printCharacterComb";
import { isPrintPageInfoFormat, printPageInfoFormats, type PrintPageInfoFormat } from "./printPageNumbering";
import { isPrintDataField, type PrintDataField } from "./printDataFields";
import { printPaddingSides, validPrintDocumentStyle, type PrintDocumentStyle } from "./printDocumentFieldStyle";
import { printTableStyle } from "./printRowsLayout";
import type { PrintRectangle } from "./salesOrderDesign";
import { minToolboxBarcodeHeightMm, minToolboxBarcodeWidthMm, renderToolboxBarcode } from "./printToolboxBarcode";

export const printToolboxLabels = { table: "Tablo", picture: "Görsel", check: "Onay kutusu", barcode: "Barkod", pageInfo: "Sayfa Bilgisi", characterComb: "Karakter Kutuları", richText: "Zengin Metin", panel: "Panel", chart: "Grafik", gauge: "Gösterge", sparkline: "Mini Grafik", crossTab: "Çapraz Tablo" } as const;
export type PrintToolboxKind = keyof typeof printToolboxLabels;
type Base = { id: string; position: PrintRectangle };
export type PrintToolboxTable = Base & { type: "table"; cells: string[][]; bindings?: string[][]; cellWidths?: number[][]; cellStyles?: (PrintDocumentStyle | null)[][] };
export type PrintToolboxItem = PrintToolboxTable | PrintCharacterComb | PrintRichText | PrintPanel | PrintChart | PrintGauge | PrintSparkline | PrintCrossTab | (Base & (
  { type: "picture"; source: "logo" | "image"; dataUrl?: string }
  | { type: "check"; source: "project" | "hasLines" | "delivered" }
  | { type: "barcode"; source: "documentNo" | "firstStockCode" }
  | { type: "pageInfo"; source: PrintPageInfoFormat }
));

export function newPrintToolboxItem(id: string, type: PrintToolboxKind, position: PrintRectangle): PrintToolboxItem {
  if (type === "table") return { id, type, position, cells: [["", ""], ["", ""]] };
  if (type === "picture") return { id, type, position, source: "logo" };
  if (type === "check") return { id, type, position, source: "project" };
  if (type === "pageInfo") return { id, type, position, source: "pageTotal" };
  if (type === "characterComb") return { id, type, position, source: "documentNo", columns: 16, rows: 1, gapXmm: 0, gapYmm: 0, fontPt: 9 };
  if (type === "richText") return { id, type, position, runs: [{ text: "" }] };
  if (type === "panel") return { id, type, position, members: [], border: true };
  if (type === "chart") return { id, type, position, groupBy: "stockCode", measure: "gross", maxCategories: 6 };
  if (type === "gauge") return { id, type, position, measure: "grandTotal", target: "1000", currency: "TRY" };
  if (type === "sparkline") return { id, type, position, measure: "gross", pointLimit: 30, highlights: true };
  if (type === "crossTab") return { id, type, position, rowBy: "stockCode", measure: "gross", rowLimit: 7, columnLimit: 5, showTotals: true };
  return { id, type, position, source: "documentNo" };
}

export type PrintTableInsert = "rowAbove" | "rowBelow" | "columnLeft" | "columnRight" | "cell";
export const printTableWidthUnits = 1000;
export const minimumPrintCellUnits = 50;
const maxPrintTableTracks = 4;
const validTableCell = (cells: readonly (readonly unknown[])[], row: number, column: number) =>
  Number.isInteger(row) && Number.isInteger(column) && row >= 0 && column >= 0 && column < (cells[row]?.length ?? 0);
const insertAt = <T>(row: readonly T[], at: number, value: T) => [...row.slice(0, at), value, ...row.slice(at)];
const removeAt = <T>(row: readonly T[], at: number) => row.filter((_, index) => index !== at);
export function defaultPrintTableWidths(count: number): number[] {
  return Array.from({ length: count }, (_, index) => Math.floor((index + 1) * printTableWidthUnits / count) - Math.floor(index * printTableWidthUnits / count));
}
export function printTableWidths(table: PrintToolboxTable, row: number): number[] {
  return table.cellWidths?.[row] ?? defaultPrintTableWidths(table.cells[row]?.length ?? 0);
}
const sameWidths = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((value, index) => value === b[index]);
function withPrintTableWidths(table: PrintToolboxTable, widths: number[][]): PrintToolboxTable {
  const next = { ...table };
  const rectangular = table.cells.every(row => row.length === table.cells[0].length);
  if (rectangular && widths.every(row => sameWidths(row, defaultPrintTableWidths(row.length)))) delete next.cellWidths;
  else next.cellWidths = widths;
  return next;
}
/** The context "Hücre ekle" command splits only the clicked row and preserves its content and binding. */
function insertPrintTableCells<T>(cells: T[][], row: number, column: number, where: PrintTableInsert, empty: T): T[][] | null {
  if (!validTableCell(cells, row, column)) return null;
  if (where === "rowAbove" || where === "rowBelow") {
    if (cells.length >= maxPrintTableTracks) return null;
    return insertAt(cells, row + Number(where === "rowBelow"), Array<T>(cells[row].length).fill(empty));
  }
  if (where === "cell") {
    if (cells[row].length >= maxPrintTableTracks) return null;
    return cells.map((current, index) => index === row ? insertAt(current, column, empty) : current);
  }
  if (cells.some(current => current.length >= maxPrintTableTracks)) return null;
  return cells.map(current => insertAt(current, Math.min(current.length, column + Number(where === "columnRight")), empty));
}

export function deletePrintTableTrack<T>(cells: readonly T[][], axis: "row" | "column", index: number): T[][] | null {
  if (!Number.isInteger(index) || index < 0) return null;
  if (axis === "row") return cells.length > 1 && index < cells.length ? removeAt(cells, index) : null;
  if (!cells.some(row => index < row.length) || cells.some(row => index < row.length && row.length < 2)) return null;
  return cells.map(row => removeAt(row, index));
}
export function insertPrintTablePart(table: PrintToolboxTable, row: number, column: number, where: PrintTableInsert): PrintToolboxTable | null {
  const cells = insertPrintTableCells(table.cells, row, column, where, "");
  if (!cells) return null;
  const next: PrintToolboxTable = { ...table, cells };
  if (table.bindings) next.bindings = insertPrintTableCells(table.bindings, row, column, where, "") ?? [];
  if (table.cellStyles) next.cellStyles = insertPrintTableCells(table.cellStyles, row, column, where, null) ?? [];
  const widths = table.cells.map((_, i) => printTableWidths(table, i));
  if (where === "cell") {
    const width = widths[row][column];
    if (width < 2 * minimumPrintCellUnits) return null;
    const left = Math.floor(width / 2);
    widths[row] = [...widths[row].slice(0, column), left, width - left, ...widths[row].slice(column + 1)];
  } else if (where === "rowAbove" || where === "rowBelow") {
    widths.splice(row + Number(where === "rowBelow"), 0, [...widths[row]]);
  } else {
    for (let r = 0; r < widths.length; r++) {
      const selected = Math.min(column, widths[r].length - 1);
      const width = widths[r][selected];
      if (width < 2 * minimumPrintCellUnits) return null;
      const left = Math.floor(width / 2);
      widths[r] = [...widths[r].slice(0, selected), left, width - left, ...widths[r].slice(selected + 1)];
    }
  }
  return withPrintTableWidths(next, widths);
}
export function deletePrintTablePart(table: PrintToolboxTable, axis: "row" | "column", index: number): PrintToolboxTable | null {
  const cells = deletePrintTableTrack(table.cells, axis, index);
  if (!cells) return null;
  const next: PrintToolboxTable = { ...table, cells };
  if (table.bindings) next.bindings = deletePrintTableTrack(table.bindings, axis, index) ?? [];
  if (table.cellStyles) next.cellStyles = deletePrintTableTrack(table.cellStyles, axis, index) ?? [];
  if (next.cellStyles && !next.cellStyles.some(row => row.some(Boolean))) delete next.cellStyles;
  const widths = table.cells.map((_, row) => printTableWidths(table, row));
  const nextWidths = axis === "row" ? removeAt(widths, index) : widths.map(row => {
    if (index >= row.length) return row;
    const neighbor = index + 1 < row.length ? index + 1 : index - 1;
    return removeAt(row.map((width, i) => i === neighbor ? width + row[index] : width), index);
  });
  return withPrintTableWidths(next, nextWidths);
}
export type PrintTableCellOperation = "mergeLeft" | "mergeRight" | "split";
export function changePrintTableCell(table: PrintToolboxTable, row: number, column: number, operation: PrintTableCellOperation): PrintToolboxTable | null {
  if (!validTableCell(table.cells, row, column)) return null;
  const widths = table.cells.map((_, r) => printTableWidths(table, r));
  const rowWidths = widths[row];
  let edit: <T>(values: T[], empty: T) => T[];
  if (operation === "split") {
    const source = rowWidths[column];
    if (rowWidths.length >= maxPrintTableTracks || source < 2 * minimumPrintCellUnits) return null;
    const left = Math.floor(source / 2);
    widths[row] = [...rowWidths.slice(0, column), left, source - left, ...rowWidths.slice(column + 1)];
    edit = (values, empty) => insertAt(values, column + 1, empty);
  } else {
    const neighbor = column + (operation === "mergeLeft" ? -1 : 1);
    if (!validTableCell(table.cells, row, neighbor)
      || table.cells[row][neighbor] !== "" || table.bindings?.[row]?.[neighbor]
      || Object.keys(table.cellStyles?.[row]?.[neighbor] ?? {}).length) return null;
    widths[row] = removeAt(rowWidths.map((width, index) => index === column ? width + rowWidths[neighbor] : width), neighbor);
    edit = values => removeAt(values, neighbor);
  }
  const modify = <T,>(rows: T[][], empty: T) => rows.map((values, r) => r === row ? edit(values, empty) : values);
  const next: PrintToolboxTable = { ...table, cells: modify(table.cells, "") };
  if (table.bindings) next.bindings = modify(table.bindings, "");
  if (table.cellStyles) next.cellStyles = modify(table.cellStyles, null);
  return withPrintTableWidths(next, widths);
}
export function alignPrintTableCellStyles(table: PrintToolboxTable, cells: string[][], change?: { row: number; column: number; style?: PrintDocumentStyle }) {
  const next = { ...table, cells };
  const styles = cells.map((row, r) => row.map((_, c) =>
    change?.row === r && change.column === c
      ? change.style && Object.keys(change.style).length ? change.style : null
      : table.cellStyles?.[r]?.[c] ?? null));
  if (styles.some(row => row.some(Boolean))) next.cellStyles = styles;
  else delete next.cellStyles;
  return next;
}

export type PrintTableCellAddress = { row: number; column: number };
export type PrintTableReorder = "cellLeft" | "cellRight" | "rowUp" | "rowDown";

/** Move the selected cell or its entire row without losing any of the cell's presentation or data. */
export function reorderPrintTablePart(table: PrintToolboxTable, cell: PrintTableCellAddress, direction: PrintTableReorder):
  { table: PrintToolboxTable; cell: PrintTableCellAddress } | null {
  const { row, column } = cell;
  if (!validTableCell(table.cells, row, column)) return null;
  const target = direction === "rowUp" || direction === "rowDown"
    ? { row: row + (direction === "rowUp" ? -1 : 1), column }
    : { row, column: column + (direction === "cellLeft" ? -1 : 1) };
  const moveRow = target.row !== row;
  // The adjacent row can have fewer cells; the selected cell still exists after the whole row moves.
  if (moveRow ? target.row < 0 || target.row >= table.cells.length : !validTableCell(table.cells, row, target.column)) return null;
  const swap = <T,>(values: T[], from: number, to: number) =>
    values.map((value, index) => index === from ? values[to] : index === to ? values[from] : value);
  const move = <T,>(rows: T[][]): T[][] => moveRow
    ? swap(rows, row, target.row)
    : rows.map((values, index) => index === row ? swap(values, column, target.column) : values);
  const next: PrintToolboxTable = { ...table, cells: move(table.cells) };
  if (table.bindings) next.bindings = move(table.bindings);
  if (table.cellStyles) next.cellStyles = move(table.cellStyles);
  return { table: withPrintTableWidths(next, move(table.cells.map((_, i) => printTableWidths(table, i)))), cell: target };
}
export function printTableCellRange(table: PrintToolboxTable, first: PrintTableCellAddress, last: PrintTableCellAddress): PrintTableCellAddress[] {
  const horizontalBounds = ({ row, column }: PrintTableCellAddress) => {
    const widths = printTableWidths(table, row);
    const start = widths.slice(0, column).reduce((sum, width) => sum + width, 0);
    return [start, start + widths[column]] as const;
  };
  if (![first, last].every(cell => validTableCell(table.cells, cell.row, cell.column))) return [];
  const a = horizontalBounds(first), b = horizontalBounds(last);
  const left = Math.min(a[0], b[0]), right = Math.max(a[1], b[1]);
  const top = Math.min(first.row, last.row), bottom = Math.max(first.row, last.row);
  return table.cells.flatMap((cells, row) => row >= top && row <= bottom
    ? cells.flatMap((_, column) => {
      const [start, end] = horizontalBounds({ row, column });
      return start < right && end > left ? [{ row, column }] : [];
    }) : []);
}
export function applyPrintTableCellStyles(table: PrintToolboxTable, cells: readonly PrintTableCellAddress[],
  edit: (style: PrintDocumentStyle) => PrintDocumentStyle): PrintToolboxTable {
  const keys = new Set(cells.filter(cell => validTableCell(table.cells, cell.row, cell.column)).map(cell => cell.row + ":" + cell.column));
  if (!keys.size) return table;
  const cellStyles = table.cells.map((row, r) => row.map((_, c) => {
    const current = table.cellStyles?.[r]?.[c] ?? null;
    if (!keys.has(r + ":" + c)) return current;
    const updated = edit({ ...current });
    return Object.keys(updated).length ? updated : null;
  }));
  const next = { ...table };
  if (cellStyles.some(row => row.some(Boolean))) next.cellStyles = cellStyles; else delete next.cellStyles;
  return next;
}

export function resizePrintTableBoundary(table: PrintToolboxTable, row: number, leftColumn: number, requestedDelta: number): PrintToolboxTable {
  if (!Number.isFinite(requestedDelta) || !validTableCell(table.cells, row, leftColumn + 1) || leftColumn < 0) return table;
  const widths = table.cells.map((_, i) => printTableWidths(table, i));
  const [left, right] = widths[row].slice(leftColumn, leftColumn + 2);
  const delta = Math.max(minimumPrintCellUnits - left, Math.min(right - minimumPrintCellUnits, Math.round(requestedDelta)));
  if (!delta) return table;
  widths[row] = widths[row].map((width, i) => i === leftColumn ? width + delta : i === leftColumn + 1 ? width - delta : width);
  return withPrintTableWidths(table, widths);
}

export function validPrintToolboxImage(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 100000) return false;
  const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!m || m[0] !== value) return false;
  let raw: string;
  try { raw = atob(m[2]!); if (btoa(raw) !== m[2]) return false; } catch { return false; }
  const b = (i: number) => raw.charCodeAt(i);
  const u16 = (i: number) => b(i) * 256 + b(i + 1);
  const valid = (x: number, y: number) => Number.isInteger(x) && Number.isInteger(y) && Math.min(x, y) >= 1 && Math.max(x, y) <= 2048;
  if (m[1] === "png") {
    const u32 = (i: number) => u16(i) * 65536 + u16(i + 2);
    if (raw.length < 57 || !raw.startsWith("\x89PNG\r\n\x1A\n") || u32(8) !== 13 || raw.slice(12, 16) !== "IHDR" || !valid(u32(16), u32(20))) return false;
    let hasData = false;
    for (let i = 33; i <= raw.length - 12;) {
      const n = u32(i);
      if (n > raw.length - i - 12) return false;
      const chunk = raw.slice(i + 4, i + 8);
      i += n + 12;
      if (chunk === "IDAT" && n > 0) hasData = true;
      else if (chunk === "IEND") return hasData && n === 0 && i === raw.length;
    }
    return false;
  }
  if (raw.length < 20 || b(0) !== 255 || b(1) !== 216 || b(raw.length - 2) !== 255 || b(raw.length - 1) !== 217) return false;
  let hasFrame = false;
  for (let i = 2; i < raw.length - 2;) {
    if (b(i++) !== 255) return false;
    while (i < raw.length && b(i) === 255) i++;
    if (i >= raw.length - 4) return false;
    const kind = b(i++);
    const length = u16(i);
    if (length < 2 || length > raw.length - i - 2) return false;
    if ([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(kind)) {
      if (hasFrame || length < 11 || !valid(u16(i + 5), u16(i + 3))) return false;
      hasFrame = true;
    }
    if (kind === 218) return hasFrame && length >= 6 && i + length < raw.length - 2;
    i += length;
  }
  return false;
}

const validCell = (value: unknown) => typeof value === "string" && value.length <= 60 && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value);
export function validPrintToolbox(value: unknown, validPosition: (value: unknown) => boolean): value is PrintToolboxItem[] {
  if (!Array.isArray(value) || value.length > 12) return false;
  const ids = new Set<string>();
  let imageChars = 0;
  return value.every(item => {
    if (!item || typeof item !== "object" || Array.isArray(item)
      || !Object.hasOwn(item, "id") || !Object.hasOwn(item, "type") || !Object.hasOwn(item, "position")
      || typeof item.id !== "string" || !/^tool-(?:[1-9]|1[012])$/.test(item.id) || ids.has(item.id)
      || !validPosition(item.position)) return false;
    ids.add(item.id);
    const exact = (...keys: string[]) => Object.keys(item).length === keys.length + 3 && keys.every(key => Object.hasOwn(item, key));
    if (item.type === "table") {
      const rows = item.cells;
      const bindings = item.bindings;
      const cellWidths = item.cellWidths;
      const cellStyles = item.cellStyles;
      const hasStyles = Object.hasOwn(item, "cellStyles");
      const hasWidths = Object.hasOwn(item, "cellWidths"), hasBindings = Object.hasOwn(item, "bindings");
      if (!exact("cells", ...(hasBindings ? ["bindings"] : []), ...(hasWidths ? ["cellWidths"] : []), ...(hasStyles ? ["cellStyles"] : []))
        || !Array.isArray(rows) || rows.length < 1 || rows.length > maxPrintTableTracks
        || !rows.every(row => Array.isArray(row) && row.length >= 1 && row.length <= maxPrintTableTracks && row.every(validCell))) return false;
      if (hasBindings && (!Array.isArray(bindings) || bindings.length !== rows.length || !bindings.every((row: unknown, index: number) =>
        Array.isArray(row) && row.length === rows[index].length && row.every(value => value === "" || isPrintDataField(value))))) return false;
      if (hasStyles && (!Array.isArray(cellStyles) || cellStyles.length !== rows.length || !cellStyles.every((row: unknown, index: number) =>
        Array.isArray(row) && row.length === rows[index].length && row.every(value => value === null || validPrintDocumentStyle(value))))) return false;
      return hasWidths ? Array.isArray(cellWidths) && cellWidths.length === rows.length && cellWidths.every((row: unknown, index: number) =>
        Array.isArray(row) && row.length === rows[index].length && row.every(width => Number.isInteger(width) && width >= minimumPrintCellUnits && width <= printTableWidthUnits)
        && row.reduce((sum: number, width: number) => sum + width, 0) === printTableWidthUnits)
        : rows.every(row => row.length === rows[0].length);
    }
    if (item.type === "picture") {
      if (item.source !== "logo" && item.source !== "image") return false;
      if (!Object.hasOwn(item, "dataUrl")) return item.source === "logo" && exact("source");
      if (!exact("source", "dataUrl") || !validPrintToolboxImage(item.dataUrl)) return false;
      imageChars += item.dataUrl.length;
      return imageChars <= 200000;
    }
    if (item.type === "check") return exact("source") && ["project", "hasLines", "delivered"].includes(item.source);
    if (item.type === "pageInfo") return exact("source") && isPrintPageInfoFormat(item.source);
    if (item.type === "characterComb") return exact("source", "columns", "rows", "gapXmm", "gapYmm", "fontPt", ...(item.source === "text" ? ["text"] : []))
      && validPrintCharacterComb(item);
    if (item.type === "richText") return exact("runs") && validPrintRichRuns(item.runs);
    if (item.type === "panel") return exact("members", "border", ...(Object.hasOwn(item, "fill") ? ["fill"] : [])) && validPrintPanelOptions(item);
    if (item.type === "chart") return exact("groupBy", "measure", "maxCategories", ...(Object.hasOwn(item, "color") ? ["color"] : [])) && validPrintChart(item);
    if (item.type === "gauge") return exact("measure", "target", "currency", ...(Object.hasOwn(item, "color") ? ["color"] : [])) && validPrintGauge(item);
    if (item.type === "sparkline") return exact("measure", "pointLimit", "highlights", ...(Object.hasOwn(item, "color") ? ["color"] : [])) && validPrintSparkline(item);
    if (item.type === "crossTab") return exact("rowBy", "measure", "rowLimit", "columnLimit", "showTotals") && validPrintCrossTab(item);
    return item.type === "barcode" && exact("source") && ["documentNo", "firstStockCode"].includes(item.source);
  });
}

const cellStyleEcho = (styles: PrintToolboxTable["cellStyles"]) => JSON.stringify(styles?.map(row => row.map(style =>
  style === null ? null : Object.entries(style).sort(([a], [b]) => a.localeCompare(b)))));

// Compare echoed API content without depending on JSON property ordering.
export function samePrintToolbox(saved: readonly PrintToolboxItem[] | undefined, requested: readonly PrintToolboxItem[] | undefined) {
  return (saved?.length ?? 0) === (requested?.length ?? 0) && (requested ?? []).every((item, index) => {
    const match = saved?.[index];
    if (!match || item.id !== match.id || item.type !== match.type
      || (["x", "y", "width", "height"] as const).some(key => item.position[key] !== match.position[key])) return false;
    if (item.type === "table" && match.type === "table") return JSON.stringify(item.cells) === JSON.stringify(match.cells)
      && JSON.stringify(item.bindings) === JSON.stringify(match.bindings)
      && JSON.stringify(item.cellWidths) === JSON.stringify(match.cellWidths)
      && cellStyleEcho(item.cellStyles) === cellStyleEcho(match.cellStyles);
    if (item.type === "picture" && match.type === "picture") return item.source === match.source && item.dataUrl === match.dataUrl;
    if (item.type === "characterComb" && match.type === "characterComb") return item.source === match.source && item.text === match.text
      && (["columns", "rows", "gapXmm", "gapYmm", "fontPt"] as const).every(key => item[key] === match[key]);
    if (item.type === "richText" && match.type === "richText") return samePrintRichRuns(item.runs, match.runs);
    if (item.type === "panel" && match.type === "panel") return item.border === match.border && item.fill === match.fill
      && item.members.length === match.members.length && item.members.every((id, i) => id === match.members[i]);
    if (item.type === "chart" && match.type === "chart") return item.groupBy === match.groupBy && item.measure === match.measure
      && item.maxCategories === match.maxCategories && item.color === match.color;
    if (item.type === "gauge" && match.type === "gauge") return item.measure === match.measure && item.currency === match.currency
      && item.target === match.target && item.color === match.color;
    if (item.type === "sparkline" && match.type === "sparkline") return item.measure === match.measure && item.pointLimit === match.pointLimit
      && item.highlights === match.highlights && item.color === match.color;
    if (item.type === "crossTab" && match.type === "crossTab") return item.rowBy === match.rowBy && item.measure === match.measure
      && item.rowLimit === match.rowLimit && item.columnLimit === match.columnLimit && item.showTotals === match.showTotals;
    return "source" in item && "source" in match && item.source === match.source;
  });
}
const esc = (value: string) => value.replace(/[&<>"']/g, x => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[x]!);
type ToolboxRecord = { code: string; project: string; status: string; lines: readonly { item: string; unit?: string; groupAmount?: number; lineTaxAmount?: number }[];
  hasProject?: boolean; currency?: string; hasPrices?: boolean; formulaAmounts?: Partial<Record<"subtotal" | "grandTotal", number>> };
const checkBinding = {
  project: { label:"Proje var", test: (r: ToolboxRecord) => r.hasProject ?? !!r.project.trim() },
  hasLines: { label:"Sipariş satırı var", test: (r: ToolboxRecord) => r.lines.length > 0 },
  delivered: { label:"Tamamıyla sevk edildi", test: (r: ToolboxRecord) => ["fulfilled","delivered"].includes(r.status.trim().toLowerCase()) },
};
export const toolboxBarcodeValue = (source: "documentNo" | "firstStockCode", record: Pick<ToolboxRecord, "code" | "lines">) =>
  source === "documentNo" ? record.code : record.lines[0]?.item ?? "";
function toolboxCellStyle(raw: unknown, row: number, column: number) {
  if (!validPrintDocumentStyle(raw) || !Object.keys(raw).length) return "";
  const styledBorder = raw.borderPt !== undefined || raw.borderColor !== undefined || raw.borderStyle !== undefined;
  const style: PrintDocumentStyle = styledBorder && !raw.edges
    ? { ...raw, edges: [...(row === 0 ? ["top" as const] : []), "right", "bottom", ...(column === 0 ? ["left" as const] : [])] }
    : raw;
  return [printTableStyle(style), ...printPaddingSides.map(side => {
    const value = style["padding" + side + "Mm" as keyof PrintDocumentStyle];
    return value === undefined ? "" : "padding-" + side.toLowerCase() + ":" + value + "mm";
  }), style.vertical && "align-items:" + { top: "flex-start", middle: "center", bottom: "flex-end" }[style.vertical]]
    .filter(Boolean).join(";");
}
export function renderPrintToolboxItem(item: PrintToolboxItem, record: ToolboxRecord, pageEditor: boolean, paperWidthMm: number, paperHeightMm?: number, resolveField?: (field: PrintDataField) => string): string {
  const { x, y, width, height } = item.position;
  const label = printToolboxLabels[item.type];
  let content = "";
  if (item.type === "table") {
    const grid = !!(item.cellWidths || item.cellStyles);
    content = '<table aria-label="Serbest tablo"' + (grid ? ' data-print-table-tracks' : '') + '><tbody>' +
      item.cells.map((row, r) => '<tr' + (grid && printTableWidths(item, r).every(Number.isInteger) ?
        ' style="grid-template-columns:' + printTableWidths(item, r).map(width => 'minmax(0,' + width + 'fr)').join(" ") + '"' : '') +
        '>' + row.map((cell, c) => {
      const field = item.bindings?.[r]?.[c];
      const display = esc(isPrintDataField(field) && resolveField ? resolveField(field) : cell);
      const css = toolboxCellStyle(item.cellStyles?.[r]?.[c], r, c);
      return "<td" + (css ? ' style="' + esc(css) + '"' : "") + ">" +
        (item.cellStyles ? '<span class="nx-print-toolbox-cell-text">' + display + "</span>" : display) + "</td>";
    }).join("") + '</tr>').join("") + '</tbody></table>';
  } else if (item.type === "picture") {
    if (validPrintToolboxImage(item.dataUrl)) content = '<img alt="' + (item.source === "logo" ? "Firma logosu" : "Şablon görseli") + '" src="' + item.dataUrl + '">';
    else if (pageEditor) content = '<span>' + (item.source === "logo" ? "Logo yükleyin" : "Görsel yükleyin") + '</span>';
  } else if (item.type === "check") {
    const binding = checkBinding[item.source];
    const marked = !pageEditor && binding.test(record);
    content = '<span class="nx-print-tool-check" role="img" aria-label="' + esc(binding.label + (pageEditor ? "" : marked ? ": Evet" : ": Hayır")) + '">'
      + '<svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true"><rect x="1" y="1" width="14" height="14" fill="white" stroke="#0a192f" stroke-width="1.5"/>'
      + (marked ? '<path d="m4 8 3 3 5-6" fill="none" stroke="#0a192f" stroke-width="1.8"/>' : '')
      + '</svg><span>' + esc(binding.label) + '</span></span>';
  } else if (item.type === "pageInfo") {
    if (!isPrintPageInfoFormat(item.source)) return "";
    content = pageEditor ? '<span>' + esc("[" + printPageInfoFormats[item.source] + "]") + '</span>'
      : '<span data-nx-placed-page-info="' + item.source + '"></span>';
  } else if (item.type === "characterComb") {
    content = renderPrintCharacterComb(item, characterCombValue(item, record), pageEditor);
  } else if (item.type === "richText") {
    content = renderPrintRichText(item.runs, pageEditor);
  } else if (item.type === "panel") {
    if (!validPrintPanelOptions(item)) return "";
    content = '<div class="nx-print-panel-art"' + (item.border ? ' data-print-panel-border' : '')
      + (item.fill ? ' style="background-color:' + item.fill + '"' : '') + '></div>';
  } else if (item.type === "chart") {
    content = renderPrintChart(item, record);
  } else if (item.type === "gauge") {
    content = renderPrintGauge(item, record);
  } else if (item.type === "sparkline") {
    content = renderPrintSparkline(item, record);
  } else if (item.type === "crossTab") {
    content = renderPrintCrossTab(item, record, item.position.width * paperWidthMm / 100,
      paperHeightMm === undefined ? undefined : item.position.height * paperHeightMm / 100);
  } else {
    const value = toolboxBarcodeValue(item.source, record);
    if (pageEditor) content = '<span>' + (item.source === "documentNo" ? "Barkod · Belge no" : "Barkod · İlk stok kodu") + '</span>';
    else {
      const minWidth = minToolboxBarcodeWidthMm(value);
      content = minWidth && width * paperWidthMm / 100 < minWidth
        ? '<span data-print-barcode-error>Barkod alanı dar (' + Math.ceil(minWidth).toString() + ' mm gerekli)</span>'
        : minWidth && paperHeightMm !== undefined && height * paperHeightMm / 100 + 1e-6 < minToolboxBarcodeHeightMm(value, width * paperWidthMm / 100)
          ? '<span data-print-barcode-error>Barkod alanı kısa (' + Math.ceil(minToolboxBarcodeHeightMm(value, width * paperWidthMm / 100)) + ' mm gerekli)</span>'
          : renderToolboxBarcode(value);
    }
  }
  if (!content) return "";
  return '<div class="nx-print-toolbox-object" data-toolbox-object="' + esc(item.id) + '" data-toolbox-type="' + item.type + '" aria-label="' + label
    + '" style="left:' + x + '%;top:' + y + '%;width:' + width + '%;height:' + height + '%">' + content + '</div>';
}

export const printToolboxCss = '.nx-print-toolbox-object{position:absolute;overflow:hidden;color:#0a192f}.nx-print-toolbox-object>img{width:100%;height:100%;object-fit:contain;display:block}'
  + '.nx-print-toolbox-object>table{margin:0;width:100%;height:100%;table-layout:fixed;border-collapse:collapse;font-size:inherit}.nx-print-toolbox-object>table td{border:1px solid #94a3b8;padding:2px 4px;vertical-align:middle;overflow-wrap:anywhere}'
  + '.nx-print-toolbox-object>table[data-print-table-tracks]{display:block}.nx-print-toolbox-object>table[data-print-table-tracks] tbody{display:grid;width:calc(100% - 1px);height:calc(100% - 1px);margin:.5px;grid-auto-rows:minmax(0,1fr)}'
  + '.nx-print-toolbox-object>table[data-print-table-tracks] tr{display:grid;min-height:0}.nx-print-toolbox-object>table[data-print-table-tracks] td{display:flex;align-items:center;min-width:0;overflow:hidden;border-top:0;border-left:0}.nx-print-toolbox-object>table[data-print-table-tracks] tr:first-child td{border-top:1px solid #94a3b8}.nx-print-toolbox-object>table[data-print-table-tracks] td:first-child{border-left:1px solid #94a3b8}'
  + '.nx-print-toolbox-cell-text{display:block;width:100%;min-width:0;overflow:hidden;text-overflow:ellipsis}.nx-print-toolbox-object td[style]{print-color-adjust:exact;-webkit-print-color-adjust:exact}'
  + '.nx-print-toolbox-object[data-toolbox-type=pageInfo]{display:grid;align-content:center;white-space:nowrap;font:9pt Arial,sans-serif}.nx-print-toolbox-object[data-toolbox-type=pageInfo]>span{overflow:hidden;text-overflow:ellipsis}'
  + printChartCss + printGaugeCss + printSparklineCss + printCrossTabCss
  + '.nx-print-panel-art{width:100%;height:100%;box-sizing:border-box;print-color-adjust:exact;-webkit-print-color-adjust:exact}.nx-print-panel-art[data-print-panel-border]{border:.75pt solid #64748b}'
  + '.nx-print-rich-text{white-space:pre-wrap;overflow-wrap:anywhere;font:10pt/1.35 Arial,sans-serif;width:100%;max-height:100%;overflow:hidden}.nx-print-rich-text b{font-weight:700}.nx-print-rich-text i{font-style:italic}.nx-print-rich-text [data-rich-placeholder]{color:#64748b}'
  + '.nx-print-character-comb{display:grid;width:100%;height:100%;line-height:1;direction:ltr}.nx-print-character-comb>[data-comb-cell]{display:grid;place-items:center;min-width:0;min-height:0;border:.5pt solid #64748b;box-sizing:border-box;overflow:hidden;white-space:pre;font-family:Arial,sans-serif}.nx-print-character-comb[data-join-x] [data-comb-cell]:not([data-first-col]){border-left:0}.nx-print-character-comb[data-join-y] [data-comb-cell]:not([data-first-row]){border-top:0}'
  + '.nx-print-tool-check{display:flex;align-items:center;gap:.35em}.nx-print-tool-check svg{flex:none}.nx-print-toolbox-object[data-toolbox-type=barcode]{background:white}.nx-print-toolbox-object [data-print-barcode-error]{font-size:.8em;color:#8b2020}';
