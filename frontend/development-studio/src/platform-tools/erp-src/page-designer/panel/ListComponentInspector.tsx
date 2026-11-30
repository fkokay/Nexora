import { ComponentPanel } from "./ComponentPanel";
import { InspectorAdvanced } from "./InspectorShell";
import type { ModelComponent } from "./listPanelModel";

type Section = "what" | "behavior" | "appearance";
type Field = { key: string; label: string; section: Section };
let LABELS: Record<string, string> = {};

/** Liste kalıbında ortak panelde gösterilen alanlar. Ham bağlantı ve yer bilgileri gelişmiş bölümde kalır. */
export const LIST_INSPECTOR_FIELDS: Record<string, Field[]> = {
  actionBar: [
    ...["newInputs", "saveQuery", "deleteQuery", "focusInput", "printEnabled", "exportTable", "exportCsv", "moreButtons", "formDialog", "titleCount", "newButton", "openButton", "afterSaveButton", "newAction", "newPageCode", "newTarget", "openAction", "openPageCode", "openTarget", "openTable", "openParams", "afterSaveAction", "afterSavePageCode", "afterSaveTarget", "afterSaveRefresh", "hiddenCommands", "commandWhen", "saveAndNew", "deleteConfirmText"].map((key) => ({ key, label: key, section: "behavior" as const })),
    { key: "barLook", label: "Çubuk görünümü", section: "appearance" },
    { key: "hideOnMobile", label: "hideOnMobile", section: "appearance" },
  ],
  button: [
    { key: "text", label: "Düğme metni", section: "what" },
    ...["actionType", "workflowId", "queryId", "dialogId", "href", "pageKey", "pageCode", "target", "params", "queryText", "legacyScreen", "assignments", "confirmEnabled", "confirmText", "successMessage", "errorMessage", "refreshQueries", "saveSequence", "stopOnError", "sequenceWhen", "promptLabel", "promptRequired", "promptText", "promptMaxLength", "saveAndNew", "disabledWhen", "disabledReason", "visibleWhen"].map((key) => ({ key, label: key, section: "behavior" as const })),
    { key: "hideOnMobile", label: "Dar ekranda gizle", section: "appearance" },
  ],
  metric: [
    ...["title", "value", "description"].map((key) => ({ key, label: key, section: "what" as const })),
    ...["compareValue", "query", "trendQuery", "filterInput", "filterValue", "countWhen"].map((key) => ({ key, label: key, section: "behavior" as const })),
    ...["format", "variant", "icon", "size", "descriptionFormat", "hideOnMobile"].map((key) => ({ key, label: key, section: "appearance" as const })),
  ],
  filterBar: [
    ...["table", "searchPlaceholder", "searchColumns", "filters", "searchParam"].map((key) => ({ key, label: key, section: key === "table" ? "what" as const : "behavior" as const })),
    { key: "search", label: "Arama", section: "behavior" },
  ],
  dataTable: [
    ...["title", "columns", "columnLabels", "columnFormats", "columnUnits", "valueLabels", "toneMap", "footerMeta", "totals", "emptyText"].map((key) => ({ key, label: key, section: "what" as const })),
    ...["pageSize", "paging", "pageParam", "pageSizeParam", "showGridSearch", "searchInput", "searchParam", "showColumnFilters", "showColumnChooser", "showExport", "showPivot", "showCsv", "showSelectedExport", "exportCsv", "rowActions", "rowOpenAction", "openParam", "rowActionsEnabled", "rowActionWorkflowId", "rowActionLabel", "bulkDeleteQuery", "detailToggleInput", "cellLinks"].map((key) => ({ key, label: key, section: "behavior" as const })),
    ...["density", "striped", "hideOnMobile"].map((key) => ({ key, label: key, section: "appearance" as const })),
  ],
  contextPanel: [
    ...["title", "fields", "relatedTitle"].map((key) => ({ key, label: key, section: "what" as const })),
    { key: "facetCounts", label: "Süzgeç sayıları", section: "behavior" },
  ],
  card: [
    ...["title", "description", "text", "items"].map((key) => ({ key, label: key, section: "what" as const })),
    { key: "dismissible", label: "Kapatılabilir", section: "behavior" },
    ...["variant", "columns", "backgroundColor", "textColor", "borderRadius", "hideOnMobile"].map((key) => ({ key, label: key, section: "appearance" as const })),
  ],
  dialog: [
    ...["title", "contains"].map((key) => ({ key, label: key, section: "what" as const })),
    ...["presentation", "size", "saveQuery", "saveLabel", "closeOnSave", "resetOnOpen", "backdropClose", "refreshQueries", "assignOnSave"].map((key) => ({ key, label: key, section: "behavior" as const })),
    ...["height", "fit", "hideOnMobile"].map((key) => ({ key, label: key, section: "appearance" as const })),
  ],
  editableGrid: [
    ...["title", "description", "gridColumns"].map((key) => ({ key, label: key, section: "what" as const })),
    ...["addLabel", "fillQuery", "minRows", "maxRows"].map((key) => ({ key, label: key, section: "behavior" as const })),
    ...["width", "margin", "padding"].map((key) => ({ key, label: key, section: "appearance" as const })),
  ],
  customFieldsBlock: [
    { key: "title", label: "Başlık", section: "what" },
    { key: "columns", label: "Kolon sayısı", section: "appearance" },
  ],
  badge: [
    ...["text"].map((key) => ({ key, label: key, section: "what" as const })),
    ...["variant", "icon", "toneMap", "hideOnMobile"].map((key) => ({ key, label: key, section: "appearance" as const })),
  ],
  text: [
    ...["title", "text", "label", "value", "description"].map((key) => ({ key, label: key, section: "what" as const })),
    ...["textAlign", "hideOnMobile"].map((key) => ({ key, label: key, section: "appearance" as const })),
  ],
  alert: [
    ...["title", "text"].map((key) => ({ key, label: key, section: "what" as const })),
    ...["variant", "icon", "dismissible", "hideOnMobile"].map((key) => ({ key, label: key, section: "appearance" as const })),
  ],
};

