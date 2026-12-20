import { pageBreakAttribute } from "./printPageBreaks";

export const printGroupFields = { stockCode: "Stok kodu", unit: "Birim" } as const;
export type PrintGroupField = keyof typeof printGroupFields;
export function isPrintGroupField(value: unknown): value is PrintGroupField {
  return typeof value === "string" && Object.hasOwn(printGroupFields, value);
}
export const printSummaryFields = { gross: "Satır tutarı (KDV dahil)", rows: "Satırlar", stockCode: "Stok kodu" } as const;
export const printSummaryOperations = { sum: "Toplam", average: "Ortalama", count: "Sayı", distinctCount: "Benzersiz sayı" } as const;
export const printSummaryOptions = { gross: ["sum", "average"], rows: ["count"], stockCode: ["distinctCount"] } as const;
type SummaryField = keyof typeof printSummaryFields;
type SummaryOperation = keyof typeof printSummaryOperations;
export type PrintSummary = { [F in SummaryField]: { field: F; operation: (typeof printSummaryOptions)[F][number] } }[SummaryField];
export function isPrintSummary(value: unknown): value is PrintSummary {
  if (!value || typeof value !== "object" || Object.keys(value).length !== 2) return false;
  const { field, operation } = value as Partial<PrintSummary>;
  return typeof field === "string" && Object.hasOwn(printSummaryOptions, field)
    && Object.hasOwn(value, "operation") && Object.hasOwn(value, "field")
    && (printSummaryOptions[field] as readonly SummaryOperation[]).includes(operation!);
}
export function newPrintSummary(field: string): PrintSummary | undefined {
  if (field === "gross") return { field, operation: "average" };
  if (field === "rows") return { field, operation: "count" };
  if (field === "stockCode") return { field, operation: "distinctCount" };
}
type Groupable = { item: string; unit: string; groupAmount?: number };
const amountFormatter = new Intl.NumberFormat("en-US", { useGrouping: false, maximumFractionDigits: 4 });
export function amountUnits(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) return null;
  const [whole, fraction = ""] = amountFormatter.format(Math.abs(value)).split(".");
  const magnitude = BigInt(whole!) * 10000n + BigInt(fraction.padEnd(4, "0"));
  return value < 0 ? -magnitude : magnitude;
}
export function formatAmount(units: bigint) {
  const abs = units < 0n ? -units : units;
  const fraction = String(abs % 10000n).padStart(4, "0").replace(/0+$/, "");
  return (units < 0n ? "-" : "") + (abs / 10000n).toLocaleString("tr-TR") + (fraction ? "," + fraction : "");
}
/** Numeric summaries never consume localized cell text. Round averages once, half away from zero. */
export function printSummaryValue(summary: PrintSummary, lines: readonly Groupable[], currency: string): string {
  if (summary.field === "rows") return lines.length.toLocaleString("tr-TR");
  if (summary.field === "stockCode") {
    return new Set(lines.map(line => line.item.trim()).filter(Boolean)).size.toLocaleString("tr-TR");
  }
  if (!currency || !lines.length) return "—";
  let sum = 0n;
  for (const line of lines) {
    const units = amountUnits(line.groupAmount);
    if (units === null) return "—";
    sum += units;
  }
  if (summary.operation === "average") {
    const n = BigInt(lines.length);
    const magnitude = sum < 0n ? -sum : sum;
    sum = ((2n * magnitude + n) / (2n * n)) * (sum < 0n ? -1n : 1n);
  }
  return formatAmount(sum) + " " + currency;
}
export function printGroups<T extends Groupable>(lines: T[], groupBy: PrintGroupField) {
  const groups = new Map<string, { label: string; lines: { line: T; index: number }[]; amount: bigint | null }>();
  lines.forEach((line, index) => {
    const label = (groupBy === "stockCode" ? line.item : line.unit).trim();
    const group = groups.get(label) ?? { label, lines: [], amount: 0n };
    group.lines.push({ line, index });
    const amount = amountUnits(line.groupAmount);
    group.amount = group.amount === null || amount === null ? null : group.amount + amount;
    groups.set(label, group);
  });
  return [...groups.values()].map(group => ({ ...group, subtotal: group.amount === null ? null : formatAmount(group.amount) }));
}
export function groupedPrintRows<T extends Groupable>(
  lines: T[], groupBy: PrintGroupField | undefined, colSpan: number, currency: string,
  escape: (value: string) => string, draw: (line: T, index: number) => string, inspect = false, summary?: PrintSummary, footerHidden = false, innerGroupBy?: PrintGroupField,
) {
  if (!groupBy) return lines.map(draw).join("");
  return printGroups(lines, groupBy).map(group => {
    const label = group.label || "Belirtilmemiş";
    const heading = escape(printGroupFields[groupBy] + ": " + label);
    const subtotal = group.subtotal === null ? "—" : escape(group.subtotal + (currency ? " " + currency : ""));
    const extra = summary ? `<div data-print-summary class="nx-print-group-subtotal"><span>${escape(printSummaryOperations[summary.operation] + " · " + printSummaryFields[summary.field])}</span><strong>${escape(printSummaryValue(summary, group.lines.map(row => row.line), currency))}</strong></div>` : "";
    const drawLine = ({ line, index }: { line: T; index: number }) => {
      const row = draw(line, index);
      return inspect ? row.replace(/^<tr\b/, '<tr data-preflight-line-number="' + (index + 1) + '"') : row;
    };
    const details = innerGroupBy && innerGroupBy !== groupBy
      ? printGroups(group.lines.map(row => row.line), innerGroupBy).map(inner => {
        const caption = escape(printGroupFields[innerGroupBy] + ": " + (inner.label || "Belirtilmemiş"));
        const amount = inner.subtotal === null ? "-" : escape(inner.subtotal + (currency ? " " + currency : ""));
        return `<tr data-print-group-row="head" data-print-inner-group="head"><th scope="row" colspan="${colSpan}">${caption}</th></tr>`
          + inner.lines.map(({ index }) => drawLine(group.lines[index]!)).join("")
          + (footerHidden ? "" : `<tr data-print-group-row="foot" data-print-inner-group="foot"><td colspan="${colSpan}"><div class="nx-print-group-subtotal"><span>Alt grup toplamı (KDV dahil)</span><strong>${amount}</strong></div></td></tr>`);
      }).join("")
      : group.lines.map(drawLine).join("");
    return `<tr data-print-group-row="head"><th scope="row" colspan="${colSpan}">${heading}</th></tr>` + details
      + (footerHidden ? "" : `<tr data-print-group-row="foot"><td colspan="${colSpan}"><div class="nx-print-group-subtotal"><span>Grup toplamı (KDV dahil)</span><strong>${subtotal}</strong></div>${extra}</td></tr>`);
  }).join("");
}

