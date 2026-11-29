// Bir veri kaynağını (sayfa sorgusu) hangi bileşenlerin kullandığı: bileşen özelliklerinde sorgunun adı ya da kimliği
// tam değer olarak ya da {{…}} bağlaması içinde sözcük olarak geçer.
type Node = { id: string; props: Record<string, unknown>; children?: unknown };

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function leaves(value: unknown, out: string[]): void {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((item) => leaves(item, out));
  else if (value && typeof value === "object") Object.values(value).forEach((item) => leaves(item, out));
}

/** Kaynağı kullanan bileşenlerin kimlikleri (iç içe `children` dahil, sayfa sırasıyla). */
export function sourceUserIds(components: Node[], query: { id: string; name: string }): string[] {
  const tokens = [query.id, query.name].filter(Boolean);
  const word = new RegExp(`(^|[^A-Za-z0-9_])(${tokens.map(escape).join("|")})([^A-Za-z0-9_]|$)`);
  const uses = (node: Node) => {
    const strings: string[] = [];
    leaves(node.props, strings);
    return strings.some((value) => tokens.includes(value) || (value.includes("{{") && word.test(value)));
  };
  const out: string[] = [];
  const visit = (node: Node) => {
    if (uses(node)) out.push(node.id);
    if (Array.isArray(node.children)) node.children.forEach((child) => child && typeof child === "object" && visit(child as Node));
  };
  components.forEach(visit);
  return out;
}
