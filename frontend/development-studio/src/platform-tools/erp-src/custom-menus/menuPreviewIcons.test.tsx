// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MenuPreview } from "./components/MenuPreview";
import { moduleIconOf } from "./moduleIcons";
import type { MenuItem } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; });
const read = (relative: string) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8").replace(/\s+/g, " ");
const item = (page: string, group: string): MenuItem => ({ page, defaultLabel: page, group, label: null, hidden: false, defaultPosition: 0 });

describe("Menüler önizlemesi ve kenar sayfalar (K7–K10)", () => {
  it("ray, modül adının harfi yerine ERP'nin modül simgesini çizer (K8)", () => {
    host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
    act(() => { root!.render(<MenuPreview items={[item("a", "Satış"), item("b", "Stok & Depo"), item("c", "Bilinmeyen")]} entries={[]} activeGroup="Satış" activePage="a" onPickGroup={() => {}} />); });
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('nav[aria-label="Modüller"] button')];
    expect(buttons).toHaveLength(3);
    for (const button of buttons) {
      expect(button.querySelector("svg")).not.toBeNull();
      expect(button.textContent).toBe("");
    }
    expect(moduleIconOf("Bilinmeyen")).toBe(moduleIconOf("Başka"));
    expect(moduleIconOf("Satış")).not.toBe(moduleIconOf("Finans"));
  });

  it("geçiş zinciri çipleri sarmaz (K7)", () => {
    const css = read("../../document-rules/document-rules.css");
    expect(css).toMatch(/\.dr-tr, \.dr-tr2 \{ white-space: nowrap;/);
  });

  it("Taleplerim tablo başlıkları büyük harf değil (K10)", () => {
    expect(read("../../../development-requests.css")).toMatch(/\.dr-table th \{[^}]*text-transform: none;/);
  });
});
