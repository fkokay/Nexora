import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { auditActionLabel, hasAuditActionTranslation, auditResourceLabel } from "./auditLabels";

describe("audit labels", () => {
  it("translates known actions and preserves unknown action codes", () => {
    expect(auditActionLabel("system-page.standard-updated")).toBe("Standart güncellendi");
    expect(auditActionLabel("system-page.reset")).toBe("Standarda sıfırlandı");
    expect(auditActionLabel("custom-field.created")).toBe("Özel alan: oluşturuldu");
    expect(auditActionLabel("custom.action-from-future")).toBe("Custom: Action from future");
    expect(auditActionLabel("future_action")).toBe("İşlem: Future action");
    expect(auditActionLabel("location-definition.created")).toBe("Adres tanımı: oluşturuldu");
  });

  it("has Turkish family and verb names for literal and conditional backend audit actions", () => {
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? (/^(bin|obj|Migrations)$/.test(entry.name) ? [] : walk(join(dir, entry.name))) : entry.name.endsWith(".cs") ? [join(dir, entry.name)] : []);
    const actions = walk(resolve(process.cwd(), "../../src")).flatMap((file) =>
      readFileSync(file, "utf8").split("\n").filter((line) => /\bAction = |Audit\w*\(|[aA]uditAction/.test(line)).flatMap((line) =>
        [...line.matchAll(/"([a-z][a-z0-9_-]*(?:\.[a-z0-9_-]+)*\.[a-z0-9_-]*[a-z0-9])"/g)].map((match) => match[1])));
    expect(actions.length).toBeGreaterThan(100);
    expect([...new Set(actions.filter((action) => !hasAuditActionTranslation(action)))]).toEqual([]);
  });

  it("translates backend module and entity names for representative audit actions", () => {
    expect(auditActionLabel("service-unit-tariff.updated")).toBe("Hizmet tarifesi: güncellendi");
    expect(auditActionLabel("retail-quick-sale.register-updated")).toBe("Hızlı satış: kasa ataması güncellendi");
    expect(auditActionLabel("hr.payroll-workplace-calendar.list-viewed")).toBe("İşyeri çalışma takvimi: listesi görüntülendi");
    expect(auditActionLabel("finance.exchange-rate.imported")).toBe("Döviz kuru: içe aktarıldı");
    expect(auditActionLabel("finance.financing-institution.created")).toBe("Finansman kurumu: oluşturuldu");
    expect(auditActionLabel("finance.financing-institution.updated")).toBe("Finansman kurumu: güncellendi");
    expect(auditActionLabel("manufacturing.quality-inspection.quarantined")).toBe("Kalite kontrol: karantinaya alındı");
    expect(auditActionLabel("manufacturing.quality-inspection.quarantine-reinspection-approved")).toBe("Kalite kontrol: karantina yeniden kontrolü onaylandı");
    expect(auditActionLabel("manufacturing.quality-inspection.quarantine-released")).toBe("Kalite kontrol: karantinadan serbest bırakıldı");
  });

  it("translates system and company page resources", () => {
    expect(auditResourceLabel("custom-page:@inventory-stock")).toBe("Sayfa: Stok Kartları");
    expect(auditResourceLabel("custom-page:testv1")).toBe("Sayfa: testv1");
    expect(auditResourceLabel("system-page:inventory-stock")).toBe("Sayfa: Stok Kartları");
    expect(auditResourceLabel("custom-page:@unknown")).toBe("custom-page:@unknown");
  });
});
