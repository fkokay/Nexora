import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readPageTemplate } from "./pageTemplate";

const standards = resolve(process.cwd(), "../../src/Hosts/AIERP.Api/SystemPages/Standards");

describe("built-in ERP page standards", () => {
  it("use a supported page template rather than falling back to the legacy layout", () => {
    const files = readdirSync(standards).filter((file) => file.endsWith(".json"));
    expect(files.length).toBeGreaterThan(0);
    const withoutTemplate = files.filter((file) => {
      const { definition } = JSON.parse(readFileSync(resolve(standards, file), "utf8"));
      return readPageTemplate(definition) === null;
    });
    expect(withoutTemplate).toEqual([]);
  });
});
