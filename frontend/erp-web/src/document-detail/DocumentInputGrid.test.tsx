import { Fragment, useState } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentInputGrid } from "../AdvancedDataGrid";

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

  it("fills a wide invoice grid without growing its action column and preserves mobile minimums", () => {
    const clientWidth = vi.spyOn(HTMLElement.prototype, "clientWidth", "get");
    const widths = [390, 92, 72, 110, 84, 84, 110, 138, 64];
    const grid = (fill: boolean) => <DocumentInputGrid aria-label="Satırlar"
      columnWidths={widths} fillDocumentWidth={fill}><tbody /></DocumentInputGrid>;
    const columnWidths = () => [...screen.getByRole("table").querySelectorAll("col")].map(col => parseInt(col.style.width, 10));
    try {
      clientWidth.mockReturnValue(1734);
      const optedIn = render(grid(true));
      expect(screen.getByRole("table").style.width).toBe("1734px");
      expect(columnWidths().reduce((sum, value) => sum + value, 0)).toBe(1734);
      expect(columnWidths().at(-1)).toBe(64);
      optedIn.unmount();

      const defaultLayout = render(grid(false));
      expect(columnWidths()[0]).toBe(480);
      expect(parseInt(screen.getByRole("table").style.width, 10)).toBeLessThan(1734);
      defaultLayout.unmount();

      clientWidth.mockReturnValue(360);
      render(grid(true));
      expect(columnWidths()).toEqual(widths);
      expect(screen.getByRole("table").style.minWidth).toBe("1144px");
    } finally {
      clientWidth.mockRestore();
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