LABELS = {
  title: "Başlık", text: "Metin", label: "Etiket", value: "Değer", description: "Açıklama", descriptionFormat: "Açıklama biçimi",
  actionType: "Eylem türü", workflowId: "İş akışı", queryId: "Sorgu", dialogId: "Pencere", href: "Bağlantı", pageKey: "Sayfa",
  pageCode: "Sayfa kodu", target: "Açılma şekli", params: "Parametreler", queryText: "Sorgu metni", legacyScreen: "ERP ekranı", assignments: "Atamalar",
  confirmEnabled: "Onay iste", confirmText: "Onay metni", successMessage: "Başarı iletisi", errorMessage: "Hata iletisi", refreshQueries: "Yenilenecek veriler",
  saveSequence: "Kaydetme sırası", stopOnError: "İlk hatada dur", sequenceWhen: "Sıra koşulu", promptLabel: "İstenen değer etiketi", promptRequired: "Değer zorunlu", promptText: "İstem metni", promptMaxLength: "En çok karakter", saveAndNew: "Kaydet ve yenisini aç",
  disabledWhen: "Ne zaman devre dışı", disabledReason: "Devre dışı açıklaması", visibleWhen: "Ne zaman görünsün", newInputs: "Yeni girişler", saveQuery: "Kaydetme sorgusu", deleteQuery: "Silme sorgusu", focusInput: "Odaklanılacak alan",
  printEnabled: "Yazdırma", exportTable: "Tabloyu dışa aktar", exportCsv: "CSV dışa aktar", moreButtons: "Diğer eylemler", formDialog: "Form penceresi", titleCount: "Başlık sayacı", newButton: "Yeni düğmesi", openButton: "Aç düğmesi", afterSaveButton: "Kaydetme sonrası düğme", newAction: "Yeni eylemi", newPageCode: "Yeni sayfa", newTarget: "Yeni sayfanın açılması", openAction: "Açma eylemi", openPageCode: "Açma sayfası", openTarget: "Açma hedefi", openTable: "Açılacak liste", openParams: "Açma parametreleri", afterSaveAction: "Kaydetme sonrası eylem", afterSavePageCode: "Kaydetme sonrası sayfa", afterSaveTarget: "Kaydetme sonrası hedef", afterSaveRefresh: "Kaydetme sonrası yenileme", hiddenCommands: "Gizli komutlar", commandWhen: "Komut koşulu", deleteConfirmText: "Silme onayı", barLook: "Çubuk görünümü",
  compareValue: "Karşılaştırma değeri", query: "Veri kaynağı", trendQuery: "Eğilim verisi", filterInput: "Süzgeç alanı", filterValue: "Süzgeç değeri", countWhen: "Sayım koşulu", format: "Sayı biçimi", variant: "Ton veya biçim", icon: "Simge", size: "Boyut",
  table: "Bağlı liste", search: "Arama alanı", searchPlaceholder: "Arama yer tutucusu", searchColumns: "Aranacak sütunlar", searchParam: "Arama parametresi", filters: "Süzgeçler", columns: "Sütunlar", columnLabels: "Sütun etiketleri", columnFormats: "Sütun biçimleri", columnUnits: "Sütun birimleri", valueLabels: "Değer etiketleri", toneMap: "Değere göre renk", footerMeta: "Alt bilgi", totals: "Toplamlar", emptyText: "Boş durum metni", pageSize: "Sayfa boyutu", pageParam: "Sayfa parametresi", pageSizeParam: "Sayfa boyutu parametresi", openParam: "Açma parametresi", paging: "Sayfalama", showGridSearch: "Tabloda ara", searchInput: "Arama alanı", showColumnFilters: "Sütun süzgeçleri", showColumnChooser: "Sütun seçici", showExport: "Dışa aktar", showPivot: "Özet görünümü", showCsv: "CSV", showSelectedExport: "Seçileni dışa aktar", rowActions: "Satır eylemleri", rowOpenAction: "Satır açma eylemi", rowActionWorkflowId: "Satır eylemi iş akışı", rowActionsEnabled: "Satır eylemleri açık", rowActionLabel: "Satır eylemi etiketi", bulkDeleteQuery: "Toplu silme", detailToggleInput: "Ayrıntı anahtarı", cellLinks: "Hücre bağlantıları", density: "Yoğunluk", striped: "Çizgili satırlar", hideOnMobile: "Dar ekranda gizle",
  fields: "Gösterilecek alanlar", relatedTitle: "İlişkili kayıt başlığı", facetCounts: "Süzgeç sayıları", relatedQuery: "İlişkili kayıtlar", items: "Maddeler", dismissible: "Kullanıcı kapatabilsin", contains: "Pencere içeriği", presentation: "Sunum", saveLabel: "Kaydet düğmesi", closeOnSave: "Kaydedince kapat", assignOnSave: "Kaydetme sonrası alana ata", resetOnOpen: "Açınca sıfırla", backdropClose: "Dışarı tıklayınca kapat", height: "Yükseklik", fit: "Ekrana sığdır", gridColumns: "Düzenlenebilir sütunlar", addLabel: "Ekle düğmesi", fillQuery: "Satır doldurma kaynağı", minRows: "En az satır", maxRows: "En çok satır", width: "Genişlik", margin: "Kenar boşluğu", padding: "İç boşluk", backgroundColor: "Arka plan rengi", textColor: "Metin rengi", borderRadius: "Köşe yuvarlaklığı", textAlign: "Metin hizası",
};
const actionLabel = (key: string) => LABELS[key] ?? "Ayar";
const TECHNICAL = new Set(["id", "slot", "visibleWhen", "query", "queryId", "workflowId", "dialogId", "pageKey", "pageCode", "target", "params", "queryText", "legacyScreen", "assignments", "newInputs", "saveQuery", "deleteQuery", "focusInput", "exportTable", "formDialog", "titleCount", "openPageCode", "openTable", "openParams", "afterSavePageCode", "afterSaveRefresh", "commandWhen", "trendQuery", "filterInput", "filterValue", "table", "searchColumns", "searchInput", "rowOpenAction", "rowActionWorkflowId", "bulkDeleteQuery", "detailToggleInput", "relatedQuery", "fillQuery", "definitionsQuery", "valuesQuery", "contains", "pageParam", "pageSizeParam"]);
const showValue = (value: unknown) => typeof value === "string" ? (value.includes("{{") ? "Bağlı değer" : value) : typeof value === "boolean" ? (value ? "Açık" : "Kapalı") : Array.isArray(value) ? `${value.length} öğe` : value == null ? "Seçilmedi" : String(value);

