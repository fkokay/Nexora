import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ListPageHeader } from "../list-page/ListPageHeader";
import { PageShell } from "../page-templates/PageShell";
import { PageHeadingFrame, PageHeadingIdentity } from "./PageHeadingFrame";

afterEach(cleanup);

describe("shared page heading contract", () => {
  it("keeps the native report title, observed count, breadcrumb, export portal and existing actions", () => {
    const refresh = vi.fn();
    const { container } = render(<ListPageHeader title="Cari Bakiye Listesi" count={3} countLabel="cari"
      fallbackCrumbs={<nav aria-label="Sayfa yolu">Ana Sayfa</nav>}>
      <button onClick={refresh}>Yenile</button>
    </ListPageHeader>);
    const frame = container.querySelector<HTMLElement>(".nx-page-heading")!;
    expect(within(frame).getByRole("heading", { name: "Cari Bakiye Listesi" })).toBeTruthy();
    expect(within(frame).getByRole("navigation", { name: "Sayfa yolu" }).closest(".nx-page-heading__crumbs")).toBeTruthy();
    expect(frame.querySelector(".nx-page-heading__identity .list-v2-count")?.textContent).toBe("3 cari");
    expect(frame.querySelector(".nx-page-heading__actions .list-v2-export-slot")).toBeTruthy();
    fireEvent.click(within(frame).getByRole("button", { name: "Yenile" }));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("places template-owned record save and status in the same frame without a second heading", () => {
    const save = vi.fn();
    const { container } = render(<PageShell variant="record" title="Yeni Cari Kart" crumbs={["Cari Hesaplar", "Yeni Cari Kart"]}
      summary={<span>Kaydedilmedi</span>} actions={[{ id: "save", label: "Kaydet", kind: "primary", run: save }]}><p>Form</p></PageShell>);
    const frame = container.querySelector<HTMLElement>(".nx-page-heading")!;
    expect(within(frame).getAllByRole("heading", { name: "Yeni Cari Kart" })).toHaveLength(1);
    expect(frame.querySelector(".nx-page-heading__identity")?.textContent).toContain("Kaydedilmedi");
    fireEvent.click(within(frame).getByRole("button", { name: "Kaydet" }));
    expect(save).toHaveBeenCalledOnce();
    expect(within(frame).queryByText("Form")).toBeNull();
  });

  it("allows a heading id without requiring breadcrumb, metadata, or actions", () => {
    const { container } = render(<PageHeadingFrame identity={<PageHeadingIdentity id="document-title" title="Belge" />} />);
    expect(screen.getByRole("heading", { name: "Belge" }).id).toBe("document-title");
    expect(container.querySelector(".nx-page-heading__crumbs, .nx-page-heading__actions")).toBeNull();
  });
});
