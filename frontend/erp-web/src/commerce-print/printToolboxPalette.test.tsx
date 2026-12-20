import { useState } from "react";
import { cleanup, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PrintStudio } from "./PrintStudio";
import { preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import type { SalesOrderDesign } from "./salesOrderDesign";

const record = preparePrintableDocument("sales-order", {
  code: "QA-123", status: "Delivered", currencyCode: "TRY", customerName: "Sentetik",
  lines: [{ stockCode: "QA-ST-1", quantity: 1, unitPrice: 100, lineTotal: 100 }],
})!;
const template = standardPrintTemplate("sales-order");
const noop = () => {};
function Designer() {
  const [design, setDesign] = useState<SalesOrderDesign | null>(null);
  return <>
    <PrintStudio template={{ ...template, salesOrderDesign: design }} record={record} disabled={false}
      onChange={setDesign} onTextEditEnd={noop} canUndo={false} canRedo={false} onUndo={noop} onRedo={noop}
      properties={null} actions={null}><div>QA önizleme</div></PrintStudio>
    <output aria-label="Test tasarımı">{JSON.stringify(design)}</output>
  </>;
}
function readDesign(): SalesOrderDesign {
  return JSON.parse(screen.getByLabelText("Test tasarımı").textContent!);
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("chooses a subreport source from the generic toolbox without saving before the choice", () => {
  render(<Designer />);
  const palette = within(screen.getByRole("group", { name: "Bileşenler" }));
  fireEvent.click(palette.getByRole("button", { name: "Alt Rapor ekle" }));
  const props = within(screen.getByRole("region", { name: "Alt Rapor özellikleri" }));
  expect(props.getByLabelText("Kaynak rapor")).toHaveProperty("value", "");
  expect(readDesign()).toBeNull();
  fireEvent.change(props.getByLabelText("Kaynak rapor"), { target: { value: "vat" } });
  expect(readDesign().vatDetail).toEqual({ title: "KDV dağılımı", newPage: false });
  fireEvent.change(props.getByLabelText("Kaynak rapor"), { target: { value: "fulfillment" } });
  expect(readDesign().fulfillmentDetail).toEqual({ title: "Sipariş sevk durumu", newPage: false, scope: "all" });
  expect(props.getByRole("status").textContent).toContain("sevk verisi eksik");
  fireEvent.change(props.getByLabelText("Gösterilecek kalemler"), { target: { value: "outstanding" } });
  expect(readDesign().fulfillmentDetail?.scope).toBe("outstanding");
  fireEvent.click(props.getByRole("button", { name: "Sevk alt raporunu kaldır" }));
  expect(readDesign().fulfillmentDetail).toBeUndefined();
  expect(readDesign().vatDetail).toEqual({ title: "KDV dağılımı", newPage: false });
});

it("adds and removes an independent stock reservation subreport through the toolbox", () => {
  render(<Designer />);
  fireEvent.click(within(screen.getByRole("group", { name: "Bileşenler" })).getByRole("button", { name: "Alt Rapor ekle" }));
  const props = within(screen.getByRole("region", { name: "Alt Rapor özellikleri" }));
  fireEvent.change(props.getByLabelText("Kaynak rapor"), { target: { value: "vat" } });
  fireEvent.change(props.getByLabelText("Kaynak rapor"), { target: { value: "reservation" } });
  expect(readDesign().reservationDetail).toEqual({ title: "Stok Rezervasyonları", scope: "reserved", newPage: false });
  expect(props.getByRole("status").textContent).toContain("rezervasyon verisi eksik");
  fireEvent.change(props.getByLabelText("Gösterilecek kalemler"), { target: { value: "all" } });
  fireEvent.click(props.getByRole("checkbox", { name: "Rezervasyon alt raporunu yeni sayfadan başlat" }));
  expect(readDesign().reservationDetail).toEqual({ title: "Stok Rezervasyonları", scope: "all", newPage: true });
  fireEvent.click(props.getByRole("button", { name: "Rezervasyon alt raporunu kaldır" }));
  expect(readDesign().reservationDetail).toBeUndefined();
  expect(readDesign().vatDetail).toEqual({ title: "KDV dağılımı", newPage: false });
});

it("places all palette tools and shows only the relevant properties of the current component", async () => {
  render(<Designer />);
  const palette = within(screen.getByRole("group", { name: "Bileşenler" }));
  const picker = (name: string) => fireEvent.click(palette.getByRole("button", { name }));
  const inspector = within(screen.getByLabelText("Tasarım denetçisi"));

  picker("Etiket ekle");
  expect(readDesign().textBoxes).toHaveLength(1);
  expect(inspector.getByText("Görünüm", { exact: true })).toBeTruthy();
  expect(inspector.getByText("Davranış", { exact: true })).toBeTruthy();

  picker("Tablo ekle");
  expect(inspector.queryByText("Stiller", { exact: true })).toBeNull();
  expect(within(screen.getByRole("region", { name: "Tablo özellikleri" })).getByText("Tasarım", { exact: true })).toBeTruthy();
  fireEvent.change(inspector.getByLabelText("Satır sayısı"), { target: { value: "3" } });
  fireEvent.change(inspector.getByLabelText("Sütun sayısı"), { target: { value: "3" } });
  fireEvent.change(inspector.getByLabelText("Hücre 3, 3"), { target: { value: "Not" } });
  expect(readDesign().toolbox?.[0]).toMatchObject({ type: "table", cells: [["", "", ""], ["", "", ""], ["", "", "Not"]] });

  picker("Görsel ekle");
  expect(inspector.getByText("Görünüm", { exact: true })).toBeTruthy();
  expect(within(screen.getByRole("region", { name: "Görsel özellikleri" })).queryByText("Tasarım", { exact: true })).toBeNull();
  const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/hsAAAAASUVORK5CYII="), ch => ch.charCodeAt(0));
  const file = new File([png], "qa.png", { type: "image/png" });
  // jsdom does not decode images; actual decoding is covered by the browser fixture.
  Object.defineProperty(file, "arrayBuffer", { value: async () => png.buffer });
  vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({ width: 1, height: 1, close: vi.fn() }));
  fireEvent.change(inspector.getByLabelText("Görsel dosyası"), { target: { files: [file] } });
  await waitFor(() => expect(readDesign().toolbox?.[1]).toMatchObject({ type: "picture", source: "image", dataUrl: expect.stringMatching(/^data:image\/png;base64,/) }));
  fireEvent.change(inspector.getByLabelText("Görsel türü"), { target: { value: "logo" } });
  expect(readDesign().toolbox?.[1]).toMatchObject({ source: "logo", dataUrl: expect.any(String) });
  fireEvent.change(inspector.getByLabelText("Görsel türü"), { target: { value: "image" } });
  expect(readDesign().toolbox?.[1]).toMatchObject({ source: "image" });

  picker("Onay Kutusu ekle");
  fireEvent.change(inspector.getByLabelText("Evet/hayır alanı"), { target: { value: "delivered" } });
  expect(readDesign().toolbox?.[2]).toMatchObject({ type: "check", source: "delivered" });
  picker("Barkod ekle");
  expect(inspector.queryByLabelText("Evet/hayır alanı")).toBeNull();
  fireEvent.change(inspector.getByLabelText("Barkod kaynağı"), { target: { value: "firstStockCode" } });
  expect(readDesign().toolbox?.[3]).toMatchObject({ type: "barcode", source: "firstStockCode" });

  picker("Yatay çizgi ekle");
  picker("Dikdörtgen / çerçeve ekle");
  expect(readDesign().shapes?.map(shape => shape.kind)).toEqual(["line", "rectangle"]);
});

it("drops a component at the target and supports keyboard movement, resizing and removal", () => {
  render(<Designer />);
  const palette = within(screen.getByRole("group", { name: "Bileşenler" }));
  const plane = screen.getByLabelText("Tam sayfa serbest yerleşim");
  const coordinates = { x: 10, y: 20, left: 10, top: 20, width: 400, height: 500, right: 410, bottom: 520, toJSON: noop };
  vi.spyOn(plane, "getBoundingClientRect").mockReturnValue(coordinates);
  const data = new Map<string,string>();
  const dataTransfer = { types: ["application/x-nexora-sales-order-layout"], setData: (key: string, value: string) => data.set(key, value),
    getData: (key: string) => data.get(key) ?? "", effectAllowed: "", dropEffect: "" };
  fireEvent.dragStart(palette.getByRole("button", { name: "Tablo ekle" }), { dataTransfer });
  const overlap = createEvent.dragOver(plane, { dataTransfer });
  fireEvent(plane, overlap);
  expect(overlap.defaultPrevented).toBe(true);
  const drop = createEvent.drop(plane, { dataTransfer });
  Object.defineProperties(drop, { clientX: { value: 90 }, clientY: { value: 170 } });
  fireEvent(plane, drop);
  expect(readDesign().toolbox?.[0]?.position).toMatchObject({ x: 20, y: 30 });
  const canvas = within(screen.getByLabelText("Tasarım tuvali"));
  const move = canvas.getByRole("button", { name: "Tablo" });
  fireEvent.keyDown(move, { key: "ArrowRight" });
  expect(readDesign().toolbox?.[0]?.position.x).toBe(21);
  fireEvent.keyDown(canvas.getByRole("button", { name: "Tablo boyutlandır" }), { key: "ArrowRight" });
  expect(readDesign().toolbox?.[0]?.position.width).toBe(40);
  fireEvent.keyDown(move, { key: "Delete" });
  expect(readDesign().toolbox).toBeUndefined();
});


it("opens a context-aware menu by mouse and keyboard; copy and cut stay inside the designer", () => {
  render(<Designer />);
  const palette = within(screen.getByRole("group", { name: "Bileşenler" }));
  fireEvent.click(palette.getByRole("button", { name: "Tablo ekle" }));
  const canvas = within(screen.getByLabelText("Tasarım tuvali"));
  let first = canvas.getByRole("button", { name: "Tablo" });
  fireEvent.contextMenu(first, { clientX: 190, clientY: 160 });
  let menu = screen.getByRole("menu", { name: "Tasarım işlemleri" });
  expect(document.activeElement?.textContent).toBe("Kes");
  fireEvent.keyDown(menu, { key: "ArrowDown" });
  expect(document.activeElement?.textContent).toBe("Kopyala");
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Kopyala" }));
  expect(readDesign().toolbox).toHaveLength(1);

  first = canvas.getByRole("button", { name: "Tablo" });
  first.focus();
  fireEvent.keyDown(first, { key: "F10", shiftKey: true });
  menu = screen.getByRole("menu", { name: "Tasarım işlemleri" });
  fireEvent.keyDown(menu, { key: "Escape" });
  expect(document.activeElement).toBe(first);
  expect(screen.queryByRole("menu")).toBeNull();

  fireEvent.contextMenu(screen.getByLabelText("Tam sayfa serbest yerleşim"), { clientX: 220, clientY: 260 });
  menu = screen.getByRole("menu", { name: "Tasarım işlemleri" });
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Yapıştır" }));
  expect(readDesign().toolbox?.map(item => item.id)).toEqual(["tool-1", "tool-2"]);

  first = canvas.getAllByRole("button", { name: "Tablo" })[0]!;
  fireEvent.contextMenu(first, { clientX: 190, clientY: 160 });
  menu = screen.getByRole("menu", { name: "Tasarım işlemleri" });
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Kes" }));
  expect(readDesign().toolbox?.map(item => item.id)).toEqual(["tool-2"]);
});

it("inserts rows, columns and individual cells from a table-specific context menu", () => {
  render(<Designer />);
  fireEvent.click(within(screen.getByRole("group", { name: "Bileşenler" })).getByRole("button", { name: "Tablo ekle" }));
  const canvas = within(screen.getByLabelText("Tasarım tuvali"));
  const inspector = within(screen.getByLabelText("Tasarım denetçisi"));
  fireEvent.change(inspector.getByLabelText("Hücre 1, 1"), { target: { value: "A" } });
  fireEvent.change(inspector.getByLabelText("Hücre 2, 1"), { target: { value: "B" } });
  const action = (name: string) => {
    fireEvent.contextMenu(canvas.getByRole("button", { name: "Tablo" }));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name }));
  };
  action("Altına satır ekle");
  expect(readDesign().toolbox?.[0]).toMatchObject({ cells: [["A", ""], ["", ""], ["B", ""]] });
  action("Sağına sütun ekle");
  action("Hücre ekle");
  expect(readDesign().toolbox?.[0]).toMatchObject({ cells: [["", "A", "", ""], ["", "", ""], ["B", "", ""]],
    cellWidths: [[125,125,250,500],[250,250,500],[250,250,500]] });
  fireEvent.contextMenu(canvas.getByRole("button", { name: "Tablo" }));
  expect(within(screen.getByRole("menu")).getByRole<HTMLButtonElement>("menuitem", { name: "Soluna sütun ekle" }).disabled).toBe(true);
});

