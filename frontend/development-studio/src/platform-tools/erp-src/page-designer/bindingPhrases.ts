// Bağlama yollarının insan dili karşılıkları (Kullanılabilir veriler, Kaynak ayrıntısı). Ham ifade yalnız Gelişmiş'te gösterilir.

/** Alan kodunun (yolun son parçası) Türkçe etiketi; bilinmeyen kod camelCase'den ayrılıp baş harfi büyütülür. */
const FIELD_LABELS: Record<string, string> = {
  name: "Ad", code: "Kod", id: "Kimlik", value: "Değer", label: "Etiket", title: "Başlık", quantity: "Miktar", balance: "Bakiye",
  page: "Sayfa numarası", pageNumber: "Sayfa numarası", pageSize: "Sayfa boyutu", warehouseId: "Depo", search: "Arama metni", q: "Arama metni", status: "Durum",
  company: "Firma", currency: "Para birimi", createdAt: "Oluşturulma tarihi", updatedAt: "Güncellenme tarihi", includeInactive: "Pasifler", belowMinimumOnly: "Minimum altı",
  bugun: "Bugün", ayBasi: "Ay başı", yilBasi: "Yıl başı", ucAyOnce: "Üç ay önce", ad: "Ad", rol: "Rol", sayfa: "Sayfa", sayfaBoyutu: "Sayfa boyutu",
  rowCount: "Satır sayısı", satirSayisi: "Satır sayısı", rows: "Satırlar",
};

export function fieldLabel(path: string): string {
  const last = path.split(".").at(-1)?.replace(/\[\d+\]$/, "") ?? path;
  return FIELD_LABELS[last] ?? last.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^./, (char) => char.toLocaleUpperCase("tr-TR"));
}

const strip = (binding: string) => binding.replace(/^\s*\{\{\s*/, "").replace(/\s*\}\}\s*$/, "").trim();

/** Bağlamanın kaynak grubu: Seçili satır / Süzgeçler / Sayfa parametreleri / Firma (Oturum) / Sorgular. */
export function bindingGroupTitle(path: string, group?: string): string {
  if (/^(liste|[A-Za-z_]+)\.seciliSatir\./.test(path) || group === "Izgarada seçili satır") return "Seçili satır";
  if (path.startsWith("suzgec.")) return "Süzgeçler";
  if (group === "Sayfa" || path.startsWith("sayfa.parametre.")) return "Sayfa parametreleri";
  if (group === "Oturum" || path.startsWith("kullanici.") || path.startsWith("tarih.") || path === "bugun") return "Firma (Oturum)";
  return group ?? "Firma (Oturum)";
}

/** "Süzgeç › Depo", "Seçili satır › Stok adı", "Liste sayfalaması" gibi kısa insan ifadesi; çözülemeyen bağlama "Bağlı değer". */
export function bindingPhrase(binding: string, columnLabel?: (code: string) => string | undefined): string {
  const path = strip(binding);
  if (!path) return "";
  const parts = path.split(".");
  const last = parts.at(-1) ?? path;
  if (parts[0] === "suzgec") {
    // `suzgec.seciliSatir.warehouseId.name` → "Depo": kod/ad sonekleri alan etiketini değiştirmez.
    const field = parts.slice(1).filter((part) => part !== "seciliSatir" && part !== "name" && part !== "code" && part !== "id").at(-1) ?? last;
    return `Süzgeç › ${fieldLabel(field)}`;
  }
  const selected = parts.indexOf("seciliSatir");
  if (selected >= 0) { const code = parts.slice(selected + 1).join("."); return `Seçili satır › ${columnLabel?.(code) ?? fieldLabel(code)}`; }
  if (parts[0] === "sayfa" && parts[1] === "parametre") return `Sayfa parametresi › ${last}`;
  if ((parts[0] === "liste" || parts[0] === "tablo") && (last === "sayfa" || last === "sayfaBoyutu")) return last === "sayfa" ? "Liste sayfalaması" : "Liste sayfa boyutu";
  if (parts[0] === "kullanici" || parts[0] === "tarih" || path === "bugun") return `Firma › ${fieldLabel(path)}`;
  return "Bağlı değer";
}

/** Metindeki {{…}} bağlamalarını insan ifadesiyle değiştirir: "Stok hareketi · Seçili satır › Stok kodu · Süzgeç › Depo". */
export const humanTitle = (raw: string, columnLabel?: (code: string) => string | undefined) =>
  raw.replace(/\{\{([^{}]*)\}\}/g, (_all, binding: string) => bindingPhrase(binding, columnLabel));
