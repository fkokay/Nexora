import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PrintFieldPicker } from "./PrintFieldPicker";

afterEach(cleanup);
it("finds Turkish names and aliases without accents, preserves the query after selection, and clears with Escape", () => {
  const pick = vi.fn();
  const props = { fields: ["customerName", "customerLabel", "taxTotal", "documentNo"] as const,
    disabled: false, onSelect: pick, drag: () => ({ draggable: true }) };
  const { rerender } = render(<PrintFieldPicker {...props} selected={null} />);
  const search = screen.getByRole("searchbox", { name: "Belge alanı ara" });
  fireEvent.change(search, { target: { value: "musteri" } });
  expect(screen.queryByRole("button", { name: "Belge no" })).toBeNull();
  const customer = screen.getByRole("button", { name: "Müşteri değeri" });
  expect(customer.getAttribute("draggable")).toBe("true");
  fireEvent.click(customer);
  expect(pick).toHaveBeenCalledWith("customerName");
  rerender(<PrintFieldPicker {...props} selected="customerName" />);
  expect(screen.queryByRole("button", { name: "Alan listesine dön" })).toBeNull();
  rerender(<PrintFieldPicker {...props} selected={null} />);
  expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("musteri");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "vergi" } });
  expect(screen.getByRole("button", { name: "KDV değeri" })).toBeTruthy();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "böyle bir alan yok" } });
  expect(screen.getByRole("status").textContent).toBe("Eşleşen alan yok.");
  fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Escape" });
  expect(screen.getByRole("button", { name: "Belge no" })).toBeTruthy();
});

it("filters the authorized order datasets by output columns without treating them as scalar fields", () => {
  const choose = vi.fn();
  const pick = vi.fn();
  const scalarProps = { fields: ["customerName", "taxTotal"] as const, selected: null,
    disabled: false, onSelect: pick, drag: () => ({ draggable: true }) };
  const datasets = { onChoose: choose, configured: { vat: false, fulfillment: true, reservation: false } };
  const { rerender } = render(<PrintFieldPicker {...scalarProps} dataOnly datasets={datasets} />);
  const search = screen.getByRole("searchbox");
  fireEvent.change(search, { target: { value: "depo" } });
  expect(screen.getByText("Belge veri kümeleri")).toBeTruthy();
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.getByText(/Depo · Sipariş miktarı · Rezerve/)).toBeTruthy();
  const reserve = screen.getByRole("button", { name: "Stok Rezervasyonları alt raporunu ekle" });
  expect(reserve.hasAttribute("draggable")).toBe(false);
  fireEvent.click(reserve);
  expect(choose).toHaveBeenCalledWith("reservation");
  expect(pick).not.toHaveBeenCalled();
  expect(screen.queryByText("Sipariş sevk durumu")).toBeNull();

  fireEvent.change(search, { target: { value: "teslimat" } });
  const shipment = screen.getByRole("button", { name: "Sipariş sevk durumu alt raporunu aç" });
  fireEvent.click(shipment);
  expect(choose).toHaveBeenLastCalledWith("fulfillment");
  rerender(<PrintFieldPicker {...scalarProps} dataOnly datasets={datasets} disabled />);
  expect(screen.getByRole("button", { name: "Sipariş sevk durumu alt raporunu aç" })).toHaveProperty("disabled", true);

  fireEvent.change(search, { target: { value: "vergi" } });
  expect(screen.getByRole("button", { name: "Sipariş KDV dağılımı alt raporunu ekle" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "KDV değeri" })).toBeTruthy();
  rerender(<PrintFieldPicker {...scalarProps} datasets={datasets} />);
  expect(screen.queryByText("Belge veri kümeleri")).toBeNull();
});
