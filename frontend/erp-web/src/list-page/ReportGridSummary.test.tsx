import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ReportGridSummary } from "./ReportGridSummary";

afterEach(cleanup);

describe("report grid totals", () => {
  it("uses the named report title and keeps emphasis and currency text intact", () => {
    render(<ReportGridSummary label="Bakiye toplamları" groups={[{
      key: "balance",
      entries: [["Borç", "80,00 TRY"], ["Alacak", null], ["Net (B/A)", "80,00 TRY B · 10,00 EUR A", "primary"]],
    }]} />);
    const region = screen.getByRole("region", { name: "Bakiye toplamları" });
    expect(within(region).getByRole("heading", { name: "Bakiye toplamları", level: 2 })).toBeTruthy();
    expect(within(region).queryByText("Alacak")).toBeNull();
    expect(within(region).getByText("80,00 TRY B · 10,00 EUR A").closest("[data-emphasis]")?.getAttribute("data-emphasis")).toBe("primary");
  });

  it("renders only populated currency groups, including zero totals", () => {
    const { rerender } = render(<ReportGridSummary label="Döviz bazında toplamlar" groups={[
      { key: "TRY", title: "TRY", entries: [["Toplam", "0,00 TRY", "primary"]] },
      { key: "EUR", title: "EUR", entries: [["Toplam", null]] },
    ]} />);
    expect(screen.getByRole("heading", { name: "TRY", level: 3 })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "EUR" })).toBeNull();
    expect(screen.getByText("0,00 TRY")).toBeTruthy();
    rerender(<ReportGridSummary label="Döviz bazında toplamlar" groups={[]} />);
    expect(screen.queryByRole("region")).toBeNull();
  });
});
