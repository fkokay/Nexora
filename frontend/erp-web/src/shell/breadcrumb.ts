import { projectIdFromPage } from "../operational-projects/projectWorkspace";
import { SUBROUTE_PARENTS } from "./moduleMenus";

export type Crumb = { label: string; page?: string };

/** Kayıt açmayan alt sayfalar: kırıntıda "Yeni ..." yerine sayfanın kendi adı yazılır. */
const VIEW_SUBROUTES = new Set(["sales-campaign-performance"]);

/** "Sipariş Belgesi" -> "Yeni sipariş"; "Yeni Teklif" ve "Personel kartı" gibi adlar olduğu gibi (ilk harf küçük) kalır. */
export function newRecordLabel(label: string, locale: "tr" | "en"): string {
  const stem = label.replace(locale === "en" ? /\s+document$/i : /\s+belgesi$/i, "").trim();
  if (/^(yeni|new)\b/i.test(stem)) return stem.charAt(0).toLocaleUpperCase(locale === "en" ? "en" : "tr") + stem.slice(1);
  const lowered = stem.charAt(0).toLocaleLowerCase(locale === "en" ? "en" : "tr") + stem.slice(1);
  return locale === "en" ? `New ${lowered}` : `Yeni ${lowered}`;
}

/**
 * Kayıt kartı / belge sayfalarının yolu: "Liste sayfası › Yeni kayıt" (düzenlemede kaydın adı); önüne
 * çalışma alanı "Ana Sayfa"yı koyar. Liste sayfası SUBROUTE_PARENTS'tan gelir ve tıklanınca listeye döner. Alt sayfa değilse null döner.
 */
export function subrouteCrumbs(input: {
  page: string;
  locale: "tr" | "en";
  labelOf: (page: string) => string;
  recordTitle?: string | null;
}): Crumb[] | null {
  const project = !!projectIdFromPage(input.page);
  const parent = project ? "projects" : SUBROUTE_PARENTS[input.page];
  if (!parent) return null;
  const crumbs: Crumb[] = [];
  crumbs.push({ label: input.labelOf(parent), page: parent });
  const label = input.labelOf(input.page);
  crumbs.push({ label: input.recordTitle?.trim() || (project || VIEW_SUBROUTES.has(input.page) ? label : newRecordLabel(label, input.locale)) });
  return crumbs;
}
