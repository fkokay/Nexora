import { describe, expect, it } from "vitest";
import { auditActionLabel, auditResourceLabel } from "./auditLabels";

describe("audit labels", () => {
  it("translates known actions and preserves unknown action codes", () => {
    expect(auditActionLabel("system-page.standard-updated")).toBe("Standart güncellendi");
    expect(auditActionLabel("system-page.reset")).toBe("Standarda sıfırlandı");
    expect(auditActionLabel("custom-field.created")).toBe("Özel alan: oluşturuldu");
    expect(auditActionLabel("custom.action-from-future")).toBe("Custom: Action from future");
    expect(auditActionLabel("future_action")).toBe("İşlem: Future action");
    expect(auditActionLabel("location-definition.created")).toBe("Adres tanımı: oluşturuldu");
  });

  it("translates system and company page resources", () => {
    expect(auditResourceLabel("custom-page:@inventory-stock")).toBe("Sayfa: Stok Kartları");
    expect(auditResourceLabel("custom-page:testv1")).toBe("Sayfa: testv1");
    expect(auditResourceLabel("system-page:inventory-stock")).toBe("Sayfa: Stok Kartları");
    expect(auditResourceLabel("custom-page:@unknown")).toBe("custom-page:@unknown");
  });
});
