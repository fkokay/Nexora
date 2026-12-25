
import { afterEach, describe, expect, it, vi } from "vitest";
import { pageBreakAttribute } from "./printPageBreaks";
import { contentsPageAttribute } from "./printContentsPage";
import { crossBandsAttribute } from "./printCrossBands";
import { paginateFreeBandPreview } from "./paginateFreeBandPreview";
import { physicalPrintDocument } from "./physicalPrintDocument";
import { defaultPrintPaper } from "./salesOrderDesign";

const doc = (repeat: boolean) => new DOMParser().parseFromString(`<!doctype html><html><head><title>QA</title></head><body><main>
  <section class="free-print-page">Belgeye özgü serbest alan</section><header>Üst bilgi</header>
  <table class="nx-free-rows"><thead${repeat ? "" : ' style="display:table-row-group"'}><tr><td>Başlık</td></tr></thead>
  <tbody>${Array.from({ length: 8 }, (_, i) => "<tr><td>QA" + i + "</td></tr>").join("")}</tbody></table>
  <section class="totals">Genel toplam</section></main></body></html>`, "text/html");

const measure = (sizes: { header?: number; row?: number } = {}) => {
  const height = (element: Element) => {
    if (element.matches("header")) return sizes.header ?? 150;
    if (element.matches("table")) return (element.querySelector("thead") ? 25 : 0) + element.querySelectorAll("tbody tr").length * (sizes.row ?? 100);
    if (element.matches(".totals")) return 38;
    if (element.matches("[data-nx-report-stack]")) return 55;
    if (element.matches("footer")) return 24;
    return 0;
  };
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function(this: HTMLElement) {
    const siblings = Array.from(this.parentElement?.children ?? []);
    const top = this.matches("main") ? 0 : 38 + siblings.slice(0, siblings.indexOf(this)).reduce((sum, el) => sum + height(el), 0);
    return new DOMRect(0, top, 200, height(this));
  });
};

afterEach(() => vi.restoreAllMocks());

