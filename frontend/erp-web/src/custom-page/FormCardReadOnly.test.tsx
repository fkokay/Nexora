import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FormCard } from "./LayoutComponents";

describe("FormCard salt okunur", () => {
  it("readOnly kartı is-readonly sınıfı taşır, öteki kart taşımaz", () => {
    const { container, rerender } = render(<FormCard title="Kart bilgileri" columns={3} style={{}} readOnly><input readOnly /></FormCard>);
    expect(container.querySelector(".tenant-page-form-card")!.classList.contains("is-readonly")).toBe(true);
    rerender(<FormCard title="Kimlik" columns={3} style={{}}><input /></FormCard>);
    expect(container.querySelector(".tenant-page-form-card")!.classList.contains("is-readonly")).toBe(false);
  });

  it("görüntüleme kartında alanlar kutusuz düz değerdir (pasif alan kuralını #root ile ezer)", () => {
    const css = readFileSync(resolve(process.cwd(), "src/page-templates/page-templates.css"), "utf8");
    expect(css).toMatch(/#root \.record-template-page \.tenant-page-form-card\.is-readonly :is\(input, select, textarea\)[^{]*\{[^}]*border: 0 !important;[^}]*background: transparent !important/);
    const readonlyDate = "#root .record-template-page .tenant-page-form-card.is-readonly .erp-date-input";
    expect(css.replace(/\r\n/g, "\n")).toContain(readonlyDate + "-toggle,\n" + readonlyDate + "::after { display: none; }");
    expect(css).toContain(readonlyDate + " { border: 0; background: transparent; box-shadow: none; padding: 0; }");
  });
});
