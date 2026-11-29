import { describe, expect, it } from "vitest";
import { auditActionLabel, auditResourceLabel } from "./auditLabels";

describe("audit labels", () => {
  it("translates known action suffixes while preserving unknown action codes", () => {
    expect(auditActionLabel("system-page.standard-updated")).toBe("Standart güncellendi");
    expect(auditActionLabel("custom.action-from-future")).toBe("custom.action-from-future");
  });

  it("translates known page resources while preserving unknown codes", () => {
    expect(auditResourceLabel("custom-page:@inventory-stock")).toBe("Sayfa: Stok Kartları");
    expect(auditResourceLabel("custom-page:@unknown")).toBe("custom-page:@unknown");
  });
});
