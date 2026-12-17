export const STOCK_CARD_ORIGIN_PARAM = "stockList";
export const SERVICE_CATALOG_REFRESH = "inventory-services-refresh";
export type StockCardKind = "Goods" | "Service";
export type StockCardList = "inventory-stock" | "inventory-services";

export const stockCardOrigin = (value: unknown): StockCardList | undefined =>
  value === "inventory-stock" || value === "inventory-services" ? value : undefined;
export const stockCardListFor = (kind: unknown): StockCardList => kind === "Service" ? "inventory-services" : "inventory-stock";
export const stockCardKindFor = (origin: unknown): StockCardKind => stockCardOrigin(origin) === "inventory-services" ? "Service" : "Goods";
export const persistedStockCardKind = (kind: unknown): StockCardKind => kind === "Service" ? "Service" : "Goods";