describe("measured free-band preview", () => {
  const paper = { ...defaultPrintPaper, widthMm: 110, heightMm: 110 };
  it.each([true, false])("preserves document sequence and conditions repeated headings (repeat=%s)", repeat => {
    measure();
    const source = doc(repeat);
    const before = source.body.innerHTML;
    const pages = paginateFreeBandPreview(source, paper)!.map(html => new DOMParser().parseFromString(html, "text/html"));
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.flatMap(page => Array.from(page.querySelectorAll("tbody td"), el => el.textContent))).toEqual(Array.from({ length: 8 }, (_, i) => "QA" + i));
    expect(pages.filter(page => page.querySelector("thead"))).toHaveLength(repeat ? pages.length : 1);
    expect(pages.filter(page => page.querySelector(".free-print-page"))).toEqual(pages.slice(0, 1));
    expect(pages.filter(page => page.querySelector(".totals"))).toEqual(pages.slice(-1));
    expect(source.body.innerHTML).toBe(before);
  });
  it("prints distinct continuation footers without duplicating order rows or the closing footer", () => {
    measure({ header: 150, row: 76 });
    const source = new DOMParser().parseFromString(`<main><header>Belge</header>
      <table data-print-grouped data-print-repeat-footer><thead><tr><th>Grup</th></tr></thead><tbody>
        ${Array.from({ length: 7 }, (_, i) => '<tr data-line="' + i + '"><td>' + i + '</td></tr>').join("")}
        <tr data-print-group-row="foot"><td><div class="nx-print-group-subtotal"><span>Grup toplamı</span><strong>700 TRY</strong></div></td></tr>
      </tbody></table></main>`,"text/html");
    const physical = paginateFreeBandPreview(source,paper,undefined,undefined,undefined,{})!;
    const sheets = physical.map(html => new DOMParser().parseFromString(html,"text/html"));
    expect(sheets.length).toBeGreaterThan(1);
    expect(sheets.flatMap(sheet => [...sheet.querySelectorAll("[data-line]")].map(row => row.getAttribute("data-line"))))
      .toEqual(["0","1","2","3","4","5","6"]);
    for (const sheet of sheets.slice(0,-1)) {
      expect(sheet.querySelector("[data-print-continuation-footer]")?.textContent).toContain("Grup toplamı (devam)700 TRY");
    }
    expect(sheets.at(-1)?.querySelectorAll("[data-print-group-row=foot]")).toHaveLength(1);
    expect(sheets.at(-1)?.querySelector("[data-print-continuation-footer]")).toBeNull();
  });
  it("moves only groups that fit intact, and still splits oversized groups without losing rows", () => {
    const run = (keep: boolean) => {
      measure();
      const table = (codes: string[], marked: boolean) => `<table data-print-grouped ${marked ? "data-print-keep-group" : ""}>
        <thead><tr><th>Grup</th></tr></thead><tbody>${codes.map(code => "<tr><td>" + code + "</td></tr>").join("")}</tbody></table>`;
      const source = new DOMParser().parseFromString("<main><header>Belge</header>" +
        table(["S1","S2"],keep) + table(["L1","L2","L3","L4","L5","L6","L7","L8"],keep) + "</main>", "text/html");
      return paginateFreeBandPreview(source,paper)!.map(html => {
        const doc = new DOMParser().parseFromString(html,"text/html");
        return [...doc.querySelectorAll("tbody td")].map(cell => cell.textContent);
      });
    };
    const normal = run(false);
    expect(normal[0]).toEqual(["S1"]);
    const kept = run(true);
    expect(kept[0]).toEqual([]);
    expect(kept[1]?.slice(0,2)).toEqual(["S1","S2"]);
    expect(kept.filter(page => page.some(cell => cell?.startsWith("L"))).length).toBeGreaterThan(1);
    expect(kept.flat()).toEqual(["S1","S2","L1","L2","L3","L4","L5","L6","L7","L8"]);
  });
  it("paints measured cross-band sides on intermediate sheets and no artificial closing edges", () => {
    measure();
    const source = doc(true);
    const item = { id: "cross-frame", kind: "box", startBand: "header", endBand: "totals",
      startOffsetMm: 2, endOffsetMm: 1, xMm: 2, widthMm: 30, stroke: "#123456", strokePt: 2 };
    source.querySelector("main")!.setAttribute(crossBandsAttribute, JSON.stringify([item]));
    const html = paginateFreeBandPreview(source, paper, undefined, undefined, undefined, {})!;
    const printHtml = physicalPrintDocument(html, paper);
    if (!printHtml) throw new Error("Expected printable physical pages");
    const pages = new DOMParser().parseFromString(printHtml, "text/html");
    const segments = [...pages.querySelectorAll('[data-nx-cross-band-segment="cross-frame"]')];
    expect(segments.length).toBeGreaterThan(2);
    expect(segments).toHaveLength(html.length);
    expect(segments.every(fragment => fragment.querySelector('[data-cross-edge="sides"]')?.getAttribute("d")?.match(/M /g)?.length === 2)).toBe(true);
    expect(segments.filter(fragment => fragment.querySelector('[data-cross-edge="top"]'))).toEqual(segments.slice(0, 1));
    expect(segments.filter(fragment => fragment.querySelector('[data-cross-edge="bottom"]'))).toEqual(segments.slice(-1));
    expect(pages.querySelector("[" + crossBandsAttribute + "]")).toBeNull();
    source.querySelector("main")!.setAttribute(crossBandsAttribute, "invalid");
    expect(paginateFreeBandPreview(source, paper, undefined, undefined, undefined, {})!.length).toBe(html.length);
  });
  it("inserts a physical contents page with actual links, measured page numbers and no absent footer", () => {
    measure();
    const source = doc(true);
    source.querySelector("main")!.setAttribute(contentsPageAttribute, JSON.stringify({
      title: "İçerik <test>", sections: ["header", "rows", "totals", "footer"],
    }));
    const inspected: Array<{ page: number; header: boolean }> = [];
    const html = paginateFreeBandPreview(source, paper, "right", "Devam", "Alt satır", {
      measureSheet: (stage, page) => inspected.push({ page, header: !!stage.querySelector("header") }),
    })!;
    expect(inspected.map(sheet => sheet.page)).toEqual(html.slice(1).map((_, i) => i + 2));
    expect(inspected[0]?.header).toBe(true);
    const print = new DOMParser().parseFromString(physicalPrintDocument(html, paper)!, "text/html");
    const pages = Array.from(print.querySelectorAll("main"));
    expect(pages.length >= 4).toBe(true);
    expect(pages[0]!.querySelector("h1")!.textContent).toBe("İçerik <test>");
    expect(print.querySelector("test")).toBeNull();
    expect(pages[0]!.querySelector("table")).toBeNull();
    expect(pages[1]!.querySelector("[data-nx-preview-running-header]")).toBeNull();
    expect(pages[2]!.querySelector("[data-nx-preview-running-header]")!.textContent).toBe("Devam");
    expect(pages[0]!.querySelector("[data-nx-preview-page-number]")!.textContent).toBe(`Sayfa 1 / ${pages.length}`);
    const links = Array.from(pages[0]!.querySelectorAll("a"));
    expect(links).toHaveLength(3);
    for (const [i, selector] of ["header", "table", ".totals"].entries()) {
      const realPage = pages.findIndex(page => page.querySelector(selector));
      expect(links[i]!.querySelector("strong")!.textContent).toBe(String(realPage + 1));
      expect(print.querySelector(links[i]!.getAttribute("href")!)).toBe(pages[realPage]);
    }
    expect(print.querySelector("[" + contentsPageAttribute + "]")).toBeNull();
  });
  it("repeats the active inner heading on continuation sheets without duplicating details or subtotals", () => {
    measure({ header: 60, row: 44 });
    const source = doc(true);
    const table = source.querySelector("table")!;
    table.setAttribute("data-print-repeat-group", "");
    table.tHead!.innerHTML = '<tr data-print-group-row="head"><td>Ana A</td></tr>';
    table.tBodies[0]!.insertAdjacentHTML("afterbegin", '<tr data-print-group-row="head" data-print-inner-group="head"><td>Alt X</td></tr>');
    table.tBodies[0]!.insertAdjacentHTML("beforeend", '<tr data-print-group-row="foot" data-print-inner-group="foot"><td>Alt toplam</td></tr><tr data-print-group-row="foot"><td>Ana toplam</td></tr>');
    const pages = paginateFreeBandPreview(source, paper, undefined, undefined, undefined, {})!.map(html => new DOMParser().parseFromString(html, "text/html"));
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.flatMap(page => Array.from(page.querySelectorAll("tbody tr:not([data-print-group-row]) td"), el => el.textContent)))
      .toEqual(Array.from({ length: 8 }, (_, i) => "QA" + i));
    for (const page of pages.filter(page => page.querySelector("tbody tr:not([data-print-group-row])"))) {
      expect(page.querySelector("thead")?.textContent).toBe("Ana A");
      expect(page.querySelector('[data-print-inner-group="head"]')?.textContent).toBe("Alt X");
    }
    const last = pages.at(-1)!;
    expect([...last.querySelectorAll('[data-print-group-row="foot"]')].map(r => r.textContent)).toEqual(["Alt toplam", "Ana toplam"]);
    expect(last.querySelector('[data-print-continued-inner]')).not.toBeNull();
  });
  it.each([false, true])("keeps contents links correct with forced totals, repeated page bands and optional footer (%s)", withFooter => {
    measure({ header: 45, row: 37 });
    const source = doc(true);
    const main = source.querySelector("main")!;
    main.querySelector(".totals")!.setAttribute(pageBreakAttribute, "true");
    main.insertAdjacentHTML("afterbegin", '<div data-nx-page-band="header">Tekrarlanan kaşe alanı</div>');
    if (withFooter) main.insertAdjacentHTML("beforeend", "<footer>Ek belge açıklaması</footer>");
    const render = () => paginateFreeBandPreview(source, paper, undefined, undefined, undefined, {})!;
    const withoutCover = render();
    main.setAttribute(contentsPageAttribute, JSON.stringify({ title: "İçindekiler", sections: ["header", "rows", "totals", "footer"] }));
    const withCover = render();
    const printed = new DOMParser().parseFromString(physicalPrintDocument(withCover, paper)!, "text/html");
    const pages = [...printed.querySelectorAll("main")];
    expect(pages).toHaveLength(withoutCover.length + 1);
    expect(pages[0]!.querySelectorAll("a")).toHaveLength(withFooter ? 4 : 3);
    expect(pages[0]!.querySelector("[data-nx-page-band]")).toBeNull();
    expect(pages.slice(1).every(page => page.querySelectorAll('[data-nx-page-band="header"]').length === 1)).toBe(true);
    const totals = pages.findIndex(page => page.querySelector(".totals"));
    expect(totals).toBeGreaterThan(pages.findIndex(page => page.querySelector("table")));
    expect(pages[totals]!.querySelector("table")).toBeNull();
    const link = [...pages[0]!.querySelectorAll("a")].find(node => node.textContent?.startsWith("Toplamlar"))!;
    expect(link.querySelector("strong")!.textContent).toBe(String(totals + 1));
    expect(printed.querySelector(link.getAttribute("href")!)).toBe(pages[totals]);
    main.removeAttribute(contentsPageAttribute);
    expect(render()).toEqual(withoutCover);
  });
  it("repeats only margin bands on a contents cover and every band on the body", () => {
    measure();
    const source = doc(true);
    const main = source.querySelector("main")!;
    main.insertAdjacentHTML("beforeend", ["header", "footer", "topMargin", "bottomMargin"]
      .map(kind => '<div data-nx-page-band="' + kind + '">' + kind + '</div>').join(""));
    main.setAttribute(contentsPageAttribute, JSON.stringify({ title: "İçindekiler", sections: ["rows"] }));
    const pages = paginateFreeBandPreview(source, paper, "right", undefined, undefined, {})!;
    const printed = new DOMParser().parseFromString(physicalPrintDocument(pages, paper)!, "text/html");
    const sheets = [...printed.querySelectorAll("main")];
    expect(sheets).toHaveLength(pages.length);
    expect([...sheets[0]!.querySelectorAll("[data-nx-page-band]")].map(e => e.getAttribute("data-nx-page-band")))
      .toEqual(["topMargin","bottomMargin"]);
    expect(sheets.slice(1).every(e => e.querySelectorAll("[data-nx-page-band]").length === 4)).toBe(true);
    expect(sheets.every(e => e.querySelector<HTMLElement>("[data-nx-preview-page-number]")?.style.height === "7mm")).toBe(true);
  });
  it.each([true,false])("keeps a one-time report heading and closing band outside repeated page anatomy (%s)", newPage => {
    measure();
    const source = doc(true);
    const main = source.querySelector("main")!;
    main.insertAdjacentHTML("afterbegin", '<div data-nx-page-band="header">Repeated</div><section data-nx-report-band="header">Opening once</section>');
    main.insertAdjacentHTML("beforeend", '<section data-nx-report-band="footer"' + (newPage ? " " + pageBreakAttribute : "") + '>Closing once</section>');
    main.setAttribute(contentsPageAttribute, JSON.stringify({ title: "İçindekiler", sections: ["header","rows","totals"] }));
    const pages = paginateFreeBandPreview(source, paper, undefined, undefined, undefined, {})!;
    const parsed = new DOMParser().parseFromString(physicalPrintDocument(pages, paper)!, "text/html");
    const sheets = [...parsed.querySelectorAll("main")];
    const opener = parsed.querySelector('[data-nx-report-band="header"]')!;
    const closer = parsed.querySelector('[data-nx-report-band="footer"]')!;
    expect(opener.parentElement).toBe(sheets[1]);
    expect(closer.parentElement).toBe(sheets.at(-1));
    expect(parsed.querySelectorAll("[data-nx-report-band]")).toHaveLength(2);
    expect(parsed.querySelectorAll("[data-nx-page-band]")).toHaveLength(sheets.length - 1);
    if (newPage) expect(sheets.at(-1)!.querySelector(".totals")).toBeNull();
    else expect(sheets.at(-1)!.querySelector(".totals")).not.toBeNull();
  });
  it("keeps a one-time report closing child together with its parent after a page break", () => {
    measure();
    const source = doc(true);
    source.querySelector("main")!.insertAdjacentHTML("beforeend", '<section data-nx-report-stack="footer" ' + pageBreakAttribute
      + '><section data-nx-report-band="footer">Parent once</section><section data-nx-report-sub-band="footer">Child once</section></section>');
    const paginated = paginateFreeBandPreview(source, paper, undefined, undefined, undefined, {})!;
    const combined = new DOMParser().parseFromString(physicalPrintDocument(paginated, paper)!, "text/html");
    const final = [...combined.querySelectorAll("main")].at(-1)!;
    expect(final.querySelector(".totals")).toBeNull();
    expect(final.querySelector("[data-nx-report-band]")?.nextElementSibling?.hasAttribute("data-nx-report-sub-band")).toBe(true);
    expect(combined.querySelectorAll("[data-nx-report-sub-band]")).toHaveLength(1);
  });
  it("lets the continuous view take over when a block cannot fit a page", () => {
    measure({ header: 5000 });
    expect(paginateFreeBandPreview(doc(true), paper)).toBeNull();
  });
});


