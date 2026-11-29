// Bileşenin bağlı olduğu sayfa sorgusunu insan diliyle anlatır; "Etkin katalog sürümü yok" gibi seçime uymayan uyarılar yerine kullanılır.
import type { ActiveCatalog } from "../catalogClient";
import type { ErpOperation } from "../erpOperations";
import { fieldLabel } from "../bindingPhrases";
import type { ModelDefinition } from "./listPanelModel";

export type BoundSource = { name: string; columns: { code: string; label: string; dataType?: string }[]; operation?: ErpOperation };

/** `ref` sorgunun kimliği ya da adıdır; sorgu yoksa null. İnsan adı işlem kataloğunun (ya da etkin katalogun) etiketidir. */
export function boundSourceOf(def: ModelDefinition, ref: unknown, operationOf: (name: string | null) => ErpOperation | undefined, catalog?: ActiveCatalog | null): BoundSource | null {
  if (typeof ref !== "string" || !ref) return null;
  const query = def.queries.find((item) => item.id === ref || item.name === ref);
  if (!query) return null;
  const operation = typeof query.operation === "string" && query.operation ? operationOf(query.operation) : undefined;
  const code = typeof query.dataSource === "string" ? query.dataSource : undefined;
  const item = code ? catalog?.dataSources.find((candidate) => candidate.code === code) : undefined;
  if (!operation && !item) return null;
  const columns = operation?.result.columns.map((column) => ({ code: column.code, label: column.label || fieldLabel(column.code), dataType: column.dataType }))
    ?? item?.columns.map((column) => ({ code: column.code, label: column.label || fieldLabel(column.code), dataType: column.type })) ?? [];
  return { name: operation?.label?.trim() || item?.label?.trim() || "Veri kaynağı", columns, operation };
}

const BINDING = /^\{\{\s*([^.{}\s]+)\.(.+?)\s*\}\}$/;

/**
 * Göstergenin değer bağlaması insan yolu olarak: `{{bakiye.meta.pageValuationAmountBase}}` → ["Stok bakiyeleri", "meta", "Stok değeri"];
 * `{{bakiye.rows[0].available}}` → ["Stok bakiyeleri", "Kullanılabilir"]. `fallbackLabel` özet değerin kendi adıdır (göstergenin başlığı).
 */
export function bindingTrail(def: ModelDefinition, value: unknown, operationOf: (name: string | null) => ErpOperation | undefined, catalog: ActiveCatalog | null | undefined, fallbackLabel?: string): string[] | null {
  const match = typeof value === "string" ? BINDING.exec(value.trim()) : null;
  if (!match) return null;
  const source = boundSourceOf(def, match[1], operationOf, catalog);
  if (!source) return null;
  const rest = match[2];
  const row = /^rows\[0\]\.(.+)$/.exec(rest);
  if (row) return [source.name, source.columns.find((column) => column.code === row[1])?.label ?? fieldLabel(row[1])];
  const meta = /^meta\.(.+)$/.exec(rest);
  if (meta) return [source.name, "meta", source.columns.find((column) => column.code === meta[1])?.label ?? (fallbackLabel && !fallbackLabel.includes("{{") ? fallbackLabel : "Özet değer")];
  return [source.name];
}
