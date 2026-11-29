import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DateInput } from "./DateInput";
import { isoToDisplay, parseDisplayDate } from "./dateInputModel";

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
