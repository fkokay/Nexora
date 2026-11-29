// Kalıplı sayfanın danışman paleti (alt proje 5a, taslak 03): 11 öğe, gruplanmadan. Hazır olmayanlar soluk görünür ve gerekçesi gösterilir.
import { AlignLeft, BadgeInfo, ClipboardList, Code2, Gauge, ImageIcon, Info, List, MousePointerClick, Rows3, Table2, type LucideIcon } from "lucide-react";
import type { ActiveCatalog, CatalogComponent } from "../catalogClient";
import type { ModelComponent } from "./listPanelModel";

type PropValue = string | number | boolean | string[];
export type ConsultantKind = "text" | "infoBox" | "indicator" | "list" | "form" | "lineTable" | "recordSummary" | "sections" | "buttons" | "image" | "developer";
export type ConsultantItem = { kind: ConsultantKind; label: string; description: string; icon: LucideIcon };

export const CONSULTANT_PALETTE: ConsultantItem[] = [
  { kind: "text", label: "Metin", description: "Başlık, açıklama, etiket", icon: AlignLeft },
  { kind: "infoBox", label: "Bilgi kutusu", description: "Bilgi, uyarı, madde listesi", icon: Info },
  { kind: "indicator", label: "Gösterge", description: "Sayı, ilerleme, durum", icon: Gauge },
  { kind: "list", label: "Liste", description: "Kayıtları listeler", icon: List },
  { kind: "form", label: "Form", description: "Kayıt alanları", icon: ClipboardList },
  { kind: "lineTable", label: "Satır tablosu", description: "Belge satırları", icon: Table2 },
  { kind: "recordSummary", label: "Kayıt özeti", description: "Kaydın kimlik bilgisi", icon: BadgeInfo },
  { kind: "sections", label: "Bölümler", description: "Sekmeler ya da adımlar", icon: Rows3 },
  { kind: "buttons", label: "Butonlar", description: "Sayfa eylemleri", icon: MousePointerClick },
  { kind: "image", label: "Görsel", description: "Resim ya da logo", icon: ImageIcon },
  { kind: "developer", label: "Yazılımcı bileşeni", description: "Özel çizim, harita, grafik…", icon: Code2 },
];

const KEY_PREFIX = "consultant:";
/** Sol paneldeki öğenin kararlı anahtarı (sürükleme ve ekleme bunu geri çözer). */
export const consultantPaletteKey = (kind: ConsultantKind) => `${KEY_PREFIX}${kind}`;
export const consultantKindFromKey = (key: string): ConsultantKind | null => {
  if (!key.startsWith(KEY_PREFIX)) return null;
  const kind = key.slice(KEY_PREFIX.length);
  return CONSULTANT_PALETTE.find((item) => item.kind === kind)?.kind ?? null;
};

const NEXT_VERSION = "Bu bileşen sonraki sürümde gelir.";
/** Karar 5: etkin katalogda yayınlanmış bileşen yoksa "Yazılımcı bileşeni" soluk kalır. */
export const DEVELOPER_NONE = "Henüz yayınlanmış bir yazılımcı bileşeni yok.";
/** Liste kalıbı (5a). Kayıt kartı da bunu kullanır; yalnız kartın kendi parçaları başka gerekçe gösterir. */
const LIST_UNAVAILABLE: Partial<Record<ConsultantKind, string>> = {
  list: "Bu kalıpta en fazla bir liste olabilir.",
  form: NEXT_VERSION, lineTable: NEXT_VERSION, recordSummary: NEXT_VERSION, sections: NEXT_VERSION,
  buttons: "Düğmeleri Liste panelindeki Eylemler bölümünden ekleyin.",
};
const RECORD_OWN_FIELDS = "Kartın kendi alanlarını sol listeden ekleyin.";
const RECORD_UNAVAILABLE: Partial<Record<ConsultantKind, string>> = { ...LIST_UNAVAILABLE, form: RECORD_OWN_FIELDS, recordSummary: RECORD_OWN_FIELDS, lineTable: RECORD_OWN_FIELDS };
/** Serbest gövde (5c Karar 10): Metin, Bilgi kutusu, Gösterge, Liste, Bölümler ve Görsel kullanılabilir. */
const RECORD_ONLY = "Bu bileşen Kayıt kartı kalıbında kullanılır.";
const FREE_UNAVAILABLE: Partial<Record<ConsultantKind, string>> = {
  form: RECORD_ONLY, recordSummary: RECORD_ONLY,
  lineTable: "Düzenlenebilir satırlar Belge kalıbıyla gelecek.",
  buttons: "Düğmeleri sayfa panelindeki Eylemler bölümünden ekleyin.",
};
/** Kullanılamayan bileşenin kullanılabildiği kalıplar (sol panelde nedenin yanında gösterilir). */
const AVAILABLE_IN: Partial<Record<ConsultantKind, string>> = { form: "Form → Kayıt kartı", recordSummary: "Kayıt kartı", lineTable: "Belge", sections: "Kayıt kartı ve Serbest" };
/** Sol paneldeki gerekçe: nedeni ve hangi kalıpta kullanılabildiğini söyler ("sonraki sürümde gelir" gibi belirsiz not yazmaz). */
export function consultantUnavailableText(kind: ConsultantKind, reason: string): string {
  const where = AVAILABLE_IN[kind];
  const generic = reason === NEXT_VERSION;
  return [generic ? "" : reason, where ? `${where} kalıbında kullanılabilir.` : generic ? "Bu kalıpta kullanılamaz." : ""].filter(Boolean).join(" ");
}
export type ConsultantTemplate = "list" | "record" | "free";
const UNAVAILABLE: Record<ConsultantTemplate, Partial<Record<ConsultantKind, string>>> = { list: LIST_UNAVAILABLE, record: RECORD_UNAVAILABLE, free: FREE_UNAVAILABLE };

