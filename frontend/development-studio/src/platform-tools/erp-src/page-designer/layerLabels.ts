// Katmanlar ağacı için saf yardımcılar: bileşenin insan adı, gizli mi, ait olduğu bölüm. İç adlar ve kimlikler gösterilmez.
import { humanText } from "./panel/GroupPanel";
import type { FieldToken } from "./panel/consultantText";

type LayerSource = { type: string; props: Record<string, unknown> };
const MAX_LABEL = 40;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/**
 * Bileşenin katman adı: başlık, metin ya da etiket (bağlamalar insan diline çevrilir); uzun açıklama metni, çözülemeyen bağlama
 * ve boş değer yerine tür adı kullanılır. `{{…}}` ve iç ad (ör. detayKarti) hiçbir zaman ad olmaz.
 */
export function layerLabelOf(component: LayerSource, typeName: string, tokens: FieldToken[] = []): string {
  for (const value of [component.props.title, component.props.text, component.props.label]) {
    const human = humanText(text(value), tokens).replace(/^Seçili satırdan: /, "");
    if (human && !human.includes("{") && human.length <= MAX_LABEL) return human;
  }
  // Uzun açıklama metni (ör. "Bir stok kartı seçin; ayrıntıları burada"): ilk sözcüklerden kısa ad türet; bağlama ya da boş değer tür adında kalır.
  if (typeName === "Metin" || typeName === "Gösterge") {
    const long = humanText(text(component.props.text), tokens);
    if (long && !long.includes("{") && long.length > MAX_LABEL) return `${long.split(/\s+/).slice(0, 3).join(" ").replace(/[;,.:]+$/, "")}…`;
  }
  return typeName;
}

/** Gizli: `visible: false` ya da koşulu sabit "false" olan bileşen (eski, hiç görünmeyen kural kutuları). */
export const isHiddenComponent = (component: LayerSource) =>
  component.props.visible === false || text(component.props.visibleWhen).toLowerCase() === "false" || /^false && \(.*\)$/.test(text(component.props.visibleWhen));

/** Katman bölümü: göstergeler, başlık rozetleri (üst alan) ve pencereler kendi başlıkları altında toplanır. */
export function layerSectionOf(type: string, slot?: unknown): string | undefined {
  if (type === "badge" && slot === "above") return "Başlık rozetleri";
  return type === "metric" || type === "progress" || type === "badge" ? "Göstergeler" : type === "dialog" ? "Pencereler" : undefined;
}
