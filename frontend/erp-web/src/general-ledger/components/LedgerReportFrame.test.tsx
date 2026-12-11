import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CommandProvider } from "../../commands/CommandProvider";
import { LedgerReportFrame } from "./LedgerReportFrame";

afterEach(cleanup);

it("uses the shared filter surface without changing the report result or its commands", () => {
  const run = vi.fn();
  render(<CommandProvider>
    <LedgerReportFrame title="Bilanço" description="Dönem bilançosu" count={null} countLabel=""
      params={<label>Tarih<input type="date" defaultValue="2026-12-08"/></label>}
      summary={[<span>TDHP</span>]} onRun={run}>
      <table aria-label="Bilanço sonucu"><tbody><tr><th>Toplam</th><td>120</td></tr></tbody></table>
    </LedgerReportFrame>
  </CommandProvider>);
  const filters = screen.getByRole("complementary", { name: "Parametreler" });
  expect(filters.classList.contains("nx-filter-panel")).toBe(true);
  fireEvent.click(within(filters).getByRole("button", { name: /Raporu çalıştır/ }));
  expect(run).toHaveBeenCalledTimes(1);
  fireEvent.click(within(filters).getByRole("button", { name: "Gizle" }));
  expect(screen.queryByRole("complementary", { name: "Parametreler" })).toBeNull();
  expect(within(screen.getByRole("table", { name: "Bilanço sonucu" })).getByText("120")).toBeTruthy();
});
