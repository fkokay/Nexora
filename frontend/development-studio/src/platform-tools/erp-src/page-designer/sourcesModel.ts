// Veri kaynakları sekmesinin saf mantığı: insan adı, filtre çipleri, kullanım sayısı. Ham sorgu adları yalnız Gelişmiş'te görünür.
import { matchesTerm } from "./leftPanelModel";

export type SourceFilter = "all" | "read" | "write" | "unused";
export const SOURCE_FILTERS: [SourceFilter, string][] = [["all", "Tümü"], ["read", "Okuma"], ["write", "Yazma"], ["unused", "Kullanılmayan"]];

export type SourceUser = { id: string; label: string };
export type SourceEntry = {
  id: string;
  /** İnsan adı (ERP işlem kataloğunun etiketi); katalog yoksa türün adı. */
  name: string;
  write: boolean;
  /** Alt satır: "Liste · 9 sütun · sayfalı". */
  detail: string;
  usedBy: SourceUser[];
};

export const isUnused = (entry: Pick<SourceEntry, "usedBy">) => entry.usedBy.length === 0;

export function filterSources(entries: SourceEntry[], filter: SourceFilter, term: string): SourceEntry[] {
  return entries.filter((entry) =>
    (filter === "all" || (filter === "read" && !entry.write) || (filter === "write" && entry.write) || (filter === "unused" && isUnused(entry)))
    && matchesTerm(term, entry.name, entry.detail));
}

export const usageText = (entry: Pick<SourceEntry, "usedBy">) => isUnused(entry) ? "Kullanılmıyor" : `${entry.usedBy.length} bileşen`;

/** Kaynağın insan adı: işlem kataloğu etiketi, katalog öğesi etiketi; ikisi de yoksa türüne göre genel ad (ham sorgu adı gösterilmez). */
export function sourceName(options: { operationLabel?: string; catalogLabel?: string; sql?: boolean; write: boolean }): string {
  return options.operationLabel?.trim() || options.catalogLabel?.trim() || (options.sql ? "Özel sorgu" : options.write ? "Kayıt işlemi" : "Veri kaynağı");
}

/** "Liste · 9 sütun · sayfalı" / "Kayıt işlemi". */
export function sourceDetail(options: { shape?: "list" | "record" | "none"; columns?: number; paged?: boolean; write: boolean }): string {
  if (options.write) return options.shape === "record" ? "Kayıt işlemi" : "Yazma işlemi";
  const shape = options.shape === "record" ? "Kayıt" : "Liste";
  return [shape, options.columns ? `${options.columns} sütun` : "", options.paged ? "sayfalı" : ""].filter(Boolean).join(" · ");
}
