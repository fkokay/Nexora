import { expect, it } from "vitest";
import { generateLocationRange, parseLocationPaste, validateBulkLocations } from "./bulkWarehouseLocations";

it("accepts Excel TSV with a header and new parents declared after children", () => {
  const source = parseLocationPaste("\uFEFFKonum kodu\tKonum adı\tÜst konum kodu\r\nr-1-01\tGöz 1\tr-1\r\nr-1\tRaf 1\t\r\n");
  expect(validateBulkLocations(source, [], "old-parent").items).toEqual([
    { code: "R-1-01", name: "Göz 1", parentCode: "R-1" },
    { code: "R-1", name: "Raf 1", parentLocationId: "old-parent" },
  ]);
});

it("marks existing, duplicate, unresolved and cyclic rows without creating a partial list", () => {
  const source = parseLocationPaste("old;Eski\nr-1;Raf 1;r-2\nr-2;Raf 2;r-1\nr-3;Raf 3;kayıp\nr-4;Raf 4\nR-4;Tekrar");
  const result = validateBulkLocations(source, ["OLD"]);
  expect(result.items).toEqual([]);
  expect(result.rows.map(row => row.errors.join(" "))).toEqual([
    expect.stringMatching(/zaten kayıtlı/), expect.stringMatching(/döngü/), expect.stringMatching(/döngü/),
    expect.stringMatching(/yeni kayda/), expect.stringMatching(/birden fazla/), expect.stringMatching(/birden fazla/),
  ]);
});

it("bounds combined children and detects invalid lengths after code normalization", () => {
  expect(generateLocationRange({ prefix: "R-", start: "001", end: "100", namePrefix: "Raf", children: "1" }).rows).toHaveLength(200);
  expect(generateLocationRange({ prefix: "R-", start: "001", end: "101", namePrefix: "Raf", children: "1" }).issue).toMatch(/200/);
  const unicodeCode = "ß".repeat(21);
  expect(validateBulkLocations(parseLocationPaste(`${unicodeCode}\tA`), []).items[0]?.code).toBe(unicodeCode);
  expect(validateBulkLocations(parseLocationPaste(`${"a".repeat(41)}\tA`), []).rows[0].errors.join(" ")).toMatch(/40 karakter/);
});
