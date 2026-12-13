// Browser shortcut namespace only; all permissions, register and prices come from the API.
export type RetailShortcut = { id: string; code: string };
export const retailShortcutLimit = 4;
type RegisterKey = { storeName: string; warehouseId: string; customerId: string; cashAccountId: string };
export function retailIdentity(token: string): string | null {
  try {
    const body = token.split(".")[1]?.replaceAll("-", "+").replaceAll("_", "/");
    if (!body) return null;
    const { tenant_id, sub } = JSON.parse(atob(body.padEnd(Math.ceil(body.length / 4) * 4, "=")));
    return typeof tenant_id === "string" && tenant_id && typeof sub === "string" && sub ? JSON.stringify([tenant_id, sub]) : null;
  } catch { return null; }
}
export function retailRegisterKey(register: RegisterKey | null | undefined): string | null {
  if (!register) return null;
  const ids = [register.storeName, register.warehouseId, register.customerId, register.cashAccountId];
  return ids.every(x => typeof x === "string" && x.trim()) ? JSON.stringify(ids) : null;
}
export function retailShortcutStorageKey(identity: string | null, register: string | null): string | null {
  return identity && register ? "nexora.retail-shortcuts.v1:" + JSON.stringify([identity, register]) : null;
}
export function readRetailShortcuts(key: string | null): RetailShortcut[] {
  if (!key) return [];
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(value)) return [];
    const items: RetailShortcut[] = [];
    for (const entry of value) {
      if (typeof entry?.id === "string" && entry.id && typeof entry.code === "string" && entry.code.trim() &&
        entry.code.length <= 100 && !items.some(x => x.id === entry.id)) items.push({ id: entry.id, code: entry.code });
      if (items.length === retailShortcutLimit) break;
    }
    return items;
  } catch { return []; }
}
export function writeRetailShortcuts(key: string, value: RetailShortcut[]): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value.map(({id,code}) => ({id,code}))));
    return true;
  } catch { return false; }
}
