export const crossBandAnchors = ["header", "rows", "totals", "footer"] as const;
export type CrossBandAnchor = typeof crossBandAnchors[number];
export const crossBandLabels: Record<CrossBandAnchor, string> = {
  header: "Belge başlığı", rows: "Belge satırları", totals: "Toplamlar", footer: "Alt bilgi",
};

export type CrossBand = {
  id: string; kind: "line" | "box"; startBand: CrossBandAnchor; endBand: CrossBandAnchor;
  startOffsetMm: number; endOffsetMm: number; xMm: number; widthMm: number; stroke: string; strokePt: number;
};
export type CrossBandBounds = Partial<Record<CrossBandAnchor, { top: number; bottom: number }>>;
export type CrossBandSpace = { left: number; right: number; top: number; bottom: number };
export const crossBandsAttribute = "data-nx-cross-bands";
export const crossBandName = (kind: CrossBand["kind"]) => kind === "line" ? "Bantlar Arası Çizgi" : "Bantlar Arası Çerçeve";
export function sameCrossBands(a: CrossBand[] = [], b: CrossBand[] = []) {
  return a.length === b.length && a.every((item, index) => names.every(key => item[key as keyof CrossBand] === b[index]?.[key as keyof CrossBand]));
}

const pxPerMm = 96 / 25.4;
const names = ["id", "kind", "startBand", "endBand", "startOffsetMm", "endOffsetMm", "xMm", "widthMm", "stroke", "strokePt"];

function validCrossBand(value: unknown): value is CrossBand {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== names.length
    || !names.every(key => Object.hasOwn(value, key))) return false;
  const v = value as CrossBand;
  const number = (val: unknown, min: number, max: number) => typeof val === "number" && Number.isFinite(val) && val >= min && val <= max;
  const start = crossBandAnchors.indexOf(v.startBand), end = crossBandAnchors.indexOf(v.endBand);
  return typeof v.id === "string" && /^cross-[a-z0-9]{1,16}$/.test(v.id) && start >= 0 && end > start
    && number(v.startOffsetMm, 0, 100) && number(v.endOffsetMm, 0, 100) && number(v.xMm, 1, 500)
    && (v.kind === "line" ? v.widthMm === 0 : v.kind === "box" && number(v.widthMm, 2, 500))
    && v.xMm + v.widthMm <= 500 && typeof v.stroke === "string" && /^#[a-f\d]{6}$/i.test(v.stroke)
    && number(v.strokePt, .25, 6);
}
export function validCrossBands(value: unknown): value is CrossBand[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 8
    && value.every(validCrossBand) && new Set(value.map(item => item.id)).size === value.length;
}

const selectors: Record<CrossBandAnchor, string> = {
  header: ":scope > header",
  rows: ":scope > table:not([data-nx-vat-detail],[data-nx-fulfillment-detail],[data-nx-reservation-detail]), :scope > [data-nx-vertical-strip]",
  totals: ":scope > .totals",
  footer: "footer",
};
export function measureCrossBandBounds(main: Element): CrossBandBounds {
  const origin = main.getBoundingClientRect().top;
  const bounds: CrossBandBounds = {};
  for (const band of crossBandAnchors) {
    const rects = Array.from(main.querySelectorAll(selectors[band]), node => node.getBoundingClientRect()).filter(rect => rect.height > 0);
    if (rects.length) bounds[band] = {
      top: (Math.min(...rects.map(rect => rect.top)) - origin) / pxPerMm,
      bottom: (Math.max(...rects.map(rect => rect.bottom)) - origin) / pxPerMm,
    };
  }
  return bounds;
}

export function crossBandFragments(item: CrossBand, pages: readonly CrossBandBounds[], space: CrossBandSpace) {
  const start = pages.findIndex(page => page[item.startBand]);
  let end = pages.length - 1;
  while (end >= 0 && !pages[end]![item.endBand]) end--;
  const fragments: { page: number; left: number; top: number; width: number; height: number; first: boolean; last: boolean }[] = [];
  const left = space.left + item.xMm;
  if (start < 0 || end < start || left + item.widthMm > space.right) return fragments;
  for (let page = start; page <= end; page++) {
    const first = page === start, last = page === end;
    const a = pages[page]![item.startBand], b = pages[page]![item.endBand];
    const top = first && a ? Math.max(space.top, Math.min(a.bottom, a.top + item.startOffsetMm)) : space.top;
    const bottom = last && b ? Math.min(space.bottom, Math.max(b.top, b.bottom - item.endOffsetMm)) : space.bottom;
    if (bottom > top) fragments.push({ page, left, top, width: item.widthMm, height: bottom - top, first, last });
  }
  return fragments;
}
