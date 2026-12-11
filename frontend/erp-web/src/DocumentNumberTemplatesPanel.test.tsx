import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authenticatedFetch } from "./authApi";
import { DocumentNumberTemplatesPanel } from "./DocumentNumberTemplatesPanel";

vi.mock("./authApi", () => ({ authenticatedFetch: vi.fn() }));

const rows = [
  { documentType: "SalesInvoice", scenarioCode: null, pattern: "INV-{YYYY}-{SEQ:6}", resetsYearly: true },
  { documentType: "PurchaseOrder", scenarioCode: null, pattern: "SA-{YYYY}-{SEQ:4}", resetsYearly: true },
];

describe("belge numarası şablonları", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.mocked(authenticatedFetch).mockResolvedValue({ ok: true, json: async () => rows } as Response);
  });

  it("değişiklik yokken kaydetme nedenini gösterir, değişiklikten sonra kaydetmeyi açar", async () => {
    render(<DocumentNumberTemplatesPanel token="test" isAdmin />);

    const save = await screen.findByRole("button", { name: "Kaydet" });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    expect(save.getAttribute("title")).toBe("Değişiklik yok");

    fireEvent.change(await screen.findByLabelText(/^Numara şablonu/), { target: { value: "SAT-{YYYY}-{SEQ:6}" } });
    await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(false));
    expect(save.getAttribute("title")).toBeNull();
  });

  it("shows the company purchase-order series in settings", async () => {
    render(<DocumentNumberTemplatesPanel token="test" isAdmin />);
    fireEvent.change(await screen.findByRole("combobox", { name: "Belge türü" }), { target: { value: "PurchaseOrder" } });
    expect((screen.getByLabelText(/^Numara şablonu/) as HTMLInputElement).value).toBe("SA-{YYYY}-{SEQ:4}");
  });
});
