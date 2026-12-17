import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SearchableRecordPicker from "./SearchableRecordPicker";

afterEach(cleanup);
it("defaults record dialogs to ellipsis while preserving project selection", () => {
  const select = vi.fn();
  render(<SearchableRecordPicker title="Proje seçin" triggerLabel="Proje" placeholder="Proje yok"
    searchPlaceholder="Proje ara" emptyMessage="Sonuç yok" options={[{ id: "p-1", label: "Montaj hattı" }]}
    selectedId="" onSelect={select} />);
  const button = screen.getByRole("button", { name: "Proje" });
  expect(button.classList.contains("searchable-record-trigger--ellipsis")).toBe(true);
  expect(button.querySelector("svg.lucide-ellipsis")).not.toBeNull();
  fireEvent.click(button);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("option", { name: "Montaj hattı" }));
  expect(select).toHaveBeenCalledWith("p-1");
});