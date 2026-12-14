/** Kalıplı sayfanın üst düzey bileşeni: yeri `props.slot`'ta yazar. */
export type Component = { id: string; type: string; name?: string; props?: Record<string, unknown> };

export type ListLayout<C extends Component = Component> = {
  indicators: C[]; filters: C | null; list: C; actions: C[]; rowActions: C[]; detail: C | null; above: C[]; below: C[];
  inputs: C[];
  /** Pencereler (`dialogs` yerinde `dialog`); içerikleri (`dialog` yeri) hiçbir yerleşim dizisine girmez, pencerenin içinde çizilir. */
  dialogs: C[];
};

const slotOf = (component: Component) => (typeof component.props?.slot === "string" ? component.props.slot : "");

/** Liste yerinde bir `dataTable` var mı (yoksa sayfa eski biçimde çizilir). */
export function hasListSlot(components: Component[]): boolean {
  return components.some((component) => component.type === "dataTable" && slotOf(component) === "list");
}

/**
 * Bileşenleri `slot`'a göre ayırır, kayıt sırasını korur. Yeri tanınmayan ya da türü yerine uymayan bileşen çizilmez
 * (sunucu bunları zaten reddeder). Liste yerinde `dataTable` yoksa hata atar; önce `hasListSlot` ile bakılır.
 */
export function layoutListTemplate<C extends Component>(components: C[]): ListLayout<C> {
  const of = (slot: string, type?: string) => components.filter((component) => slotOf(component) === slot && (!type || component.type === type));
  const list = of("list", "dataTable")[0];
  if (!list) throw new Error("Liste kalıbında tam bir liste (dataTable) olmalı.");
  return {
    indicators: of("indicators", "metric"),
    filters: of("filters", "filterBar")[0] ?? null,
    list,
    actions: of("actions", "button"),
    rowActions: of("rowActions", "button"),
    // Detay yerinde detay paneli ya da (seçili satırı gösteren) kart grubu.
    detail: components.find((component) => slotOf(component) === "detail" && (component.type === "contextPanel" || component.type === "card")) ?? null,
    above: of("above"),
    below: of("below"),
    inputs: components.filter((component) => component.type === "input"),
    dialogs: of("dialogs", "dialog"),
  };
}

/**
 * Co-locate just the known delivery filter layout. A firm's custom definition may use these IDs with
 * a different shape; leave that layout alone. Tenant labels may differ without changing the shape.
 */
export function deliveryFilterChips<C extends Component>(screenKey: string | undefined, layout: ListLayout<C>): C | undefined {
  if (screenKey !== "sales-deliveries" || layout.list.id !== "liste" || layout.above.length !== 4) return;
  const known = (item: C | null | undefined, id: string, type: string, keys: readonly string[]): item is C =>
    !!item && item.id === id && item.name === id && item.type === type
      && Object.keys(item.props ?? {}).every(key => keys.includes(key));
  const find = (id: string) => layout.above.find(item => item.id === id);
  const search = layout.filters, card = find("suzgecSecimleri"), chips = find("secimCipleri");
  const selects = ["durumSecimi", "faturaSecimi"];
  const hasSelects = (item: C) => {
    const inputs = item.props?.inputs;
    return Array.isArray(inputs) && inputs.length === selects.length && selects.every((id, index) => inputs[index] === id);
  };
  const searchFilters = search?.props?.filters;
  const knownDateFilter = Array.isArray(searchFilters) && searchFilters.length === 1
    && searchFilters[0] === "deliveryDate|date|row||Sevk tarihi";
  if (!known(search, "suzgec", "filterBar", ["slot", "table", "search", "searchPlaceholder", "searchParam", "filters"])
    || (searchFilters !== undefined && !knownDateFilter)
    || search.props?.table !== layout.list.id || search.props.search !== true || search.props.searchParam !== "q"
    || !known(card, "suzgecSecimleri", "formCard", ["slot", "title", "layout", "inputs"])
    || card.props?.layout !== "inline" || !hasSelects(card)
    || !known(chips, "secimCipleri", "filterChips", ["slot", "inputs"]) || !hasSelects(chips)) return;
  for (const id of selects) {
    const input = find(id);
    if (!known(input, id, "input", ["slot", "inputType", "label", "staticOptions"])
      || input.props?.inputType !== "select" || !Array.isArray(input.props.staticOptions)) return;
  }
  return chips;
}

