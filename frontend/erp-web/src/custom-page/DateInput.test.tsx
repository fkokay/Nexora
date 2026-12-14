import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DateInput } from "./DateInput";
import { addDays, calendarCells, isoToDisplay, parseDisplayDate } from "./dateInputModel";

afterEach(cleanup);

describe("dateInputModel", () => {
  it("gg.aa.yyyy ile ISO arasında çevirir ve geçersizi reddeder", () => {
    expect(parseDisplayDate("05.03.2026")).toBe("2026-03-05");
    expect(parseDisplayDate("31.02.2026")).toBeNull();
    expect(isoToDisplay("2026-03-05")).toBe("05.03.2026");
    expect(isoToDisplay("")).toBe("");
  });
});

describe("DateInput", () => {
  it("exposes an error only when validation supplies it", () => {
    const onChange = vi.fn();
    const props = { "aria-label": "Date", value: "", onChange, required: true };
    const { rerender } = render(<DateInput {...props} />);
    expect(screen.getByRole("textbox", { name: "Date" }).getAttribute("aria-invalid")).toBeNull();
    rerender(<DateInput {...props} aria-invalid />);
    expect(screen.getByRole("textbox", { name: "Date" }).getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("button").hasAttribute("aria-invalid")).toBe(false);
  });

  it("boş durumda yer tutucu gösterir", () => {
    render(<DateInput aria-label="Tarih" value="" onChange={() => {}} />);
    const input = screen.getByLabelText("Tarih") as HTMLInputElement;
    expect(input.value).toBe("");
    expect(input.placeholder).toBe("gg.aa.yyyy");
  });

  it("gg.aa.yyyy yazınca ISO değeri üretir, silince boş verir", () => {
    const onChange = vi.fn();
    render(<DateInput aria-label="Tarih" value="" onChange={onChange} />);
    const input = screen.getByLabelText("Tarih");
    fireEvent.change(input, { target: { value: "05.03.2026" } });
    expect(onChange).toHaveBeenLastCalledWith("2026-03-05");
    fireEvent.change(input, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("ISO değeri Türkçe biçimde gösterir", () => {
    render(<DateInput aria-label="Tarih" value="2026-11-29" onChange={() => {}} />);
    expect((screen.getByLabelText("Tarih") as HTMLInputElement).value).toBe("29.11.2026");
  });

  it("takvimden gün seçince ISO verir ve açılır pencere kapanır", () => {
    const onChange = vi.fn();
    render(<DateInput aria-label="Tarih" value="2026-03-05" onChange={onChange} />);
    fireEvent.click(screen.getByLabelText("Takvimi aç"));
    expect(screen.getByRole("dialog", { name: "Takvim" })).toBeTruthy();
    fireEvent.click(screen.getByLabelText("17.03.2026"));
    expect(onChange).toHaveBeenCalledWith("2026-03-17");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("shared calendar behavior", () => {
  it("uses a Monday-first 42-day view and handles early Gregorian years", () => {
    expect(calendarCells(2026, 3)).toHaveLength(42);
    expect(calendarCells(2026, 3).at(0)).toBe("2026-02-23");
    expect(calendarCells(2026, 3).at(-1)).toBe("2026-04-05");
    expect(parseDisplayDate("29.02.0004")).toBe("0004-02-29");
    expect(parseDisplayDate("29.02.0100")).toBeNull();
    expect(addDays("0001-01-01", -1)).toBeNull();
    expect(addDays("9999-12-31", 1)).toBeNull();
  });

  it("focuses the current day, crosses a month with arrows and restores focus on Escape", () => {
    const onChange = vi.fn();
    render(<DateInput aria-label="Date" locale="en" value="2026-03-31" onChange={onChange} />);
    const toggle = screen.getByRole("button", { name: "Open calendar" });
    fireEvent.click(toggle);
    const popup = screen.getByRole("dialog", { name: "Calendar" });
    const selection = within(popup).getByRole("button", { name: "31.03.2026" });
    expect(document.activeElement).toBe(selection);
    fireEvent.keyDown(selection, { key: "ArrowRight" });
    const next = within(popup).getByRole("button", { name: "01.04.2026" });
    expect(document.activeElement).toBe(next);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(next, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(toggle);
  });

  it("enforces calendar and typing bounds and never offers Clear for required fields", () => {
    const onChange = vi.fn();
    render(<DateInput aria-label="Date" locale="en" required value="2026-03-06" min="2026-03-05" max="2026-03-10" onChange={onChange} />);
    const field = screen.getByRole("textbox", { name: "Date" }) as HTMLInputElement;
    fireEvent.change(field, { target: { value: "01.03.2026" } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(field);
    expect(field.value).toBe("06.03.2026");
    fireEvent.keyDown(field, { key: "ArrowDown", altKey: true });
    const popup = screen.getByRole("dialog", { name: "Calendar" });
    expect(within(popup).queryByRole("button", { name: "Clear" })).toBeNull();
    for (const name of ["Previous month", "Next month", "04.03.2026", "11.03.2026"]) {
      expect((within(popup).getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(true);
    }
    fireEvent.click(within(popup).getByRole("button", { name: "08.03.2026" }));
    expect(onChange).toHaveBeenCalledWith("2026-03-08");
    expect(document.activeElement).toBe(field);
  });

  it("keeps readonly fields focusable without opening the calendar", () => {
    const onChange = vi.fn();
    render(<DateInput aria-label="Date" locale="en" readOnly value="2026-03-06" onChange={onChange} />);
    const field = screen.getByRole("textbox", { name: "Date" }) as HTMLInputElement;
    expect(field.readOnly).toBe(true);
    fireEvent.keyDown(field, { key: "ArrowDown", altKey: true });
    expect((screen.getByRole("button", { name: "Open calendar" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
});
