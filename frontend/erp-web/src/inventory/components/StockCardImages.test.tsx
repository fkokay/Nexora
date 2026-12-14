import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialogHost } from "../../confirmDialog";
import { RecordHeader } from "../../custom-page/RecordHeader";
import { StockCardImageTab } from "./StockCardImages";

const mocks = vi.hoisted(() => ({ api: vi.fn(), authenticatedFetch: vi.fn() }));
vi.mock("../../erpApi", async (load) => ({ ...(await load<typeof import("../../erpApi")>()), api: mocks.api }));
vi.mock("../../authApi", async (load) => ({ ...(await load<typeof import("../../authApi")>()), authenticatedFetch: mocks.authenticatedFetch }));

const main = { id: "m1", contentType: "image/png", isMain: true };
const extra = { id: "e1", contentType: "image/png", isMain: false };
afterEach(() => { cleanup(); mocks.api.mockReset(); mocks.authenticatedFetch.mockReset(); vi.restoreAllMocks(); });

describe("stock card images", () => {
  it("renders the main image, extra image actions and upload tile", async () => {
    mocks.api.mockResolvedValue([main, extra]);
    mocks.authenticatedFetch.mockImplementation(async () => new Response("image", { status: 200 }));
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => `blob:${(blob as Blob).size}`);
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    render(<StockCardImageTab token="t" itemId="s1" />);
    expect(await screen.findByRole("img", { name: "Stok kartı ana resmi" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Ek stok resmi" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ana resim yap" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sil" })).toBeTruthy();
    expect(screen.getByLabelText("Resim ekle")).toBeTruthy();
    expect(screen.getByText("1 ana ve 8 ek resim. Resimler kaydet düğmesini beklemeden hemen yüklenir.")).toBeTruthy();
  });

  it("accepts files from the picker and drop area via the same guarded upload", async () => {
    mocks.api.mockResolvedValue([]);
    mocks.authenticatedFetch.mockResolvedValue(new Response(null, { status: 201 }));
    render(<StockCardImageTab token="t" itemId="s1" />);
    const input = screen.getByLabelText("Resim ekle");
    const drop = input.closest("label")!;
    const file = new File(["synthetic"], "part.png", { type: "image/png" });
    const requests = () => mocks.authenticatedFetch.mock.calls.filter((call) => call[2]?.method === "POST");
    fireEvent.drop(drop, { dataTransfer: { files: [new File(["not image"], "text.txt", { type: "text/plain" })] } });
    expect(screen.getByRole("alert").textContent).toContain("JPG");
    fireEvent.drop(drop, { dataTransfer: { files: [file, file] } });
    expect(screen.getByRole("alert").textContent).toContain("Bir seferde");
    fireEvent.change(input, { target: { files: [new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.png", { type: "image/png" })] } });
    expect(screen.getByRole("alert").textContent).toContain("2 MB");
    expect(requests()).toHaveLength(0);

    fireEvent.drop(drop, { dataTransfer: { files: [file] } });
    fireEvent.drop(drop, { dataTransfer: { files: [file] } });
    await waitFor(() => expect((input as HTMLInputElement).disabled).toBe(false));
    expect(requests()).toHaveLength(1);
    expect(requests()[0][0]).toBe("/api/stock/items/s1/images");
    expect(requests()[0][2].body.get("file").name).toBe("part.png");
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect((input as HTMLInputElement).disabled).toBe(false));
    expect(requests()).toHaveLength(2);
  });

  it("preserves the read-only and full-gallery limits", async () => {
    mocks.api.mockResolvedValue([main, ...Array.from({ length: 8 }, (_, index) => ({ ...extra, id: `extra-${index}` }))]);
    mocks.authenticatedFetch.mockResolvedValue(new Response(null, { status: 404 }));
    const { rerender } = render(<StockCardImageTab token="t" itemId="s1" readOnly />);
    await screen.findByText("8/8 ek resim");
    expect(screen.queryByLabelText("Resim ekle")).toBeNull();
    expect(screen.queryByRole("button", { name: "Ana resim yap" })).toBeNull();
    rerender(<StockCardImageTab token="t" itemId="s1" />);
    expect(screen.queryByLabelText("Resim ekle")).toBeNull();
    expect(screen.getByText("Ana resim")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Ana resim yap" })).toHaveLength(8);
  });

  it("keeps promotion on the existing main-image endpoint and refreshes the badge", async () => {
    let stockImages = [main, extra];
    mocks.api.mockImplementation(async () => stockImages);
    mocks.authenticatedFetch.mockImplementation(async (_path, _token, init) => {
      if (init?.method === "PUT") {
        stockImages = [{ ...extra, isMain: true }, { ...main, isMain: false }];
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 404 });
    });
    render(<StockCardImageTab token="t" itemId="s1" />);
    const cards = () => screen.getAllByRole("article");
    await waitFor(() => expect(cards()).toHaveLength(2));
    fireEvent.click(await screen.findByRole("button", { name: "Ana resim yap" }));
    await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledWith(
      "/api/stock/items/s1/images/e1/main", "t", { method: "PUT" }));
    await waitFor(() => expect(within(cards()[0]).getByText("Ana resim")).toBeTruthy());
    expect(screen.getAllByText("Ana resim", { exact: true })).toHaveLength(1);
  });

  it("asks before deleting and lets the only (main) image be removed", async () => {
    mocks.api.mockResolvedValue([main]);
    mocks.authenticatedFetch.mockImplementation(async () => new Response("image", { status: 200 }));
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => "blob:main");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const deletes = () => mocks.authenticatedFetch.mock.calls.filter((call) => call[2]?.method === "DELETE");
    render(<><StockCardImageTab token="t" itemId="s1" /><ConfirmDialogHost /></>);

    fireEvent.click(await screen.findByRole("button", { name: "Ana resmi sil" }));
    const first = await screen.findByRole("alertdialog");
    expect(first.textContent).toContain("Bu resim silinsin mi?");
    fireEvent.click(within(first).getByRole("button", { name: /Vazgeç/ }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(deletes()).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Ana resmi sil" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: /^Sil/ }));
    await waitFor(() => expect(deletes()).toHaveLength(1));
    expect(deletes()[0][0]).toBe("/api/stock/items/s1/images/m1");
  });

  it("explains that a new card must be saved before adding images", () => {
    render(<StockCardImageTab token="t" isNew />);
    expect(screen.getByRole("status").textContent).toContain("Resimler kart kaydedildikten sonra eklenebilir.");
    expect(screen.queryByLabelText("Resim ekle")).toBeNull();
  });

  it("shows the main image in the record header instead of the cube icon", async () => {
    mocks.api.mockResolvedValue([main]);
    mocks.authenticatedFetch.mockImplementation(async () => new Response("image", { status: 200 }));
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => "blob:main");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    render(<RecordHeader token="t" imageItemId="s1" icon="box" title="Koli" subtitle="K-1" fields={[]} />);
    await waitFor(() => expect(document.querySelector(".stock-image-header")).toBeTruthy());
    expect(document.querySelector(".stock-image-header")?.getAttribute("src")).toBe("blob:main");
    expect(document.querySelector(".tenant-page-record-header-icon svg")).toBeNull();
  });
});
