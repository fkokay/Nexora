import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StockListThumbnail } from "./StockListThumbnail";
import { STOCK_IMAGES_CHANGED } from "./StockCardImages";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../authApi", async (load) => ({ ...(await load<typeof import("../../authApi")>()), authenticatedFetch: request }));

const item = "11111111-0000-0000-0000-000000000001";
const primary = "11111111-0000-0000-0000-000000000002";
const secondary = "11111111-0000-0000-0000-000000000003";
const base = "/api/stock/items/" + item + "/images";
const create = vi.fn(() => "blob:synthetic");
const revoke = vi.fn();
let intersect: (yes: boolean) => void;

beforeEach(() => {
  request.mockReset();
  create.mockClear();
  revoke.mockClear();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: IntersectionObserverCallback) {
      intersect = yes => callback([{ isIntersecting: yes } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
    }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: create, revokeObjectURL: revoke }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Stock list thumbnail", () => {
  it("waits for visibility, requests the main image with auth and revokes the temporary URL", async () => {
    request.mockResolvedValueOnce(Response.json([{ id: secondary, isMain: false }, { id: primary, isMain: true }]))
      .mockResolvedValueOnce({ ok: true, blob: async () => new Blob(["test"], { type: "image/png" }) });
    const view = render(<StockListThumbnail itemId={item} token="synthetic-token" />);
    expect(request).not.toHaveBeenCalled();
    act(() => intersect(true));
    await waitFor(() => expect(view.container.querySelector("img")?.getAttribute("src")).toBe("blob:synthetic"));
    expect(request.mock.calls.map(([path, token]) => [path, token])).toEqual([
      [base, "synthetic-token"], [base + "/" + primary + "/content", "synthetic-token"],
    ]);
    expect(view.container.querySelector("img")?.getAttribute("alt")).toBe("");
    view.unmount();
    expect(revoke).toHaveBeenCalledWith("blob:synthetic");
  });

  it("leaves the placeholder for no primary and refreshes only when that item's images change", async () => {
    request.mockImplementation(async () => Response.json([{ id: secondary, isMain: false }]));
    const view = render(<StockListThumbnail itemId={item} token="synthetic-token" />);
    await act(async () => intersect(true));
    expect(view.container.querySelector("img")).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
    await act(async () => intersect(false));
    await act(async () => intersect(true));
    expect(request).toHaveBeenCalledTimes(1);
    await act(async () => window.dispatchEvent(new CustomEvent(STOCK_IMAGES_CHANGED, { detail: base + "-other" })));
    expect(request).toHaveBeenCalledTimes(1);
    await act(async () => window.dispatchEvent(new CustomEvent(STOCK_IMAGES_CHANGED, { detail: base })));
    expect(request).toHaveBeenCalledTimes(2);
  });
});
