import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { layoutFreeTemplate } from "./freeTemplateModel";
import { inlineReportOf } from "./inlineReportModel";

const standard = (key: string) => JSON.parse(readFileSync(resolve(process.cwd(), "../../src/Hosts/AIERP.Api/SystemPages/Standards", `${key}.json`), "utf8")).definition;
const pick = (definition = standard("fixed-asset-depreciation-report")) => inlineReportOf(
  layoutFreeTemplate(definition.components), definition.components, definition.queries,
  definition.components.find((item: { type: string }) => item.type === "actionBar") ?? { id: "none", type: "actionBar" },
);

describe("standard Free inline report", () => {
  it("takes the existing result table, filters, query, export and note from the definition", () => {
    const report = pick();
    expect(report?.fields.map((field) => field.id)).toEqual(["donem", "bitis", "defter", "kategori"]);
    expect(report?.toggle?.id).toBe("eldenCikarilan");
    expect(report?.run.id).toBe("raporYenile");
    expect(report?.table.id).toBe("sonuc");
    expect(report?.notes.map((note) => note.id)).toEqual(["bekleyenNotu"]);
  });

  it("is shape-based, not a depreciation page or operation-name special case", () => {
    const definition = standard("fixed-asset-depreciation-report");
    definition.queries[0].operation = "other.report.rows";
    definition.queries[0].id = definition.queries[0].name = "results";
    definition.components.find((item: { id: string }) => item.id === "raporYenile").props.queryId = "results";
    definition.components.find((item: { id: string }) => item.id === "sonuc").props.query = "results";
    expect(pick(definition)?.query.name).toBe("results");
  });

  it("keeps write, tabbed, conditional, and more complex pages on their declared layout", () => {
    expect(pick(standard("fixed-asset-depreciation-run"))).toBeNull();
    expect(pick(standard("hr-workplace-calendar"))).toBeNull();
    const definition = standard("fixed-asset-depreciation-report");
    definition.components.find((item: { type: string }) => item.type === "dialog").props.saveQuery = "save";
    expect(pick(definition)).toBeNull();
    delete definition.components.find((item: { type: string }) => item.type === "dialog").props.saveQuery;
    definition.components.find((item: { id: string }) => item.id === "donem").props.visibleWhen = "someCondition";
    expect(pick(definition)).toBeNull();
  });
});
