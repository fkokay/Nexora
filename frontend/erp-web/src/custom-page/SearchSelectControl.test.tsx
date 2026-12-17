import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DropdownSearchSelect, SearchMultiSelect } from "./SearchSelectControl";

const choices = [{ value: "EA", label: "Adet" }, { value: "PK", label: "Paket" }, { value: "M", label: "İplik Metresi" }];
afterEach(cleanup);

describe("shared dropdown search selection", () => {
  it("opens an independent focused search; Turkish search and keyboard commit preserve the code", () => {
    const onChange = vi.fn();
    render(<DropdownSearchSelect id="single" label="Ana birim" value="EA" choices={choices} required onChange={onChange} />);
    const button = screen.getByRole("button", { name: "Ana birim" });
    fireEvent.keyDown(button, { key: "ArrowDown" });
    const search = screen.getByRole("combobox", { name: "Ana birim ara" });
    expect(document.activeElement).toBe(search);
    expect(button.textContent).toBe("Adet");
    fireEvent.change(search, { target: { value: "iplik" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(search.getAttribute("aria-activedescendant")).toBe(screen.getByRole("option").id);
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("M");
    expect(document.activeElement).toBe(button);
  });

  it("leaves a single selection unchanged on blank Enter until an option is explicitly highlighted", () => {
    const onChange = vi.fn();
    render(<DropdownSearchSelect id="single" label="Birim" value="EA" choices={choices} emptyLabel="Tümü" onChange={onChange} />);
    const button = screen.getByRole("button", { name: "Birim" });
    fireEvent.click(button);
    const search = screen.getByRole("combobox", { name: "Birim ara" });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
    expect(button.textContent).toBe("Adet");
    expect(document.activeElement).toBe(search);
    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(search.getAttribute("aria-activedescendant")).toBe(screen.getByRole("option", { name: "Tümü" }).id);
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onChange).toHaveBeenCalledExactlyOnceWith("");
    expect(document.activeElement).toBe(button);
  });

  it("keeps Seçin as the trigger placeholder and clears an optional value outside the list", () => {
    function Form() {
      const [value, setValue] = useState("EA");
      return <DropdownSearchSelect id="single" label="Birim" value={value} choices={[{ value: "", label: "Seçin" }, ...choices]} onChange={setValue} />;
    }
    render(<Form />);
    const button = screen.getByRole("button", { name: "Birim" });
    fireEvent.click(button);
    const list = screen.getByRole("listbox", { name: "Birim" });
    expect(within(list).queryByRole("option", { name: "Seçin" })).toBeNull();
    const clear = screen.getByRole("button", { name: "Birim seçimini temizle" });
    expect(list.contains(clear)).toBe(false);
    fireEvent.click(clear);
    expect(button.textContent).toBe("Seçin");
    expect(document.activeElement).toBe(button);
  });

  it("keeps an explicit business default and a literal stored option named Seçin", () => {
    const onChange = vi.fn();
    render(<DropdownSearchSelect id="single" label="Ülke" value="TR" emptyLabel="Türkiye (varsayılan)"
      choices={[{ value: "", label: "Türkiye (varsayılan)" }, { value: "TR", label: "Türkiye" }, { value: "literal", label: "Seçin" }]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Ülke" }));
    const list = screen.getByRole("listbox", { name: "Ülke" });
    expect(within(list).getByRole("option", { name: "Seçin" })).toBeDefined();
    fireEvent.click(within(list).getByRole("option", { name: "Türkiye (varsayılan)" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("");
  });

  it("keeps the English prompt off the list while keeping real values", () => {
    const onChange = vi.fn();
    render(<DropdownSearchSelect id="single" label="Unit" value="" emptyLabel="Select"
      choices={[{ value: "", label: "Select" }, ...choices]} onChange={onChange} />);
    const trigger = screen.getByRole("button", { name: "Unit" });
    expect(trigger.textContent).toBe("Select");
    fireEvent.click(trigger);
    const list = screen.getByRole("listbox", { name: "Unit" });
    expect(within(list).queryByRole("option", { name: "Select" })).toBeNull();
    expect(within(list).getByRole("option", { name: "Adet" })).toBeTruthy();
  });

  it("shows an unknown stored value, rejects typed values by default and allows only the explicitly configured custom case", () => {
    const onChange = vi.fn();
    const { rerender } = render(<DropdownSearchSelect id="single" label="Birim" value="LEGACY" choices={choices} onChange={onChange} />);
    const button = screen.getByRole("button", { name: "Birim" });
    expect(button.textContent).toBe("LEGACY");
    fireEvent.click(button);
    const search = screen.getByRole("combobox", { name: "Birim ara" });
    fireEvent.change(search, { target: { value: "Bilinmeyen 9" } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(search, { key: "Escape" });
    rerender(<DropdownSearchSelect id="single" label="Birim" value="LEGACY" choices={choices} onChange={onChange} allowCustom />);
    fireEvent.click(button);
    const custom = screen.getByRole("combobox", { name: "Birim ara" });
    fireEvent.change(custom, { target: { value: "Bilinmeyen 9" } });
    fireEvent.keyDown(custom, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("Bilinmeyen 9");
    rerender(<DropdownSearchSelect id="single" label="Birim" value="LEGACY" choices={choices} onChange={onChange} disabled />);
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it("inline search keeps checked choices and enforces the existing maximum; removing a chip frees a slot", () => {
    function Parent() {
      const [values, setValues] = useState(["EA"]);
      return <SearchMultiSelect label="Merkezler" values={values} choices={choices} onChange={setValues} maximum={2} />;
    }
    render(<Parent />);
    fireEvent.click(screen.getByRole("button", { name: /Merkezler/ }));
    const box = screen.getByRole("listbox");
    expect(within(box).getByRole("option", { name: "Adet" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(within(box).getByRole("option", { name: "Paket" }));
    expect(within(box).getByRole("option", { name: "İplik Metresi" }).getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Adet seçimini kaldır" }));
    expect(within(box).getByRole("option", { name: "İplik Metresi" }).getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(within(box).getByRole("option", { name: "İplik Metresi" }));
    expect(within(screen.getByRole("list", { name: "Merkezler seçimleri" })).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Paket", "İplik Metresi"]);
  });

  it.each(["popup", "both"] as const)("%s dialog stages selections, discards on Escape and commits on apply", (mode) => {
    const onChange = vi.fn();
    // jsdom does not implement native dialog opening; Chromium covers the real modal/focus behavior.
    const prototype = HTMLDialogElement.prototype;
    const savedShow = Object.getOwnPropertyDescriptor(prototype, "showModal");
    const savedClose = Object.getOwnPropertyDescriptor(prototype, "close");
    Object.defineProperty(prototype, "showModal", { configurable: true, value(this: HTMLDialogElement) { this.open = true; } });
    Object.defineProperty(prototype, "close", { configurable: true, value(this: HTMLDialogElement) { this.open = false; } });
    try {
      render(<SearchMultiSelect mode={mode} label="Merkezler" values={["EA"]} choices={choices} onChange={onChange} />);
      const primary = screen.getByRole("button", { name: /^Merkezler:/ });
      const button = mode === "popup" ? primary : screen.getByRole("button", { name: "Merkezler seçim penceresi" });
      expect(button.querySelector("svg.lucide-ellipsis")).not.toBeNull();
      if (mode === "both") {
        expect(primary.querySelector("svg.lucide-chevron-down")).not.toBeNull();
        fireEvent.click(primary);
        expect(within(screen.getByRole("listbox")).getByRole("option", { name: "Adet" }).getAttribute("aria-selected")).toBe("true");
      }
      fireEvent.click(button);
      const popup = screen.getByRole("dialog", { name: "Merkezler" });
      expect(screen.getAllByRole("listbox")).toEqual([within(popup).getByRole("listbox")]);
      fireEvent.click(within(popup).getByRole("option", { name: "Paket" }));
      expect(onChange).not.toHaveBeenCalled();
      fireEvent.keyDown(within(popup).getByRole("combobox"), { key: "Escape" });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(button);
      fireEvent.click(button);
      expect(screen.getByRole("option", { name: "Paket" }).getAttribute("aria-selected")).toBe("false");
      fireEvent.click(screen.getByRole("option", { name: "Paket" }));
      fireEvent.click(screen.getByRole("button", { name: "Seçimi uygula" }));
      expect(onChange).toHaveBeenCalledExactlyOnceWith(["EA", "PK"]);
    } finally {
      if (savedShow) Object.defineProperty(prototype, "showModal", savedShow);
      else Reflect.deleteProperty(prototype, "showModal");
      if (savedClose) Object.defineProperty(prototype, "close", savedClose);
      else Reflect.deleteProperty(prototype, "close");
    }
  });
});
