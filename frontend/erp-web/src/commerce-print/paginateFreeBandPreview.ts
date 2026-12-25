import { assignContentsBookmarks, type PrintBookmarkTarget, contentsPageAttribute, contentsPageId, printContentsMarkup, readPrintContentsPage } from "./printContentsPage";
import { crossBandFragments, crossBandsAttribute, measureCrossBandBounds, validCrossBands, type CrossBandBounds } from "./printCrossBands";
import { runningFooterMarkup } from "./printRunningFooter";
import { pageBandPrintsOnPage } from "./printPageBands";
import { fitPrintLabels } from "./printLabelFit";
import { pageBreakAttribute } from "./printPageBreaks";
import { runningHeaderHtml, type RunningHeaderAlignment } from "./printRunningHeader";
import { isPrintPageInfoFormat, isPrintPageNumbering, printPlacedPageInfo, type PrintPageNumbering } from "./printPageNumbering";
import { printMarginKeys, printPaperMargins, type PrintPaper } from "./salesOrderDesign";

const pxPerMm = 96 / 25.4;
const copy = <T extends Element>(node: T, deep = true) => node.cloneNode(deep) as T;
const positionedPage = (element: Element) => element.classList.contains("free-print-page");

// Legacy documents keep native print. Physical bands opt in to these same measured pages for preview and PDF.
export function paginateFreeBandPreview(document: Document, paper: PrintPaper, numbering?: PrintPageNumbering, runningHeader?: string, runningFooter?: string, physical?: { headerAlign?: RunningHeaderAlignment; measureSheet?: (sheet: HTMLElement, page: number) => void }): string[] | null {
  const source = document.body.querySelector<HTMLElement>("main");
  if (!source) return null;
  let crossBandData: unknown;
  if (physical) {
    try { crossBandData = JSON.parse(source.getAttribute(crossBandsAttribute) ?? "null"); }
    catch { crossBandData = undefined; }
  }
  const contents = physical ? readPrintContentsPage(source) : undefined;
  const crossBands = validCrossBands(crossBandData) ? crossBandData : [];
  const numbered = isPrintPageNumbering(numbering);
  const hasManualBreaks = source.querySelector(":scope > [" + pageBreakAttribute + "]") !== null;
  const realInfo = physical ? Array.from(source.querySelectorAll<HTMLElement>(
    ":scope > .free-print-page > [data-toolbox-type=pageInfo]")) : [];
  const bands = physical ? Array.from(source.querySelectorAll(":scope > [data-nx-page-band]")) : [];
  const tableSelector = physical || numbered || runningHeader || runningFooter || hasManualBreaks ? "table" : "table:is(.nx-free-rows,[data-print-grouped])";
  const head = document.head.outerHTML;
  const stage = copy(source, false);
  const margins = printPaperMargins(paper);
  const padding = printMarginKeys.map(key => margins[key] + "mm").join(" ");
  stage.style.cssText = `position:relative;width:${paper.widthMm}mm;max-width:none;min-height:${paper.heightMm}mm;padding:${padding};margin:0;box-sizing:border-box`;
  document.body.append(stage);
  stage.removeAttribute(crossBandsAttribute);
  stage.removeAttribute(contentsPageAttribute);
  const pages: string[] = [];
  const measured: CrossBandBounds[] = [];
  const bookmarks = new Map<PrintBookmarkTarget, number>();
  let overflow = false;
  const flowCount = () => Array.from(stage.children).filter(node => !positionedPage(node)).length;
  const fits = (node: Element) => {
    const bounds = node.getBoundingClientRect();
    const sheet = stage.getBoundingClientRect();
    if (bounds.bottom > sheet.top + (paper.heightMm - margins.bottomMm) * pxPerMm + 0.12) return false;
    return !physical || !node.matches(".nx-standard-order-rows") ||
      (bounds.left >= sheet.left + margins.leftMm * pxPerMm - 0.12 &&
        bounds.right <= sheet.right - margins.rightMm * pxPerMm + 0.12);
  };
  const commit = () => {
    if (stage.childElementCount) {
      stage.append(...bands.filter(node => pageBandPrintsOnPage(node.getAttribute("data-nx-page-band-print-on"), stage)).map(node => copy(node)));
      fitPrintLabels(stage);
      physical?.measureSheet?.(stage, pages.length + (contents ? 2 : 1));
      if (crossBands.length || contents) measured.push(measureCrossBandBounds(stage));
      if (contents?.bookmarks) assignContentsBookmarks(stage, contents.bookmarks, bookmarks, pages.length, {
        top: margins.topMm, bottom: paper.heightMm - margins.bottomMm, left: margins.leftMm, right: paper.widthMm - margins.rightMm,
      });
      pages.push(stage.outerHTML);
    }
    stage.replaceChildren();
  };
  const appendFlow = (sourceNode: Element) => {
    const content = copy(sourceNode);
    stage.append(content);
    if (!fits(content) && flowCount() > 1) {
      content.remove();
      commit();
      stage.append(content);
    }
    if (!fits(content)) overflow = true;
    else if (physical && content.hasAttribute("data-nx-report-at-bottom") && "style" in content) {
      const bottom = stage.getBoundingClientRect().top + (paper.heightMm - margins.bottomMm) * pxPerMm;
      const offset = Math.max(0, Math.floor((bottom - content.getBoundingClientRect().bottom) * 100) / 100);
      const style = (content as HTMLElement).style;
      style.position = "relative";
      style.top = offset + "px";
      // This is the last flow band on this sheet. Any trailing appendix starts on the next sheet.
      commit();
    }
  };
  try {
    for (const sourceNode of source.children) {
      if (physical && sourceNode.hasAttribute("data-nx-page-band")) continue;
      if (positionedPage(sourceNode)) { stage.append(copy(sourceNode)); continue; }
      if (sourceNode.hasAttribute(pageBreakAttribute) && flowCount() > 0) commit();
      const tableSource = sourceNode.matches(tableSelector) ? sourceNode as HTMLTableElement : null;
      if (!tableSource?.tBodies[0]?.rows.length) {
        appendFlow(sourceNode);
        continue;
      }
      if (tableSource.hasAttribute("data-print-keep-group")) {
        const whole = copy(tableSource);
        stage.append(whole);
        if (fits(whole)) continue;
        const topMargin = parseFloat(document.defaultView?.getComputedStyle(whole).marginTop ?? "") || 0;
        const aloneHeight = whole.getBoundingClientRect().height + Math.max(topMargin, 0);
        whole.remove();
        if (flowCount() > 0 && aloneHeight <= (paper.heightMm - margins.topMm - margins.bottomMm) * pxPerMm + 0.12) {
          commit();
          stage.append(whole);
          if (fits(whole)) continue;
          whole.remove();
        }
        // A group taller than one sheet still uses the normal row splitter and continuation headers.
      }
      const header = tableSource.tHead;
      const repeat = header?.style.display !== "table-row-group";
      const startTable = (part: number) => {
        const table = copy(tableSource, false);
        table.removeAttribute(pageBreakAttribute);
        if (part > 0) table.style.marginTop = "0";
        for (const colgroup of tableSource.querySelectorAll(":scope > colgroup")) table.append(copy(colgroup));
        if (header && (part === 0 || repeat)) table.append(copy(header));
        const body = table.createTBody();
        stage.append(table);
        return { table, body };
      };
      let part = 0;
      let fragment = startTable(part);
      const rows = Array.from(tableSource.tBodies[0].rows);
      const lastRow = rows.at(-1);
      const continuingFooter = tableSource.hasAttribute("data-print-repeat-footer")
        && lastRow?.matches('[data-print-group-row="foot"]:not([data-print-inner-group])') ? copy(lastRow) : undefined;
      if (continuingFooter) {
        continuingFooter.setAttribute("data-print-continuation-footer", "");
        const label = continuingFooter.querySelector(".nx-print-group-subtotal span");
        if (label) label.textContent = (label.textContent ?? "") + " (devam)";
      }
      const fitsWithFooter = (reserve: boolean) => {
        if (!continuingFooter || !reserve) return fits(fragment.table);
        fragment.body.append(continuingFooter);
        const result = fits(fragment.table);
        continuingFooter.remove();
        return result;
      };
      const repeatInner = tableSource.hasAttribute("data-print-repeat-group");
      let activeInner: Element | undefined;
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]!;
        const chunk = [copy(row)];
        const role = row.getAttribute("data-print-group-row");
        if (role === "head" || role === "columns") {
          // Keep nested headings and column labels with their first detail row.
          while (["head", "columns"].includes(rows[i + 1]?.getAttribute("data-print-group-row") ?? "")) chunk.push(copy(rows[++i]!));
          if (rows[i + 1] && !rows[i + 1]!.hasAttribute("data-print-group-row")) chunk.push(copy(rows[++i]!));
        }
        while (rows[i + 1]?.getAttribute("data-print-group-row") === "foot") chunk.push(copy(rows[++i]!));
        const carry = repeatInner && !chunk.some(node => node.getAttribute("data-print-inner-group") === "head") ? activeInner : undefined;
        for (const node of chunk) {
          const role = node.getAttribute("data-print-inner-group");
          if (role === "head") activeInner = node;
          else if (role === "foot") activeInner = undefined;
        }
        fragment.body.append(...chunk);
        if (fitsWithFooter(i < rows.length - 1)) continue;
        chunk.forEach(node => node.remove());
        if (fragment.body.rows.length > 0) {
          if (continuingFooter) {
            fragment.body.append(continuingFooter);
            if (fits(fragment.table)) {
              // The same marker will be reused for later measurements, not moved between pages.
              continuingFooter.replaceWith(copy(continuingFooter));
            } else continuingFooter.remove();
          }
          commit();
          fragment = startTable(++part);
        } else if (flowCount() > 1) {
          fragment.table.remove();
          commit();
          fragment = startTable(part);
        }
        if (carry && !fragment.body.rows.length && part > 0) {
          const continued = copy(carry);
          continued.setAttribute("data-print-continued-inner", "");
          fragment.body.append(continued);
        }
        fragment.body.append(...chunk);
        if (!fits(fragment.table)) overflow = true;
      }
    }
    commit();
    const fragments = pages.map(() => [] as string[]);
    for (const item of crossBands) {
      for (const f of crossBandFragments(item, measured, { left: margins.leftMm, right: paper.widthMm - margins.rightMm,
        top: margins.topMm, bottom: paper.heightMm - margins.bottomMm })) {
        const box = item.kind === "box";
        const sides = `M ${f.left} ${f.top} v ${f.height}` + (box ? ` M ${f.left + f.width} ${f.top} v ${f.height}` : "");
        const top = box && f.first ? `<path data-cross-edge="top" d="M ${f.left} ${f.top} h ${f.width}"/>` : "";
        const bottom = box && f.last ? `<path data-cross-edge="bottom" d="M ${f.left} ${f.top + f.height} h ${f.width}"/>` : "";
        fragments[f.page]?.push(`<svg aria-hidden="true" data-nx-cross-band-segment="${item.id}" style="position:absolute;z-index:2;pointer-events:none;left:0;top:0;width:${paper.widthMm}mm;height:${paper.heightMm}mm" viewBox="0 0 ${paper.widthMm} ${paper.heightMm}" fill="none" stroke="${item.stroke}" stroke-width="${item.strokePt * 25.4 / 72}"><path data-cross-edge="sides" d="${sides}"/>${top}${bottom}</svg>`);
      }
    }
    if (contents && !overflow && pages.length) {
      const indexPage = printContentsMarkup(document, contents, measured, bookmarks);
      stage.append(indexPage, ...bands.filter(node => ["topMargin","bottomMargin"].includes(node.getAttribute("data-nx-page-band") ?? "")).map(node => copy(node)));
      if (!fits(indexPage)) return null;
      pages.unshift(stage.outerHTML);
      fragments.unshift([]);
    }
    // Exceptional oversized content stays visible in the existing continuous preview rather than being clipped.
    return overflow || !pages.length ? null : pages.map((body, page) => {
      const cover = !!contents && page === 0;
      const firstDocumentSheet = contents ? 1 : 0;
      const marks = (numbered ? `<div data-nx-preview-page-number>Sayfa ${page + 1} / ${pages.length}</div>` : "")
        + (runningHeader && page > firstDocumentSheet ? `<div data-nx-preview-running-header>${runningHeaderHtml(runningHeader)}</div>` : "")
        + (runningFooter && !cover ? runningFooterMarkup(runningFooter) : "");
      const overlays = marks + fragments[page]!.join("");
      let display = overlays ? body.slice(0, -7) + overlays + "</main>" : body;
      if (physical) {
        const hasHeader = bands.some(node => ["header","topMargin"].includes(node.getAttribute("data-nx-page-band") ?? ""));
        const hasFooter = bands.some(node => ["footer","bottomMargin"].includes(node.getAttribute("data-nx-page-band") ?? ""));
        const parsed = new DOMParser().parseFromString(display, "text/html");
        const sheet = parsed.querySelector("main")!;
        sheet.setAttribute("data-nx-physical-page", "");
        if (contents) sheet.id = contentsPageId(page);
        if (realInfo.length && !cover) {
          const overlay = sheet.querySelector(":scope > .free-print-page") ?? parsed.createElement("section");
          if (!overlay.isConnected) {
            overlay.className = "free-print-page";
            sheet.prepend(overlay);
          }
          for (const element of realInfo) {
            const existing = Array.from(overlay.children).find(node =>
              node.getAttribute("data-toolbox-object") === element.dataset.toolboxObject);
            const info = existing ?? parsed.importNode(element, true);
            const value = info.querySelector<HTMLElement>("[data-nx-placed-page-info]");
            const format = value?.dataset.nxPlacedPageInfo;
            if (!value || !isPrintPageInfoFormat(format)) continue;
            value.textContent = printPlacedPageInfo(format, page + 1, pages.length);
            if (!existing) overlay.append(info);
          }
        }
        const absolute = "position:absolute;align-content:center;white-space:nowrap;overflow:hidden;font:9pt Arial,sans-serif;left:" +
          margins.leftMm + "mm;right:" + margins.rightMm + "mm";
        for (const [selector, edge, height, align, physicalBand] of [
          ["[data-nx-preview-running-header]", "top", margins.topMm, physical.headerAlign ?? "right", hasHeader],
          ["[data-nx-preview-running-footer]", "bottom", margins.bottomMm, numbering === "left" ? "right" : "left", hasFooter],
          ["[data-nx-preview-page-number]", "bottom", margins.bottomMm, numbering ?? "right", hasFooter],
        ] as const) {
          const mark = sheet.querySelector<HTMLElement>(selector);
          if (!mark) continue;
          mark.style.cssText = absolute + ";" + edge + ":0;height:" + (physicalBand ? 7 : height) + "mm;text-align:" + align;
          if (selector === "[data-nx-preview-running-footer]" && numbered) {
            const width = Math.floor((paper.widthMm - margins.leftMm - margins.rightMm) * (numbering === "center" ? 0.34 : 0.52));
            mark.style.width = width + "mm";
            if (align === "right") mark.style.left = "auto"; else mark.style.right = "auto";
          }
        }
        display = sheet.outerHTML;
      }
      return `<!doctype html><html lang="tr">${head}<body>${display}</body></html>`;
    });
  } finally {
    stage.remove();
  }
}
