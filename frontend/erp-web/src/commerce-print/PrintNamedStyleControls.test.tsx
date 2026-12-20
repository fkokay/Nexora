import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { PrintNamedStyleControls } from "./PrintNamedStyleControls";
import { newSalesOrderDesign } from "./salesOrderDesign";

it("creates and links a shared style directly from the collapsed dropdown without losing the field's appearance", () => {
  function Example() {
    const [design, setDesign] = useState({ ...newSalesOrderDesign(), fieldStyles: { taxTotal: { fontPt: 14 } } });
    return <>
      <PrintNamedStyleControls groupName="test-style" design={design} id="taxTotal" disabled={false}
        onChange={next => setDesign(next as typeof design)} />
      <output>{JSON.stringify(design)}</output>
    </>;
  }
  render(<Example />);
  const combo = screen.getByRole("combobox", { name: "Bağlı stil" });
  expect(combo.closest(".nx-print-named-styles")?.querySelector("details")?.open).toBe(false);
  fireEvent.change(combo, { target: { value: "create" } });
  expect(combo).toHaveProperty("value", "style-1");
  expect(screen.getByLabelText("Stil adı")).toHaveProperty("value", "Stil 1");
  const output = JSON.parse(screen.getByRole("status").textContent ?? "{}");
  expect(output.namedStyles).toEqual([{ id: "style-1", name: "Stil 1", style: { fontPt: 14 } }]);
  expect(output.styleLinks).toEqual({ taxTotal: "style-1" });
  expect(output.fieldStyles).toBeUndefined();
});
