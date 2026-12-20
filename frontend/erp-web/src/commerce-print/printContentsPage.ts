import { crossBandAnchors, crossBandLabels, type CrossBandAnchor, type CrossBandBounds } from "./printCrossBands";

export const subreportBookmarkSelectors = {
  vatDetail: ":scope > [data-nx-vat-detail] > thead [data-vat-caption]",
  fulfillmentDetail: ":scope > [data-nx-fulfillment-detail] > thead [data-vat-caption]",
  appendixHeader: ':scope > [data-nx-report-appendix="header"]',
  appendixFooter: ':scope > [data-nx-report-appendix="footer"]',
} as const;
type SubreportBookmarkTarget = keyof typeof subreportBookmarkSelectors;
const isSubreportBookmarkTarget = (value: string): value is SubreportBookmarkTarget => Object.hasOwn(subreportBookmarkSelectors, value);
export type PrintBookmarkTarget = "reportHeader" | "reportFooter" | SubreportBookmarkTarget | `text-${number}`;
export type PrintContentsBookmark = { target: PrintBookmarkTarget; title: string };
export type PrintContentsPage = { title: string; sections: CrossBandAnchor[]; bookmarks?: PrintContentsBookmark[] };
export const maxPrintContentsBookmarks = 8;
export const contentsBookmarkId = (target: PrintBookmarkTarget) => "nx-contents-bookmark-" + target;
export const isPrintBookmarkTarget = (value: unknown): value is PrintBookmarkTarget => typeof value === "string"
  && (value === "reportHeader" || value === "reportFooter" || isSubreportBookmarkTarget(value) || /^text-(?:[1-9]|1[0-9]|20)$/.test(value));
export const contentsPageAttribute = "data-nx-contents-settings";
export const contentsPageId = (index: number) => "nx-contents-page-" + (index + 1);
export const defaultPrintContentsPage = (): PrintContentsPage => ({ title: "İçindekiler", sections: [...crossBandAnchors] });

export function validContentsTitle(title: unknown): title is string {
  return typeof title === "string" && title.length >= 1 && title.length <= 60 && title.trim() === title
    && Array.from(title).every(char => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127);
}
export function sameContentsBookmarks(a: PrintContentsBookmark[] = [], b: PrintContentsBookmark[] = []) {
  return a.length === b.length && a.every((item, index) => item.target === b[index]?.target && item.title === b[index]?.title);
}
export function validPrintContentsPage(value: unknown): value is PrintContentsPage {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 2 + Number(Object.hasOwn(value, "bookmarks")) ||
    !Object.hasOwn(value, "title") || !Object.hasOwn(value, "sections")) return false;
  const { title, sections, bookmarks } = value as PrintContentsPage;
  const bookmarksValid = !Object.hasOwn(value,"bookmarks") || Array.isArray(bookmarks)
    && bookmarks.length >= 1 && bookmarks.length <= maxPrintContentsBookmarks
    && bookmarks.every(item => item && typeof item === "object" && !Array.isArray(item) && Object.keys(item).length === 2
      && Object.hasOwn(item, "title") && Object.hasOwn(item, "target") && validContentsTitle(item.title) && isPrintBookmarkTarget(item.target))
    && new Set(bookmarks.map(item => item.target)).size === bookmarks.length;
  return validContentsTitle(title) && bookmarksValid && Array.isArray(sections) && sections.length >= 1 && sections.length <= crossBandAnchors.length
    && sections.every((section, index) => crossBandAnchors.indexOf(section) > (index === 0 ? -1 : crossBandAnchors.indexOf(sections[index - 1]!)));
}

export function readPrintContentsPage(source: Element): PrintContentsPage | undefined {
  try {
    const value: unknown = JSON.parse(source.getAttribute(contentsPageAttribute) ?? "null");
    return validPrintContentsPage(value) ? value : undefined;
  } catch { return undefined; }
}

export function printContentsEntries(settings: PrintContentsPage, pages: readonly CrossBandBounds[]) {
  return settings.sections.flatMap(section => {
    const page = pages.findIndex(bounds => bounds[section]);
    return page < 0 ? [] : [{ section, label: crossBandLabels[section], index: page + 1 }];
  });
}

