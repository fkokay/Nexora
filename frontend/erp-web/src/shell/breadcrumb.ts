import { moduleForPage, SUBROUTE_PARENTS } from "./moduleMenus";

export type Crumb = { label: string; page?: string };

/** "Sipariş Belgesi" -> "Yeni sipariş"; "Yeni Teklif" ve "Personel kartı" gibi adlar olduğu gibi (ilk harf küçük) kalır. */
export function newRecordLabel(label: string, locale: "tr" | "en"): string {
  const stem = label.replace(locale === "en" ? /\s+document$/i : /\s+belgesi$/i, "").trim();
  if (/^(yeni|new)\b/i.test(stem)) return stem.charAt(0).toLocaleUpperCase(locale === "en" ? "en" : "tr") + stem.slice(1);
  const lowered = stem.charAt(0).toLocaleLowerCase(locale === "en" ? "en" : "tr") + stem.slice(1);
  return locale === "en" ? `New ${lowered}` : `Yeni ${lowered}`;
}

/**
 * Kayıt kartı / belge sayfalarının yolu: "Modül › Liste sayfası › Yeni kayıt" (düzenlemede kaydın adı).
 * Liste sayfası SUBROUTE_PARENTS'tan, modül modül menüsünden gelir. Alt sayfa değilse null döner.
 */
export function subrouteCrumbs(input: {
  page: string;
  locale: "tr" | "en";
  labelOf: (page: string) => string;
  recordTitle?: string | null;
}): Crumb[] | null {
  const parent = SUBROUTE_PARENTS[input.page];
  if (!parent) return null;
  const menu = moduleForPage(input.page);
  const crumbs: Crumb[] = [];
  if (menu) crumbs.push({ label: input.locale === "en" ? menu.title[1] : menu.title[0] });
  crumbs.push({ label: input.labelOf(parent), page: parent });
  crumbs.push({ label: input.recordTitle?.trim() || newRecordLabel(input.labelOf(input.page), input.locale) });
  return crumbs;
}
