import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authenticatedFetch } from "./authApi";
import { DocumentNumberTemplatesPanel } from "./DocumentNumberTemplatesPanel";

vi.mock("./authApi", () => ({ authenticatedFetch: vi.fn() }));

const rows = [{ documentType: "SalesInvoice", scenarioCode: null, pattern: "INV-{YYYY}-{SEQ:6}", resetsYearly: true }];

describe("belge numarası şablonları", () => {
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
});
