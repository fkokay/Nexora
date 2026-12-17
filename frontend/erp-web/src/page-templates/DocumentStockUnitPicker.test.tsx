import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../erpApi";
import { DocumentTemplate } from "./DocumentTemplate";
import { layoutDocumentTemplate } from "./documentTemplateModel";

vi.mock("../erpApi", () => ({ api: vi.fn() }));
const mockedApi = vi.mocked(api);
const partyId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const stock1 = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const stock2 = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const layout = layoutDocumentTemplate([
  { id: "lines", type: "documentLines", props: { slot: "lines", columns: ["stockItemId", "quantity", "unitCode", "unitPrice"] } },
]);

afterEach(() => { cleanup(); vi.clearAllMocks(); });
describe("document stock units", () => {
  it.each(["satis.siparis", "satinalma.siparis"])("%s reads alternate units for the chosen row only and submits the code for calculation", async (document) => {
    const purchase = document === "satinalma.siparis";
    let releaseFill!: (response: unknown) => void;
    const model = { code: document, fields: [], states: [], transitions: [], fills: { stockItemId: ["unitCode", "unitPrice"] },
      lineColumns: [
        { code: "stockItemId", label: "Stok", type: "lookup", required: true, calculated: false, optionsOperation: "stok.kart.listele" },
        { code: "quantity", label: "Miktar", type: "number", required: true, calculated: false, optionsOperation: null },
        { code: "unitCode", label: "Birim", type: purchase ? "text" : "lookup", required: purchase, calculated: false,
          optionsOperation: purchase ? null : "stok.kart.birimleri" },
        { code: "unitPrice", label: "Birim fiyat", type: "number", required: true, calculated: false, optionsOperation: null },
      ],
    };
    const previews: { stockItemId: string; unitCode: string; unitPrice: number }[][] = [];
    mockedApi.mockImplementation((async (url: string, _token?: string, init?: RequestInit) => {
      if (url === "/api/document-models/" + document) return model;
      if (url === "/api/customers/" + partyId) return { id: partyId, code: "120.01.010", name: "Anka Endüstri", isActive: true, type: "Both", currencyCode: "TRY" };
      if (url.endsWith("/custom-fields")) return [];
      if (url.endsWith("/fill")) {
        const body = JSON.parse(String(init?.body));
        if (body.value === stock1) return new Promise((resolve) => { releaseFill = resolve; });
        return { values: { unitCode: "KG" } };
      }
      if (url.startsWith("/api/stock/items?")) return { items: [
        { id: stock1, code: "NX-A01", name: "Anka Dolum Nozulu" },
        { id: stock2, code: "NX-B02", name: "Bora Pompa Contası" },
      ], totalCount: 2 };
      if (url === "/api/stock/items/" + stock1 + "/units")
        return { baseUnitCode: "EA", conversions: [{ unitCode: "BOX", isActive: true }, { unitCode: "OLD", isActive: false }] };
      if (url === "/api/stock/items/" + stock2 + "/units")
        return { baseUnitCode: "KG", conversions: [{ unitCode: "BAG", isActive: true }] };
      if (url.endsWith("/preview") || url.endsWith("/calculate")) {
        previews.push(JSON.parse(String(init?.body)).lines);
        return { currencyCode: "TRY", subtotal: 0, discountTotal: 0, taxTotal: 0, grandTotal: 0, lines: [], vat: [], taxes: [] };
      }
      throw new Error("Unexpected route: " + url);
    }) as never);
    render(<DocumentTemplate document={document} layout={layout} orderId={null} createCustomerId={purchase ? undefined : partyId}
      createSupplierId={purchase ? partyId : undefined} isPreview={false} title="Sipariş" />);
    const add = await screen.findByRole("button", { name: "Satır ekle" });
    fireEvent.click(add);
    const unit1 = screen.getByRole<HTMLInputElement>("combobox", { name: "Birim (satır 1)" });
    expect(unit1.disabled).toBe(true);
    const pick = async (row: number, option: RegExp) => {
      fireEvent.click(screen.getByRole("button", { name: "Stok (satır " + row + ")" }));
      fireEvent.click(await within(screen.getByRole("dialog", { name: "Stok seç" })).findByRole("option", { name: option }));
    };
    await pick(1, /NX-A01/);
    const getUnit = (row: number) => screen.getByRole<HTMLInputElement>("combobox", { name: "Birim (satır " + row + ")" });
    fireEvent.click(getUnit(1));
    const options1 = within(screen.getByRole("listbox", { name: "Birim (satır 1)" }));
    expect(await options1.findByRole("option", { name: "EA" })).toBeTruthy();
    expect(options1.queryByRole("option", { name: "OLD" })).toBeNull();
    const price = screen.getByRole<HTMLInputElement>("spinbutton", { name: "Birim fiyat (satır 1)" });
    fireEvent.change(price, { target: { value: "120" } });
    fireEvent.click(options1.getByRole("option", { name: "BOX" }));
    expect(price.value).toBe("");
    await act(async () => releaseFill({ values: { unitCode: "EA", unitPrice: 99 } }));
    expect(getUnit(1).value).toBe("BOX");
    expect(price.value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    expect(await screen.findByText("Stok seçilen her satır için seçili birime ait birim fiyatı girin.")).toBeTruthy();
    expect(mockedApi.mock.calls.some(([url, , init]) => /\/(?:sales|purchasing)\/orders$/.test(url) && init?.method === "POST")).toBe(false);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Birim fiyat (satır 1)" }), { target: { value: "1500" } });
    await waitFor(() => expect(previews.at(-1)?.[0]).toMatchObject({ stockItemId: stock1, unitCode: "BOX", unitPrice: 1500 }));
    fireEvent.change(price, { target: { value: "0" } });
    await waitFor(() => expect(previews.at(-1)?.[0]).toMatchObject({ stockItemId: stock1, unitCode: "BOX", unitPrice: 0 }));
    await pick(1, /NX-B02/);
    await waitFor(() => expect(getUnit(1).value).toBe("KG"));
    expect(price.value).toBe("");
    fireEvent.click(getUnit(1));
    const options2 = within(screen.getByRole("listbox", { name: "Birim (satır 1)" }));
    expect(await options2.findByRole("option", { name: "BAG" })).toBeTruthy();
    expect(options2.queryByRole("option", { name: "BOX" })).toBeNull();
    expect(mockedApi.mock.calls.filter(([url]) => url.endsWith("/units")).map(([url]) => url)).toEqual([
      "/api/stock/items/" + stock1 + "/units", "/api/stock/items/" + stock2 + "/units",
    ]);
  });
});