it("adds page numbers only to enabled previews and paginates a normal order table", () => {
  const paper = { ...defaultPrintPaper, widthMm: 110, heightMm: 110 };
  measure();
  const source = doc(true);
  source.querySelector("table")!.className = "";
  const pages = paginateFreeBandPreview(source, paper, "right")!;
  expect(pages.length).toBeGreaterThan(1);
  pages.forEach((html, index) => {
    const page = new DOMParser().parseFromString(html, "text/html");
    expect(page.querySelector("[data-nx-preview-page-number]")?.textContent).toBe(`Sayfa ${index + 1} / ${pages.length}`);
  });
  expect(source.querySelector("[data-nx-preview-page-number]")).toBeNull();
  expect(paginateFreeBandPreview(doc(true), paper)!.join("")).not.toContain("data-nx-preview-page-number");
});

it("repeats the document identity only on continuation pages", () => {
  measure();
  const paper = { ...defaultPrintPaper, widthMm: 110, heightMm: 110 };
  const pages = paginateFreeBandPreview(doc(true), paper, "center", "Belge No: <NXR>")!;
  expect(pages.length).toBeGreaterThan(1);
  pages.forEach((html, index) => {
    const parsed = new DOMParser().parseFromString(html, "text/html");
    expect(parsed.querySelector("[data-nx-preview-running-header]")?.textContent).toBe(index ? "Belge No: <NXR>" : undefined);
    expect(parsed.querySelector("nxr")).toBeNull();
  });
});

