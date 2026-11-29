import { describe, expect, it } from "vitest";
import { buildLayerTree, isRequiredTemplateSlot, layerTreeCount, removeAtIndex, restoreAtIndex } from "./leftPanelModel";

describe("left panel tree and deletion helpers", () => {
  it("counts exactly the nodes rendered by the flattened layer tree", () => {
    const components = [{ id: "bar" }, { id: "dialog" }, { id: "field" }, { id: "list" }];
    const nodes = buildLayerTree(components, (component) => component.id === "dialog" ? [{ label: "Pencere", ids: ["field"] }] : []);
    expect(nodes.map((node) => node.id)).toEqual(["bar", "dialog", "field", "list"]);
    expect(layerTreeCount(nodes)).toBe(nodes.length);
  });

  it("restores a deleted component to its original position for undo", () => {
    const before = ["başlık", "liste", "pencere"];
    const deletion = removeAtIndex(before, 1)!;
    expect(deletion.items).toEqual(["başlık", "pencere"]);
    expect(restoreAtIndex(deletion.items, deletion.removed, deletion.index)).toEqual(before);
  });

  it("blocks deletion only for the required list slot", () => {
    expect(isRequiredTemplateSlot("dataTable", "list")).toBe(true);
    expect(isRequiredTemplateSlot("dataTable", "optional-list")).toBe(false);
    expect(isRequiredTemplateSlot("metric", "list")).toBe(false);
  });
});
