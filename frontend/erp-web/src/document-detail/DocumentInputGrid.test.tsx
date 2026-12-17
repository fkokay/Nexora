import { Fragment, useState } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdvancedDataGrid, { DocumentInputGrid } from "../AdvancedDataGrid";
import { CommerceDetailGridContext } from "./CommerceDetailGridContext";

function Example() {
  const [price, updatePrice] = useState("7");
  return <DocumentInputGrid aria-label="Örnek belge satırları" columnWidths={[120, 80]} minimumColumnWidths={[100, 94]}>
    <thead><tr><th>Stok Kodu</th><th>Miktar</th></tr></thead>
    <tbody>
      {Array.from({ length: 27 }, (_, index) => <Fragment key={index}>
        <tr>
          <td>HM.{index + 1}</td>
          <td>{index === 0 ? <input aria-label="Satır 1 miktar" required value={price}
            onChange={event => updatePrice(event.target.value)} /> : index + 1}</td>
        </tr>
        {index === 0 && <tr className="dd-line-message"><td colSpan={2}>Kaynak mal kabul satırı</td></tr>}
      </Fragment>)}
      <tr className="dd-new-line"><td colSpan={2}><button type="button">Satır ekle</button></td></tr>
    </tbody>
  </DocumentInputGrid>;
}

afterEach(cleanup);

describe("DocumentInputGrid", () => {
  it("keeps authored fragments, editable cells and full-width note/action rows in document order", () => {
    render(<Example />);
    const table = screen.getByRole("table", { name: "Örnek belge satırları" });
    const body = table.querySelector("tbody")!;
    const rows = [...body.rows];
    expect(rows).toHaveLength(29);
    expect(rows[1].textContent).toBe("Kaynak mal kabul satırı");
    expect(rows[1].cells[0].colSpan).toBe(2);
    expect(rows[27].cells[0].textContent).toBe("HM.27");
    expect(within(rows[28]).getByRole("button", { name: "Satır ekle" })).toBeTruthy();
    const input = within(table).getByRole("textbox", { name: "Satır 1 miktar" }) as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: "" } });
    expect(input.validity.valueMissing).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(table.contains(input)).toBe(true);
  });

  it("fills wide document editors without growing the action column and preserves mobile minimums", () => {
    const clientWidth = vi.spyOn(HTMLElement.prototype, "clientWidth", "get");
    const widths = [390, 92, 72, 110, 84, 84, 110, 138, 64];
    const grid = () => <DocumentInputGrid aria-label="Satırlar"
      columnWidths={widths}><tbody /></DocumentInputGrid>;
    const columnWidths = () => [...screen.getByRole("table").querySelectorAll("col")].map(col => parseInt(col.style.width, 10));
    try {
      clientWidth.mockReturnValue(1734);
      const wide = render(grid());
      expect(screen.getByRole("table").style.width).toBe("1734px");
      expect(columnWidths().reduce((sum, value) => sum + value, 0)).toBe(1734);
      expect(columnWidths().at(-1)).toBe(64);
      wide.unmount();

      clientWidth.mockReturnValue(360);
      render(grid());
      expect(columnWidths()).toEqual(widths);
      expect(screen.getByRole("table").style.minWidth).toBe("1144px");
    } finally {
      clientWidth.mockRestore();
    }
  });

  it.each(["commercial context", "receipt or return", "unrelated list"])("sizes read-only columns without adding a selection gutter: %s", mode => {
    const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1380);
    try {
      render(<CommerceDetailGridContext.Provider value={mode === "commercial context"}>
        <AdvancedDataGrid aria-label="Belge satırları" settingsOwner={null} embedded workspaceSettings hideExportCommand
          stretchDocumentColumns={mode === "receipt or return"} enableRowSelection={false}
          initialColumnWidths={[240, 100, 64]} minimumColumnWidths={[240, 100, 64]}>
          <thead><tr><th>Stok</th><th>Miktar</th><th data-grid-utility="menu">İşlem</th></tr></thead>
          <tbody><tr><td>HM.320</td><td>2</td><td><button type="button">Detay</button></td></tr></tbody>
        </AdvancedDataGrid>
      </CommerceDetailGridContext.Provider>);
      const table = screen.getByRole("table", { name: "Belge satırları" });
      if (mode === "unrelated list") {
        expect(table.style.width).toBe("");
        expect(table.querySelectorAll("col")).toHaveLength(0);
      } else {
        expect(table.style.width).toBe("1380px");
        expect(table.style.minWidth).toBe("1380px");
        const cols = [...table.querySelectorAll("col")].map(col => parseInt(col.style.width, 10));
        expect(cols).toHaveLength(3);
        expect(cols.reduce((sum, value) => sum + value, 0)).toBe(1380);
        expect(cols[2]).toBe(64);
      }
    } finally {
      width.mockRestore();
    }
  });

  it("uses width floors per column without exposing list controls", () => {
    render(<Example />);
    const grid = screen.getByRole("region", { name: "Örnek belge satırları" });
    const table = within(grid).getByRole("table");
    expect([...table.querySelectorAll("col")].map(cell => cell.style.width)).toEqual(["120px", "94px"]);
    expect(table.style.minWidth).toBe("214px");
    expect(grid.closest(".advanced-grid")).toBeTruthy();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /sonraki|görünüm ayarları/i })).toBeNull();
  });
});
