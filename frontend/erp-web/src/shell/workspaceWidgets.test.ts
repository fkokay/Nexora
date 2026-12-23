import { PRINT_DESIGN_PAGE } from "../commerce-print/printDesignRoute";
import { describe, expect, it } from "vitest";
import { commerceDocumentDialogOpen, workspacePageUsesWidgets } from "./workspaceWidgets";

const id = "22222222-0000-0000-0000-000000000001";

describe("workspace widgets", () => {
  it("reserves the print designer for editing without hiding widgets on the sales order list", () => {
    expect(workspacePageUsesWidgets(PRINT_DESIGN_PAGE, {})).toBe(false);
    expect(workspacePageUsesWidgets(PRINT_DESIGN_PAGE, {}, { kind: "published-page" })).toBe(false);
    expect(workspacePageUsesWidgets("sales-orders", {})).toBe(true);
  });
  it("hides the shell rail only on the general ledger overview", () => {
    expect(workspacePageUsesWidgets("finance-ledger", {})).toBe(false);
    expect(workspacePageUsesWidgets("finance-ledger-chart", {})).toBe(true);
    expect(workspacePageUsesWidgets("finance-ledger-mappings", {})).toBe(true);
  });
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
    "customers", "customer-card", "customer-balance-report", "hr-employee-view", "inventory-stock", "inventory-stock-movements",
    "fixed-asset-card", "sales-orders", "sales-purchase-invoice-entry", "finance-journal-ledger", "projects",
  ])("keeps widgets in the %s workspace", (route) => {
    expect(workspacePageUsesWidgets(route, {})).toBe(true);
  });

  it("gives the approved cash flow report the full workspace without changing other finance reports", () => {
    expect(workspacePageUsesWidgets("finance-cash-flow", {})).toBe(false);
    expect(workspacePageUsesWidgets("finance-exposure", {})).toBe(true);
    expect(workspacePageUsesWidgets("finance-maturities", {})).toBe(true);
  });

  it("hides widgets only in the report builder, not in adjacent reporting routes or the list builder", () => {
    expect(workspacePageUsesWidgets("reports", {})).toBe(false);
    for (const route of ["custom-lists", "ready-reports", "customer-balance-report", "foreign-trade-reports"])
      expect(workspacePageUsesWidgets(route, {})).toBe(true);
  });

  it("keeps the foreign trade cases full width without changing the reports rail", () => {
    expect(workspacePageUsesWidgets("foreign-trade", {})).toBe(false);
    expect(workspacePageUsesWidgets("foreign-trade-reports", {})).toBe(true);
  });

  it("gives the depreciation report the full workspace without changing the fixed-asset list", () => {
    expect(workspacePageUsesWidgets("fixed-asset-depreciation-report", {})).toBe(false);
    expect(workspacePageUsesWidgets("fixed-asset-depreciation-report", { id }, { kind: "published-page" })).toBe(false);
    expect(workspacePageUsesWidgets("fixed-assets", {})).toBe(true);
  });

  it("does not mount widgets on the stock detail without removing them from stock lists", () => {
    expect(workspacePageUsesWidgets("inventory-stock-card", {})).toBe(false);
    expect(workspacePageUsesWidgets("inventory-stock-card", { id }, { kind: "published-page" })).toBe(false);
    expect(workspacePageUsesWidgets("inventory-stock", {}, { kind: "published-page" })).toBe(true);
    expect(workspacePageUsesWidgets("inventory-stock-movements", { id })).toBe(true);
  });

  it.each(["settings", "settings-series", "settings-members", "settings-e-transactions", "settings-notifications",
    "settings-storage", "settings-system", "ai-settings"])("does not mount widgets on Settings route %s", page => {
    expect(workspacePageUsesWidgets(page, {})).toBe(false);
    expect(workspacePageUsesWidgets(page, { id, mode: "view" }, { kind: "published-page" })).toBe(false);
    expect(workspacePageUsesWidgets("customers", {})).toBe(true);
  });

  it("keeps period depreciation full width without stripping widgets from the custody list", () => {
    expect(workspacePageUsesWidgets("fixed-asset-depreciation-run", {}, { kind: "published-page" })).toBe(false);
    expect(workspacePageUsesWidgets("fixed-asset-assignments", {}, { kind: "published-page" })).toBe(true);
  });

  it("hides widgets only for the matching standard customer overview in read-only mode", () => {
    const overview = { kind: "customer-overview", id } as const;
    expect(workspacePageUsesWidgets("customer-create", { customerId: id, mode: "view" }, overview)).toBe(false);
    expect(workspacePageUsesWidgets("customer-create", { customerId: id, mode: "view" })).toBe(true);
    expect(workspacePageUsesWidgets("customer-create", { customerId: "other", mode: "view" }, overview)).toBe(true);
    expect(workspacePageUsesWidgets("customer-create", { customerId: id }, overview)).toBe(false);
    expect(workspacePageUsesWidgets("customers", {}, overview)).toBe(true);
    expect(workspacePageUsesWidgets("customer-card", { customerId: id, mode: "view" }, overview)).toBe(true);
  });

  it("gives the approved quality register the full workspace without changing other manufacturing lists", () => {
    expect(workspacePageUsesWidgets("manufacturing-quality", {})).toBe(false);
    expect(workspacePageUsesWidgets("manufacturing-operations", {})).toBe(true);
  });

  it("does not mount widgets on the redesigned work center list", () => {
    expect(workspacePageUsesWidgets("manufacturing-work-centers", {})).toBe(false);
    expect(workspacePageUsesWidgets("manufacturing-oee", {})).toBe(false);
    expect(workspacePageUsesWidgets("address-definitions", {})).toBe(false);
    expect(workspacePageUsesWidgets("customers", {})).toBe(true);
    expect(workspacePageUsesWidgets("manufacturing-orders", {})).toBe(true);
    expect(workspacePageUsesWidgets("manufacturing-recipes", {})).toBe(true);
  });

  it("hides the widget rail on standalone receipt and payment forms, not the customer list", () => {
    expect(workspacePageUsesWidgets("customer-free-receipt", { customerId: id })).toBe(false);
    expect(workspacePageUsesWidgets("supplier-free-payment", { supplierId: id })).toBe(false);
    expect(workspacePageUsesWidgets("customers", {})).toBe(true);
  });

  it("removes widgets from the read-only supplier payment document only", () => {
    expect(workspacePageUsesWidgets("supplier-payment-view", {})).toBe(false);
    expect(workspacePageUsesWidgets("supplier-payment-view", { id }, { kind: "published-page" })).toBe(false);
    expect(workspacePageUsesWidgets("customer-ledger", {})).toBe(true);
  });

  it("hides widgets in a native purchase invoice detail, but not in its list", () => {
    const detail = { kind: "purchase-invoice-detail", id } as const;
    expect(workspacePageUsesWidgets("sales-purchase-invoices", {})).toBe(true);
    expect(workspacePageUsesWidgets("sales-purchase-invoices", {}, detail)).toBe(false);
    expect(workspacePageUsesWidgets("sales-orders", {}, detail)).toBe(true);
  });

  it("waits for widget eligibility on a tenant-published page", () => {
    expect(workspacePageUsesWidgets("custom-page:custom-editor", {})).toBe(false);
    expect(workspacePageUsesWidgets("custom-page:custom-list", {}, { kind: "published-page" })).toBe(true);
  });

  it.each(["inventory-transfer-document", "finance-journal-voucher-document"])(
    "waits for the active document's read-only state on %s", (route) => {
      expect(workspacePageUsesWidgets(route, {}, { kind: "read-only-document", id })).toBe(false);
      expect(workspacePageUsesWidgets(route, { id })).toBe(false);
      expect(workspacePageUsesWidgets(route, { id }, { kind: "read-only-document", id: "different-record" })).toBe(false);
      expect(workspacePageUsesWidgets(route, { id }, { kind: "read-only-document", id })).toBe(true);
    },
  );
});

