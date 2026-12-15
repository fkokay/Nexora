import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { NativeSelectEmptyOption } from "./NativeSelectEmptyOption";

function Field({ required = false, initial = "", english = false }) {
  const [value, setValue] = useState(initial);
  return <label>Kart türü
    <select required={required} value={value} onChange={(event) => setValue(event.target.value)}>
      <NativeSelectEmptyOption value={value} required={required} clearLabel={english ? "Clear selection" : undefined}>
        {english ? "Select" : "Seçin"}
      </NativeSelectEmptyOption>
      <option value="0">Yok</option>
      <option value="1">Lot</option>
    </select>
  </label>;
}

afterEach(cleanup);

describe("native select empty option", () => {
  it("keeps an empty optional prompt visible only in the closed field, then allows an explicit clear", async () => {
    const user = userEvent.setup();
    render(<Field />);
    const field = screen.getByRole<HTMLSelectElement>("combobox");
    const empty = field.options[0];
    expect(empty.text).toBe("Seçin");
    expect(field.value).toBe("");
    expect(empty.hidden && empty.disabled).toBe(true);
    expect(screen.queryByRole("option", { name: "Seçin" })).toBeNull();
    await user.selectOptions(field, "0");
    expect(field.value).toBe("0");
    expect(screen.getByRole("option", { name: "Yok" })).toBeDefined();
    expect(empty.hidden || empty.disabled).toBe(false);
    await user.selectOptions(field, screen.getByRole("option", { name: "Seçimi temizle" }));
    expect(field.value).toBe("");
    expect(empty.text).toBe("Seçin");
    expect(empty.hidden && empty.disabled).toBe(true);
  });

  it("does not let required fields clear a real selection via the prompt", async () => {
    const user = userEvent.setup();
    render(<Field required />);
    const field = screen.getByRole<HTMLSelectElement>("combobox");
    expect(field.validity.valueMissing).toBe(true);
    await user.selectOptions(field, "1");
    expect(field.validity.valid).toBe(true);
    expect(field.options[0].hidden && field.options[0].disabled).toBe(true);
    await user.selectOptions(field, field.options[0]);
    expect(field.value).toBe("1");
  });

  it("keeps the reset label in the field language", () => {
    render(<Field initial="1" english />);
    expect(screen.getByRole("option", { name: "Clear selection" })).toBeDefined();
    expect(screen.queryByRole("option", { name: "Select" })).toBeNull();
  });
});
