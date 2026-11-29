import { describe, expect, it } from "vitest";
import type { MenuItem } from "./types";
import { entryCodeFor, filterItems, groupItems, isChanged, moveBefore, moveStep, renameItem, resetAll, resetItem, setHidden, toPayload } from "./menuTreeModel";

const item = (page: string, group: string, position: number, extra: Partial<MenuItem> = {}): MenuItem =>
  ({ page, defaultLabel: page.toUpperCase(), group, label: null, hidden: false, defaultPosition: position, ...extra });
const base = [item("a", "G1", 0), item("b", "G1", 1), item("c", "G1", 2), item("d", "G2", 3), item("e", "G2", 4)];
const order = (items: MenuItem[]) => items.map((x) => x.page).join("");

describe("menu tree model", () => {
  it("groups items in first-seen order", () => {
    expect(groupItems(base).map((g) => [g.group, g.items.length])).toEqual([["G1", 3], ["G2", 2]]);
  });
  it("reorders by drop target inside a group only", () => {
    expect(order(moveBefore(base, "c", "a"))).toBe("cabde");
    expect(order(moveBefore(base, "a", "c"))).toBe("bacde");
    expect(moveBefore(base, "a", "d")).toBe(base);
  });
  it("keyboard step stays inside the group", () => {
    expect(order(moveStep(base, "b", -1))).toBe("bacde");
    expect(moveStep(base, "a", -1)).toBe(base);
    expect(moveStep(base, "c", 1)).toBe(base);
  });
  it("renames, trims, and clears when equal to the default", () => {
    const renamed = renameItem(base, "a", "  Özel  ");
    expect(renamed[0].label).toBe("Özel");
    expect(isChanged(renamed[0])).toBe(true);
    expect(renameItem(renamed, "a", "A")[0].label).toBeNull();
    expect(renameItem(renamed, "a", "")[0].label).toBeNull();
    expect(isChanged(renameItem(base, "a", "A")[0])).toBe(false);
  });
  it("hides and shows, and resets one item without touching order", () => {
    const hidden = setHidden(renameItem(base, "b", "X"), "b", true);
    expect(hidden[1]).toMatchObject({ hidden: true, label: "X" });
    const reset = resetItem(moveStep(hidden, "b", 1), "b");
    expect(reset.find((x) => x.page === "b")).toMatchObject({ hidden: false, label: null });
    expect(order(reset)).toBe("acbde");
  });
  it("reset all restores names, visibility and catalog order", () => {
    const messy = setHidden(renameItem(moveStep(base, "a", 1), "d", "Z"), "e", true);
    const reset = resetAll(messy);
    expect(order(reset)).toBe("abcde");
    expect(reset.every((x) => !isChanged(x))).toBe(true);
  });
  it("filters with Turkish case folding", () => {
    const items = [item("x", "Stok", 0, { defaultLabel: "Işık Kartı" }), item("y", "Satış", 1)];
    expect(filterItems(items, "ışık").map((x) => x.page)).toEqual(["x"]);
    expect(filterItems(items, "satış").map((x) => x.page)).toEqual(["y"]);
    expect(filterItems(items, " ")).toBe(items);
  });
  it("builds the PUT payload with the hidden flag", () => {
    expect(toPayload(3, setHidden(base, "a", true)).items[0]).toEqual({ page: "a", label: null, hidden: true });
    expect(toPayload(3, base).expectedRevision).toBe(3);
  });
  it("builds a valid entry code", () => {
    expect(entryCodeFor("inventory-stock")).toBe("ozel-inventory-stock");
    expect(entryCodeFor("Aylık Stok/Özeti").startsWith("ozel-")).toBe(true);
    expect(entryCodeFor("x".repeat(80)).length).toBeLessThanOrEqual(40);
  });
});
