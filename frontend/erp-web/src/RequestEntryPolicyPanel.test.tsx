import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RequestEntryPolicyPanel } from "./RequestEntryPolicyPanel";
import { requestEntryPolicyChanged, requestEntryPolicyPath } from "./request-create/requestEntryPolicy";

const api = vi.hoisted(() => vi.fn());
vi.mock("./erpApi", () => ({ api }));
const defaults = { salesCustomerRequired: true, salesEstimatedUnitPriceRequired: false, purchaseSupplierRequired: false, purchaseEstimatedUnitPriceRequired: false, purchaseProjectRequired: false };

beforeEach(() => {
  api.mockReset();
  api.mockResolvedValue(defaults);
});
afterEach(cleanup);

describe("talep giriş kuralları", () => {
  it("preserves unmodified company settings and announces only a successful save", async () => {
    const changed = vi.fn();
    window.addEventListener(requestEntryPolicyChanged, changed, { once: true });
    try {
      render(<RequestEntryPolicyPanel token="firm-A" />);
      const purchase = within(await screen.findByRole("group", { name: "Satınalma Talebi" }));
      const sales = within(screen.getByRole("group", { name: "Satış Talebi" }));
      expect((sales.getByLabelText("Müşteri (cari)") as HTMLSelectElement).value).toBe("required");
      const save = screen.getByRole("button", { name: "Kaydet" });
      expect((save as HTMLButtonElement).disabled).toBe(true);
      expect((purchase.getByLabelText("Proje kodu") as HTMLSelectElement).value).toBe("optional");
      fireEvent.change(purchase.getByLabelText("Proje kodu"), { target: { value: "required" } });
      fireEvent.click(save);
      await screen.findByText("Talep giriş ayarları kaydedildi.");
      const writes = api.mock.calls.filter(([, , init]) => init.method === "PUT");
      expect(writes).toHaveLength(1);
      expect(writes[0].slice(0, 2)).toEqual([requestEntryPolicyPath, "firm-A"]);
      expect(JSON.parse(writes[0][2].body)).toEqual({ ...defaults, purchaseProjectRequired: true });
      expect(changed).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(requestEntryPolicyChanged, changed);
    }
  });

  it("does not write or enable a blank editor if the policy read fails", async () => {
    api.mockRejectedValueOnce(new Error("Unavailable"));
    render(<RequestEntryPolicyPanel token="firm-A" />);
    await screen.findByRole("alert");
    expect(screen.queryByRole("button", { name: "Kaydet" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Yeniden dene" }));
    await screen.findByRole("group", { name: "Satış Talebi" });
    await waitFor(() => expect(api.mock.calls).toHaveLength(2));
    expect(api.mock.calls.every(([, , init]) => init.method !== "PUT")).toBe(true);
  });
});
