import type { MenuItem } from "./types";

export const MAX_CUSTOM_ENTRIES = 30;
export const CUSTOM_PAGE_PREFIX = "custom-page:";

export type MenuGroup = { group: string; items: MenuItem[] };

/** Gruplar ilk görüldükleri sırayla; sunucu zaten grup sırasını ve grup içi sırayı verir. */
export function groupItems(items: MenuItem[]): MenuGroup[] {
  const groups: MenuGroup[] = [];
  for (const item of items) {
    const last = groups.find((entry) => entry.group === item.group);
    if (last) last.items.push(item);
    else groups.push({ group: item.group, items: [item] });
  }
  return groups;
}

export const shownLabel = (item: MenuItem) => item.label?.trim() || item.defaultLabel;

/** "Değiştirildi": ad standart addan farklı. Varsayılanla aynı değer rozet üretmez. */
export const isRenamed = (item: MenuItem) => item.label !== null && item.label !== item.defaultLabel;
export const isChanged = (item: MenuItem) => isRenamed(item) || item.hidden;

export function renameItem(items: MenuItem[], page: string, value: string): MenuItem[] {
  const trimmed = value.trim().slice(0, 80);
  const label = trimmed === "" || trimmed === items.find((item) => item.page === page)?.defaultLabel ? null : trimmed;
  return items.map((item) => (item.page === page ? { ...item, label } : item));
}

export const setHidden = (items: MenuItem[], page: string, hidden: boolean): MenuItem[] =>
  items.map((item) => (item.page === page ? { ...item, hidden } : item));

/** Tek öğeyi standart ada ve görünür duruma döndürür; sıra korunur. */
export const resetItem = (items: MenuItem[], page: string): MenuItem[] =>
  items.map((item) => (item.page === page ? { ...item, label: null, hidden: false } : item));

/** Bütün öğeleri standart ad, görünürlük ve katalog sırasına döndürür. */
export const resetAll = (items: MenuItem[]): MenuItem[] =>
  [...items].map((item) => ({ ...item, label: null, hidden: false })).sort((a, b) => a.defaultPosition - b.defaultPosition);

/** `page` öğesini aynı gruptaki `target` öğesinin önüne taşır (sürükle-bırak). Gruplar arası taşıma yoktur. */
export function moveBefore(items: MenuItem[], page: string, target: string): MenuItem[] {
  const from = items.findIndex((item) => item.page === page);
  const to = items.findIndex((item) => item.page === target);
  if (from < 0 || to < 0 || from === to || items[from].group !== items[to].group) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(next.findIndex((item) => item.page === target), 0, moved);
  return next;
}

/** Klavye alternatifi: aynı grup içinde bir adım yukarı/aşağı. */
export function moveStep(items: MenuItem[], page: string, direction: -1 | 1): MenuItem[] {
  const index = items.findIndex((item) => item.page === page);
  const other = index + direction;
  if (index < 0 || other < 0 || other >= items.length || items[other].group !== items[index].group) return items;
  const next = [...items];
  [next[index], next[other]] = [next[other], next[index]];
  return next;
}

export const canMoveStep = (items: MenuItem[], page: string, direction: -1 | 1) => moveStep(items, page, direction) !== items;

/** Arama: ad, standart ad ya da grup adı Türkçe küçük harfle eşleşir. */
export function filterItems(items: MenuItem[], query: string): MenuItem[] {
  const q = query.trim().toLocaleLowerCase("tr");
  if (!q) return items;
  return items.filter((item) => [shownLabel(item), item.defaultLabel, item.group].some((text) => text.toLocaleLowerCase("tr").includes(q)));
}

export const toPayload = (revision: number, items: MenuItem[]) => ({
  expectedRevision: revision,
  items: items.map(({ page, label, hidden }) => ({ page, label, hidden })),
});

/** Özel sayfa hedefi için menü kodu: küçük harf/rakam/-/_ ile başlar, en çok 40 karakter. */
export function entryCodeFor(target: string): string {
  const slug = target.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return `ozel-${slug}`.slice(0, 40).replace(/-+$/, "");
}
