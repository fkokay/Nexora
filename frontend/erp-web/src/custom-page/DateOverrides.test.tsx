import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DateOverrides } from "./DateOverrides";

describe("DateOverrides", () => {
  it("edits date, note and minutes as structured JSON and shows details", () => {
    const onChange = vi.fn();
    const { rerender, container } = render(<DateOverrides mode="edit" value="[]" weeklyValue='{"Monday":540}' onChange={onChange} />);
    expect(screen.getByText('Henüz istisna yok')).toBeTruthy();
    expect(container.querySelector('.tenant-date-overrides-summary')?.textContent).toBe('Haftalık toplam 9 sa · 0 istisna');
    expect(container.querySelector('.tenant-date-overrides-summary')?.parentElement?.classList.contains('tenant-page-grid-footer')).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Satır ekle" }));
    const json = onChange.mock.calls.at(-1)?.[0] as string;
    expect(JSON.parse(json)).toEqual([{ date: "", expectedMinutes: 0, note: "" }]);
    rerender(<DateOverrides value='[{"date":"2026-12-24","expectedMinutes":300,"note":"Yarım gün"}]' />);
    expect(screen.getByText("Yarım gün")).toBeTruthy();
    expect(screen.getByText("5 sa")).toBeTruthy();
  });
});
