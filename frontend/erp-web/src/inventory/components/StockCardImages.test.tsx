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
