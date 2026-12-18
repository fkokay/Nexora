export const BULK_LOCATION_LIMIT = 200;
export type BulkLocationItem = { code: string; name: string; parentLocationId?: string; parentCode?: string };
export type BulkLocationRow = BulkLocationItem & { line: number; errors: string[] };
type RawRow = { code: string; name: string; parentCode?: string; line: number; formatError?: string };
type Source = { rows: RawRow[]; issue?: string };
export type LocationRange = { prefix: string; start: string; end: string; namePrefix: string; children: string };

// Keep Unicode characters that have no single-code-point uppercase form.
// The server has final authority for invariant casing (some JS mappings expand).
const normalize = (text: string) => Array.from(text.trim(), character => {
  const upper = character.toUpperCase();
  return Array.from(upper).length === 1 ? upper : character;
}).join("");
const lineText = (text: string) => !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text);
const numericPattern = /^[0-9]{1,6}$/;
const headerName = (cell: string) => cell.trim().toLocaleLowerCase("tr-TR");

export function parseLocationPaste(source: string): Source {
  if (source.length > 100_000) return { rows: [], issue: "Liste çok uzun. Bir seferde en fazla 200 satır yapıştırın." };
  const content = source.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/)
    .map((value, index) => ({ value, line: index + 1 })).filter(row => row.value.trim());
  const split = (line: string) => line.split(line.includes("\t") ? "\t" : ";");
  const header = content.length ? split(content[0].value).map(headerName) : [];
  if ((header.length === 2 || header.length === 3) && header[0] === "konum kodu" && header[1] === "konum adı"
    && (header.length === 2 || header[2] === "üst konum kodu")) content.shift();
  if (content.length > BULK_LOCATION_LIMIT) return { rows: [], issue: "Bir seferde en fazla 200 konum ekleyebilirsiniz." };
  return { rows: content.map(({ value, line }) => {
    const [code = "", name = "", parentCode = "", ...extra] = split(value);
    return { line, code, name, parentCode, formatError: extra.length ? "En fazla üç sütun kullanın." : undefined };
  }) };
}

export function generateLocationRange({ prefix, start, end, namePrefix, children }: LocationRange): Source {
  if (!prefix.trim() || !start.trim() || !end.trim() || !namePrefix.trim()) return { rows: [] };
  const first = start.trim(), last = end.trim();
  if (!numericPattern.test(first) || !numericPattern.test(last) || (children && !numericPattern.test(children)))
    return { rows: [], issue: "Başlangıç, bitiş ve raf başına konum sayısı tam sayı olmalıdır (en fazla altı hane)." };
  const from = Number(first), to = Number(last), childCount = Number(children || "0");
  if (from > to) return { rows: [], issue: "Bitiş, başlangıçtan küçük olamaz." };
  if ((to - from + 1) * (childCount + 1) > BULK_LOCATION_LIMIT)
    return { rows: [], issue: "Raflar ve alt konumlar birlikte en fazla 200 kayıt olabilir." };
  const width = Math.max(first.length, last.length);
  const childWidth = Math.max(2, String(childCount).length);
  const rows: RawRow[] = [];
  for (let sequence = from; sequence <= to; sequence++) {
    const number = String(sequence).padStart(width, "0");
    const code = prefix.trim() + number;
    const name = `${namePrefix.trim()} ${number}`;
    rows.push({ line: rows.length + 1, code, name });
    for (let child = 1; child <= childCount; child++) {
      const suffix = String(child).padStart(childWidth, "0");
      rows.push({ line: rows.length + 1, code: `${code}-${suffix}`, name: `${name} · Konum ${suffix}`, parentCode: code });
    }
  }
  return { rows };
}

export function validateBulkLocations(source: Source, existingCodes: Iterable<string>, parentLocationId?: string): { rows: BulkLocationRow[]; issue?: string; items: BulkLocationItem[] } {
  const existing = new Set(Array.from(existingCodes, normalize));
  const rows: BulkLocationRow[] = source.rows.map(row => {
    const code = normalize(row.code), name = row.name.trim(), parentCode = normalize(row.parentCode ?? "");
    const errors = [];
    if (row.formatError) errors.push(row.formatError);
    if (!code || code.length > 40 || !lineText(code)) errors.push("Konum kodu zorunludur; en fazla 40 karakter.");
    if (!name || name.length > 120 || !lineText(name)) errors.push("Konum adı zorunludur; en fazla 120 karakter.");
    if (existing.has(code)) errors.push("Bu kod seçili depoda zaten kayıtlı.");
    return { line: row.line, code, name, ...(parentCode ? { parentCode } : parentLocationId ? { parentLocationId } : {}), errors };
  });
  const groups = new Map<string, BulkLocationRow[]>();
  for (const row of rows) if (row.code) groups.set(row.code, [...(groups.get(row.code) ?? []), row]);
  for (const group of groups.values()) if (group.length > 1) for (const row of group) row.errors.push("Kod listede birden fazla kullanılmış.");

  const validReference = (row: BulkLocationRow) => !row.parentCode || (groups.get(row.parentCode)?.length === 1 && !existing.has(row.parentCode));
  for (const row of rows) if (!validReference(row)) row.errors.push("Üst konum kodu bu listede tek bir yeni kayda karşılık gelmelidir.");
  const checked = new Set<BulkLocationRow>();
  for (const row of rows) {
    const path = new Set<BulkLocationRow>();
    let cursor: BulkLocationRow | undefined = row;
    while (cursor && !checked.has(cursor) && !path.has(cursor) && validReference(cursor)) {
      path.add(cursor);
      cursor = cursor.parentCode ? groups.get(cursor.parentCode)?.[0] : undefined;
    }
    if (cursor && path.has(cursor)) {
      let inCycle = false;
      for (const member of path) {
        if (member === cursor) inCycle = true;
        if (inCycle) member.errors.push("Üst konumlar döngü oluşturuyor.");
      }
    }
    for (const member of path) checked.add(member);
  }
  return { rows, issue: source.issue, items: source.issue || rows.some(row => row.errors.length) ? [] : rows.map(({ code, name, parentLocationId: parent, parentCode }) =>
    ({ code, name, ...(parentCode ? { parentCode } : parent ? { parentLocationId: parent } : {}) })) };
}
