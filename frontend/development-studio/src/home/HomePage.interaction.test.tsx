// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "./HomePage";

vi.mock("../api", () => ({
  authorizedFetch: vi.fn(async (url: string) => ({
    ok: true,
    json: async () => url === "/api/custom-pages" ? [{ id: "page-1", code: "cari", name: "Cari ekranı", updatedAt: "2026-11-20T12:00:00Z", isPublished: false }] : { pending: [], history: [] },
  })),
}));

describe("HomePage recent screens", () => {
  let root: ReturnType<typeof createRoot> | null = null;
  afterEach(() => { if (root) act(() => root!.unmount()); root = null; document.body.innerHTML = ""; });

  it("opens the selected page through the designer callback", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const onOpenRecentScreen = vi.fn();
    root = createRoot(host);
    await act(async () => {
      root!.render(<HomePage token="token" role="consultant" tenantName="Firma" userName="Danışman" requests={[]} requestsStatus="ready" onNewRequest={() => {}} onOpenRecentScreen={onOpenRecentScreen}/>);
    });
    const row = host.querySelector<HTMLButtonElement>(".st-quick-row");
    expect(row?.textContent).toContain("Cari ekranı");
    await act(async () => row?.click());
    expect(onOpenRecentScreen).toHaveBeenCalledWith("page-1");
  });
});