it("shows the formatted running footer once on every page including the first", () => {
  measure();
  const source = doc(true);
  source.querySelector("table")!.className = "";
  const paper = { ...defaultPrintPaper, widthMm: 110, heightMm: 110 };
  const pages = paginateFreeBandPreview(source, paper, undefined, undefined, 'İç kullanım <QA>')!;
  expect(pages.length).toBeGreaterThan(1);
  for (const html of pages) {
    const parsed = new DOMParser().parseFromString(html, "text/html");
    expect([...parsed.querySelectorAll("[data-nx-preview-running-footer]")].map(el => el.textContent)).toEqual(["İç kullanım <QA>"]);
    expect(parsed.querySelector("qa")).toBeNull();
  }
  expect(source.querySelector("[data-nx-preview-running-footer]")).toBeNull();
});

it("does not orphan a group heading and column labels at the bottom of a page", () => {
  measure({ header: 210, row: 45 });
  const source = doc(false);
  source.querySelector("table")!.setAttribute("data-print-grouped", "");
  source.querySelector("tbody")!.innerHTML = '<tr data-print-group-row="head"><th>GROUP</th></tr>'
    + '<tr data-print-group-row="columns"><td>COL</td></tr><tr><td>FIRST</td></tr><tr><td>SECOND</td></tr>';
  const pages = paginateFreeBandPreview(source, { ...defaultPrintPaper, widthMm: 110, heightMm: 110 })!
    .map(html => new DOMParser().parseFromString(html, "text/html"));
  expect(pages[0].querySelector("table")).toBeNull();
  expect(pages[1].querySelector("tbody")?.textContent).toMatch(/^GROUPCOLFIRST/);
});

