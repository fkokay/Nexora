// Only fixed subreport sources backed by the open Sales Order's authorized data.
export const orderDatasetCatalog = [
  { id: "vat", label: "Sipariş KDV dağılımı", fields: ["KDV oranı", "KDV matrahı", "KDV tutarı"], aliases: "vergi tax vat" },
  { id: "fulfillment", label: "Sipariş sevk durumu", fields: ["Satır", "Stok / Hizmet", "Birim", "Sipariş miktarı", "Sevk edilen", "Kalan"], aliases: "teslimat irsaliye" },
  { id: "reservation", label: "Stok Rezervasyonları", fields: ["Satır", "Stok", "Birim", "Depo", "Sipariş miktarı", "Rezerve"], aliases: "stok ayırma rezerv tahsis" },
] as const;

export type PrintOrderDataset = (typeof orderDatasetCatalog)[number]["id"];