it("routes report settings to individual bands and the page info subject", () => {
  render(<Designer />);
  const inspector = within(screen.getByLabelText("Tasarım denetçisi"));
  const subject = () => inspector.getByLabelText("Özellikleri gösterilen bileşen");
  const show = (value: string) => fireEvent.change(subject(), { target: { value } });
  expect(inspector.getByLabelText("Ölçü birimi")).toBeTruthy();
  expect(inspector.queryByLabelText("Sayfa numarası")).toBeNull();
  expect(inspector.queryByText("Bölüm yükseklikleri")).toBeNull();

  show("band-totals");
  const height = inspector.getByLabelText("Toplamlar asgari yükseklik (mm)");
  fireEvent.change(height, { target: { value: "17" } });
  fireEvent.blur(height);
  expect(inspector.queryByLabelText("Belge bilgileri asgari yükseklik (mm)")).toBeNull();
  fireEvent.click(inspector.getByLabelText("Toplamlar yeni sayfadan başlasın"));
  expect(readDesign()).toMatchObject({ sectionHeightsMm: { totals: 17 }, pageBreaks: ["totals"] });

  show("pageInfo");
  fireEvent.change(inspector.getByLabelText("Sayfa numarası"), { target: { value: "right" } });
  expect(readDesign().pageNumbering).toBe("right");

  show("pageHeader");
  fireEvent.click(inspector.getByLabelText("Devam sayfalarında belge numarasını göster"));
  expect(readDesign().repeatDocumentNumber).toBe(true);
  expect(inspector.queryByLabelText("Her sayfanın altbilgisi")).toBeNull();

  show("pageFooter");
  const footer = inspector.getByLabelText("Her sayfanın altbilgisi");
  fireEvent.change(footer, { target: { value: "İç kullanım" } });
  fireEvent.blur(footer);
  expect(readDesign().runningFooter).toBe("İç kullanım");
  expect(readDesign().pageBands).toBeUndefined();
  show("report");
  expect(inspector.getByLabelText("Ölçü birimi")).toBeTruthy();
  expect(inspector.queryByLabelText("Her sayfanın altbilgisi")).toBeNull();
});

