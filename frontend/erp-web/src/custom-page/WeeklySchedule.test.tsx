import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WeeklySchedule } from "./WeeklySchedule";

const value = JSON.stringify({ Monday: 540, Tuesday: 540, Wednesday: 540, Thursday: 540, Friday: 540, Saturday: 0, Sunday: 0 });

describe("WeeklySchedule", () => {
  it("renders seven day columns, relative bars and a weekly total", () => {
    render(<WeeklySchedule value={value} />);
    expect(screen.getByLabelText("Haftalık çalışma saatleri")).toBeTruthy();
    expect(screen.getAllByText("9 sa")).toHaveLength(5);
    expect(screen.getByText("Toplam 45 sa")).toBeTruthy();
  });

  it("edits a weekday and emits the weekly minutes JSON", () => {
    const onChange = vi.fn();
    const { container } = render(<WeeklySchedule value={value} mode="edit" onChange={onChange} />);
    expect(container.querySelector('.tenant-page-block.tenant-weekly-schedule-edit h3')?.textContent).toBe('Haftalık çalışma saatleri');
    expect(screen.getByRole('button', { name: 'Hafta içi 09:00 doldur' }).classList.contains('tenant-page-button')).toBe(true);
    expect(container.querySelector('.tenant-weekly-schedule-footer')?.textContent).toBe('Toplam 45 sa');
    fireEvent.change(screen.getByLabelText("Pzt"), { target: { value: "08:30" } });
    expect(JSON.parse(onChange.mock.calls[0][0])).toMatchObject({ Monday: 510, Tuesday: 540, Sunday: 0 });
  });
});
