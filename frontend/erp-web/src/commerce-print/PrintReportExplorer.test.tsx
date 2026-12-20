import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PrintReportExplorer } from "./PrintReportExplorer";
afterEach(cleanup);
it("searches placed components and switches between single and additive selection", () => {
  const select = vi.fn(), line = vi.fn(), onRows = vi.fn();
  render(<PrintReportExplorer items={[{ id: "customerName", label: "Müşteri değeri", kind: "field", select },
    { id: "shape-1", label: "Yatay çizgi", kind: "line", select: line }]} selected={["shape-1"]} onRows={onRows} disabled={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Belge Satırları" }));
  expect(onRows).toHaveBeenCalledOnce();
  const shape = screen.getByRole("button", { name: "Yatay çizgi", pressed: true });
  fireEvent.click(shape, { shiftKey: true });
  expect(line).toHaveBeenCalledWith(true);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "musteri" } });
  expect(screen.queryByRole("button", { name: "Yatay çizgi" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Müşteri değeri" }));
  expect(select).toHaveBeenCalledWith(false);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ZZZ" } });
  expect(screen.getByRole("status").textContent).toBe("Eşleşen bileşen yok.");
});
