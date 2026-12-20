import { expect, it } from "vitest";
import { maxAvailablePageBandMm, maxAvailablePageSubBandMm, minimumPageBandMargins, pageBandPrintsOnPage, renderPageBands, samePageBands, validPageBands, type PrintPageBands } from "./printPageBands";
import { physicalPrintDocument } from "./physicalPrintDocument";
import { defaultPrintPaper, isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";

it("filters the selected actual report pages without counting appendix bands", () => {
  const doc = new DOMParser().parseFromString(`<main><section data-nx-report-stack="header"></section>
    <section data-nx-report-appendix="footer"><section data-nx-report-band="footer"></section></section></main>`,"text/html");
  const sheet = doc.querySelector("main")!;
  expect(pageBandPrintsOnPage(null,sheet)).toBe(true);
  expect(pageBandPrintsOnPage("withoutReportHeader",sheet)).toBe(false);
  expect(pageBandPrintsOnPage("withoutReportFooter",sheet)).toBe(true);
  expect(pageBandPrintsOnPage("withoutReportBands",sheet)).toBe(false);
  const footer = { heightMm:4, cells:{ left:{source:"company"} }, printOn:"withoutReportHeader" } as const;
  expect(validPageBands({ footer })).toBe(true);
  expect(validPageBands({ bottomMargin:footer })).toBe(false);
  expect(samePageBands({footer},{footer:{heightMm:4,cells:footer.cells}})).toBe(false);
  expect(renderPageBands({footer},undefined,() => "Firma",false,false).markup).toContain('data-nx-page-band-print-on="withoutReportHeader"');
});

it("validates reserved space and sources and encodes every printable value", () => {
  const bands: PrintPageBands = { header: { heightMm: 4, cells: { right: { source: "documentNo" } } },
    footer: { heightMm: 4, cells: { center: { source: "text", text: "<em>Footer</em>" } } } };
  expect(isSalesOrderDesign({ ...newSalesOrderDesign(), pageBands: bands })).toBe(true);
  expect(validPageBands({ footer: { ...bands.footer, heightMm: 5 } })).toBe(false);
  expect(validPageBands({ footer: { ...bands.footer, cells: { left: { source: "external" } } } })).toBe(false);
  const { markup, css } = renderPageBands(bands, undefined, () => "A&B", false, true);
  const doc = new DOMParser().parseFromString(markup, "text/html");
  expect(doc.querySelector("[data-nx-page-band=header]")?.textContent).toBe("A&B");
  expect(doc.querySelector("[data-nx-page-band=footer]")?.textContent).toBe("<em>Footer</em>");
  expect(doc.querySelector("em")).toBeNull();
  expect(css).toContain("height:7mm");
});
it("keeps four bands separate and enforces the shared space on each edge", () => {
  const bands: PrintPageBands = {
    header: { heightMm: 6, cells: { right: { source: "documentNo" } } },
    topMargin: { heightMm: 5, cells: { left: { source: "company" } } },
    footer: { heightMm: 4, cells: { right: { source: "documentDate" } } },
    bottomMargin: { heightMm: 6, cells: { left: { source: "text", text: "Alt & kenar" } } },
  };
  const paper = { ...defaultPrintPaper, margins: { topMm: 19, bottomMm: 18, leftMm: 12, rightMm: 12 } };
  expect(validPageBands(bands, paper)).toBe(true);
  expect(validPageBands(bands)).toBe(false);
  expect(validPageBands(bands, { ...paper, margins: { ...paper.margins, bottomMm: 17 } })).toBe(false);
  expect(maxAvailablePageBandMm("topMargin", paper, bands)).toBe(5);
  expect(minimumPageBandMargins(bands)).toEqual({ topMm: 19, bottomMm: 18 });
  expect(samePageBands(bands, { bottomMargin: bands.bottomMargin, footer: bands.footer, topMargin: bands.topMargin, header: bands.header })).toBe(true);
  expect(samePageBands(bands, { ...bands, bottomMargin: undefined })).toBe(false);
  const { markup, css } = renderPageBands(bands, paper, () => "<firma>", true, true, true);
  const doc = new DOMParser().parseFromString(markup, "text/html");
  expect(doc.querySelector("[data-nx-page-band=topMargin]")?.textContent).toBe("<firma>");
  expect(doc.querySelector("[data-nx-page-band=bottomMargin]")?.textContent).toBe("Alt & kenar");
  expect(doc.querySelector("firma")).toBeNull();
  expect(css).toContain('[data-nx-page-band="topMargin"]{top:7mm;height:5mm}');
  expect(css).toContain('[data-nx-page-band="bottomMargin"]{bottom:7mm;height:6mm}');
  expect(css).toContain('[data-nx-page-band="header"]{top:13mm;height:6mm;');
  expect(css).toContain('[data-nx-page-band="footer"]{bottom:14mm;height:4mm;');
});
it("reuses exactly the measured pages and consumes native break markers", () => {
  const page = (n: number) => '<!doctype html><html><head><title>QA</title></head><body><main data-nx-physical-page><div data-nx-print-break-before>Measured ' + n + '</div></main></body></html>';
  const html = physicalPrintDocument([page(1), page(2)], { widthMm: 297, heightMm: 210 })!;
  const doc = new DOMParser().parseFromString(html, "text/html");
  expect(Array.from(doc.body.children).map(sheet => sheet.textContent)).toEqual(["Measured 1", "Measured 2"]);
  expect(html).toContain("size:297mm 210mm");
  expect(html).toContain(">[data-nx-print-break-before]{break-before:auto}");
  expect(physicalPrintDocument(["<main>Not measured</main>"], { widthMm: 210, heightMm: 297 })).toBeUndefined();
});
it("reserves one repeated child per inner edge but only includes eligible child markup", () => {
  const paper = { widthMm: 210, heightMm: 297, margins: { topMm: 22, bottomMm: 20, leftMm: 12, rightMm: 12 } };
  const bands: PrintPageBands = {
    header: { heightMm: 4, cells: { left: { source: "documentNo" } },
      subBand: { heightMm: 6, when: "outstanding", cells: { left: { source: "text", text: "Bekleyen & kalan" } } } },
    topMargin: { heightMm: 4, cells: { right: { source: "company" } } },
    footer: { heightMm: 8, cells: { right: { source: "documentDate" } },
      subBand: { heightMm: 4, when: "fulfilled", cells: { left: { source: "text", text: "Tamamlandı" } } } },
  };
  expect(validPageBands(bands, paper)).toBe(true);
  expect(minimumPageBandMargins(bands)).toEqual({ topMm: 22, bottomMm: 20 });
  expect(maxAvailablePageBandMm("header", paper, bands)).toBe(4);
  expect(maxAvailablePageBandMm("topMargin", paper, bands)).toBe(4);
  expect(maxAvailablePageSubBandMm("header", paper, bands)).toBe(6);
  expect(maxAvailablePageSubBandMm("topMargin", paper, bands)).toBe(0);
  const row = { remaining: 1 } as NonNullable<Parameters<typeof renderPageBands>[6]>[number];
  const open = renderPageBands(bands, paper, () => "QA", true, true, true, [row]);
  expect(open.markup).toContain('data-nx-page-band="headerSub"');
  const html = new DOMParser().parseFromString(open.markup, "text/html");
  expect(html.querySelector('[data-nx-page-band="headerSub"] span')?.textContent).toBe("Bekleyen & kalan");
  expect(open.markup).not.toContain("footerSub");
  expect(open.css).toContain('[data-nx-page-band="headerSub"]{top:12mm;height:6mm}');
  const fulfilled = renderPageBands(bands, paper, () => "QA", false, false, true, [{ ...row, remaining: 0 }]);
  expect(fulfilled.markup).toContain('data-nx-page-band="footerSub"');
  expect(fulfilled.markup).not.toContain("headerSub");
  const empty = renderPageBands(bands, paper, () => "QA", false, false);
  expect(empty.markup).not.toContain("Sub");
  const design = renderPageBands(bands, paper, () => "QA", false, false, true, undefined, true);
  expect(design.markup.match(/data-sub-band-inactive/g)).toHaveLength(2);
  expect(validPageBands({ ...bands, footer: { ...bands.footer, subBand: null } }, paper)).toBe(false);
  expect(validPageBands({ ...bands, topMargin: { ...bands.topMargin, subBand: bands.header?.subBand } }, paper)).toBe(false);
  expect(validPageBands({ ...bands, header: { ...bands.header, heightMm: 5 } }, paper)).toBe(false);
  expect(samePageBands(bands, JSON.parse(JSON.stringify(bands)))).toBe(true);
  expect(samePageBands(bands, { ...bands, header: { heightMm: 4, cells: { left: { source: "documentNo" } } } })).toBe(false);
});
