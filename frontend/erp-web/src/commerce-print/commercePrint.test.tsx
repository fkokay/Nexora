import { defaultRowsLayout } from "./printRowsLayout";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";
import { CommandProvider } from "../commands/CommandProvider";
import { KeepAliveViews } from "../WorkspaceComponents";
import { useWorkspaceTabs } from "../useWorkspaceTabs";
import { PrintDesignWorkspacePage, PrintDesignWorkspaceProvider } from "./PrintDesignWorkspace";
import { PRINT_DESIGN_PAGE } from "./printDesignRoute";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommercePrintButton, CommercePrintByIdButton } from "./CommercePrintButton";
import { buildCommercePrintHtml, preparePrintableDocument, printKinds, printLabels, printStatus, standardPrintTemplate, type PrintTemplate } from "./commercePrint";
import { movePrintBlock, nudgePrintBlock, printBlockBoundary, standardPrintBlockOrder, validPrintOrder, type PrintOrderItem } from "./printBlockOrder";

const api = vi.hoisted(() => vi.fn());
vi.mock("../erpApi", () => ({ api }));
afterEach(() => { cleanup(); api.mockReset(); });

const sample = { id: "fixture", code: "NXR-17", invoiceDate: "2026-12-17", requestDate: "2026-12-17", status: "Posted", customerName: "Kuzey Ege", currencyCode: "TRY", grandTotal: 120,
  notes: '<script>alert("bad")</script>', lines: [{ stockCode: "MM-10", stockName: '<img src="bad">', quantity: 2, unitCode: "ADET", estimatedUnitPrice: 50, unitPrice: 50, lineTotal: 120 }] };

