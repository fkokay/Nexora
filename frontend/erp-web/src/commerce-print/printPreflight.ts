import { salesOrderColumnIds, extraSalesOrderColumnIds, type SalesOrderColumn } from "./salesOrderDesign";
import { freeRowFieldIds, type FreeRowFieldId, type RowPart } from "./printRowsLayout";
export type PrintOverflowFinding = { id: string; horizontal: boolean; vertical: boolean;
  pages?: { count: number; samples: number[] };
  row?: { field: FreeRowFieldId; count: number; samples: number[] };
  column?: { field: SalesOrderColumn; part: RowPart; count: number; samples: number[] } };

const tolerancePx = 1.25;
const selector = "main > .free-print-page > .free-print-field:is([data-field],[data-text-box])";
const maxRowSamples = 5;
const tableColumns = new Set<string>([...salesOrderColumnIds, ...extraSalesOrderColumnIds]);

export function overflowIn(doc: Document, element: HTMLElement, page?: { left: number; right: number }, verticalTolerance = tolerancePx): { horizontal: boolean; vertical: boolean } | null {
  const outer = element.getBoundingClientRect();
  if (!outer.width || !outer.height) return null;
  const innerLeft = outer.left + element.clientLeft;
  const left = page ? Math.max(innerLeft, page.left) : innerLeft;
  const top = outer.top + element.clientTop;
  const innerRight = innerLeft + element.clientWidth;
  const right = page ? Math.min(innerRight, page.right) : innerRight;
  const bottom = top + element.clientHeight;
  let horizontal = false, vertical = false;
  for (const fragment of textFragments(doc, element)) {
    horizontal ||= fragment.left < left - tolerancePx || fragment.right > right + tolerancePx;
    vertical ||= fragment.top < top - tolerancePx || fragment.bottom > bottom + verticalTolerance;
    if (horizontal && vertical) break;
  }
  return horizontal || vertical ? { horizontal, vertical } : null;
}

export function* textFragments(doc: Document, element: HTMLElement, visibleOnly = false): Generator<DOMRect> {
  const range = doc.createRange();
  const walk = doc.createTreeWalker(element, 4 /* SHOW_TEXT */);
  for (let text = walk.nextNode(); text; text = walk.nextNode()) {
    if (!text.textContent?.trim() || (visibleOnly && text.parentElement &&
      doc.defaultView?.getComputedStyle(text.parentElement).visibility === "hidden")) continue;
    range.selectNodeContents(text);
    for (const rect of range.getClientRects()) if (rect.width && rect.height) yield rect;
  }
}

type Bounds = Pick<DOMRect, "left" | "top" | "right" | "bottom">;
const intersection = (a: Bounds, b: Bounds): Bounds => ({
  left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
  right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom),
});
const hasArea = (r: Bounds) => r.right - r.left > tolerancePx && r.bottom - r.top > tolerancePx;

/** Compare visible text fragments, not the boxes, which can intentionally share space. */
export function findPrintTextCollisions(doc: Document): [string, string][] {
  const boxes = [...doc.querySelectorAll<HTMLElement>(selector)].flatMap(element => {
    const id = element.dataset.textBox ?? element.dataset.field;
    if (!id || id === "copyStatus") return [];
    const outer = element.getBoundingClientRect();
    const left = outer.left + element.clientLeft, top = outer.top + element.clientTop;
    const inner = { left, top, right: left + element.clientWidth, bottom: top + element.clientHeight };
    if (!hasArea(inner)) return [];
    const style = doc.defaultView?.getComputedStyle(element) ?? element.style;
    const clipX = !["", "visible"].includes(style.overflowX || style.overflow);
    const clipY = !["", "visible"].includes(style.overflowY || style.overflow);
    const text = [...textFragments(doc, element)].map(r => intersection(r, {
      left: clipX ? inner.left : r.left, right: clipX ? inner.right : r.right,
      top: clipY ? inner.top : r.top, bottom: clipY ? inner.bottom : r.bottom,
    })).filter(hasArea);
    if (!text.length) return [];
    const area = {
      left: Math.min(...text.map(r => r.left)), top: Math.min(...text.map(r => r.top)),
      right: Math.max(...text.map(r => r.right)), bottom: Math.max(...text.map(r => r.bottom)),
    };
    return [{ id, area, text }];
  });
  const result: [string, string][] = [];
  for (const [index, a] of boxes.entries()) {
    for (let j = index + 1; j < boxes.length; j++) {
      const b = boxes[j]!;
      if (a.id !== b.id && hasArea(intersection(a.area, b.area))
        && a.text.some(first => b.text.some(second => hasArea(intersection(first, second))))) {
        result.push([a.id, b.id]);
      }
    }
  }
  return result;
}

