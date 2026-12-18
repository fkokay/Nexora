const SCALE = 10_000n;
const PRODUCT_SCALE = SCALE * SCALE;

function decimal(value: string | undefined) {
  const parts = /^(?:(\d{1,14})(?:\.(\d{1,4}))?|\.(\d{1,4}))$/.exec(value?.trim() ?? "");
  if (!parts) return null;
  return BigInt(parts[1] || "0") * SCALE + BigInt((parts[2] ?? parts[3] ?? "").padEnd(4, "0"));
}

export function estimatedLineAmount(line: { stockItemId: string; unitCode: string; quantity: string; estimatedUnitPrice?: string }) {
  // On the create screen the manual price is per selected unit, as is the entered quantity.
  if (!line.stockItemId || !line.unitCode) return null;
  const quantity = decimal(line.quantity);
  const price = decimal(line.estimatedUnitPrice);
  return quantity !== null && quantity > 0n && price !== null ? quantity * price : null;
}

export function formatEstimateAmount(value: bigint, locale: "tr" | "en") {
  const fraction = (value % PRODUCT_SCALE).toString().padStart(8, "0").replace(/0+$/, "").padEnd(2, "0");
  return (value / PRODUCT_SCALE).toLocaleString(locale === "tr" ? "tr-TR" : "en-US") + (locale === "tr" ? "," : ".") + fraction;
}
