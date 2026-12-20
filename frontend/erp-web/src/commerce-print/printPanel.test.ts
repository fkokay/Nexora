import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { printLayerRanks, prunePrintLayers } from "./printLayerOrder";
import { changePrintPanel, prunePrintPanelMembers, type PrintPanel } from "./printPanel";
import { isSalesOrderDesign, newSalesOrderDesign, type SalesOrderDesign } from "./salesOrderDesign";

const panel: PrintPanel = { id: "tool-2", type: "panel", position: { x: 12.1, y: 10, width: 70, height: 40 },
  members: ["text-1", "tool-1"], fill: "#f2e5c2", border: true };
const design: SalesOrderDesign = { ...newSalesOrderDesign(),
  textBoxes: [{ id: "text-1", text: "Panel metni", position: { x: 18.3, y: 14, width: 32, height: 6 } }],
  toolbox: [{ id: "tool-1", type: "richText", runs: [{ text: "Paneldeki ikinci bileşen", bold: true }], position: { x: 16.2, y: 23, width: 45, height: 9 } }, panel],
  layerOrder: ["text-1", "tool-1", "tool-2"],
};

it("moves existing child objects in one update without changing widths, and rejects a resize that cuts them", () => {
  expect(isSalesOrderDesign(design)).toBe(true);
  const moved = changePrintPanel(design, { ...panel, position: { ...panel.position, x: 20.2, y: 20 } }, true)!;
  expect(moved.textBoxes?.[0]?.position).toEqual({ x: 26.4, y: 24, width: 32, height: 6 });
  expect(moved.toolbox?.[0]?.position).toEqual({ x: 24.3, y: 33, width: 45, height: 9 });
  expect(design.textBoxes?.[0]?.position.x).toBe(18.3);
  expect(isSalesOrderDesign(moved)).toBe(true);
  expect(changePrintPanel(design, { ...panel, position: { ...panel.position, width: 40 } }, false)).toBeNull();
  expect(changePrintPanel({ ...design, lockedComponents: ["tool-1"] }, { ...panel, position: { ...panel.position, y: 12 } }, true)).toBeNull();
  expect(changePrintPanel(design, { ...panel, members: [] }, false)?.textBoxes).toBe(design.textBoxes);
});

it("keeps panel paint behind both controls and prunes only references for deleted items", () => {
  const ranks = printLayerRanks(design);
  expect(ranks.get("tool-2")!).toBeLessThan(ranks.get("text-1")!);
  expect(ranks.get("tool-2")!).toBeLessThan(ranks.get("tool-1")!);
  const doc = preparePrintableDocument("sales-order", { code: "QA-PANEL", lines: [] })!;
  const html = buildCommercePrintHtml(doc, { ...standardPrintTemplate("sales-order"), salesOrderDesign: design });
  expect(html).toContain('class="nx-print-panel-art" data-print-panel-border style="background-color:#f2e5c2"');
  expect(html).toContain("Panel metni");
  expect(html).toContain("Paneldeki ikinci bileşen");
  const removed = prunePrintPanelMembers(prunePrintLayers({ ...design, textBoxes: [] }));
  expect((removed.toolbox?.[1] as PrintPanel).members).toEqual(["tool-1"]);
  expect(isSalesOrderDesign(removed)).toBe(true);
});

it("rejects unknown, nested, overlapping memberships and components outside a panel", () => {
  const child = design.toolbox![0]!;
  for (const invalid of [
    { ...design, toolbox: [child, { ...panel, members: ["tool-2"] }] },
    { ...design, toolbox: [child, { ...panel, members: ["department"] }] },
    { ...design, toolbox: [child, { ...panel, members: ["text-20"] }] },
    { ...design, toolbox: [child, panel, { ...panel, id: "tool-3", members: ["tool-1"] }] },
    { ...design, toolbox: [child, { ...panel, position: { ...panel.position, y: 15 } }] },
    { ...design, toolbox: [child, { ...panel, fill: "#fff;display:none" }] },
  ]) expect(isSalesOrderDesign(invalid)).toBe(false);
});
