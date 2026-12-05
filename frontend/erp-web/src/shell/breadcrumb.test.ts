import { describe, expect, it } from "vitest";
import { newRecordLabel, subrouteCrumbs } from "./breadcrumb";

const labels: Record<string, string> = {
  "sales-orders": "Satış Siparişleri",
  "sales-order-document": "Sipariş Belgesi",
  "customers": "Cari Hesaplar",
  "customer-create": "Yeni Cari Kart",
  "hr-employee-create": "Personel kartı",
};
const labelOf = (key: string) => labels[key] ?? key;

describe("subrouteCrumbs", () => {
  it("yeni belgede Liste > Yeni kayıt (Ana Sayfa çalışma alanından) verir ve liste adımı sayfa taşır", () => {
    const crumbs = subrouteCrumbs({ page: "sales-order-document", locale: "tr", labelOf });
    expect(crumbs).toEqual([
      { label: "Satış Siparişleri", page: "sales-orders" },
      { label: "Yeni sipariş" },
    ]);
  });

  it("düzenlemede son adım kaydın adıdır", () => {
    const crumbs = subrouteCrumbs({ page: "sales-order-document", locale: "tr", labelOf, recordTitle: "SIP-0042" });
    expect(crumbs?.map((c) => c.label)).toEqual(["Satış Siparişleri", "SIP-0042"]);
  });

  it("kayıt kartında da çalışır", () => {
    expect(subrouteCrumbs({ page: "customer-create", locale: "tr", labelOf })?.map((c) => c.label))
      .toEqual(["Cari Hesaplar", "Yeni Cari Kart"]);
    expect(subrouteCrumbs({ page: "hr-employee-create", locale: "tr", labelOf, recordTitle: "Ayşe Yılmaz" })?.[1].label).toBe("Ayşe Yılmaz");
  });

  it("kayıt açmayan alt sayfada sayfanın kendi adı yazılır", () => {
    expect(subrouteCrumbs({ page: "sales-campaign-performance", locale: "tr", labelOf: (key) => key === "sales-promotions" ? "Kampanyalar" : "Kampanya Performansı" })?.map((c) => c.label))
      .toEqual(["Kampanyalar", "Kampanya Performansı"]);
  });

  it("alt sayfa olmayanlar için null döner", () => {
    expect(subrouteCrumbs({ page: "sales-orders", locale: "tr", labelOf })).toBeNull();
  });
});

describe("newRecordLabel", () => {
  it("Belgesi ekini atıp Yeni önekler", () => {
    expect(newRecordLabel("Sipariş Belgesi", "tr")).toBe("Yeni sipariş");
    expect(newRecordLabel("Yeni Teklif", "tr")).toBe("Yeni Teklif");
    expect(newRecordLabel("Sales order document", "en")).toBe("New sales order");
  });
});