const bookmarkSelector = (target: PrintBookmarkTarget) => {
  if (isSubreportBookmarkTarget(target)) return subreportBookmarkSelectors[target];
  if (target === "reportHeader" || target === "reportFooter") {
    const attr = '[data-nx-report-band="' + (target === "reportHeader" ? "header" : "footer") + '"]';
    return ":scope > " + attr + ", :scope > [data-nx-report-stack] > " + attr;
  }
  return ':scope > .free-print-page > [data-text-box="' + target + '"]';
};

/** Attach destinations only to actually printed elements on the first sheet where they exist. */
export function assignContentsBookmarks(stage: Element, items: readonly PrintContentsBookmark[], seen: Map<PrintBookmarkTarget, number>, index: number,
  contentArea: { top: number; bottom: number; left: number; right: number }) {
  const sheet = stage.getBoundingClientRect(), scale = 96 / 25.4;
  for (const item of items) {
    if (seen.has(item.target) || !isPrintBookmarkTarget(item.target)) continue;
    const node = stage.querySelector<HTMLElement>(bookmarkSelector(item.target));
    if (!node?.textContent?.trim() || node.closest("[data-print-invisible],[hidden],[aria-hidden=true]")) continue;
    const style = stage.ownerDocument.defaultView?.getComputedStyle(node);
    if (style?.visibility === "hidden" || style?.display === "none") continue;
    const bounds = node.getBoundingClientRect();
    if (bounds.height <= 0 || bounds.width <= 0 || bounds.bottom <= sheet.top + contentArea.top * scale
      || bounds.top >= sheet.top + contentArea.bottom * scale || bounds.right <= sheet.left + contentArea.left * scale
      || bounds.left >= sheet.left + contentArea.right * scale) continue;
    node.id = contentsBookmarkId(item.target);
    seen.set(item.target, index);
  }
}

export function printContentsMarkup(doc: Document, settings: PrintContentsPage, pages: readonly CrossBandBounds[],
  bookmarks: ReadonlyMap<PrintBookmarkTarget, number> = new Map()) {
  const contents = doc.createElement("section");
  contents.setAttribute("data-nx-contents-page", "");
  // This section is measured on its own sheet; it never consumes space from order lines.
  const heading = doc.createElement("h1");
  heading.textContent = settings.title;
  heading.style.cssText = "font-size:18pt;line-height:1.2;margin:0 0 4mm;overflow-wrap:anywhere";
  contents.append(heading);
  const entries = [
    ...printContentsEntries(settings, pages).map(entry => ({ ...entry, destination: contentsPageId(entry.index), bookmark: false })),
    ...(settings.bookmarks ?? []).flatMap(item => {
      const page = bookmarks.get(item.target);
      return page === undefined ? [] : [{ label: item.title, index: page + 1, destination: contentsBookmarkId(item.target), bookmark: true }];
    }),
  ];
  if (!entries.length) {
    const empty = doc.createElement("p");
    empty.textContent = "Seçilen bölümler bu belgede yer almıyor.";
    contents.append(empty);
    return contents;
  }
  const list = doc.createElement("ul");
  list.style.cssText = "margin:0;padding:0;list-style:none";
  for (const entry of entries) {
    const row = doc.createElement("li");
    const link = doc.createElement("a");
    // Destinations are internal fragment identifiers; encode before later PDF serialization.
    if (!/^nx-contents-(?:page-[1-9]\d*|bookmark-[A-Za-z][A-Za-z0-9-]*)$/.test(entry.destination)) continue;
    link.setAttribute("href", "#" + encodeURIComponent(entry.destination));
    if (entry.bookmark) link.setAttribute("data-nx-contents-bookmark", "");
    link.dataset.nxContentsJump = String(entry.index);
    link.style.cssText = "display:flex;align-items:baseline;gap:2mm;padding:1.5mm 0;color:#0a192f;text-decoration:none;line-height:1.2";
    const label = doc.createElement("span"), leader = doc.createElement("span"), page = doc.createElement("strong");
    label.textContent = entry.label;
    leader.setAttribute("aria-hidden", "true");
    leader.style.cssText = "flex:1 1 3mm;border-bottom:1px dotted #64748b;align-self:center";
    page.textContent = String(entry.index + 1);
    page.setAttribute("aria-label", "Sayfa " + (entry.index + 1));
    link.append(label, leader, page); row.append(link); list.append(row);
  }
  contents.append(list);
  return contents;
}