/** Finds crossing filled/frame rectangles; strictly contained controls are often intentional backgrounds. */
export function findPrintShapeOverlaps(doc: Document): [string, string][] {
  const shapes = [...doc.querySelectorAll<HTMLElement>(
    "main > .free-print-page > .nx-free-print-shape[data-print-shape]:not(.is-line)",
  )].flatMap(element => {
    const id = element.dataset.printShape;
    const bounds = element.getBoundingClientRect();
    const style = doc.defaultView?.getComputedStyle(element) ?? element.style;
    return id && hasArea(bounds) && style.visibility !== "hidden" && style.visibility !== "collapse"
      && style.display !== "none" && style.opacity !== "0" ? [{ id, bounds }] : [];
  });
  const contains = (outer: Bounds, inner: Bounds) =>
    outer.left <= inner.left + tolerancePx && outer.right >= inner.right - tolerancePx
    && outer.top <= inner.top + tolerancePx && outer.bottom >= inner.bottom - tolerancePx;
  const result: [string, string][] = [];
  shapes.forEach((first, index) => {
    for (let j = index + 1; j < shapes.length; j++) {
      const second = shapes[j]!;
      if (first.id === second.id || !hasArea(intersection(first.bounds, second.bounds))) continue;
      if (contains(first.bounds, second.bounds) !== contains(second.bounds, first.bounds)) continue;
      result.push([first.id, second.id]);
    }
  });
  return result;
}

/** Measures actual rendered text in the preview document without changing it. */
export function findPrintOverflow(doc: Document): PrintOverflowFinding[] {
  const findings: PrintOverflowFinding[] = [];
  for (const element of doc.querySelectorAll<HTMLElement>(selector)) {
    const id = element.dataset.textBox ?? element.dataset.field;
    if (!id || id === "copyStatus") continue;
    const overflow = overflowIn(doc, element);
    if (overflow) findings.push({ id, ...overflow });
  }

  const byField = new Map<FreeRowFieldId, PrintOverflowFinding>();
  const rows = doc.querySelectorAll("main > table.nx-free-rows > tbody > tr");
  rows.forEach((row, index) => {
    const lineNumber = Number(row.getAttribute("data-preflight-line-number")) || index + 1;
    for (const box of row.querySelectorAll<HTMLElement>("[data-preflight-row-field]")) {
      const field = box.dataset.preflightRowField as FreeRowFieldId;
      if (!freeRowFieldIds.includes(field)) continue;
      const overflow = overflowIn(doc, box);
      if (!overflow) continue;
      const finding = byField.get(field);
      if (finding?.row) {
        finding.horizontal ||= overflow.horizontal;
        finding.vertical ||= overflow.vertical;
        finding.row.count++;
        if (finding.row.samples.length < maxRowSamples) finding.row.samples.push(lineNumber);
      } else {
        byField.set(field, { id: field, ...overflow, row: { field, count: 1, samples: [lineNumber] } });
      }
    }
  });
  const byColumn = new Map<string, PrintOverflowFinding>();
  const main = doc.querySelector("main");
  const mainBox = main?.getBoundingClientRect();
  const mainStyle = main && doc.defaultView?.getComputedStyle(main);
  const page = mainBox?.width && mainStyle ? {
    left: mainBox.left + (parseFloat(mainStyle.paddingLeft) || 0),
    right: mainBox.right - (parseFloat(mainStyle.paddingRight) || 0),
  } : undefined;
  const table = "main > table:not(.nx-free-rows)";
  for (const part of ["header", "body"] as const) {
    doc.querySelectorAll(part === "header" ? table + " > thead > tr," + table + " > tbody > tr[data-print-group-row=columns]" : table + " > tbody > tr").forEach((row, index) => {
      if (row.hasAttribute("data-print-group-row") && !(part === "header" && row.getAttribute("data-print-group-row") === "columns")) return;
      const lineNumber = Number(row.getAttribute("data-preflight-line-number")) || index + 1;
      for (const cell of row.querySelectorAll<HTMLElement>(":scope > :is(th,td)[data-preflight-table-column]")) {
        const id = cell.dataset.preflightTableColumn;
        if (!id || !tableColumns.has(id)) continue;
        const overflow = overflowIn(doc, cell, page);
        if (!overflow) continue;
        const key = part + ":" + id;
        const finding = byColumn.get(key);
        if (finding?.column) {
          finding.horizontal ||= overflow.horizontal;
          finding.vertical ||= overflow.vertical;
          finding.column.count++;
          if (part === "body" && finding.column.samples.length < maxRowSamples) finding.column.samples.push(lineNumber);
        } else byColumn.set(key, { id, ...overflow, column: { field: id as SalesOrderColumn, part,
          count: 1, samples: part === "body" ? [lineNumber] : [] } });
      }
    });
  }
  return [...findings, ...byField.values(), ...byColumn.values()];
}