const BUILTIN_DELIVERY_LIST_METRICS = new Map([
  ["faturalanmamisGostergesi", { title: "Faturalanmamış", format: "number", icon: "alert", variant: "warning", description: "bu sayfa · tıklayınca süzer", query: "irsaliyeler", countWhen: "irsaliyeler.satir.status == 'Posted' && irsaliyeler.satir.hasSalesInvoice == false", filterInput: "faturaSecimi", filterValue: "true" }],
  ["iptalGostergesi", { title: "İptal", format: "number", icon: "ban", description: "bu sayfa", query: "irsaliyeler", countWhen: "irsaliyeler.satir.status == 'Voided'", filterInput: undefined, filterValue: undefined }],
]);
/** Only adapt the known delivery layout; keep tenant-defined panels, counters, and filter layouts intact. */
export function compatibleDeliveryListOverride(components: Component[]): boolean {
  if (components.filter((item) => slotOf(item) === "list").length !== 1 || !hasListSlot(components)) return false;
  const layout = layoutListTemplate(components);
  if (!deliveryFilterChips("sales-deliveries", layout) || layout.list.name !== "liste" || layout.list.props?.query !== "irsaliyeler"
    || layout.list.props.paging !== "server" || layout.list.props.variant || layout.list.props.detailToggleInput
    || components.some((item) => slotOf(item) === "detail") || layout.below.length > 0 || layout.indicators.length > 2) return false;
  return layout.indicators.every((metric) => {
    const expected = BUILTIN_DELIVERY_LIST_METRICS.get(metric.id);
    const props = metric.props ?? {};
    return metric.id === metric.name && expected && Object.entries(expected).every(([key, value]) => props[key] === value)
      && Object.keys(props).every((key) => key === "slot" || Object.prototype.hasOwnProperty.call(expected, key));
  });
}

/** Keep the firm's layout when its purchase return indicators differ from the built-in single counter. */
export function hasSinglePurchaseReturnIndicator(screenKey: string | undefined, layout: ListLayout): boolean {
  if (screenKey !== "sales-purchase-returns" || layout.indicators.length !== 1) return false;
  const [metric] = layout.indicators;
  const props = metric.props;
  return metric.id === "iptalGostergesi" && metric.name === metric.id && metric.type === "metric"
    && props?.query === "iadeler" && props.countWhen === "iadeler.satir.status == 'Voided'"
    && Object.keys(props).every(key => ["slot","title","query","countWhen","icon","description"].includes(key));
}

/** Gizli giriş (`input` + `hidden: true`): hiçbir şey çizmez, yalnız değeri kapsamda tutar (ör. sales-orders `sevkSayfaBoyutu`). */
export const isHiddenInput = (component: Component) => component.type === 'input' && component.props?.hidden === true;
/** Yalnız gizli girişlerden oluşmayan, yani ekranda bir şey çizen bileşen listesi mi. */
export const drawsSomething = (components: Component[]) => components.some((component) => !isHiddenInput(component));

/** Basamak saklanmaz: `above` ya da `below` yerinde (gizli giriş dışında) bileşen varsa 2, yoksa 1. */
export function templateLevel(layout: ListLayout<Component>): 1 | 2 {
  return drawsSomething(layout.above) || drawsSomething(layout.below) ? 2 : 1;
}

/**
 * Kalıplı sayfanın komut çubuğu: `commands` yerindeki üst düzey tek `actionBar` (Liste, Kayıt kartı, Serbest). Yerleşime girmez;
 * kabuk komutları kayıt defterinden çizer. Yoksa `null`: sayfa bugünkü gibi çizilir ve komut kaydetmez.
 */
export function commandsBarOf<C extends Component>(components: C[]): C | null {
  return components.find((component) => component.type === "actionBar" && slotOf(component) === "commands") ?? null;
}
