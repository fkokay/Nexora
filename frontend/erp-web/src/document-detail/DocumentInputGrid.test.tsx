import { Fragment, useState } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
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

  it("uses width floors per column without exposing list controls", () => {
    render(<Example />);
    const grid = screen.getByRole("region", { name: "Örnek belge satırları" });
    const table = within(grid).getByRole("table");
    expect([...table.querySelectorAll("col")].map(cell => cell.style.width)).toEqual(["120px", "94px"]);
    expect(table.style.minWidth).toBe("max(100%, 214px)");
    expect(grid.closest(".advanced-grid")).toBeTruthy();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /sonraki|görünüm ayarları/i })).toBeNull();
  });
});
