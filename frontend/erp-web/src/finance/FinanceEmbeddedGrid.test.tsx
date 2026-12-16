import { render, screen, within, fireEvent } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FinanceStudioGrid } from "../FinanceStudioGrid";
import { cleanup } from "@testing-library/react";

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("../erpApi", () => ({ api }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("uses the embedded grid and keeps Studio columns and financial line controls", async () => {
  const onChoose = vi.fn();
  const onOpen = vi.fn();
  const columns = [{ key: "code", label: "Kaynak" }, { key: "status", label: "Eşleştirme" }];
  api.mockResolvedValueOnce({ fields: [
    { ...columns[1], position: 0, visible: true }, { ...columns[0], position: 1, visible: true },
  ] });
  render(
    <FinanceStudioGrid token="synthetic" screenKey="finance-statement-lines" defaults={columns}
      embedded hideSearch hideExport externalPagination enableRowSelection={false}>
      <table aria-label="Sentetik satırlar">
        <thead><tr><th>Kaynak</th><th>Eşleştirme</th></tr></thead>
        <tbody><tr onClick={onOpen}><td>BE-26-004</td><td>
          <select aria-label="Defter hareketi" defaultValue="" onChange={(event) => onChoose(event.target.value)}>
            <option value="">Seçin</option><option value="ledger-1">Konya Merkez</option>
          </select>
        </td></tr></tbody>
      </table>
    </FinanceStudioGrid>,
  );
  const rows = await screen.findByRole("region", { name: "Sentetik satırlar" });
  expect(rows.hasAttribute("data-workspace-lines")).toBe(true);
  expect(within(rows).queryByRole("button", { name: /Excel|CSV/ })).toBeNull();
  const account = within(rows).getByRole("combobox", { name: "Defter hareketi" });
  fireEvent.change(account, { target: { value: "ledger-1" } });
  expect(onChoose).toHaveBeenCalledWith("ledger-1");
  fireEvent.click(within(rows).getByText("BE-26-004"));
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(within(rows).getAllByRole("columnheader").map((cell) => cell.textContent?.trim())).toEqual(["Eşleştirme", "Kaynak"]);
  expect(api).toHaveBeenCalledWith("/api/screen-views/finance-statement-lines/active", "synthetic");
});
