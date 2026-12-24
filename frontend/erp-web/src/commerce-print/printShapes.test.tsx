
import { useState } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { isSalesOrderDesign, newSalesOrderDesign, type SalesOrderDesign } from "./salesOrderDesign";
import { PrintStudio } from "./PrintStudio";
import { samePrintShapes, type PrintShape } from "./printShapes";

const data = { code: "QA-1", status: "Draft", orderDate: "2026-12-20", currencyCode: "TRY", customerName: "Nexora", subtotal: 100, grandTotal: 120,
  lines: [{ stockCode: "ST-1", stockName: "Kalem", quantity: 1, unitCode: "EA", unitPrice: 100, lineTotal: 100 }] };
const record = preparePrintableDocument("sales-order", data)!;
const plain = standardPrintTemplate("sales-order");
const pos = { x: 30, y: 20, width: 33, height: 6 };
const line: PrintShape = { id: "shape-1", kind: "line", position: pos, stroke: "#CCD3DC", strokePt: .75 };
const frame: PrintShape = { id: "shape-2", kind: "rectangle", position: pos, stroke: "#103050", strokePt: 3, fill: "#F8F9FA" };
afterEach(cleanup);

describe("sales-order shapes", () => {
  it("accepts only bounded safe shapes and exact conversion flags", () => {
    const design = newSalesOrderDesign();
    expect(isSalesOrderDesign({ ...design, shapes: [line, frame], hideDefaultTotalRules: true })).toBe(true);
    for (const shapes of [[line, line], [{ ...line, fill: "#FFFFFF" }], [{ ...line, stroke: "#ffffff;display:none" }],
      [{ ...line, strokePt: .8 }], [{ ...line, position: { ...pos, width: 90 } }], [{ ...line, href: "https://example.com/" }], [{ ...line, id: "shape-99" }],
      Array.from({ length: 21 }, (_, i) => ({ ...line, id: "shape-" + (i + 1) }))]) {
      expect(isSalesOrderDesign({ ...design, shapes })).toBe(false);
    }
    const attached = { ...line, totalAnchor: "grandTotal" };
    expect(isSalesOrderDesign({ ...design, shapes: [attached] })).toBe(false);
    expect(isSalesOrderDesign({ ...design, shapes: [attached], hideDefaultTotalRules: true })).toBe(true);
    expect(isSalesOrderDesign({ ...design, shapes: [attached, { ...attached, id: "shape-3" }], hideDefaultTotalRules: true })).toBe(false);
    expect(isSalesOrderDesign({ ...design, hideDefaultTotalRules: false })).toBe(false);
    expect(samePrintShapes([line], [{ ...line, strokePt: 1 }])).toBe(false);
    expect(samePrintShapes([line], [{ ...line }])).toBe(true);
  });

  it("draws only the intended shape and preserves the copy notice and totals; old designs and other kinds are unaffected", () => {
    const template = { ...plain, salesOrderDesign: { ...newSalesOrderDesign(), shapes: [line, frame], hideDefaultTotalRules: true as const } };
    const html = buildCommercePrintHtml(record, template);
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelectorAll("[data-print-shape]")).toHaveLength(2);
    expect(doc.querySelector("[data-print-shape='shape-1'] i")?.getAttribute("style")).toContain("border-top:0.75pt solid #CCD3DC");
    expect(doc.querySelector("[data-print-shape='shape-2']")?.getAttribute("style")).toContain("border:3pt solid #103050;background-color:#F8F9FA");
    expect(html).toContain(".totals>div{border-bottom-color:transparent}");
    expect(doc.querySelector(".totals")?.textContent?.match(/Genel toplam/g)).toHaveLength(1);
    expect(doc.querySelector(".flag")?.textContent).toContain("Resmî belge değildir");
    expect(buildCommercePrintHtml(record, plain)).not.toContain(".nx-free-print-shape");
    expect(buildCommercePrintHtml({ ...record, kind: "sales-invoice" }, template))
      .toBe(buildCommercePrintHtml({ ...record, kind: "sales-invoice" }, plain));
  });

  it("omits automatic rules from order totals but preserves manually drawn rules and other document layouts", () => {
    const noShapes = buildCommercePrintHtml(record, plain);
    expect(noShapes).not.toMatch(/\.totals div\{[^}]*border-bottom:/);
    for (const layout of ["classic", "modern"] as const) {
      const selected = { ...plain, layout };
      expect(buildCommercePrintHtml(record, selected, false, true)).not.toMatch(/header\{border-(?:left|top):3px/);
      expect(buildCommercePrintHtml(record, selected)).not.toMatch(/header\{border-(?:left|top):3px/);
      expect(buildCommercePrintHtml({ ...record, kind: "sales-invoice" }, selected)).toMatch(/header\{border-(?:left|top):3px/);
    }
    expect(noShapes).toContain(".identity{border-block:0}");
    const orderTable = "main>table:not([data-nx-approved-source],[data-nx-vat-detail])";
    const rowSelector = orderTable + ">tbody>tr:not([data-print-group-row])>td";
    expect(noShapes).toContain(orderTable + ">thead>tr>th," + rowSelector + "{border-bottom:0}");
    const selection = { customers: ["name"] };
    const approvedSourceData = { documentCode: record.code, selection, sources: [
      { source: "customers" as const, columns: ["name"], rows: [{ name: "QA customer" }], totalCount: 1, truncated: false }
    ] };
    const bound = buildCommercePrintHtml({ ...record, approvedSourceData }, {
      ...plain, salesOrderDesign: { ...newSalesOrderDesign(), approvedSources: selection }
    });
    const boundDoc = new DOMParser().parseFromString(bound, "text/html");
    expect(boundDoc.querySelectorAll("main>table[data-nx-approved-source]")).toHaveLength(1);
    const ordinaryCells = [...boundDoc.querySelectorAll(rowSelector)];
    expect(ordinaryCells.length).toBeGreaterThan(0);
    expect(ordinaryCells.every(cell => !cell.closest("[data-nx-approved-source]"))).toBe(true);
    expect(new DOMParser().parseFromString(noShapes, "text/html").querySelectorAll("[data-print-shape]")).toHaveLength(0);
    const custom = buildCommercePrintHtml(record, { ...plain, salesOrderDesign: { ...newSalesOrderDesign(), shapes: [line] } });
    expect(new DOMParser().parseFromString(custom, "text/html").querySelector("[data-print-shape='shape-1'] i")?.getAttribute("style"))
      .toContain("border-top:0.75pt solid #CCD3DC");
    expect(buildCommercePrintHtml({ ...record, kind: "sales-invoice" }, standardPrintTemplate("sales-invoice")))
      .toMatch(/\.totals div\{[^}]*border-bottom:/);
  });

  it("draws an attached conversion exactly once next to its native total but not on orders missing that total", () => {
    const template = { ...plain, salesOrderDesign: { ...newSalesOrderDesign(), hideDefaultTotalRules: true as const,
      shapes: [{ ...line, totalAnchor: "grandTotal" as const }] } };
    const html = buildCommercePrintHtml(record, template);
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelectorAll("[data-print-shape='shape-1']")).toHaveLength(1);
    expect(doc.querySelector(".totals>.nx-anchored-rule-row")?.textContent).toContain("Genel toplam");
    expect(doc.querySelector(".free-print-page")).toBeNull();
    expect(buildCommercePrintHtml({ ...record, totals: record.totals.filter(([label]) => label !== "Genel toplam") }, template))
      .not.toContain('data-print-shape="shape-1"');
  });

  it("uses the toolbox and existing keyboard move/resize, Undo and explicit removal", () => {
    function Designer() {
      const [history, set] = useState<{ past: (SalesOrderDesign | null)[]; value: SalesOrderDesign | null }>({ past: [], value: null });
      return <PrintStudio template={{ ...plain, salesOrderDesign: history.value }} record={record} disabled={false}
        onChange={value => set(prev => ({ past: [...prev.past, prev.value], value }))}
        onTextEditEnd={() => {}} canUndo={history.past.length > 0} canRedo={false} onRedo={() => {}}
        onUndo={() => set(prev => ({ past: prev.past.slice(0, -1), value: prev.past.at(-1) ?? null }))}
        properties={null} actions={null}><iframe title="QA" srcDoc={buildCommercePrintHtml(record, { ...plain, salesOrderDesign: history.value })} /></PrintStudio>;
    }
    render(<Designer />);
    fireEvent.click(screen.getByRole("button", { name: "Yatay çizgi ekle" }));
    const canvas = screen.getByLabelText("Tasarım tuvali");
    const move = within(canvas).getByRole("button", { name: /^Yatay çizgi$/ });
    const rect = move.closest<HTMLElement>("[data-shape-object]")!;
    expect(rect.style.left).toBe("26%");
    fireEvent.keyDown(move, { key: "ArrowRight" });
    expect(rect.style.left).toBe("27%");
    fireEvent.keyDown(within(canvas).getByRole("button", { name: "Yatay çizgi boyutlandır" }), { key: "ArrowRight" });
    expect(rect.style.width).toBe("49%");
    fireEvent.click(screen.getByRole("button", { name: "Geri Al" }));
    expect(rect.style.width).toBe("48%");
    fireEvent.click(screen.getByRole("button", { name: "Dikdörtgen / çerçeve ekle" }));
    expect(screen.getByRole("region", { name: "Dikdörtgen / çerçeve" })).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Dolgu göster"));
    expect(screen.getByTitle("QA").getAttribute("srcdoc")).toContain("background-color:#F8F9FA");
    fireEvent.click(screen.getByRole("button", { name: "Şekli sil" }));
    expect(canvas.querySelectorAll("[data-shape-object]")).toHaveLength(1);
    fireEvent.keyDown(move, { key: "Delete" });
    expect(canvas.querySelectorAll("[data-shape-object]")).toHaveLength(0);
  });
});