it("moves the context-clicked layer to the front or back without changing geometry", () => {
  render(<Designer />);
  const palette = within(screen.getByRole("group", { name: "Bileşenler" }));
  fireEvent.click(palette.getByRole("button", { name: "Tablo ekle" }));
  fireEvent.click(palette.getByRole("button", { name: "Tablo ekle" }));
  const canvas = within(screen.getByLabelText("Tasarım tuvali"));
  const first = canvas.getAllByRole("button", { name: "Tablo" })[0]!;
  const original = readDesign().toolbox?.map(item => item.position);
  fireEvent.contextMenu(first);
  let menu = within(screen.getByRole("menu"));
  expect(menu.getByRole<HTMLButtonElement>("menuitem", { name: "En arkaya gönder" }).disabled).toBe(true);
  fireEvent.click(menu.getByRole("menuitem", { name: "En öne getir" }));
  expect(readDesign().layerOrder?.slice(-2)).toEqual(["tool-2", "tool-1"]);
  fireEvent.contextMenu(first);
  menu = within(screen.getByRole("menu"));
  fireEvent.click(menu.getByRole("menuitem", { name: "En arkaya gönder" }));
  expect(readDesign().layerOrder?.slice(0, 2)).toEqual(["tool-1", "tool-2"]);
  expect(readDesign().toolbox?.map(item => item.position)).toEqual(original);
  fireEvent.contextMenu(screen.getByLabelText("Tam sayfa serbest yerleşim"));
  expect(within(screen.getByRole("menu")).queryByRole("menuitem", { name: "En öne getir" })).toBeNull();
});