describe("commerce document widgets", () => {
  it.each([
    "sales-order-document", "sales-quote-document", "sales-delivery-document", "sales-invoice-document",
    "purchase-order-document", "purchase-invoice-document", "purchase-invoice-view", "sales-invoice-view",
  ])("never mounts the widget rail on %s, in edit or view mode", (route) => {
    expect(workspacePageUsesWidgets(route, {})).toBe(false);
    expect(workspacePageUsesWidgets(route, { id })).toBe(false);
    expect(workspacePageUsesWidgets(route, { id, mode: "view" }, { kind: "read-only-document", id })).toBe(false);
  });

  it.each([
    ["sales-customer-requests", "detayPenceresi"],
    ["sales-customer-requests", "duzenlePenceresi"],
    ["sales-requests", "talepDetayPenceresi"],
    ["sales-requests", "teklifPenceresi"],
    ["sales-purchase-quotes", "teklifPenceresi"],
    ["sales-orders", "siparisPenceresi"],
    ["sales-purchasing", "siparisDetayPenceresi"],
    ["sales-deliveries", "irsaliyePenceresi"],
    ["sales-purchase-delivery-notes", "irsaliyeDetayPenceresi"],
    ["sales-invoices", "faturaPenceresi"],
    ["sales-purchase-invoices", "belgePenceresi"],
    ["sales-returns", "belgePenceresi"],
    ["sales-purchase-returns", "belgePenceresi"],
  ])("restores the %s list widgets after %s closes", (route, dialog) => {
    expect(workspacePageUsesWidgets(route, { id })).toBe(true);
    expect(commerceDocumentDialogOpen(route, { [dialog]: true })).toBe(true);
    expect(workspacePageUsesWidgets(route, { id }, { kind: "commerce-document" })).toBe(false);
    expect(commerceDocumentDialogOpen(route, { [dialog]: false })).toBe(false);
    expect(workspacePageUsesWidgets(route, { id })).toBe(true);
  });

  it("does not treat a row preview or an unrelated dialog as a document screen", () => {
    expect(commerceDocumentDialogOpen("sales-purchase-invoices", { odemePenceresi: true })).toBe(false);
    expect(commerceDocumentDialogOpen("sales-purchase-delivery-notes", { baglaPenceresi: true })).toBe(false);
    expect(commerceDocumentDialogOpen("customers", { detayPenceresi: true })).toBe(false);
    expect(commerceDocumentDialogOpen("toString", { detayPenceresi: true })).toBe(false);
    expect(workspacePageUsesWidgets("sales-returns", { id })).toBe(true);
  });
});