export function ListComponentInspector({ component }: { component: ModelComponent }) {
  const fields = LIST_INSPECTOR_FIELDS[component.type] ?? [];
  const known = new Set(fields.map(({ key }) => key));
  const extraTechnical = (key: string) => key === "variant" && component.type === "card" && component.props.slot === "detail" && component.props.variant === "panel";
  const advanced = Object.entries(component.props).filter(([key]) => TECHNICAL.has(key) || !known.has(key) || extraTechnical(key)).map(([key, value]) => <div data-inspector-control={`${component.type}.${key}`} key={key}><b>{key}</b>: {typeof value === "string" ? value : JSON.stringify(value)}</div>);
  const section = (where: Section) => fields.filter(({ key, section }) => section === where && !TECHNICAL.has(key) && !extraTechnical(key)).map(({ key }) => <div className="cpanel-row" data-inspector-control={`${component.type}.${key}`} key={key}>{actionLabel(key)}<span>{showValue(component.props[key])}</span></div>);
  return <ComponentPanel name={component.name ?? ""} displayName={typeLabel(component.type)} nameReadOnly onRename={() => {}}
    what={section("what")}
    basicsTitle={null} basics={section("behavior")} actions={null}
    appearance={section("appearance")}
    >
      <InspectorAdvanced><div><b>Kimlik</b>: {component.id}</div>{advanced.length ? advanced : "Ek teknik ayar yok."}</InspectorAdvanced>
    </ComponentPanel>;
}

const typeLabel = (type: string) => ({ actionBar: "İşlem çubuğu", button: "Düğme", metric: "Gösterge", filterBar: "Süzgeç alanı", dataTable: "Liste", contextPanel: "Yan panel", card: "Bilgi kartı", dialog: "Pencere", editableGrid: "Satır tablosu", customFieldsBlock: "Özel alan bloğu", badge: "Durum rozeti", text: "Metin", alert: "Bilgi kutusu" } as Record<string, string>)[type] ?? "Bileşen";
