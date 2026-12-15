import { describe, expect, it } from "vitest";
import { workspacePageUsesWidgets } from "./workspaceWidgets";

const id = "22222222-0000-0000-0000-000000000001";

describe("workspace widgets", () => {
  it.each([
    "customer-create", "customer-edit", "inventory-stock-create", "crm-opportunity-create",
    "fixed-asset-create", "foreign-trade-case", "hr-employee-create", "finance-account-create",
    "manufacturing-order-create", "manufacturing-recipe-document", "manufacturing-work-center-create",
    "sales-quote-create", "sales-customer-request-create", "purchase-request-create", "commercial-contract-create",
    "finance-credit-security-create", `project-detail:${id}`,
  ])("does not mount widgets for %s", (route) => {
    expect(workspacePageUsesWidgets(route, { id })).toBe(false);
  });

  it.each([
    "customers", "customer-card", "customer-balance-report", "hr-employee-view", "inventory-stock-card",
    "fixed-asset-card", "sales-orders", "sales-purchase-invoice-entry", "finance-journal-ledger", "projects",
  ])("keeps widgets in the %s workspace", (route) => {
    expect(workspacePageUsesWidgets(route, {})).toBe(true);
  });

  it("does not mount reference widgets on General Settings in any mode", () => {
    expect(workspacePageUsesWidgets("settings", {})).toBe(false);
    expect(workspacePageUsesWidgets("settings", { id, mode: "view" }, { kind: "published-page" })).toBe(false);
  });

  it("preserves read-only mode without changing edit mode on the same card route", () => {
    expect(workspacePageUsesWidgets("customer-create", { customerId: id, mode: "view" })).toBe(true);
    expect(workspacePageUsesWidgets("customer-create", { customerId: id })).toBe(false);
  });

  it("waits for widget eligibility on a tenant-published page", () => {
    expect(workspacePageUsesWidgets("custom-page:custom-editor", {})).toBe(false);
    expect(workspacePageUsesWidgets("custom-page:custom-list", {}, { kind: "published-page" })).toBe(true);
  });

  it.each(["sales-invoice-document", "inventory-transfer-document", "finance-journal-voucher-document"])(
    "waits for the active document's read-only state on %s", (route) => {
      expect(workspacePageUsesWidgets(route, {}, { kind: "read-only-document", id })).toBe(false);
      expect(workspacePageUsesWidgets(route, { id })).toBe(false);
      expect(workspacePageUsesWidgets(route, { id }, { kind: "read-only-document", id: "different-record" })).toBe(false);
      expect(workspacePageUsesWidgets(route, { id }, { kind: "read-only-document", id })).toBe(true);
    },
  );
});