it("uses Escape to select the current report object's parent, without acting inside inputs or menus", () => {
  render(<Designer />);
  const inspector = within(screen.getByLabelText("Tasarım denetçisi"));
  const control = () => inspector.getByRole("combobox", { name: "Özellikleri gösterilen bileşen" });
  const paper = screen.getByRole("region", { name: "Tasarım sayfası" });
  fireEvent.change(control(), { target: { value: "documentDate" } });
  fireEvent.keyDown(control(), { key: "Escape" });
  expect(control()).toHaveProperty("value", "documentDate");
  fireEvent.contextMenu(paper);
  const menu = screen.getByRole("menu");
  fireEvent.keyDown(menu, { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
  expect(control()).toHaveProperty("value", "documentDate");
  fireEvent.keyDown(paper, { key: "Escape" });
  expect(control()).toHaveProperty("value", "band-title");
  expect(inspector.getByLabelText("Belge başlığı asgari yükseklik (mm)")).toBeTruthy();
  fireEvent.keyDown(paper, { key: "Escape" });
  expect(control()).toHaveProperty("value", "report");
  expect(inspector.getByLabelText("Ölçü birimi")).toBeTruthy();
  expect(readDesign()).toBeNull();
});

it("adds, reopens without resetting, and removes a dataset subreport from Alan Listesi", () => {
  render(<Designer />);
  const reveal = (search: string) => {
    fireEvent.click(screen.getByRole("button", { name: "Belge alanlarını aç" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Belge alanı ara" }), { target: { value: search } });
  };

  reveal("depo");
  expect(readDesign()).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Stok Rezervasyonları alt raporunu ekle" }));
  const props = () => within(screen.getByRole("region", { name: "Alt Rapor özellikleri" }));
  expect(props().getByLabelText("Kaynak rapor")).toHaveProperty("value", "reservation");
  fireEvent.change(props().getByLabelText("Gösterilecek kalemler"), { target: { value: "all" } });
  const changed = readDesign();

  reveal("depo");
  fireEvent.click(screen.getByRole("button", { name: "Stok Rezervasyonları alt raporunu aç" }));
  expect(readDesign()).toEqual(changed);
  expect(props().getByLabelText("Gösterilecek kalemler")).toHaveProperty("value", "all");

  reveal("vergi");
  fireEvent.click(screen.getByRole("button", { name: "Sipariş KDV dağılımı alt raporunu ekle" }));
  expect(readDesign().vatDetail).toMatchObject({ newPage: false });
  expect(readDesign().reservationDetail).toEqual(changed.reservationDetail);
  expect(props().getByLabelText("Kaynak rapor")).toHaveProperty("value", "vat");

  reveal("depo");
  fireEvent.click(screen.getByRole("button", { name: "Stok Rezervasyonları alt raporunu aç" }));
  fireEvent.click(props().getByRole("button", { name: "Rezervasyon alt raporunu kaldır" }));
  expect(readDesign().reservationDetail).toBeUndefined();
  expect(readDesign().vatDetail).toBeDefined();
});
