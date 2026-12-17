const labels = new Map<string, string>([
  ["notstarted", "Amortisman başlangıcı seçilen dönemden sonra"],
  ["fullydepreciated", "Amortisman tamamen ayrılmış"],
  ["behind", "Önceki dönemin amortismanı eksik"],
  ["closedperiod", "Bekleyen dönem mali kapanışta"],
]);

export function depreciationRunReasonLabel(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "Neden belirtilmedi";
  return labels.get(value.trim().toLowerCase()) ?? "Diğer gerekçe";
}

/** The API code remains on the original row; only the grid's displayed values are relabeled. */
export function depreciationRunReasonLabels(rows: Record<string, unknown>[]): Record<string, string> {
  return Object.fromEntries(rows.map(row => [typeof row.reason === "string" ? row.reason : "", depreciationRunReasonLabel(row.reason)]));
}
