/** ERP tarih girişinin saf yardımcıları: görünen biçim gg.aa.yyyy, modele giden değer ISO (yyyy-MM-dd). */

function utcDate(year: number, monthIndex: number, day: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, monthIndex, day);
  return date;
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

function validParts(year: number, month: number, day: number): boolean {
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1) return false;
  return day <= utcDate(year, month, 0).getUTCDate();
}

/** ISO tarihi (yyyy-MM-dd; saat eki yok sayılır) gg.aa.yyyy olarak gösterir; geçersizse "". */
export function isoToDisplay(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  if (!match || !validParts(+match[1], +match[2], +match[3])) return "";
  return `${match[3]}.${match[2]}.${match[1]}`;
}

/** Yazılan metni ISO'ya çevirir: gg.aa.yyyy, gg/aa/yyyy, gg-aa-yyyy ya da ISO; geçersizse null. */
export function parseDisplayDate(text: string): string | null {
  const value = text.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  const tr = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(value);
  const [year, month, day] = iso ? [+iso[1], +iso[2], +iso[3]] : tr ? [+tr[3], +tr[2], +tr[1]] : [0, 0, 0];
  return validParts(year, month, day) ? `${pad(year, 4)}-${pad(month)}-${pad(day)}` : null;
}

export const MONTH_NAMES = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
export const WEEKDAY_NAMES = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

/** Ayın takvim ızgarası (pazartesi başlar): boş hücreler null. */
export function monthGrid(year: number, month: number): (number | null)[] {
  const first = (utcDate(year, month - 1, 1).getUTCDay() + 6) % 7;
  const days = utcDate(year, month, 0).getUTCDate();
  const cells: (number | null)[] = Array(first).fill(null);
  for (let d = 1; d <= days; d++) cells.push(d);
  while (cells.length % 7) cells.push(null);
  return cells;
}

export const toIso = (year: number, month: number, day: number) => `${pad(year, 4)}-${pad(month)}-${pad(day)}`;

export function todayIso(now = new Date()): string {
  return toIso(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function addDays(iso: string, days: number): string | null {
  const date = utcDate(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8) + days);
  const year = date.getUTCFullYear();
  return year >= 1 && year <= 9999 ? toIso(year, date.getUTCMonth() + 1, date.getUTCDate()) : null;
}

export function calendarCells(year: number, month: number): (string | null)[] {
  const first = (utcDate(year, month - 1, 1).getUTCDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, index) => addDays(toIso(year, month, 1), index - first));
}
