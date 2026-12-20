import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { PrintBorderEdges } from "./PrintBorderEdges";
import { rowEdges } from "./printRowsLayout";

it("applies all or no sides in one step and preserves other sides for mixed selections", () => {
  function Example() {
    const [selected, setSelected] = useState<(typeof rowEdges[number])[][]>([["left"], ["bottom"]]);
    return <PrintBorderEdges selections={selected} onChange={edit => setSelected(value => value.map(edit))} />;
  }
  render(<Example />);
  const left = screen.getByRole("button", { name: /^Sol$/ });
  expect(left.getAttribute("aria-pressed")).toBe("mixed");
  fireEvent.click(left);
  expect(left.getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: /^Alt$/ }).getAttribute("aria-pressed")).toBe("mixed");
  const all = screen.getByRole("button", { name: "Tüm kenarlıklar" });
  const none = screen.getByRole("button", { name: "Kenarlık yok" });
  fireEvent.click(all);
  expect(all.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(none);
  expect(none.getAttribute("aria-pressed")).toBe("true");
  expect(left.getAttribute("aria-pressed")).toBe("false");
});