/** `catalog` yalnız "Yazılımcı bileşeni" için okunur: etkin katalogda en az bir bileşen varsa kullanılabilir (üç kalıpta da). */
export function consultantAvailability(kind: ConsultantKind, template: ConsultantTemplate, catalog?: ActiveCatalog | null): { available: true } | { available: false; reason: string } {
  if (kind === "developer") return (catalog?.components?.length ?? 0) > 0 ? { available: true } : { available: false, reason: DEVELOPER_NONE };
  const reason = UNAVAILABLE[template][kind];
  return reason ? { available: false, reason } : { available: true };
}

/** Paletteki öğenin açıklaması; serbest gövdede "Bölümler" yeni bölüm ekler (taslak 09). */
export function consultantDescription(kind: ConsultantKind, template: ConsultantTemplate): string {
  if (template === "free" && kind === "sections") return "Yeni bölüm ekler";
  return CONSULTANT_PALETTE.find((item) => item.kind === kind)?.description ?? "";
}

export type CreatableKind = "text" | "infoBox" | "indicator" | "image";
export const isCreatableKind = (kind: ConsultantKind): kind is CreatableKind => kind === "text" || kind === "infoBox" || kind === "indicator" || kind === "image";

/**
 * Palet öğesinden oluşan bileşen; `slot` eklenmez (yerini `addComponent` verir). "Yazılımcı bileşeni" katalogdan seçilen bileşene
 * başvuran `code` bileşenidir (çağıran ilk bileşeni verir); kod ve ayar yazılmaz, ayarlar boş başlar (varsayılanı köprü verir).
 */
export function createConsultantComponent(kind: "developer", id: string, component: CatalogComponent): { id: string; type: string; props: Record<string, PropValue> };
export function createConsultantComponent(kind: CreatableKind, id: string): { id: string; type: string; props: Record<string, PropValue> };
export function createConsultantComponent(kind: CreatableKind | "developer", id: string, component?: CatalogComponent): { id: string; type: string; props: Record<string, PropValue> } {
  switch (kind) {
    case "developer": return { id, type: "code", props: { catalogComponent: component?.code ?? "" } };
    case "text": return { id, type: "heading", props: { text: "Başlık" } };
    case "infoBox": return { id, type: "alert", props: { variant: "info", title: "Bilgi", text: "" } };
    case "indicator": return { id, type: "metric", props: { title: "Gösterge" } };
    case "image": return { id, type: "image", props: { title: "", value: "", height: 160 } };
  }
}

const KIND_BY_TYPE: Record<string, ConsultantKind> = {
  heading: "text", text: "text", label: "text", section: "text",
  alert: "infoBox", card: "infoBox", list: "infoBox",
  metric: "indicator", progress: "indicator", badge: "indicator",
  image: "image", button: "buttons",
};

/** Bileşenin danışman türü; yeni panelde açılmayanlar (sayfa başlığı, içi dolu bileşen, detay paneli kartı, satır içi kod, öteki tipler) null. */
export function consultantKindOf(component: ModelComponent): ConsultantKind | null {
  // Katalog bileşenine başvuran `code` yazılımcı bileşenidir; satır içi kodlu `code` eski panelde kalır (Review Focus 5).
  if (component.type === "code") {
    const ref = (component.props as Record<string, unknown>).catalogComponent;
    return typeof ref === "string" && ref !== "" ? "developer" : null;
  }
  const kind = KIND_BY_TYPE[component.type];
  if (!kind) return null;
  if (component.type === "heading" && component.props.pageTitle === true) return null;
  if (Array.isArray(component.children) && component.children.length > 0) return null;
  if (component.type === "card" && component.props.variant === "panel") return null;
  // Simgeli bildirim (ERP durum şeridi) danışman bileşeni değildir; eski panelde açılır.
  if (component.type === "alert" && typeof component.props.icon === "string" && component.props.icon.trim() !== "") return null;
  return kind;
}

const PART_LABELS: Record<string, string> = {
  "section/block": "Bölüm", "formCard/section": "Bölüm", "tabs/tabs": "Sekmeler", "recordHeader/summary": "Kayıt özeti", "input/field": "Alan", "card/detail": "Detay kartı",
};
const paletteLabel = (kind: ConsultantKind) => CONSULTANT_PALETTE.find((item) => item.kind === kind)!.label;

/**
 * Kalıplı sayfanın (liste, kayıt, serbest) Katmanlar listesinde danışmanın gördüğü tür adı: kalıp parçaları (Bölüm, Sekmeler,
 * Kayıt özeti, Alan), Liste, Düğme ve bileşenlerin danışman adı (`consultantKindOf`). Karşılığı olmayan tipte null (çağıran
 * bileşenin kendi adını kullanır).
 */
export function consultantLayerLabel(component: ModelComponent): string | null {
  const slot = typeof component.props.slot === "string" ? component.props.slot : "";
  const part = PART_LABELS[`${component.type}/${slot}`];
  if (part) return part;
  if (component.type === "badge") return "Rozet";
  if (component.type === "dataTable") return paletteLabel("list");
  if (component.type === "button") return "Düğme";
  const kind = consultantKindOf(component);
  return kind ? paletteLabel(kind) : null;
}
