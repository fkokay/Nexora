import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PermissionRulesPanel } from "./PermissionRulesPanel";

describe("PermissionRulesPanel", () => {
  it("uses company wording and keeps create and search controls together", () => {
    render(
      <PermissionRulesPanel
        rules={[]}
        visibleRules={[]}
        selectedRule={null}
        definitions={[]}
        filter=""
        setFilter={vi.fn()}
        busy={false}
        setSelectedRuleId={vi.fn()}
        remove={vi.fn()}
        onCreate={vi.fn()}
      />,
    );

    expect(screen.getByRole("heading", { name: "Firma politikaları" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Politika oluştur" })).toBeTruthy();
    expect(screen.getByPlaceholderText("İzin, rol veya koşul ara")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Politika oluştur" }).parentElement?.className).toContain("permission-rule-actions");
    expect(screen.getByPlaceholderText("İzin, rol veya koşul ara").parentElement?.parentElement?.className).toContain("permission-rule-actions");
  });
});