export type PrintFitSize = { width: number; height: number };

const percent = (position: string) => /^\d+(?:\.\d+)?%$/.test(position) ? parseFloat(position) : NaN;
const geometryScale = 10_000;
const geometryTicks = (value: number) => Math.round(value * geometryScale);

/** Measures the smallest sufficient expansion in the probe frame; the document is restored in all cases. */
export function measurePrintFit(doc: Document, id: string): PrintFitSize | null {
  const elements = [...doc.querySelectorAll<HTMLElement>(selector)];
  const box = elements.find(node => (node.dataset.textBox ?? node.dataset.field) === id);
  if (!box || id === "copyStatus") return null;
  const { left, top, width, height } = box.style;
  const x = percent(left), y = percent(top), w = percent(width), h = percent(height);
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0
    || geometryTicks(x + w) > geometryTicks(100) || geometryTicks(y + h) > geometryTicks(100)) return null;
  const first = overflowIn(doc, box);
  if (!first) return null;
  const size = (width: number, height: number) => {
    box.style.width = width + "%";
    box.style.height = height + "%";
    return overflowIn(doc, box);
  };
  const firstFit = (start: number, end: number, fits: (n: number) => boolean): number | null => {
    let low = geometryTicks(start), high = geometryTicks(end);
    if (low > high || !fits(high / geometryScale)) return null;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (fits(middle / geometryScale)) high = middle; else low = middle + 1;
    }
    return low / geometryScale;
  };
  try {
    const maxWidth = 100 - x, maxHeight = 100 - y;
    let width = first.horizontal ? firstFit(w, maxWidth, n => !size(n, h)?.horizontal) : w;
    if (width === null) return null;
    let height = firstFit(h, maxHeight, n => !size(width!, n));
    if (height === null) {
      // More width can cut the number of wrapped lines when the remaining height is insufficient.
      width = firstFit(width, maxWidth, n => !size(n, maxHeight));
      if (width === null) return null;
      height = firstFit(h, maxHeight, n => !size(width!, n));
    }
    if (height === null || size(width, height)) return null;
    const overlaps = (node: HTMLElement, targetWidth: number, targetHeight: number) => {
      const tx = percent(node.style.left), ty = percent(node.style.top);
      return x < tx + percent(node.style.width) && x + targetWidth > tx && y < ty + percent(node.style.height) && y + targetHeight > ty;
    };
    if (elements.some(node => node !== box && !overlaps(node, w, h) && overlaps(node, width!, height!))) return null;
    return { width, height };
  } finally {
    box.style.width = width;
    box.style.height = height;
  }
}
