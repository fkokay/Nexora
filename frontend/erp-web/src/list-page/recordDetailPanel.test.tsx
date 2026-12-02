import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecordDetailPanel } from "./RecordDetailPanel";

afterEach(cleanup);

describe("RecordDetailPanel", () => {
  it("renders panel parts in the approved order and uses an em dash for empty facts", () => {
    const { container } = render(<RecordDetailPanel ariaLabel="Record" code="C-1" kind="Cari hesap" title="Acme" subtitle="C-1 · Cari hesap"
      tags={<span>Aktif</span>} metrics={[{ label: "Bakiye", value: "10", unit: "TRY" }]}
      tabs={[{ id: "summary", label: "Özet" }]} activeTab="summary" facts={[{ label: "Telefon", value: "" }]}
      relatedLabel="İlgili kayıtlar" related={[{ label: "Cari hareketleri", onClick: () => {} }]} note="Bilgi"
      danger={{ label: "Pasife al", onClick: () => {} }} onClose={() => {}}><div className="content">İçerik</div></RecordDetailPanel>);
    const panel = container.querySelector(".nx-detail")!;
    const parts = Array.from(panel.children).map((node) => (node as HTMLElement).className || node.nodeName.toLowerCase());
    expect(parts).toEqual(["nx-detail-head", "nx-detail-metrics nx-detail-metrics-one", "nx-detail-tabs", "nx-detail-facts", "content", "nx-detail-related", "nx-detail-note", "nx-detail-foot"]);
    expect(panel.querySelector(".nx-detail-top h3")?.textContent).toBe("Acme");
    expect(panel.querySelector(".nx-detail-subtitle")?.textContent).toBe("C-1 · Cari hesap");
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Özet" }).getAttribute("aria-selected")).toBe("true");
  });

  it("uses the one and two metric layout classes", () => {
    const { container, rerender } = render(<RecordDetailPanel ariaLabel="One" title="One" onClose={() => {}} metrics={[{ label: "A", value: 1 }]} />);
    expect(container.querySelector(".nx-detail-metrics")?.className).toContain("nx-detail-metrics-one");
    rerender(<RecordDetailPanel ariaLabel="Two" title="Two" onClose={() => {}} metrics={[{ label: "A", value: 1 }, { label: "B", value: 2 }]} />);
    expect(container.querySelector(".nx-detail-metrics")?.className).toContain("nx-detail-metrics-two");
  });

  it("renders the shared empty state without a generic record title", () => {
    const { container } = render(<RecordDetailPanel ariaLabel="Record details" title="" emptyMessage="Bir kayıt seçin." onClose={() => {}} />);
    expect(container.querySelector(".nx-detail-empty")?.textContent).toBe("Bir kayıt seçin.");
    expect(container.querySelector(".nx-detail-head")).toBeNull();
  });

  it("calls danger, related, open and close callbacks", () => {
    const onDanger = vi.fn(); const onRelated = vi.fn(); const onOpen = vi.fn(); const onClose = vi.fn();
    render(<RecordDetailPanel ariaLabel="Record" title="Acme" onOpen={onOpen} onClose={onClose}
      related={[{ label: "Ekstre", onClick: onRelated }]}
      danger={{ label: "Pasife al", onClick: onDanger }} />);
    fireEvent.click(screen.getByRole("button", { name: "Pasife al" }));
    fireEvent.click(screen.getByRole("button", { name: /Ekstre/ }));
    fireEvent.click(screen.getByRole("button", { name: /Aç/ }));
    fireEvent.click(screen.getByRole("button", { name: "Detay panelini kapat" }));
    expect(onDanger).toHaveBeenCalledOnce(); expect(onRelated).toHaveBeenCalledOnce();
    expect(onOpen).toHaveBeenCalledOnce(); expect(onClose).toHaveBeenCalledOnce();
  });

  it("keeps related rows without a navigation handler visibly disabled", () => {
    render(<RecordDetailPanel ariaLabel="Record" title="Acme" onClose={() => {}}
      related={[{ label: "Satınalma siparişi", code: "SSP-1" }]} />);
    expect(screen.getByRole("button", { name: /Satınalma siparişi.*SSP-1/ })).toHaveProperty("disabled", true);
  });

  it("supports definition driven layout styling and a panel without a close control", () => {
    const { container } = render(<RecordDetailPanel ariaLabel="Record" title="Configured record" className="tenant-page-detail"
      style={{ gridColumn: "span 4" }} showClose={false} onClose={() => {}} />);
    expect(container.querySelector(".nx-detail")?.className).toContain("tenant-page-detail");
    expect((container.querySelector(".nx-detail") as HTMLElement).style.gridColumn).toBe("span 4");
    expect(screen.queryByRole("button", { name: "Detay panelini kapat" })).toBeNull();
  });

  it("renders compact actions in the footer and preserves the Enter open affordance", () => {
    render(<RecordDetailPanel ariaLabel="Record" title="Acme" subtitle="C-1 · Cari"
      actions={<button type="button">Yeni teklif</button>} onOpen={() => {}} onClose={() => {}} />);
    const footer = document.querySelector(".nx-detail-foot")!;
    expect(footer.textContent).toContain("Yeni teklif");
    expect(screen.getByText("Enter", { selector: "kbd" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Aç/ })).toBeTruthy();
  });
});