describe("commercial print", () => {
  it.each([true, false])("only links the loopback PDF service in development (%s)", async dev => {
    vi.stubEnv("DEV", dev);
    try {
      api.mockResolvedValue({ kind: "sales-order", templates: [], defaultTemplateId: null });
      render(<CommercePrintButton token="fixture" kind="sales-order" data={sample} />);
      fireEvent.click(screen.getByRole("button", { name: "Yazdır" }));
      await screen.findByText("Yazdır / PDF kaydet");
      const link = screen.queryByText("PDF ekleri ve test imzası", { selector: "a" });
      if (dev) {
        expect(link?.getAttribute("href")).toBe("http://127.0.0.1:8766/");
        expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
      } else expect(link).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("styles header and data independently, preserves required rows and ignores invalid or unrelated layouts", () => {
    const design = { ...newSalesOrderDesign(), rowsLayout: { ...defaultRowsLayout, x: 8, width: 86, offsetMm: 9, repeatHeader: false,
      headers: { price: { caption: "Özel <Fiyat>", align: "center" as const } },
      cells: { price: { align: "right" as const, edges: ["bottom" as const], borderPt: 2, borderColor: "#102030", format: "currency" as const } } } };
    const doc = preparePrintableDocument("sales-order", { ...sample, lines: [sample.lines[0], { ...sample.lines[0], stockCode: "MM-11" }] })!;
    const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: design };
    expect(isSalesOrderDesign(design)).toBe(true);
    const html = buildCommercePrintHtml(doc, template);
    expect(html).toContain("width:86%;margin-left:8%;margin-top:0");
    expect(html).toContain('<thead style="display:table-row-group">');
    expect(html).toContain('style="text-align:center">Özel &lt;Fiyat&gt;');
    expect(html.match(/border-bottom:2pt solid #102030;[^"]*">50 TRY/g)).toHaveLength(2);
    expect(html).toContain("MM-10");
    expect(html).toContain("MM-11");
    expect(buildCommercePrintHtml(doc, template, false, true)).toContain('data-print-cell="price" data-print-part="body"');
    expect(buildCommercePrintHtml({ ...doc, kind: "sales-invoice" }, template)).not.toContain("nx-designed-rows");
    const invalid = { ...design, rowsLayout: { ...design.rowsLayout, width: 100 } };
    expect(isSalesOrderDesign(invalid)).toBe(false);
    expect(buildCommercePrintHtml(doc, { ...template, salesOrderDesign: invalid })).not.toContain("nx-designed-rows");
    expect(isSalesOrderDesign({ ...design, lineColumns: ["item", "quantity", "total"] })).toBe(false);
    expect(isSalesOrderDesign({ ...design, rowsLayout: { ...design.rowsLayout, cells: { price: { color: "#123456;display:none" } } } })).toBe(false);
  });

  it("edits a selected template cell, previews its border, then saves and reopens the row section", async () => {
    let saved: PrintTemplate = { ...standardPrintTemplate("sales-order"), id: "with-rows", name: "Firma kopyası" };
    api.mockImplementation(async (_path: string, _token: string, init?: RequestInit) => {
      if (init?.method === "PUT") { saved = { ...saved, ...JSON.parse(String(init.body)) }; return saved; }
      return { kind: "sales-order", defaultTemplateId: saved.id, templates: [saved] };
    });
    function Workspace() {
      const tabs = useWorkspaceTabs({ locale: "tr", standaloneStudio: false, embeddedStudioTool: false, platformSession: false, pageResults: [], onSelectModule: () => {} });
      const keys = tabs.moduleTabs.map(tab => tab.id);
      return <PrintDesignWorkspaceProvider openPages={keys} atLimit={false} token="fixture" onCloseTab={tabs.closeModuleTab}>
        <button type="button" onClick={() => tabs.setPage("sales-order-document")}>Siparişi aç</button>
        <KeepAliveViews activeKey={tabs.page} openKeys={keys}>
          {tabs.page === PRINT_DESIGN_PAGE ? <PrintDesignWorkspacePage /> : tabs.page === "sales-order-document"
            ? <CommercePrintButton token="fixture" kind="sales-order" data={sample} canManage /> : null}
        </KeepAliveViews>
      </PrintDesignWorkspaceProvider>;
    }
    render(<CommandProvider><Workspace /></CommandProvider>);
    fireEvent.click(screen.getByText("Siparişi aç"));
    fireEvent.click(screen.getByRole("button", { name: /^Yazdır$/ }));
    fireEvent.click(await screen.findByText("Tasarımı düzenle"));
    const studio = screen.getByRole("region", { name: "Baskı Tasarımcısı" });
    expect(within(studio).getByTitle("Serbest yerleşim belge zemini").getAttribute("srcdoc")).toContain('class="nx-free-rows"');
    expect(within(studio).getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).not.toContain('class="nx-free-rows"');
    fireEvent.click(screen.getByLabelText("Belge Yapısını aç veya kapat"));
    const tree = screen.getByRole("navigation", { name: "Belge Yapısı" });
    expect(studio.querySelector(".nx-print-studio-properties")).toHaveProperty("hidden", true);
    fireEvent.click(within(tree).getByRole("button", { name: /^Birim fiyat$/ }));
    expect(screen.queryByRole("navigation", { name: "Belge Yapısı" })).toBeNull();
    const props = screen.getByRole("group", { name: "Satır Bölümü › Birim fiyat" });
    fireEvent.change(within(props).getByLabelText("Yatay hizalama"), { target: { value: "right" } });
    fireEvent.click(within(props).getByText("Görünüm", { selector: "summary" }));
    fireEvent.click(within(props).getByRole("button", { name: "Alt" }));
    const width = within(props).getByLabelText("Kalınlık (pt)");
    fireEvent.change(width, { target: { value: "2" } });
    fireEvent.blur(width);
    fireEvent.change(within(props).getByLabelText("Sayı biçimi"), { target: { value: "currency" } });
    const html = within(screen.getByRole("region", { name: "Baskı Tasarımcısı" })).getByTitle("Sayfa ölçümü").getAttribute("srcdoc")!;
    expect(html).toContain("border-bottom:2pt solid #0a192f;border-left:0");
    expect(html).toContain("50 TRY");
    fireEvent.click(screen.getByText("Tasarımı kaydet"));
    await waitFor(() => expect(api.mock.calls.filter(call => call[2]?.method === "PUT")).toHaveLength(1));
    expect(saved.salesOrderDesign?.rowsLayout?.freeBand?.fields.price?.style).toMatchObject({ edges: ["bottom"], align: "right", borderPt: 2 });
    expect(saved.salesOrderDesign?.rowsLayout?.cells?.price).toMatchObject({ format: "currency" });
    await waitFor(() => expect(screen.queryByRole("region", { name: "Baskı Tasarımcısı" })).toBeNull());
    fireEvent.click(await screen.findByText("Tasarımı düzenle"));
    fireEvent.click(screen.getByLabelText("Belge Yapısını aç veya kapat"));
    const reopened = screen.getByRole("navigation", { name: "Belge Yapısı" });
    fireEvent.click(within(reopened).getByRole("button", { name: /^Birim fiyat$/ }));
    expect(within(screen.getByRole("group", { name: "Satır Bölümü › Birim fiyat" })).getByLabelText("Kalınlık (pt)")).toHaveProperty("value", "2");
    fireEvent.click(screen.getByLabelText("Belge Yapısını aç veya kapat"));
    fireEvent.click(within(screen.getByRole("navigation", { name: "Belge Yapısı" })).getByRole("button", { name: "Serbest Satır Bölümü" }));
    fireEvent.click(within(screen.getByRole("group", { name: /^Serbest Satır Bölümü$/ })).getByText("Tasarım", { selector: "summary" }));
    fireEvent.click(screen.getByRole("button", { name: "Baskıda önceki satır düzenine dön" }));
    const legacy = within(screen.getByRole("region", { name: "Baskı Tasarımcısı" })).getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")!;
    expect(legacy).not.toContain("nx-designed-rows");
    expect(legacy).toContain("MM-10");
    expect(api.mock.calls.filter(call => call[2]?.method === "PUT")).toHaveLength(1);
  });

  it("keeps total amounts directly editable without a conversion action and previews the same coordinates", async () => {
    const base = standardPrintTemplate("sales-order");
    const template = { ...base, id: "total-layout", name: "Toplam düzeni",
      salesOrderDesign: { ...newSalesOrderDesign(), pagePositions: { grandTotal: { x: 55, y: 55, width: 40, height: 6 } } } };
    api.mockResolvedValue({ kind: "sales-order", defaultTemplateId: template.id, templates: [template] });
    render(<CommercePrintButton token="fixture" kind="sales-order" data={{ ...sample, orderDate: "2026-12-17" }} canManage />);
    fireEvent.click(screen.getByRole("button", { name: /^Yazdır$/ }));
    fireEvent.click(await screen.findByText("Tasarımı düzenle"));
    expect(screen.queryByRole("button", { name: "Bölümler" })).toBeNull();
    expect(screen.queryByLabelText("Yerleşim biçimi")).toBeNull();
    fireEvent.click(screen.getByLabelText("Belge alanlarını aç"));
    fireEvent.click(screen.getByText("Genel toplam değeri", {selector:".nx-print-design-palette button"}));
    expect(screen.queryByText(/Serbest konuma al|Sayfaya ekle|Özel konumu sil/)).toBeNull();
    const plane = screen.getByLabelText("Tam sayfa serbest yerleşim");
    fireEvent.keyDown(within(plane).getByText("[Genel toplam tutarı]").closest("button")!, { key: "ArrowDown", shiftKey: true });
    fireEvent.click(screen.getByText("Önizleme"));
    const html = screen.getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")!;
    expect(html).toContain('data-field="grandTotal" style="left:55%;top:60%;width:40%;height:6%"');
    expect(html).not.toContain('data-field="grandTotal" style="left:55%;top:55%');
    expect(api.mock.calls.every(call => !call[2]?.method)).toBe(true);
  });

  it("opens the real workspace tab, lists and reorders row columns, and returns to the same preview", async () => {
    let saved = { ...standardPrintTemplate("sales-order"), id: "existing", name: "Firma tasarımı",
      salesOrderDesign: { ...newSalesOrderDesign(), pagePositions: { notes: { x: 55, y: 55, width: 40, height: 6 } } } };
    api.mockImplementation(async (_path: string, _token: string, init?: RequestInit) => {
      if (init?.method === "PUT") { saved = { ...saved, ...JSON.parse(String(init.body)) }; return saved; }
      return { kind: "sales-order", templates: [saved], defaultTemplateId: saved.id };
    });
    function Workspace() {
      const tabs = useWorkspaceTabs({ locale: "tr", standaloneStudio: false, embeddedStudioTool: false, platformSession: false, pageResults: [], onSelectModule: () => {} });
      const keys = tabs.moduleTabs.map(tab => tab.id);
      return <PrintDesignWorkspaceProvider openPages={keys} atLimit={false} token="fixture" onCloseTab={tabs.closeModuleTab}>
        <button type="button" onClick={() => tabs.setPage("sales-order-document")}>Siparişi aç</button>
        <KeepAliveViews activeKey={tabs.page} openKeys={keys}>
          {tabs.page === PRINT_DESIGN_PAGE ? <PrintDesignWorkspacePage /> : tabs.page === "sales-order-document"
            ? <CommercePrintButton token="fixture" kind="sales-order" data={{ ...sample, lines: [{ ...sample.lines[0], vatPercent: 20 }] }} canManage /> : null}
        </KeepAliveViews>
      </PrintDesignWorkspaceProvider>;
    }
    render(<CommandProvider><Workspace /></CommandProvider>);
    fireEvent.click(screen.getByText("Siparişi aç"));
    fireEvent.click(screen.getByRole("button", { name: /^Yazdır$/ }));
    fireEvent.click(await screen.findByText("Tasarımı düzenle"));
    const designer = await screen.findByRole("region", { name: "Baskı Tasarımcısı" });
    expect(designer.closest("dialog")).toBeNull();
    const toolbar = within(designer).getByLabelText("Tuval araçları");
    expect(within(toolbar).getByLabelText("Sayfa boyutu")).toBeTruthy();
    expect(within(toolbar).getByLabelText("Yön")).toBeTruthy();
    const zoom = within(toolbar).getByRole("combobox", { name: "Yakınlaştırma" });
    const zoomIn = within(toolbar).getByRole("button", { name: "Yakınlaştır" });
    const zoomOut = within(toolbar).getByRole("button", { name: "Uzaklaştır" });
    expect(zoom).toHaveProperty("value", "fit");
    fireEvent.change(zoom, { target: { value: "175" } });
    fireEvent.click(zoomIn);
    expect(zoom).toHaveProperty("value", "200");
    expect(zoomIn).toHaveProperty("disabled", true);
    fireEvent.click(zoomOut);
    expect(zoom).toHaveProperty("value", "175");
    fireEvent.change(zoom, { target: { value: "50" } });
    expect(zoomOut).toHaveProperty("disabled", true);
    fireEvent.change(zoom, { target: { value: "fit" } });
    expect(zoom).toHaveProperty("value", "fit");
    expect(within(toolbar).queryByRole("group", { name: "Kenar boşlukları (mm)" })).toBeNull();
    expect(within(toolbar).queryByRole("button", { name: "Çoklu seçim" })).toBeNull();
    const inspector = within(designer).getByLabelText("Tasarım denetçisi");
    expect(within(inspector).getByText("Sayfa Ayarları")).toBeTruthy();
    const margins = within(inspector).getByRole("group", { name: "Kenar boşlukları (mm)" });
    for (const [label, value] of [["Üst", 18], ["Sağ", 15], ["Alt", 24], ["Sol", 7]] as const) {
      const input = within(margins).getByLabelText(label + " kenar (mm)");
      fireEvent.change(input, { target: { value: String(value) } });
      fireEvent.blur(input);
    }
    expect(within(designer).getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).toContain("@page{size:210mm 297mm;margin:18mm 15mm 24mm 7mm}");
    const topGrip = within(designer).getByRole("slider", { name: "Üst kenar boşluğu" });
    expect(topGrip.getAttribute("aria-valuenow")).toBe("18");
    fireEvent.keyDown(topGrip, { key: "ArrowUp", shiftKey: true });
    expect(within(margins).getByLabelText("Üst kenar (mm)")).toHaveProperty("value", "23");
    expect(within(designer).getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).toContain("@page{size:210mm 297mm;margin:23mm 15mm 24mm 7mm}");
    fireEvent.click(within(toolbar).getByRole("button", { name: "Geri Al" }));
    expect(topGrip.getAttribute("aria-valuenow")).toBe("18");
    const redoButton = within(toolbar).getByRole("button", { name: "Yeniden Yap" });
    expect(redoButton).toHaveProperty("disabled", false);
    fireEvent.click(redoButton);
    expect(topGrip.getAttribute("aria-valuenow")).toBe("23");
    expect(redoButton).toHaveProperty("disabled", true);
    fireEvent.keyDown(topGrip, { key: "z", ctrlKey: true });
    expect(topGrip.getAttribute("aria-valuenow")).toBe("18");
    fireEvent.keyDown(within(margins).getByLabelText("Üst kenar (mm)"), { key: "y", ctrlKey: true });
    expect(topGrip.getAttribute("aria-valuenow")).toBe("18");
    fireEvent.keyDown(topGrip, { key: "Z", metaKey: true, shiftKey: true });
    expect(topGrip.getAttribute("aria-valuenow")).toBe("23");
    fireEvent.keyDown(topGrip, { key: "z", ctrlKey: true });
    expect(topGrip.getAttribute("aria-valuenow")).toBe("18");
    expect(document.querySelector(".workspace-view[data-nx-view='sales-order-document']")?.hasAttribute("hidden")).toBe(true);
    expect(within(designer).queryByLabelText("Belge başlığını seç")).toBeNull();
    expect(within(designer).queryByLabelText("Başlık metni")).toBeNull();
    expect(within(designer).getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).toContain("<h1>Satış siparişi</h1>");
    fireEvent.click(within(designer).getByLabelText("Belge alanlarını aç"));
    expect(within(designer).getByText("Alan Listesi")).toBeTruthy();
    expect(within(designer).queryByText("Alan ekle")).toBeNull();
    fireEvent.change(within(designer).getByLabelText("Özellikleri gösterilen bileşen"), { target: { value: "notes" } });
    const noteField = designer.querySelector('[data-explorer-component="notes"] .nx-print-free-move')!;
    const visible = within(designer).getByLabelText("Görünür", { exact: true }) as HTMLInputElement;
    expect(visible.checked).toBe(true);
    fireEvent.click(visible);
    const hiddenPrint = new DOMParser().parseFromString(within(designer).getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")!, "text/html");
    expect(hiddenPrint.querySelector('[data-field="notes"]')?.hasAttribute("data-print-invisible")).toBe(true);
    expect(designer.contains(noteField)).toBe(true);
    fireEvent.click(visible);
    fireEvent.contextMenu(noteField);
    fireEvent.click(within(designer).getByRole("menuitem", { name: /^Sil$/ }));
    expect(within(designer).getByText("Baskıda gizli")).toBeTruthy();

    expect(within(designer).queryByText("Satır alanları")).toBeNull();
    expect(within(designer).queryByRole("button", { name: /^Serbest metin ekle$/ })).toBeNull();
    fireEvent.click(within(designer).getByLabelText("Belge alanlarını aç"));
    fireEvent.click(within(designer).getByRole("button", { name: /^Etiket ekle$/ }));
    const freeText = within(designer).getByRole("region", { name: "Serbest metin" });
    expect(within(freeText).getByLabelText("Metin")).toHaveProperty("value", "");
    fireEvent.change(within(freeText).getByLabelText("Metin"), { target: { value: "Özel <Başlık>" } });
    const printHtml = within(designer).getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc");
    expect(printHtml).toContain("Özel &lt;Başlık&gt;");
    expect(printHtml).not.toContain("Özel <Başlık>");
    fireEvent.click(within(designer).getByLabelText("Belge alanlarını aç"));
    fireEvent.click(within(designer).getByRole("button", { name: "Tümünü aç / kapat" }));
    fireEvent.click(within(designer).getByRole("button", { name: /^Belge no$/ }));
    const paper = within(designer).getByLabelText("Tam sayfa serbest yerleşim");
    const boxButton = paper.querySelector<HTMLButtonElement>('[data-text-box="text-1"] .nx-print-free-move')!;
    fireEvent.click(boxButton, { shiftKey: true });
    const group = within(designer).getByRole("region", { name: "Çoklu alan hizalama" });
    expect(within(group).getByText("2 alan seçili")).toBeTruthy();
    const alignmentTools = within(designer).getByRole("group", { name: "Hizalama ve boşluklar" });
    expect(within(group).queryByRole("button", { name: /^Sola hizala$/ })).toBeNull();
    fireEvent.click(within(alignmentTools).getByRole("button", { name: /^Sola hizala$/ }));
    const boxes = [paper.querySelector<HTMLElement>('[data-text-box="text-1"]'), paper.querySelector<HTMLElement>('[data-text-box="text-2"]')];
    expect(boxes.map(element => element?.style.left)).toEqual(["38%", "38%"]);
    fireEvent.click(paper);
    const sheet = paper.closest<HTMLElement>(".nx-print-whole-sheet")!;
    Object.defineProperty(sheet, "setPointerCapture", { value: vi.fn(), configurable: true });
    paper.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
    fireEvent.pointerDown(paper, { pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, clientX: 1, clientY: 1 });
    fireEvent.pointerMove(paper, { pointerId: 1, pointerType: "mouse", clientX: 99, clientY: 99 });
    fireEvent.pointerUp(paper, { pointerId: 1, pointerType: "mouse", clientX: 99, clientY: 99 });
    expect(within(designer).getByRole("region", { name: "Çoklu alan hizalama" })).toBeTruthy();
    expect(within(alignmentTools).getByRole("button", { name: "Sola hizala" })).toHaveProperty("disabled", false);
    fireEvent.click(sheet); // Pointer capture targets the click after drag to the sheet.
    expect(within(designer).getByRole("region", { name: "Çoklu alan hizalama" })).toBeTruthy();
    fireEvent.click(paper);
    expect(within(designer).queryByRole("region", { name: "Çoklu alan hizalama" })).toBeNull();
    fireEvent.click(within(designer).getByLabelText("Özellikler"));
    expect(within(designer).queryByText("Satır düzeni")).toBeNull();
    fireEvent.click(within(designer).getByRole("button", { name: "Rapor Gezgini" }));
    fireEvent.click(within(within(designer).getByRole("navigation", { name: "Rapor Gezgini" })).getByRole("button", { name: /^Satır düzeni$/ }));
    const rowSummary = within(designer).getByText("Satır düzeni");
    const rowPanel = rowSummary.closest("details")!;
    expect(rowPanel.open).toBe(true);
    rowPanel.open = false;
    fireEvent.click(within(designer).getByRole("button", { name: "Rapor Gezgini" }));
    fireEvent.click(within(within(designer).getByRole("navigation", { name: "Rapor Gezgini" })).getByRole("button", { name: /^Satır düzeni$/ }));
    await waitFor(() => expect(rowPanel.open).toBe(true));
    const current = within(designer).getByRole("list", { name: "Yazdırılan sütunlar" });
    const available = within(designer).getByRole("list", { name: "Eklenebilecek satır alanları" });
    expect(within(current).getAllByRole("listitem")).toHaveLength(4);
    fireEvent.click(within(available).getByLabelText("KDV (%) satıra ekle"));
    fireEvent.click(within(current).getByLabelText("KDV (%) sütununu sola taşı"));
    expect(current.children[3].textContent).toContain("KDV (%)");
    fireEvent.click(within(designer).getByLabelText("Belge alanlarını aç"));
    fireEvent.click(within(designer).getByLabelText("Özellikler"));
    expect(within(designer).queryByText("Satır düzeni")).toBeNull();
    fireEvent.click(within(designer).getByRole("button", { name: "Rapor Gezgini" }));
    fireEvent.click(within(within(designer).getByRole("navigation", { name: "Rapor Gezgini" })).getByRole("button", { name: /^Satır düzeni$/ }));
    expect(within(designer).getByRole("list", { name: "Yazdırılan sütunlar" }).children[3].textContent).toContain("KDV (%)");
    const save = within(toolbar).getByRole("button", { name: "Tasarımı kaydet" });
    expect(within(designer).getAllByRole("button", { name: "Tasarımı kaydet" })).toEqual([save]);
    expect(within(toolbar).getByRole("group", { name: "Değişiklik geçmişi" })).toBeTruthy();
    expect(within(toolbar).getByRole("combobox", { name: "Yakınlaştırma" })).toBeTruthy();
    fireEvent.click(save);
    await screen.findByText("Firma tasarımı kaydedildi.");
    expect(screen.queryByRole("region", { name: "Baskı Tasarımcısı" })).toBeNull();
    const writes = api.mock.calls.filter(call => call[2]?.method === "PUT");
    expect(writes).toHaveLength(1);
    expect(JSON.parse(writes[0][2].body)).toMatchObject({ title: "Satış siparişi", salesOrderDesign: { hiddenFields: ["notes"], textBoxes: [{ id: "text-1", text: "Özel <Başlık>" }, { id: "text-2", binding: "documentNo" }], paper: { widthMm: 210, heightMm: 297, margins: { topMm: 18, rightMm: 15, bottomMm: 24, leftMm: 7 } }, lineColumns: ["item", "quantity", "price", "vatPercent", "total"] } });
  });

  it("converts a legacy heading into ordinary free text and saves without duplicate or lost copy marking", async () => {
    const position = { x: 7, y: 6, width: 32, height: 7 };
    let saved: PrintTemplate = { ...standardPrintTemplate("sales-order"), id: "existing", name: "Firma tasarımı", title: "Eski başlık",
      salesOrderDesign: { ...newSalesOrderDesign(), pagePositions: { documentTitle: position } } };
    api.mockImplementation(async (_path: string, _token: string, init?: RequestInit) => {
      if (init?.method === "PUT") { saved = { ...saved, ...JSON.parse(String(init.body)) }; return saved; }
      return { kind: "sales-order", templates: [saved], defaultTemplateId: saved.id };
    });
    function Workspace() {
      const tabs = useWorkspaceTabs({ locale: "tr", standaloneStudio: false, embeddedStudioTool: false, platformSession: false, pageResults: [], onSelectModule: () => {} });
      const keys = tabs.moduleTabs.map(tab => tab.id);
      return <PrintDesignWorkspaceProvider openPages={keys} atLimit={false} token="fixture" onCloseTab={tabs.closeModuleTab}>
        <button type="button" onClick={() => tabs.setPage("sales-order-document")}>Siparişi aç</button>
        <KeepAliveViews activeKey={tabs.page} openKeys={keys}>
          {tabs.page === PRINT_DESIGN_PAGE ? <PrintDesignWorkspacePage /> : tabs.page === "sales-order-document"
            ? <CommercePrintButton token="fixture" kind="sales-order" data={{ ...sample, status: "Draft" }} canManage /> : null}
        </KeepAliveViews>
      </PrintDesignWorkspaceProvider>;
    }
    render(<CommandProvider><Workspace /></CommandProvider>);
    fireEvent.click(screen.getByText("Siparişi aç"));
    fireEvent.click(screen.getByRole("button", { name: /^Yazdır$/ }));
    fireEvent.click(await screen.findByText("Tasarımı düzenle"));
    fireEvent.click(screen.getByLabelText("Belge alanlarını aç"));
    const designer = await screen.findByRole("region", { name: "Baskı Tasarımcısı" });
    const preview = (view: HTMLElement = designer) => new DOMParser().parseFromString(within(view).getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")!, "text/html");
    expect(screen.queryByLabelText("Başlık metni")).toBeNull();
    expect(preview().querySelector('[data-field="documentTitle"]')?.textContent).toBe("Eski başlık");
    expect(api.mock.calls.filter(call => call[2]?.method === "PUT")).toHaveLength(0);

    fireEvent.change(designer.querySelector(".nx-print-property-toolbar select")!, { target: { value: "documentTitle" } });
    fireEvent.click(screen.getByRole("button", { name: "Mevcut başlığı kaldır" }));
    expect(preview().querySelector("main")?.textContent).not.toContain("Eski başlık");
    fireEvent.click(screen.getByRole("button", { name: "Geri Al" }));
    expect(preview().querySelector('[data-field="documentTitle"]')?.textContent).toBe("Eski başlık");

    fireEvent.change(designer.querySelector(".nx-print-property-toolbar select")!, { target: { value: "documentTitle" } });
    fireEvent.click(screen.getByRole("button", { name: "Mevcut başlığı serbest metne dönüştür" }));
    const freeText = screen.getByRole("region", { name: "Serbest metin" });
    expect(within(freeText).getByLabelText("Metin")).toHaveProperty("value", "Eski başlık");
    expect(preview().querySelector('[data-field="documentTitle"]')).toBeNull();
    expect(preview().querySelector("main h1")).toBeNull();
    expect(preview().querySelector('[data-text-box="text-1"]')?.textContent).toBe("Eski başlık");
    expect(preview().querySelector(".flag")?.textContent).toContain("Resmî belge değildir");
    fireEvent.change(within(freeText).getByLabelText("Metin"), { target: { value: "Yeni <başlık>" } });
    fireEvent.click(screen.getByText("Tasarımı kaydet"));
    await screen.findByText("Firma tasarımı kaydedildi.");
    expect(saved.title).toBe("Eski başlık");
    expect(saved.salesOrderDesign).toMatchObject({ hiddenFields: ["documentTitle"], textBoxes: [{ id: "text-1", text: "Yeni <başlık>", position }] });
    expect(saved.salesOrderDesign?.pagePositions?.documentTitle).toBeUndefined();
    expect(preview(document.body).querySelector('[data-text-box="text-1"]')?.textContent).toBe("Yeni <başlık>");
  });


  it("applies fill, typography, edges and inner alignment to the selected separated field with undo and mock save", async () => {
    let saved = { ...standardPrintTemplate("sales-order"), id: "styled", name: "Firma tasarımı" };
    api.mockImplementation(async (_path: string, _token: string, init?: RequestInit) => {
      if (init?.method === "PUT") { saved = { ...saved, ...JSON.parse(String(init.body)) }; return saved; }
      return { kind: "sales-order", defaultTemplateId: saved.id, templates: [saved] };
    });
    render(<CommercePrintButton token="fixture" kind="sales-order" data={{ ...sample, orderDate: "2026-12-17" }} canManage />);
    fireEvent.click(screen.getByRole("button", { name: /^Yazdır$/ }));
    fireEvent.click(await screen.findByText("Tasarımı düzenle"));
    fireEvent.click(screen.getByLabelText("Belge alanlarını aç"));
    const selectField = () => fireEvent.change(document.querySelector(".nx-print-property-toolbar select")!, { target: { value: "customerLabel" } });
    selectField();
    const controls = () => within(screen.getByText("Alan biçimi", { selector: "legend" }).closest("fieldset")!);
    const change = (label: string, value: string, blur = false) => {
      const input = controls().getByLabelText(label);
      fireEvent.change(input, { target: { value } });
      if (blur) fireEvent.blur(input);
    };
    change("Yazı tipi", "Georgia");
    change("Yazı boyutu (pt)", "17", true);
    change("Metin rengi", "#084e63");
    change("Arka plan rengi", "#fff7d5");
    change("Yatay hizalama", "right");
    change("Dikey hizalama", "bottom");
    fireEvent.click(controls().getByLabelText("Üst", { selector: "button" }));
    change("Kenarlık rengi", "#123456");
    change("Kalınlık (pt)", "2", true);
    change("Çizgi biçimi", "dashed");
    const canvas = () => screen.getByTitle("Serbest yerleşim belge zemini").getAttribute("srcdoc")!;
    expect(canvas()).toContain("background-color:#fff7d5");
    expect(canvas()).toContain("border-top:2pt dashed #123456");
    fireEvent.click(screen.getByLabelText("Geri Al"));
    expect(canvas()).toContain("border-top:2pt solid #123456");
    change("Çizgi biçimi", "dashed");
    fireEvent.click(screen.getByText("Önizleme"));
    const preview = screen.getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")!;
    expect(preview).toContain("align-content:end");
    expect(preview).toContain("font-size:17pt;color:#084e63");
    expect(preview).toContain("Kuzey Ege");
    fireEvent.click(screen.getByText("Tasarımı kaydet"));
    await screen.findByText("Firma tasarımı kaydedildi.");
    const mocked = api.mock.calls.filter(call => call[2]?.method === "PUT");
    expect(mocked).toHaveLength(1);
    expect(JSON.parse(mocked[0][2].body).salesOrderDesign.fieldStyles).toEqual({ customerLabel: {
      font: "Georgia", fontPt: 17, color: "#084e63", background: "#fff7d5", align: "right", vertical: "bottom",
      edges: ["top"], borderColor: "#123456", borderPt: 2, borderStyle: "dashed",
    } });
    fireEvent.click(screen.getByText("Tasarımı düzenle"));
    fireEvent.click(screen.getByLabelText("Belge alanlarını aç"));
    selectField();
    expect(controls().getByLabelText("Arka plan rengi")).toHaveProperty("value", "#fff7d5");
    fireEvent.click(controls().getByText("Alan biçimini sıfırla"));
    expect(canvas()).not.toContain("background-color:#fff7d5");
  });


  it.each(printKinds)("renders the correct read-only standard and information-only marking for %s", (kind) => {
    const doc = preparePrintableDocument(kind, sample)!;
    const html = buildCommercePrintHtml(doc, standardPrintTemplate(kind));
    expect(html).toContain(printLabels[kind]);
    expect(html).toContain("NXR-17");
    expect(html).toContain("Kuzey Ege");
    expect(html).toContain("MM-10");
    expect(html).toContain(kind.endsWith("-request") ? "Tahmini birim fiyat" : kind.endsWith("-delivery") ? "Miktar / Birim" : "Genel toplam");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("default-src 'none'");
  });

  it("uses alternate document numbering, entered unit, gross totals and draft markings", () => {
    const doc = preparePrintableDocument("purchase-invoice", { documentNumber: "F-04", supplierName: "Anadolu Rulman", values: { invoiceDate: "2027-01-01" }, status: "Draft", lines: [{ quantity: 36, enteredQuantity: 3, unitCode: "ADET", enteredUnitCode: "PAK", enteredUnitPrice: 120, unitPrice: 10, stockName: "Bilye" }], totals: {grandTotal: 120} })!;
    expect(doc.code).toBe("F-04");
    expect(doc.party).toBe("Anadolu Rulman");
    expect(doc.date).toBe("01.01.2027");
    expect(doc.lines[0]).toMatchObject({ quantity: "3", unit: "PAK" });
    expect(doc.totals).toEqual([["Genel toplam", "120"]]);
    expect(printStatus(doc.kind, doc.status)).toContain("TASLAK");
  });

  it("matches purchase order, posted invoice, and supplier delivery endpoint DTOs", () => {
    const line = { stockCode: "RM.12", stockName: "Paslanmaz nozul", quantity: 4, unitCode: "ADET", unitPrice: 25, lineTotal: 120 };
    const order = preparePrintableDocument("purchase-order", { code: "AS-01", supplierName: "Rota Makine", orderDate: "2026-12-17", expectedReceiptDate: "2026-12-20", currencyCode: "TRY", subtotal: 100, taxTotal: 20, grandTotal: 120, lines: [line] })!;
    expect(order).toMatchObject({ code: "AS-01", party: "Rota Makine", date: "17.12.2026", due: "20.12.2026", lines: [{ quantity: "4", unit: "ADET", total: "120" }] });
    expect(order.totals).toContainEqual(["Genel toplam", "120"]);
    const invoice = preparePrintableDocument("purchase-invoice", { code: "AF-02", supplierName: "Rota Makine", invoiceDate: "2026-12-17", dueDate: "2026-12-27", currencyCode: "TRY", subtotal: 100, taxTotal: 20, grandTotal: 120, lines: [line] })!;
    expect(invoice.due).toBe("27.12.2026");
    expect(invoice.totals).toContainEqual(["Genel toplam", "120"]);
    const note = preparePrintableDocument("purchase-delivery", { documentNumber: "AI-03", documentDate: "2026-12-17", supplierName: "Rota Makine", purchaseOrderCode: "AS-01", currencyCode: "TRY", pricedNetTotal: 100, pricedVatTotal: 20, pricedGrandTotal: 120,
      lines: [{ orderLineNumber: 7, unitCode: "ADET", quantity: 4, unitPrice: 25, lineTotal: 120 }, { orderLineNumber: 8, quantity: 1, unitCode: "ADET", unitPrice: null, lineTotal: 0 }] })!;
    expect(note).toMatchObject({ code: "AI-03", date: "17.12.2026", orderCode: "AS-01", lines: [{ description: "Sipariş satırı 7", quantity: "4", price: "25", total: "120" }, { description: "Sipariş satırı 8", price: "", total: "" }] });
    expect(note.totals).toContainEqual(["Fiyatlı toplam", "120"]);
  });

  it("uses the selected firm default, restricts design controls and never changes a document", async () => {
    const template = { ...standardPrintTemplate("sales-invoice"), id: "company-1", name: "Firma özel tasarım", title: "Şirkete özel çıktı" };
    api.mockResolvedValue({ kind: "sales-invoice", defaultTemplateId: template.id, templates: [template] });
    render(<CommercePrintButton token="fixture" kind="sales-invoice" data={sample} canManage={false} />);
    fireEvent.click(screen.getByRole("button", { name: /^Yazdır$/ }));
    const dialog = screen.getByRole("dialog", { hidden: true });
    await waitFor(() => expect((within(dialog).getByLabelText("Tasarım") as HTMLSelectElement).value).toBe("company-1"));
    expect(within(dialog).getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).toContain("Şirkete özel çıktı");
    expect(within(dialog).queryByText("Firma tasarımı oluştur")).toBeNull();
    expect(api.mock.calls.every((call) => !call[2]?.method)).toBe(true);
  });

  it("uses the authorized order document VAT collection when opening print from a record ID", async () => {
    api.mockImplementation(async (path: string) => {
      if (path === "/api/sales/orders/expected/document") return {
        order: { ...sample, id: "expected" },
        amounts: { currencyCode: "TRY", vat: [{ rate: 10, taxableAmount: 50.1, amount: 5.01 }] },
      };
      if (path === "/api/tenant-company-profile/") return {};
      return { kind: "sales-order", defaultTemplateId: "company-1", templates: [{
        ...standardPrintTemplate("sales-order"), id: "company-1", name: "QA",
        salesOrderDesign: { ...newSalesOrderDesign(), vatDetail: { title: "QA KDV", newPage: false } },
      }] };
    });
    render(<CommercePrintByIdButton token="fixture" kind="sales-order" recordId="expected" />);
    fireEvent.click(screen.getByRole("button", { name: /^Yazdır$/ }));
    await waitFor(() => {
      const iframe = screen.getByTitle("Sayfa ölçümü");
      expect(new DOMParser().parseFromString(iframe.getAttribute("srcdoc") ?? "", "text/html")
        .querySelector("[data-vat-row]")?.textContent).toContain("50,10 TRY");
    });
    expect(api.mock.calls[0][0]).toBe("/api/sales/orders/expected/document");
  });

  it("loads standalone sales deliveries from the unified read and rejects an unexpected record ID", async () => {
    api.mockImplementation(async (path: string) => {
      if (path.endsWith("/document")) return { delivery: { ...sample, id: "other", code: "UNEXPECTED" } };
      return { kind: "sales-delivery", defaultTemplateId: null, templates: [] };
    });
    render(<CommercePrintByIdButton token="fixture" kind="sales-delivery" recordId="expected" />);
    fireEvent.click(screen.getByRole("button", { name: /^Yazdır$/ }));
    await screen.findByText("Belge baskı bilgileri okunamadı.");
    expect(api.mock.calls[0][0]).toBe("/api/sales/deliveries/expected/document");
    expect(screen.queryByRole("dialog", { hidden: true })).toBeNull();
  });

  it("never retains old content, pending state or errors across a record and token change", async () => {
    let resolveOld: (value: unknown) => void = () => undefined;
    let oldSignal: AbortSignal | undefined;
    api.mockImplementation(async (path: string, token: string, options?: RequestInit) => {
      if (path === "/api/sales/requests/old") {
        oldSignal = options?.signal ?? undefined;
        return new Promise((resolve) => { resolveOld = resolve; });
      }
      if (path === "/api/sales/requests/new" && token === "firm-new") return { ...sample, id: "new", code: "YENİ-KAYIT" };
      if (path === "/api/tenant-company-profile/") return {};
      return { kind: "sales-request", defaultTemplateId: null, templates: [] };
    });
    const view = render(<CommercePrintByIdButton kind="sales-request" recordId="old" token="firm-old" />);
    fireEvent.click(screen.getByRole("button", { name: /^Yazdır$/ }));
    expect((screen.getByText("Belge yükleniyor…") as HTMLButtonElement).disabled).toBe(true);
    view.rerender(<CommercePrintByIdButton kind="sales-request" recordId="new" token="firm-new" />);
    expect(oldSignal?.aborted).toBe(true);
    const next = screen.getByRole("button", { name: /^Yazdır$/ }) as HTMLButtonElement;
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    await waitFor(() => expect(screen.getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).toContain("YENİ-KAYIT"));
    await act(async () => { resolveOld({ ...sample, id: "old", code: "ESKİ-GİZLİ" }); });
    expect(screen.getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).not.toContain("ESKİ-GİZLİ");
    view.rerender(<CommercePrintByIdButton kind="sales-request" recordId="new" token="firm-third" />);
    expect(screen.queryByTitle("Belge baskı önizlemesi")).toBeNull();
  });

  it("requires the current iframe to finish loading before invoking print", async () => {
    api.mockImplementation(async (path: string) => path.includes("document-print-templates")
      ? { kind: "sales-request", defaultTemplateId: null, templates: [{ ...standardPrintTemplate("sales-request"), id: "company", name: "Firma tasarımı", title: "Yeni başlık" }] }
      : {});
    render(<CommercePrintButton token="fixture" kind="sales-request" data={sample} />);
    fireEvent.click(screen.getByRole("button", { name: /^Yazdır$/ }));
    const dialog = screen.getByRole("dialog", { hidden: true });
    const selector = within(dialog).getByLabelText("Tasarım") as HTMLSelectElement;
    await waitFor(() => expect(selector.disabled).toBe(false));
    const print = within(dialog).getByText("Yazdır / PDF kaydet") as HTMLButtonElement;
    fireEvent.load(within(dialog).getByTitle("Belge baskı önizlemesi"));
    expect(print.disabled).toBe(false);
    fireEvent.change(selector, { target: { value: "company" } });
    expect(print.disabled).toBe(true);
    expect(within(dialog).getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).toContain("Yeni başlık");
    fireEvent.load(within(dialog).getByTitle("Belge baskı önizlemesi"));
    expect(print.disabled).toBe(false);
  });

  it("creates a company copy without mutating the shared standard", async () => {
    api.mockImplementation(async (url: string, _token: string, options?: RequestInit) => {
      if (url === "/api/tenant-company-profile/") return { legalName: "Anadolu Rulman" };
      if (options?.method === "POST") return { ...standardPrintTemplate("purchase-request"), id: "tenant-copy", name: "Montaj talebi" };
      return { kind: "purchase-request", defaultTemplateId: null, templates: [] };
    });
    render(<CommercePrintButton token="fixture" kind="purchase-request" data={sample} canManage />);
    fireEvent.click(screen.getByRole("button", { name: /^Yazdır$/ }));
    const dialog = screen.getByRole("dialog", { hidden: true });
    await waitFor(() => expect(within(dialog).getByText("Firma tasarımı oluştur")).toBeTruthy());
    fireEvent.click(within(dialog).getByText("Firma tasarımı oluştur"));
    fireEvent.change(within(dialog).getByLabelText("Firma tasarımı adı"), { target: { value: "Montaj talebi" } });
    fireEvent.click(within(dialog).getByText("Tasarımı kaydet"));
    await waitFor(() => expect((within(dialog).getByLabelText("Tasarım") as HTMLSelectElement).value).toBe("tenant-copy"));
    const write = api.mock.calls.find((call) => call[2]?.method === "POST")!;
    expect(write[0]).toBe("/api/settings/document-print-templates/purchase-request");
    expect(JSON.parse(write[2].body)).not.toHaveProperty("id");
  });

  it("orders only optional sales-order blocks around fixed identity, notices and lines", () => {
    const doc = preparePrintableDocument("sales-order", { ...sample, orderDate: "2026-12-17" }, "Firma unvanı")!;
    const legacy = { ...standardPrintTemplate(doc.kind), subtitle: "Sözleşme nüshası", footer: "Alt bilgi" };
    const original = buildCommercePrintHtml(doc, legacy);
    const moved = movePrintBlock(standardPrintBlockOrder, "notes", "company");
    expect(moved).toEqual(["notes", "company", "subtitle", printBlockBoundary, "footer"]);
    expect(nudgePrintBlock(moved, "footer", -1).slice(-2)).toEqual(["footer", printBlockBoundary]);
    expect(validPrintOrder(["lines", "company", "subtitle", "after-lines", "footer"])).toBe(false);
    expect(validPrintOrder(["notes", "company", "company", "after-lines", "footer"])).toBe(false);
    const html = buildCommercePrintHtml(doc, { ...legacy, blockOrder: moved });
    expect(html.indexOf("NXR-17", html.indexOf("<header"))).toBeLessThan(html.indexOf("Bilgi amaçlı nüsha"));
    expect(html.indexOf("Bilgi amaçlı nüsha")).toBeLessThan(html.indexOf("Açıklama"));
    expect(html.indexOf("Açıklama")).toBeLessThan(html.indexOf("Kuzey Ege"));
    expect(html.indexOf("Kuzey Ege")).toBeLessThan(html.indexOf("MM-10"));
    expect(html.indexOf("MM-10")).toBeLessThan(html.indexOf("Genel toplam"));
    expect(html.indexOf("Genel toplam")).toBeLessThan(html.indexOf("Alt bilgi"));
    expect(html).not.toContain("<script>");
    expect(buildCommercePrintHtml(doc, { ...legacy, blockOrder: null })).toBe(original);
    expect(buildCommercePrintHtml(doc, { ...legacy, blockOrder: ["lines"] as unknown as PrintOrderItem[] })).toBe(original);
    const invoice = preparePrintableDocument("sales-invoice", sample)!;
    expect(buildCommercePrintHtml(invoice, { ...legacy, blockOrder: moved })).toBe(buildCommercePrintHtml(invoice, legacy));
  });

  it("opens an older company template directly in free design, preserving its saved layout without a write", async () => {
    const saved: PrintTemplate = { ...standardPrintTemplate("sales-order"), id: "tenant-copy", name: "Satış kopyası",
      blockOrder: ["company", "subtitle", "notes", "after-lines", "footer"] as PrintOrderItem[],
      salesOrderDesign: { version: 1, headerFields: ["companyName"], footerFields: [],
        lineColumns: ["item", "quantity", "price", "total"] } };
    api.mockImplementation(async (url: string) => url === "/api/tenant-company-profile/"
      ? { legalName: "Rota Makine" } : { kind: "sales-order", defaultTemplateId: saved.id, templates: [saved] });
    render(<CommercePrintButton token="fixture" kind="sales-order" data={sample} canManage />);
    fireEvent.click(screen.getByRole("button", { name: /^Yazdır$/ }));
    const dialog = within(screen.getByRole("dialog", { hidden: true }));
    const originalHtml = buildCommercePrintHtml(preparePrintableDocument("sales-order", { ...sample, companyName: "Rota Makine" })!, saved);
    fireEvent.click(await dialog.findByText("Tasarımı düzenle"));
    expect(dialog.getByLabelText("Tam sayfa serbest yerleşim")).toBeTruthy();
    expect(dialog.queryByLabelText("Yerleşim biçimi")).toBeNull();
    expect(dialog.queryByLabelText("Rapor yapısını aç")).toBeNull();
    expect(dialog.queryByLabelText("Yerleşim")).toBeNull();
    fireEvent.click(dialog.getByText("Vazgeç"));
    await waitFor(() => expect(dialog.getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).toBe(originalHtml));
    expect(api.mock.calls.filter(call => call[2]?.method)).toHaveLength(0);
  });

  it("preserves existing printing when the new designer is untouched and renders only authorized ordered fields and columns", () => {
    const record = preparePrintableDocument("sales-order", sample)!;
    const template = standardPrintTemplate("sales-order");
    const standard = buildCommercePrintHtml(record, template);
    expect(buildCommercePrintHtml(record, { ...template, salesOrderDesign: { version: 1, headerFields: [], footerFields: [], lineColumns: ["item", "quantity", "price", "total"] } })).toBe(standard);
    const design = { version: 1 as const, headerFields: ["customerName"] as ["customerName"], footerFields: ["documentNo"] as ["documentNo"],
      lineColumns: ["total", "item", "quantity", "price"] as ["total", "item", "quantity", "price"] };
    const html = buildCommercePrintHtml({ ...record, party: '<img src="https://bad.test/a">' }, { ...template, salesOrderDesign: design });
    expect(html).toContain('<th>#</th><th class="num">Tutar</th><th>Stok / Hizmet</th>');
    expect(html.match(/&lt;img src=&quot;https:\/\/bad\.test/g)).toHaveLength(2);
    expect(html).not.toContain('<img');
    expect(html).toContain("Genel toplam");
    expect(html.lastIndexOf("Belge no")).toBeGreaterThan(html.indexOf("Genel toplam"));
    expect(buildCommercePrintHtml(record, { ...template, salesOrderDesign: { ...design, footerFields: ["customerName"] } })).toBe(standard);
    const invoice = preparePrintableDocument("sales-invoice", sample)!;
    expect(buildCommercePrintHtml(invoice, { ...template, salesOrderDesign: design })).toBe(buildCommercePrintHtml(invoice, template));
  });

  it("saves an authorized field, checks the returned v1 design, then sends null to restore the legacy print", async () => {
    let saved = { ...standardPrintTemplate("sales-order"), id: "fixture-design", name: "Firma kopyası" };
    api.mockImplementation(async (_url: string, _token: string, options?: RequestInit) => {
      if (options?.method === "PUT") {
        const values = JSON.parse(String(options.body));
        if (values.salesOrderDesign === null) delete values.salesOrderDesign;
        saved = { id: saved.id, ...values };
        return saved;
      }
      return { kind: "sales-order", defaultTemplateId: saved.id, templates: [saved] };
    });
    render(<CommercePrintButton token="fixture" kind="sales-order" data={sample} canManage />);
    fireEvent.click(screen.getByRole("button", { name: /^Yazdır$/ }));
    const dialog = within(screen.getByRole("dialog", { hidden: true }));
    fireEvent.click(await dialog.findByText("Tasarımı düzenle"));
    fireEvent.click(dialog.getByLabelText("Belge alanlarını aç"));
    fireEvent.click(dialog.getByText("Belge no"));
    expect(api.mock.calls.some(call => call[2]?.method)).toBe(false);
    fireEvent.click(dialog.getByText("Tasarımı kaydet"));
    await dialog.findByText("Firma tasarımı kaydedildi.");
    const writes = () => api.mock.calls.filter(call => call[2]?.method === "PUT").map(call => JSON.parse(call[2].body));
    expect(writes()[0].salesOrderDesign).toEqual({ version: 1, headerFields: [], footerFields: [], lineColumns: ["item", "quantity", "price", "total"], textBoxes: [{ id: "text-1", text: "", binding: "documentNo", position: { x: 38, y: 3, width: 38, height: 5 } }] });
    fireEvent.click(dialog.getByText("Tasarımı düzenle"));
    fireEvent.click(dialog.getByLabelText("Rapor Gezgini"));
    fireEvent.click(within(dialog.getByRole("navigation", { name: "Rapor Gezgini", hidden: true })).getByRole("button", { name: /^Satır düzeni$/, hidden: true }));
    fireEvent.click(dialog.getByText("Alan ve sütunları sıfırla"));
    fireEvent.click(dialog.getByText("Tasarımı kaydet"));
    await dialog.findByText("Firma tasarımı kaydedildi.");
    expect(writes()[1].salesOrderDesign).toBeNull();
    expect(saved).not.toHaveProperty("salesOrderDesign");
    expect(dialog.getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).not.toContain("Belge no");
  });

  it("does not carry an unsaved layout or copy across an identity change", async () => {
    api.mockImplementation(async () => ({ kind: "sales-order", defaultTemplateId: null, templates: [] }));
    const view = render(<CommercePrintButton token="first" kind="sales-order" data={sample} canManage />);
    fireEvent.click(screen.getByRole("button", { name: /^Yazdır$/ }));
    let dialog = screen.getByRole("dialog", { hidden: true });
    fireEvent.click(await within(dialog).findByText("Firma tasarımı oluştur"));
    fireEvent.click(within(dialog).getByText("Tasarımı kaydet"));
    fireEvent.change(within(dialog).getByLabelText("Şablon adı"), { target: { value: "İlk taslak" } });
    view.rerender(<CommercePrintButton token="second" kind="sales-order" data={sample} canManage={false} />);
    dialog = screen.getByRole("dialog", { hidden: true });
    expect(within(dialog).queryByLabelText("Şablon adı")).toBeNull();
    expect(within(dialog).queryByText("Firma tasarımı oluştur")).toBeNull();
    expect(api.mock.calls.filter((call) => call[2]?.method)).toHaveLength(0);
  });

  it("saves a named copy without modifying the existing template or static print text", async () => {
    const layout = { ...newSalesOrderDesign(), companyTitle: "Delta Makine & Ticaret" };
    let saved = { ...standardPrintTemplate("sales-order"), id: "owned-design", name: "Firma şablonu",
      subtitle: "Eski alt başlık", footer: "Eski alt bilgi", salesOrderDesign: layout };
    api.mockImplementation(async (url: string, _token: string, options?: RequestInit) => {
      if (url === "/api/tenant-company-profile/") return { legalName: "" };
      if (options?.method === "POST") return { ...saved, ...JSON.parse(String(options.body)), id: "named-copy" };
      return { kind: "sales-order", defaultTemplateId: saved.id, templates: [saved] };
    });
    render(<CommercePrintButton token="fixture" kind="sales-order" data={sample} canManage />);
    fireEvent.click(screen.getByRole("button", { name: /^Yazdır$/ }));
    const dialog = within(screen.getByRole("dialog", { hidden: true }));
    fireEvent.click(await dialog.findByText("Tasarımı düzenle"));
    expect(dialog.queryByLabelText("Baskıdaki firma unvanı")).toBeNull();
    expect(dialog.queryByLabelText("Alt başlık", { exact: true })).toBeNull();
    expect(dialog.queryByLabelText("Alt bilgi", { exact: true })).toBeNull();
    const html = dialog.getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc");
    expect(html).toContain("Delta Makine &amp; Ticaret");
    expect(html).toContain("Eski alt başlık");
    expect(html).toContain("Eski alt bilgi");
    expect(dialog.queryByLabelText("Firma tasarımı adı")).toBeNull();
    fireEvent.click(dialog.getByText("Farklı kaydet"));
    let copy = within(dialog.getByRole("dialog", { hidden: true }));
    fireEvent.click(copy.getByText("Vazgeç"));
    expect(api.mock.calls.filter(call => call[2]?.method)).toHaveLength(0);
    fireEvent.click(dialog.getByText("Farklı kaydet"));
    copy = within(dialog.getByRole("dialog", { hidden: true }));
    fireEvent.change(copy.getByLabelText("Şablon adı"), { target: { value: " Firma şablonu 2 " } });
    fireEvent.click(copy.getByText("Kaydet"));
    await dialog.findByText("Firma tasarımı kaydedildi.");
    const writes = api.mock.calls.filter(call => call[2]?.method);
    expect(writes).toHaveLength(1);
    expect(writes[0][2].method).toBe("POST");
    const body = JSON.parse(String(writes[0][2].body));
    expect(body).not.toHaveProperty("expectedRevision");
    expect(body).toMatchObject({ name: "Firma şablonu 2", subtitle: "Eski alt başlık", footer: "Eski alt bilgi", salesOrderDesign: layout });
    expect(Array.from((dialog.getByLabelText("Tasarım") as HTMLSelectElement).options).map(o => [o.value, o.text])).toContainEqual(["owned-design", "Firma şablonu · Varsayılan"]);
    expect(saved.name).toBe("Firma şablonu");
  });


  it("uses the registered company after a missing or invalid customization, without applying a sales title to invoices", () => {
    const order = preparePrintableDocument("sales-order", sample, "Kayıtlı Firma A.Ş.")!;
    const invoice = preparePrintableDocument("sales-invoice", sample, "Kayıtlı Firma A.Ş.")!;
    const layout = { version: 1 as const, headerFields: [], footerFields: [], lineColumns: ["item", "quantity", "price", "total"] as ["item", "quantity", "price", "total"] };
    expect(buildCommercePrintHtml(order, { ...standardPrintTemplate("sales-order"), salesOrderDesign: { ...layout, companyTitle: "Şablon Unvanı" } })).toContain("Şablon Unvanı");
    expect(buildCommercePrintHtml(order, { ...standardPrintTemplate("sales-order"), salesOrderDesign: { ...layout, companyTitle: "Geçersiz\u0001" } })).toContain("Kayıtlı Firma A.Ş.");
    expect(buildCommercePrintHtml(order, { ...standardPrintTemplate("sales-order"), salesOrderDesign: { ...layout, companyTitle: "<b>Düz metin</b>" } })).toContain("&lt;b&gt;Düz metin&lt;/b&gt;");
    expect(buildCommercePrintHtml(invoice, { ...standardPrintTemplate("sales-invoice"), salesOrderDesign: { ...layout, companyTitle: "Şablon Unvanı" } })).not.toContain("Şablon Unvanı");
  });
});
