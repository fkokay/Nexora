/** `now + days` in the viewer's local calendar as YYYY-MM-DD. `toISOString()` is UTC and shows yesterday between 00:00 and 03:00 in Türkiye. */
export function localToday(now = new Date(), days = 0): string {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