it("starts rows and totals on their own pages without empty frames or repeated data", () => {
  measure();
  const source = doc(true);
  const table = source.querySelector("table")!;
  table.className = "";
  table.setAttribute("data-nx-print-break-before", "");
  source.querySelector(".totals")!.setAttribute("data-nx-print-break-before", "");
  const paper = { ...defaultPrintPaper, widthMm: 110, heightMm: 110 };
  const pages = paginateFreeBandPreview(source, paper)!.map(html => new DOMParser().parseFromString(html, "text/html"));
  expect(pages[0].querySelector("table")).toBeNull();
  expect(pages[1].querySelector("tbody td")?.textContent).toBe("QA0");
  expect(pages.at(-1)?.querySelector(".totals")?.textContent).toBe("Genel toplam");
  expect(pages.at(-1)?.querySelector("table")).toBeNull();
  expect(pages.every(page => !!page.querySelector("main")?.textContent?.trim())).toBe(true);
  expect(pages.flatMap(page => Array.from(page.querySelectorAll("tbody td"), node => node.textContent)))
    .toEqual(Array.from({ length: 8 }, (_, i) => "QA" + i));
});


it("prints placed page info on every physical page without repeating unrelated free fields", () => {
  measure();
  const source = doc(true);
  const overlay = source.querySelector(".free-print-page")!;
  overlay.innerHTML = '<div data-text-box="text-1">Sadece ilk sayfa</div>' +
    ['page', 'pageTotal', 'total'].map((mode, i) =>
      '<div data-toolbox-type="pageInfo" data-toolbox-object="tool-' + (i + 1) + '" style="left:37%;top:62%">' +
      '<span data-nx-placed-page-info="' + mode + '"></span></div>').join("");
  const original = source.body.innerHTML;
  const paper = { ...defaultPrintPaper, widthMm: 110, heightMm: 110 };
  const output = paginateFreeBandPreview(source, paper, undefined, undefined, undefined, {})!;
  const parsed = output.map(html => new DOMParser().parseFromString(html, "text/html"));
  expect(parsed.length).toBeGreaterThan(1);
  for (const [index, page] of parsed.entries()) {
    const markers = [...page.querySelectorAll("[data-nx-placed-page-info]")];
    expect(markers.map(marker => marker.textContent)).toEqual([
      "Sayfa " + (index + 1), `Sayfa ${index + 1} / ${output.length}`, "Toplam sayfa: " + output.length,
    ]);
    expect(markers.every(marker => marker.parentElement?.getAttribute("style") === "left:37%;top:62%")).toBe(true);
    expect(page.querySelector("[data-nx-preview-page-number]")).toBeNull();
    expect(page.querySelector("[data-text-box]")?.textContent).toBe(index === 0 ? "Sadece ilk sayfa" : undefined);
  }
  const physical = new DOMParser().parseFromString(physicalPrintDocument(output, paper)!, "text/html");
  expect(physical.querySelectorAll("[data-nx-placed-page-info]")).toHaveLength(3 * output.length);
  expect(source.body.innerHTML).toBe(original);
});

describe("standard order printable width", () => {
  it.each([580, 740])("rejects only an overflowing standard order table (%s px)", width => {
    measure({ header: 40, row: 30 });
    const previous = vi.mocked(HTMLElement.prototype.getBoundingClientRect).getMockImplementation()!;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function(this: HTMLElement) {
      const bounds = previous.call(this);
      if (this.matches("main")) return new DOMRect(0, 0, 794, bounds.height);
      if (this.matches("table")) return new DOMRect(46, bounds.top, width, bounds.height);
      return bounds;
    });
    const source = new DOMParser().parseFromString(
      '<main><header>QA</header><table class="nx-standard-order-rows"><thead><tr><th>Tutar</th></tr></thead><tbody><tr><td class="num">1.234.567,89</td></tr></tbody></table></main>',
      "text/html");
    const pages = paginateFreeBandPreview(source, defaultPrintPaper, undefined, undefined, undefined, {});
    if (width > 700) expect(pages).toBeNull();
    else expect(pages?.join("")).toContain("1.234.567,89");
  });
});