export const printGroupCss = '[data-print-group-row]>:is(th,td){background:#eef2f7;border-block:1px solid #ccd5e1;text-align:start;padding:5px 7px;overflow-wrap:anywhere}'
  + '[data-print-inner-group]>:is(th,td){background:#f8fafd;padding-inline-start:16px;border-block-color:#dfe7ef}'
  + '[data-print-group-row="head"],[data-print-group-row="columns"]{break-after:avoid;page-break-after:avoid}'
  + '[data-print-group-row="foot"]{break-before:avoid;page-break-before:avoid}'
  + '.nx-print-group-subtotal{display:flex;justify-content:space-between;align-items:baseline;gap:6px}.nx-print-group-subtotal strong{text-align:end}';

/**
 * Give each generated group a native print boundary and/or repeatable header.
 * Only fixed structural tags from our renderer are split here; record text is already escaped.
 */
export function splitPrintGroupTables(table: string, repeatGroupHeader: boolean, breakBetweenGroups: boolean, keepTogether = false, repeatFooter = false): string {
  const parts = /^(<table\b[^>]*>)([\s\S]*?)(?:<thead([^>]*)>([\s\S]*?)<\/thead>)?\s*<tbody>([\s\S]*)<\/tbody><\/table>$/.exec(table);
  if (!parts) return table;
  const [, open, columns, headerAttrs, columnHeader, body] = parts as unknown as [string, string, string, string, string, string];
  const marker = '<tr data-print-group-row="head">';
  const [before, ...groups] = body.split(marker);
  if (before?.trim() || !groups.length || groups.some(part => !part.includes("</tr>"))) return table;
  const repeatColumns = !headerAttrs?.includes("display:table-row-group");
  const optionalHeader = columnHeader === undefined ? "" : "<thead" + headerAttrs + ">" + columnHeader + "</thead>";
  return groups.map((group, index) => {
    const end = group.indexOf("</tr>") + "</tr>".length;
    const heading = marker + group.slice(0, end);
    const rest = group.slice(end);
    const tableStart = (index === 0 ? open : open.replace(/margin-top:[^;"]+;?/, "margin-top:0;"))
      .replace(/^<table\b/, "<table data-print-grouped" + (keepTogether ? " data-print-keep-group" : "") + (repeatFooter ? " data-print-repeat-footer" : "") + (repeatGroupHeader ? " data-print-repeat-group" : "")
        + (breakBetweenGroups && index > 0 ? " " + pageBreakAttribute : ""));
    if (!repeatGroupHeader) {
      return tableStart + columns + optionalHeader + "<tbody>" + heading + rest + "</tbody></table>";
    }
    return tableStart + columns + '<thead>' + heading + (repeatColumns ? columnHeader ?? "" : "") + '</thead><tbody>'
      + (!repeatColumns && columnHeader ? columnHeader.replace(/<tr(?=[\s>])/, '<tr data-print-group-row="columns"') : "") + rest + '</tbody></table>';
  }).join("");
}