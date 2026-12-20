import { expect, it } from "vitest";
import { assignContentsBookmarks, contentsBookmarkId, printContentsMarkup, sameContentsBookmarks, type PrintBookmarkTarget, contentsPageAttribute, defaultPrintContentsPage, printContentsEntries, validPrintContentsPage, readPrintContentsPage } from "./printContentsPage";
import { newSalesOrderDesign, isSalesOrderDesign } from "./salesOrderDesign";

it("accepts only exact canonical configurations and preserves legacy omission", () => {
  expect(isSalesOrderDesign(newSalesOrderDesign())).toBe(true);
  expect(isSalesOrderDesign({ ...newSalesOrderDesign(), contentsPage: defaultPrintContentsPage() })).toBe(true);
  for (const value of [null, [], {}, { title: " ", sections: ["rows"] }, { title: "A\tB", sections: ["rows"] },
    { title: "A".repeat(61), sections: ["rows"] }, { title: "A", sections: [] }, { title: "A", sections: ["rows","header"] },
    { title: "A", sections: ["rows","rows"] }, { title: "A", sections: [["rows"]] }, { title: "A", sections: ["none"] },
    { title: "A", sections: ["rows"], outside: true }]) expect(validPrintContentsPage(value)).toBe(false);
  expect(validPrintContentsPage({ title: "A".repeat(60), sections: ["rows", "footer"] })).toBe(true);
});

it("accepts an ordered set of canonical placed bookmarks and keeps their labels as plain text", () => {
  const base = defaultPrintContentsPage();
  const item = { target: "text-20" as const, title: "Not <A>" };
  expect(validPrintContentsPage({ ...base, bookmarks: [item, { target:"reportFooter", title:"Kapanış" }] })).toBe(true);
  for (const bookmarks of [null, [], [item,item], [{ ...item, target:"text-21" }], [{ ...item, target:"text-01" }],
    [{ ...item, title:" A" }], [{ ...item, title:"a\u007f" }], [{ ...item, extra:true }], [{ ...item, target:"header" }]])
    expect(validPrintContentsPage({ ...base, bookmarks })).toBe(false);
  expect(sameContentsBookmarks([item], [{ ...item, title:"Diğer" }])).toBe(false);
  const doc = new DOMParser().parseFromString("<main></main>", "text/html");
  const contents = printContentsMarkup(doc, { ...base, bookmarks:[item,{ target:"reportFooter", title:"Kapanış" }] },
    [{}], new Map<PrintBookmarkTarget, number>([["text-20",2]]));
  const anchor = contents.querySelector("a")!;
  expect(anchor.getAttribute("href")).toBe("#nx-contents-bookmark-text-20");
  expect(anchor.querySelector("span")!.textContent).toBe("Not <A>");
  expect(anchor.querySelector("strong")!.textContent).toBe("4");
  expect(contents.querySelectorAll("a")).toHaveLength(1);
});

it("anchors only nonblank visible targets that intersect the physical sheet", () => {
  const doc = new DOMParser().parseFromString(`<main><div class="free-print-page"><div data-text-box="text-1">Not</div>
    <div data-text-box="text-2" data-print-invisible>Gizli</div><div data-text-box="text-3">  </div>
    <div data-text-box="text-4">Dışarıda</div></div><section data-nx-report-stack><section data-nx-report-band="footer">Son</section></section></main>`,"text/html");
  const main = doc.querySelector("main")!;
  for (const node of main.querySelectorAll("[data-text-box],[data-nx-report-band]")) {
    node.getBoundingClientRect = () => new DOMRect(40, node.getAttribute("data-text-box")==="text-4"?1000:60,40,20);
  }
  const items = (["text-1","text-2","text-3","text-4","reportHeader","reportFooter"] as const).map(target => ({ target,title:target }));
  const seen = new Map<PrintBookmarkTarget,number>();
  assignContentsBookmarks(main, items, seen, 2, { top: 8,bottom:150,left:8,right:200 });
  assignContentsBookmarks(main, items, seen, 3, { top: 8,bottom:150,left:8,right:200 });
  expect([...seen]).toEqual([["text-1",2],["reportFooter",2]]);
  expect(doc.getElementById(contentsBookmarkId("reportFooter"))?.textContent).toBe("Son");
  expect(doc.getElementById(contentsBookmarkId("text-2"))).toBeNull();
});

it("links printed subreport headings, distinguishing attached and parent bands", () => {
  const doc = new DOMParser().parseFromString(`<main>
    <section data-nx-report-band="header">Parent</section>
    <section data-nx-report-appendix="header"><section data-nx-report-band="header">Attachment</section></section>
    <table data-nx-vat-detail><thead><tr><th data-vat-caption>VAT</th></tr></thead></table>
    <table data-nx-fulfillment-detail hidden><thead><tr><th data-vat-caption>Hidden</th></tr></thead></table>
    </main>`,"text/html");
  const stage = doc.querySelector("main")!;
  for (const node of stage.querySelectorAll("*")) node.getBoundingClientRect = () => new DOMRect(50,60,40,20);
  const bookmarks = (["reportHeader","appendixHeader","appendixFooter","vatDetail","fulfillmentDetail"] as const)
    .map(target => ({ target, title: target }));
  const seen = new Map<PrintBookmarkTarget,number>();
  expect(validPrintContentsPage({ ...defaultPrintContentsPage(), bookmarks })).toBe(true);
  assignContentsBookmarks(stage, bookmarks, seen, 4, { top: 8,bottom:150,left:8,right:200 });
  expect([...seen]).toEqual([["reportHeader",4],["appendixHeader",4],["vatDetail",4]]);
  expect(stage.querySelector("#nx-contents-bookmark-reportHeader")?.textContent).toBe("Parent");
  expect(stage.querySelector("#nx-contents-bookmark-appendixHeader")?.textContent).toBe("Attachment");
  expect(stage.querySelector("#nx-contents-bookmark-vatDetail")?.tagName).toBe("TH");
});

it("omits absent destinations and resolves the first of repeated bands plus the new cover", () => {
  const band = { top: 12, bottom: 18 };
  expect(printContentsEntries(defaultPrintContentsPage(), [{ header: band }, { rows: band }, { rows: band, totals: band }])
    .map(({section,index}) => [section,index])).toEqual([["header",1],["rows",2],["totals",3]]);
  const target = new DOMParser().parseFromString("<main/>", "text/html").querySelector("main")!;
  target.setAttribute(contentsPageAttribute, "{broken");
  expect(readPrintContentsPage(target)).toBeUndefined();
});
