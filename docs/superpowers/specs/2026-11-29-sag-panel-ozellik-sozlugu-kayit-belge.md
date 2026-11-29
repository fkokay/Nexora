# Sağ panel özellik sözlüğü — Kayıt kartı ve Belge

Kaynaklar: `TenantCustomPageSchema.cs` içindeki `SafePropsV2`, Faz B prop tür tablosu ve tür doğrulayıcıları; `PageTemplateRules.cs` içindeki Record/Belge slotları, `WindowGridProps`, `WindowGridError`, `ValidateRecord` ve `ValidateBelge`; Studio `RecordPanel`, `BelgePanel`, `EditableGridFields`, `CustomFieldsBlockFields`, `TabsFields`, `BindingInput`; ERP çizimi `record-form`, belge formu ve satır tablosu bileşenleri; gerçek örnekler `inventory-stock-create.json`, `sales-quote-document.json`, `finance-journal-voucher-document.json`.

## Tasarım çerçevesi

320 px, tek sütun, kaydırılabilir sağ panel. Başlık: satır içi SVG tür simgesi, düzenlenebilir kullanıcı etiketi, tür rozeti, ⋯ menüsü (Kopyala, Yukarı taşı, Aşağı taşı, ayraç, kırmızı Sil). Sıra: **Ne gösterir → Davranış → Görünüm (kapalı) → Gelişmiş (kapalı)**. Her kontrol etiketi üstte. Etiket ve kullanıcıya dönük seçicilerde bileşen kimliği/ham ifade yok. Bağlam ifadesi insan diliyle: “Kayıt › Stok adı”, “Seçili satır › Miktar”, “Sayfa parametresi › id”. Ham bağ ve teknik ad yalnız Gelişmiş içinde.

Her seçili bileşenin üst bilgisinde küçük açıklama ve tür rozeti bulunur. “Görünürlük” koşulu ortak Koşul düzenleyicisini çağırır. Ortak bölümlerin yerleşimi ve boş/hata halleri için HTML taslağına bakın.

## Kalıp ve yer kuralları

| Kalıp | İzinli tür ve yer | Zorunluluk / sınır |
|---|---|---|
| Kayıt kartı | `recordHeader` → `summary`; `tabs` → `tabs`; `formCard` → `section`; `input` → `field`; `dataTable` → `lines`; `text` → `note`; `customFieldsBlock` → `customFields`; `button` → `actions`/`rowActions`; `editableGrid` → yalnız pencere içi `dialog` | Tam bir özet ve sekme; tüm bölümler, satır tablosu, not ve özel alan bloğu sekmede tam bir kez; her alan tek bir bölümde; en çok bir özel alan bloğu. Bölümde 0–40 alan olabilir. Penceredeki grid en çok 8 kolon ve 200 satır; kaydetme adımı `satirlar` değerini yazmalı. |
| Belge | `documentFields` → `fields`; `documentLines` → `lines` ve modeldeki her grup kodu; `documentSummary` → `summary`; düğmeler → `actions` | Belge modeli tanımlı olmalı; tek alan bloğu, özet ve ana satır tablosu; her model satır grubu için bir tablo. Zorunlu alan/kolon gizlenemez. Belge kalıbında `editableGrid`, `customFieldsBlock`, pencere ve işlem çubuğu kullanılamaz. |

**Sayfa ayarları:** sayfa adı ve kodu tasarımcı/Studio sayfa metaverisidir; `TenantCustomPageSchema` bileşen prop'u değildir. Panelin sayfa ayarları sekmesinde metin (`sayfa adı`, 1–80), metin (`sayfa kodu`, benzersiz yönlendirme kodu), açılır liste (`kalıp`: Kayıt kartı/Belge), arama seçici (`liste özeti`: Kayıt kalıbında yok; Belge'de modelden otomatik), arama seçici (`kayıt kaynağı`: okuma sorgusu) ve sıralanabilir liste (`kaydetme akışı`: yazma sorgusu adımları; dur/hata davranışı) gösterilir. Kalıp değişimi yapı/slot eşlemesini yeniden doğrular; onay önizlemesinde kaybolan alanlar listelenir. Bunlar kök metadata/queries olduğundan aşağıdaki bileşen prop sayımına dahil değildir.

## Ortak kontroller (bir kez tanımlanır)

### Veri seçici

**Kontrol:** veri seçici; aramalı ağaç, tek seçim, alt satırda seçilen değerin Türkçe özeti. Gruplar “Kayıt”, “Seçili satır”, “Süzgeçler”, “Sayfa parametreleri”, “Firma”, “Belge alanları”, “Satır alanları”. Kaynak sorgu/işlem seçiminde okuma/yazma rozeti ve dost ad; alan seçiminde kaynak sütunun Türkçe etiketi. Boş metin: “Bu bağlamda seçilebilir veri yok.” Arama boş durumu: “Eşleşen veri bulunamadı.” Gelişmişte “İfade düzenle” ham metin alanını açar ve örnek bağlamı doğrular.

### Koşul düzenleyici — “Ne zaman görünsün”

**Kontrol:** Koşul düzenleyici; kural satırı `[veri seçici] [eşittir / farklıdır / dolu / boştur / büyüktür / küçüktür / içerir] [değer]`, “+ koşul”, tümü/herhangi biri segmenti ve canlı insan dili özeti. Değer kontrolü seçilen alanın türünü izler. Mevcut tek koşul metni parse edilemiyorsa hata sınırı ve “Gelişmiş’te düzelt” bağlantısı. Boş durum: “Her zaman görünür.” Şema bağlamı `visibleWhen` için genel koşul, `requiredWhen` yalnız input, `disabledWhen` input/grid/button/custom-field destekler; `disabledReason` koşullu pasif alanın yanında görünür. Ham sözdizimi varsayılan ekranda gösterilmez.

### Sıralanabilir liste ve Sütun düzenleyici

**Sıralanabilir liste:** satırda SVG tutamaç, etiket, ikincil açıklama; sürükle-bırak ve klavye ile yukarı/aşağı. Seçili/hovarda yüzey; silme satır menüsünde. Boş liste: “Henüz alan eklenmedi” ve “Alan ekle”. Üst sınırda ekle düğmesi pasif, açıklaması görünür.

**Sütun düzenleyici:** sıralanabilir satırlar; sütun adı, tip segmenti (metin/sayı/tarih/tarih-saat/onay kutusu/seçim/arama), gerektiğinde veri seçici, salt okunur anahtarı ve sil. Belge alanları/sütunları modelden geldiğinde satırlar sabit sırada listelenir; sürükleyerek gizleme/sıralama yalnız izin verilenler için. Zorunlu model öğesinde kilit simgesi ve “Belge modeli gerektiriyor” metni. Sıra değişikliği tuval ve başlık özetine anında yansır.

## Özellik sözlüğü

Kural sütunundaki sınırlar şemadaki doğrulamanın kullanıcı diline çevrilmiş halidir. Varsayılan “yok” ise prop opsiyoneldir ve çizici varsayılanını uygular.

### Kayıt kartı türleri

#### `recordHeader` — Kayıt özeti

| Bölüm → alan (Türkçe) | Kontrol | Seçenek/veri kaynağı | Varsayılan | Kural / Türkçe hata | Boş durum / koşul |
|---|---|---|---|---|---|
| Ne gösterir → Başlık | metin | Sabit metin ve Veri seçici ile bağlanabilir metin | yok | En çok 200 karakter. “Başlık 200 karakteri aşamaz.” | “Kayıt başlığı girin.” |
| Ne gösterir → Alt başlık | metin | Veri seçici; kayıt bağlamı | yok | `subtitle` en çok 200 karakter. | “İsteğe bağlı açıklama ekleyin.” |
| Ne gösterir → Özet alanları | sıralanabilir liste | `Etiket=değer`; değer Veri seçiciyle bağlanır | 0 satır | 0–6; etiket benzersiz ve 1–40 karakter; şablon en çok 500. “En fazla 6 farklı özet alanı ekleyin.” | “Özet alanı ekleyin.” |
| Ne gösterir → Alan biçimi | açılır liste | Sayı, Para, Tarih, Tarih-saat, Metin; her biri özet alanına bağlı | yok | `Etiket=number|money|date|datetime|text`; seçili etikete bir kez. “Biçim yalnız ekli bir özet alanına atanabilir.” | Yalnız alan varken |
| Ne gösterir → Birim | metin + Veri seçici | Alan başına sabit/bindable birim (örn. adet) | yok | Etiket, özet alanında bulunmalı; metin bağlanabilir. “Birim eşleşen bir özet alanına bağlanmalı.” | Yalnız alan varken |
| Davranış → Hızlı işlemler | çip listesi (arama seçici) | Sayfadaki `button` kimlikleri, kullanıcı etiketleri | boş | En çok 3 farklı düğme. “En fazla 3 farklı işlem ekleyin.” | Boş: “Özette hızlı işlem yok.” |
| Görünüm → Simge | renk/simge seçici | İzinli ikon kataloğu | tür varsayılanı | Genel simge kataloğu kuralı; seçilmezse tür simgesi. | Her zaman |
| Gelişmiş → teknik ad, bağlanmamış eski alanlar | metin / ifade düzenleyici | Bileşen adı, ham `fields`, `fieldFormats`, `fieldUnits` | otomatik ad / yok | Her ham ifade şema sınırında doğrulanır. | Kapalı |

#### `formCard` — Bölüm

| Prop | Yeni panel yeri → alan | Kontrol / seçenek / varsayılan / kural |
|---|---|---|
| `title` | Ne gösterir → Bölüm başlığı | metin; yok; mevcut genel metin doğrulaması |
| `description` | Ne gösterir → Açıklama | çok satırlı; yok; genel bindable metin |
| `inputs` | Ne gösterir → İçindeki alanlar | sıralanabilir liste/alan seçici; sayfadaki input'lar; kayıt bölümünde 0–40; her input tam bir bölümde olmalı |
| `columns` | Görünüm → Sütun sayısı | segment 1/2/3; varsayılan çizici; yalnız tam sayı 1–3; hata: “Sütun sayısı 1, 2 veya 3 olmalı.” |
| `layout` | Görünüm → Yerleşim | segment Izgara/Satır içi; varsayılan `grid`; yalnız `grid`/`inline` |
| `width` | Görünüm → Genişlik | açılır liste/tam sayı; genel genişlik değerleri; yok |
| `widthWhen` | Görünüm → Koşula bağlı genişlik | sıralanabilir liste + Koşul düzenleyici; `1–12=koşul`; yok; her genişlik 1–12 olmalı |
| `recordKey` | Gelişmiş → İzlenen kayıt | Veri seçici; mevcut kayıt anahtarı; yok; kayıt bağlamı |
| `trackChanges` | Davranış → Değişiklikleri izle | anahtar; Açık/Kapalı; varsayılan kapalı; doğru/yanlış |
| `slot` | Gelişmiş → Yer | sabit etiket “Bölüm”; bu kalıpta yalnız `section` | `section` olmalı |
| `visibleWhen`, `disabledWhen`, `disabledReason` | Davranış → Görünürlük / Düzenlemeyi kapat | Koşul düzenleyici / metin; yok; disabledReason koşullu devre dışı bırakma açıklaması | boş: her zaman görünür/etkin |
| `title`, `description`, `columns`, `inputs`, `recordKey`, `trackChanges`, `layout`, `width`, `widthWhen`, `slot` | tabloda her biri ayrı kapsam satırıdır | Diğer props ortak şema doğrulamasına göre gelişmiş alanda saklanır; kayıp prop yok. |

#### `input` — Alan alt türleri (her biri ayrı alt kart)

Ortak tüm alt türlerde: `label` → Ne gösterir/etiket (metin, zorunlu değil ama boş bırakılamazsa doğrulama); `description` → Ne gösterir/açıklama (çok satırlı); `placeholder` → Görünüm/yer tutucu (metin); `defaultValue` → Ne gösterir/başlangıç değeri (Veri seçici); `emptyDefault` → Ne gösterir/yeni kayıtta yedek değer (metin, sayı, tarih alt türlerinde; tarih ISO veya izinli tarih bağları); `required` → Davranış/Zorunlu anahtarı; `requiredWhen` → Davranış/Koşullu zorunlu (yalnız input); `visibleWhen` → Davranış/Görünürlük; `disabledWhen` + `disabledReason` → Davranış/Düzenleme kuralı; `readOnly` → Davranış/Salt okunur anahtarı; `slot` → Gelişmiş/Yer. Bağlamı göstermek için bağ metinleri Veri seçiciyle seçilir, ham ifade Gelişmiş’e gider.

| Ayrı alt kart | Alt türe özgü prop → alan / kontrol | Kaynak, varsayılan, doğrulama / boş durum |
|---|---|---|
| Metin | `upperCase` → Büyük harf anahtarı; `multiline` → Çok satırlı anahtarı; `presets` → Hazır değer çip listesi; `maxLength` → En çok karakter sayı; `pattern` → Gelişmiş/Düzenli ifade; `patternMessage` → Gelişmiş/Hata metni | `upperCase`, `multiline` sadece metin; `presets` 1–20 adet `değer=Etiket`; `maxLength` 1–4000. Desen geçerli tarayıcı ifadesi olmalı; mesaj desen varsa en çok 120 karakter. Varsayılan tek satır; hazır değer yok. “Hazır değer ekleyin.” |
| Sayı | `min`, `max` → En düşük/en yüksek sayı; `step` → Artış miktarı; `presets` → Hazır değer çip listesi | min/max sayısal ve min≤max; step 0’dan büyük, ≤1.000.000; hazır liste 1–20. “En düşük değer en yüksekten büyük olamaz.” |
| Tarih | `min`, `max` → Tarih seçici; `emptyDefault` → yeni kayıt yedeği | Min/max `YYYY-MM-DD`, min≤max. “Tarih YYYY-AA-GG biçiminde olmalı.” |
| Tarih-saat | Ortak alanlar | Alt tür seçimi `inputType=datetime`; tarih min/max özelliği desteklenmez; ortak default/required/visibility kuralları geçerli. Saat dilimi çizici tarafından yerel ERP davranışıyla gösterilir. |
| Seçim | `staticOptions` → Sıralanabilir seçenekler; `optionsQuery` → Veri seçici (okuma sorgusu); `optionLabelColumn`, `optionValueColumn`, `optionDescriptionColumn` → Sütun seçici; `searchable` → Aramalı anahtar; `allowCustom` → Özel değer anahtarı; `defaultFirst` → İlk seçeneği seç anahtarı | Sabit seçenekler `değer=Etiket`; `searchable` varsayılan kapalı; `allowCustom` ancak searchable açıkken; defaultFirst doğru/yanlış. Sorgu alanı listesi sorgu sonucundan. “Seçenek ekleyin veya kaynak seçin.” |
| Arama/lookup | `optionsQuery`, `optionLabelColumn`, `optionValueColumn` → Veri seçici/sütun seçici; `optionDescriptionColumn` → Açıklama sütunu; `staticOptions` → çip listesi; `minChars` → sayı; `allowClear`, `defaultFirst` → anahtar | Okuma sorgusu veya en az bir sabit seçenek zorunlu. `minChars` 0–5. “Aramak için en az n karakter yazın.” Sorgu seçilmediyse hata: “Arama alanı için seçenek kaynağı seçin.” |
| Onay kutusu | `defaultWhen` → Koşul düzenleyici; `defaultValue` → anahtar/bindable değer; `clearsOnChange` → alan seçici çip listesi | `defaultWhen` yalnız onay kutusunda; koşul doğruyken başlangıç durumu. `clearsOnChange` başka bir sayfa alanı/ızgara sütunu olmalı. “Temizlenecek bağlı alan ekleyin.” |

Ortak `input` prop kapsamı: `inputType`, `label`, `description`, `placeholder`, `required`, `requiredWhen`, `visibleWhen`, `disabledWhen`, `disabledReason`, `readOnly`, `defaultValue`, `emptyDefault`, `slot`, `upperCase`, `multiline`, `presets`, `min`, `max`, `step`, `maxLength`, `pattern`, `patternMessage`, `staticOptions`, `optionsQuery`, `optionLabelColumn`, `optionValueColumn`, `optionDescriptionColumn`, `searchable`, `allowCustom`, `defaultFirst`, `minChars`, `allowClear`, `defaultWhen`, `optionsWhen`, `clearsOnChange`, `autoId`. `inputType` panelde tür rozeti/seçimidir (text/number/date/datetime/checkbox/select/lookup); kayıt kalıbında alan türü değişirse uyumsuz props uyarı ile gelişmiş alana taşınır, sessizce atılmaz. `optionsWhen` yalnız seçim/lookup türünde seçeneğe uygulanan koşuldur; `autoId` destekleyen girişlerde otomatik kimlik davranışıdır.

#### `tabs` — Sekmeler

| Prop | Bölüm → alan | Kontrol; seçenek/varsayılan; kural/hata; boş/koşul |
|---|---|---|
| `tabs` | Ne gösterir → Sekme ve içeriği | sıralanabilir liste; 1–8 etiket ve içerik bileşen seçici; `Etiket=kimlik,kimlik`; “1–8 sekme ekleyin; her içerik yalnız bir sekmede yer almalı.” |
| `defaultTab` | Davranış → İlk açılacak sekme | açılır liste 1..N; sıfırdan sayılan şema indeksi; yoksa çizici ilk sekme |
| `tabParam` | Davranış → Bağlantıdan sekme açma | metin/parametre seçici; geçerli sayfa parametresi adı, en çok 64 harf/rakam/alt çizgi; varsayılan yok |
| `slot` | Gelişmiş → Yer | sabit `tabs`; kalıpta tek sekme bileşeni zorunlu | — |

#### `editableGrid` — Düzenlenebilir satır tablosu

| Prop | Bölüm → alan | Kontrol; seçenek/veri; varsayılan ve kural |
|---|---|---|
| `gridMode` | Ne gösterir → Tablo türü | segment Satır listesi / Aşama listesi / Varyant matrisi; `list` pencere içinde sabit; `stage` sayfa içi pencere dışı kullanılamaz; matrix model sorgusundan. |
| `title`, `description` | Ne gösterir → Başlık/açıklama | metin / çok satırlı; yok |
| `gridColumns` | Ne gösterir → Sütun düzenleyici | ortak sütun düzenleyici; pencere içinde 1–8 kolon, yalnız metin/sayı/tarih/onay/seçim; sayfa içi 1–16; tür ve lookup kaynağına göre kurallar. |
| `sourceQuery` | Ne gösterir → Kaynak satırlar | Veri seçici, okuma sorgusu; yalnız `stage` |
| `rowKey` | Gelişmiş → Satır kimliği sütunu | sütun veri seçici; 1–128 karakter ve stage sorgu sonucunda olmalı |
| `maxRows`, `minRows` | Davranış → Satır sınırları | sayı; pencere max 1–200, sayfa içi max 1–500; min 0–100 ve min≤max. |
| `addLabel`, `fixedRowLabel` | Davranış → Ekleme ve sabit satır | metin; addLabel ≤40 karakter; boşsa “Satır ekle” |
| `disabledWhen`, `disabledReason`, `visibleWhen` | Davranış → Düzenleme/görünürlük | Koşul düzenleyici + metin; disabled reason koşula bağlı |
| `columnOptionsWhen`, `columnStaticOptions` | Davranış → Koşullu seçenekler | sıralanabilir kural listesi; lookup sütununa özgü, 1–20; `sütun=koşul` / `sütun=değer=etiket` |
| `fillQuery`, `fillColumns`, `skipWhenZero` | Davranış → Kaynaktan satır doldurma | Veri seçici + sütun eşleme tablosu + anahtar; yalnız motor desteği olan sayfa içi ızgarada. Belge ve pencere kısıtında yok. |
| `lookupFills`, `formulas`, `rowNumberColumn`, `lockColumnsWhen` | Gelişmiş → Izgara motoru | ifade düzenleyici, eşleme tablosu, koşul düzenleyici; yalnız sayfa içi gelişmiş grid motoru; geçersiz ifade hata olarak gösterilir |
| `totals` | Görünüm → Toplam satırı | çip listesi; 1–12 farklı sayısal sütun; matrix/pencere gridinde kullanılamaz |
| `slot` | Gelişmiş → Yer | pencere içinde `dialog`; Kayıt sayfa içi `lines` için yasak, o yerde `dataTable` kullanılır |

Pencere kısıtı ayrıca `gridMode=list` zorunlu; `gridColumns` en çok 8; `maxRows` 1–200 zorunlu. `sourceQuery`, `rowKey`, `maxRows` motor ayarları, `addLabel`, `fixedRowLabel`, görünürlük/pasiflik, `columnOptionsWhen`, `columnStaticOptions`, `fillQuery`, `fillColumns`, `skipWhenZero` dışında prop yok. Her ekranda kaydetme akışı gridin `satirlar` değerini yazmalı. Hata: “Satır tablosunun satırları kaydedilmiyor; pencere kaydetme adımına bağlayın.”

#### `customFieldsBlock` — Özel alanlar

| Prop | Bölüm → alan | Kontrol / kaynak / kural |
|---|---|---|
| `title` | Ne gösterir → Başlık | metin; varsayılan “Özel alanlar” |
| `definitionsQuery` | Ne gösterir → Alan tanımları | Veri seçici; zorunlu okuma sorgusu, sonuç `code`, `label`, `dataType` içermeli |
| `valuesQuery` | Ne gösterir → Mevcut değerler | Veri seçici; opsiyonel okuma sorgusu; varsa `code`, `value` sütunları olmalı |
| `columns` | Görünüm → Sütun | segment 1/2/3; yalnız 1–3 |
| `slot` | Gelişmiş → Yer | Kayıtta `customFields`, pencere içinde `dialog`; Belge'de yasak |
| `name` | Gelişmiş → Teknik ad | bileşen başlık etiketi; blok ad taşımalı ve benzersiz olmalı |

Kayıt kalıbında en çok bir blok. Yazma akışında bu bloğun `degerler` değerini alan yazma sorgusu bulunmalı. Hata: “Özel alan değerleri kaydetme akışında kullanılmıyor.” Boş: “Bu kayıtta tanımlı özel alan yok.”

#### `dataTable` — Kayıt kartı satırları

Kayıt kalıbında `slot=lines` ile tam bir tablo ve seçilen sekmede tek yerleşim gerekir. **Bu kapsamda `dataTable` özeti**, çünkü kullanıcı özellikle sayfa içi `editableGrid`/satır tablosu farkını istedi.

| Prop | Bölüm → alan | Kontrol / seçenek / sınır |
|---|---|---|
| `query` | Ne gösterir → Satır kaynağı | Veri seçici; sayfada tanımlı okuma sorgusu |
| `columns` | Ne gösterir → Sütun düzenleyici | ortak sütun düzenleyici; sorgu sonuç kolonları |
| `columnLabels`, `columnUnits`, `valueLabels`, `columnFormats` | Görünüm → Sütun başlıkları/değer etiketleri/biçim | sıralanabilir eşleme tablosu; kolona bağlı; şema sınırları (valueLabels en çok 40) |
| `rowActions` | Davranış → Satır işlemleri | çip listesi; 1–6 düğme kimliği |
| `emptyText` | Ne gösterir → Boş tablo metni | metin; en çok 120 karakter; varsayılan ERP boş durumu |
| `pageSize` | Görünüm → Sayfa başına satır | açılır liste 10/25/50/100; yalnız Kayıt `lines` slotunda |
| `paging`, `pageParam`, `pageSizeParam`, `searchInput`, `footerMeta` | Gelişmiş → Sayfalama | yalnız server paging desteklenen tabloda; Kayıt şablon tablosunda kullanılmaz |
| `showGridSearch`, `showColumnFilters`, `showColumnChooser`, `showExport`, `showPivot`, `showCsv`, `showSelectedExport`, `striped` | Görünüm → Tablo araçları | anahtarlar; varsa mevcut genel tablo davranışı; belge çizimi değil |
| `slot` | Gelişmiş → Yer | sabit `lines` |

Ek `dataTable` propları: `limit` → Görünüm › En çok satır; `rowOpenAction` → Davranış › Satıra basınca aç; `openParam` → Davranış › Bağlantı parametresiyle seç; `bulkDeleteQuery` → Davranış › Toplu silme sorgusu; `detailToggleInput` → Davranış › Detay görünümü anahtarı. Bunlar yalnız çizicinin ve slotun izin verdiği yerde etkinleşir; kullanılamayan ayar Gelişmiş'te gerekçesiyle korunur.

### Belge türleri

#### `documentFields` — Belge alanları

| Prop | Bölüm → alan | Kontrol; kaynak/varsayılan; doğrulama |
|---|---|---|
| `fields` | Ne gösterir → Belge alanları | model kaynaklı çip listesi; `DocumentModelRegistry` kod/etiket/zorunluluk; zorunlu alan kaldırılamaz; en çok 40; bilinmeyen ve yinelenen kod hata |
| `labels` | Görünüm → Alan etiketini değiştir | tablo: model etiketi → düzenlenebilir kısa etiket; varsayılan model etiketi; yalnız seçili alana; en çok 60 karakter; “Etiket 60 karakteri aşamaz.” |
| `slot` | Gelişmiş → Yer | sabit `fields` |

Seçim sırası belge modelinden gelir, bu panel sadece görünür/gizli seçime izin verilen öğeleri sunar. Boş: “Bu belgede alan yok.” (Modelde zorunlu alan varsa boş bırakılamaz.)

#### `documentLines` — Belge satırları ve modele özel gruplar

| Prop | Bölüm → alan | Kontrol; kaynak/varsayılan; doğrulama |
|---|---|---|
| `columns` | Ne gösterir → Sütunlar | ortak sütun düzenleyici, belge model kolonları; zorunlu kolon kilitli; en çok 40; bilinmeyen/tekrar/eksik zorunlu kolon hata |
| `labels` | Görünüm → Kolon etiketleri | tablo; model etiketi varsayılan; seçili kolona özel, en çok 60 karakter |
| `density` | Görünüm → Satır yoğunluğu | segment Sıkışık/Rahat (desteklenen çizici seçenekleri); varsayılan model/normal; belge çizimi |
| `slot` | Gelişmiş → Satır grubu | sabit seçici: Ana satırlar ve `DocumentModelRegistry`'de tanımlı her grup kodu; model grubu eksikse hata |

Ana belge satır grubu için `columns` modeliyle karşılaştırılır; modeldeki özel satır gruplarının her biri için bir `documentLines` örneği gerekir. Etiket yalnız seçili kolonlarda düzenlenebilir. Veri, miktar, fiyat ve hesaplar modelden gelir. Belge kalıbında satır `editableGrid` ayarları (formüller/doldurma/sütun motoru) bulunmaz.

#### `documentSummary` — Belge özeti

| Prop | Bölüm → alan | Kontrol; kaynak/varsayılan; doğrulama |
|---|---|---|
| `vatBreakdown` | Ne gösterir → Vergi dökümü | anahtar; Açık/Kapalı; belge modelinin vergi grupları; varsayılan model davranışı |
| `activity` | Davranış → Hareket kaydı | anahtar; Açık/Kapalı; belge akışının desteklediği etkinlik özeti; yok |
| `slot` | Gelişmiş → Yer | sabit `summary` |

Başlık ve toplam tutarlar belge motoru tarafından hesaplanır; düzenlenebilir değer alanı açılmaz. Belge kaynağı `template.document` üst düzey ayarıdır; model seçicisi sayfa kalıbı bölümündedir.

#### `text` — Not alanı (Kayıt kalıbı)

Bu slotta `text` bileşeni not alanıdır; `slot=note`, tek tane, sekmeye bağlı.

| Prop | Bölüm → alan | Kontrol; kaynak/varsayılan; kural |
|---|---|---|
| `title` | Ne gösterir → Not başlığı | metin; “Not” |
| `text` | Ne gösterir → Not içeriği | çok satırlı + Veri seçici; bindable metin; boş olabilir |
| `parts` | Ne gösterir → Birleşik not içeriği | sıralanabilir ifade listesi; 1–12 bindable parça, her parça en fazla 200 karakter; boş çözülen parçalar atlanır |
| `visibleWhen` | Davranış → Görünürlük | Koşul düzenleyici; yoksa her zaman |
| `slot` | Gelişmiş → Yer | sabit `note` |
| `pageTitle` | Davranış → Sayfa başlığını değiştir | bağlanabilir metin; yalnız başlık bileşeninde geçerlidir, text için **kalıpta kullanılmaz** |

Not boş durumu: “Bu kayda henüz not eklenmedi.” Belge kalıbında `text` kalıba özgü bir not alanı değildir, ancak üst/alt ek alan slotları genel bileşen kullanabilir; not alanı olarak sunulmaz.

## Kapsam tablosu — Şemadaki bileşen proplarının tamamı

Her satır bir şema prop adını içerir. “Gelişmiş” prop'lar silinmez; kapalı Gelişmiş grubunda anlamlı etiket ve uygun kontrolle düzenlenir. Kayıt ve Belge ayrı uygulama bağlamlarıdır.

| Bileşen | Şema prop → yeni yer |
|---|---|
| `recordHeader` (7) | `title` → Ne gösterir › Başlık; `icon` → Görünüm › Simge seçici; `fields` → Ne gösterir › Özet alanları; `subtitle` → Ne gösterir › Alt başlık; `fieldFormats` → Ne gösterir › Alan biçimi; `fieldUnits` → Ne gösterir › Birim; `buttons` → Davranış › Hızlı işlemler |
| `formCard` (13) | `title` → Ne gösterir › Bölüm başlığı; `description` → Ne gösterir › Açıklama; `columns` → Görünüm › Sütun sayısı; `inputs` → Ne gösterir › İçindeki alanlar; `recordKey` → Gelişmiş › İzlenen kayıt; `trackChanges` → Davranış › Değişiklikleri izle; `layout` → Görünüm › Yerleşim; `width` → Görünüm › Genişlik; `widthWhen` → Görünüm › Koşula bağlı genişlik; `slot` → Gelişmiş › Yer; `visibleWhen` → Davranış › Görünürlük; `disabledWhen`/`disabledReason` → Davranış › Etkinlik kuralı (genel şema destekli) |
| `input` ortak (13) | `inputType` → Başlık tür rozeti/Ne gösterir › Alan türü; `label` → Ne gösterir › Etiket; `description` → Ne gösterir › Açıklama; `placeholder` → Görünüm › Yer tutucu; `required` → Davranış › Zorunlu; `requiredWhen` → Davranış › Koşullu zorunlu; `visibleWhen` → Davranış › Görünürlük; `disabledWhen` → Davranış › Devre dışı koşulu; `disabledReason` → Davranış › Açıklama; `readOnly` → Davranış › Salt okunur; `defaultValue` → Ne gösterir › Başlangıç değeri; `emptyDefault` → Ne gösterir › Boş başlangıç yedeği; `slot` → Gelişmiş › Yer |
| `input` metin (6) | `upperCase` → Davranış › Büyük harf; `multiline` → Görünüm › Çok satırlı; `presets` → Ne gösterir › Hazır değerler; `maxLength` → Davranış › Karakter sınırı; `pattern` → Gelişmiş › Desen; `patternMessage` → Gelişmiş › Desen hata mesajı |
| `input` sayı/tarih (3) | `min` → Davranış › En düşük; `max` → Davranış › En yüksek; `step` → Davranış › Artış miktarı |
| `input` seçim/lookup (14) | `optionsQuery` → Ne gösterir › Seçenek kaynağı; `optionLabelColumn` → Gelişmiş › Görünen sütun; `optionValueColumn` → Gelişmiş › Kaydedilen değer sütunu; `optionDescriptionColumn` → Görünüm › Açıklama sütunu; `staticOptions` → Ne gösterir › Sabit seçenekler; `searchable` → Davranış › Yazarken ara; `allowCustom` → Davranış › Liste dışı değere izin ver; `defaultFirst` → Davranış › İlk seçeneği varsayılan yap; `minChars` → Davranış › Arama karakter eşiği; `allowClear` → Davranış › Seçimi temizle; `optionsWhen` → Davranış › Seçenek koşulu; `defaultWhen` → Davranış › Koşullu varsayılan; `clearsOnChange` → Davranış › Değişince temizlenecek alanlar; `autoId` → Gelişmiş › Otomatik kimlik kuralı (yalnız destekleyen girişte) |
| `tabs` (4) | `tabs` → Ne gösterir › Sekmeler; `defaultTab` → Davranış › İlk sekme; `tabParam` → Davranış › Parametreyle aç; `slot` → Gelişmiş › Yer |
| `editableGrid` temel (11) | `gridMode` → Ne gösterir › Tablo türü; `sourceQuery` → Ne gösterir › Kaynak satırlar; `rowKey` → Gelişmiş › Satır kimliği; `gridColumns` → Ne gösterir › Sütun düzenleyici; `maxRows` → Davranış › En çok satır; `minRows` → Davranış › En az satır; `addLabel` → Davranış › Ekle düğmesi; `fixedRowLabel` → Görünüm › Sabit satır başlığı; `matrixCode` → Ne gösterir › Varyant kodu; `matrixName` → Ne gösterir › Varyant adı; `slot` → Gelişmiş › Yer |
| `editableGrid` diğer (15) | `title` → Ne gösterir › Başlık; `description` → Ne gösterir › Açıklama; `disabledWhen` → Davranış › Devre dışı koşulu; `disabledReason` → Davranış › Açıklama; `visibleWhen` → Davranış › Görünürlük; `columnOptionsWhen` → Davranış › Koşullu seçenekler; `columnStaticOptions` → Davranış › Sabit seçenekler; `fillQuery` → Davranış › Kaynaktan doldur; `fillColumns` → Gelişmiş › Sütun eşlemesi; `skipWhenZero` → Davranış › Sıfırda atla; `lookupFills` → Gelişmiş › Lookup eşlemesi; `formulas` → Gelişmiş › Hesaplamalar; `rowNumberColumn` → Görünüm › Satır numarası; `lockColumnsWhen` → Davranış › Sütun kilitleme; `totals` → Görünüm › Toplamlar |
| `customFieldsBlock` (6) | `title` → Ne gösterir › Başlık; `definitionsQuery` → Ne gösterir › Tanım kaynağı; `valuesQuery` → Ne gösterir › Mevcut değer kaynağı; `columns` → Görünüm › Sütun; `slot` → Gelişmiş › Yer; `name` → Gelişmiş › Teknik ad |
| `documentFields` (3) | `fields` → Ne gösterir › Belge alanları; `labels` → Görünüm › Etiketler tablosu; `slot` → Gelişmiş › Yer |
| `documentLines` (4) | `columns` → Ne gösterir › Sütunlar; `labels` → Görünüm › Kolon etiketleri; `density` → Görünüm › Yoğunluk; `slot` → Gelişmiş › Satır grubu |
| `documentSummary` (3) | `vatBreakdown` → Ne gösterir › Vergi dökümü; `activity` → Davranış › Hareket özeti; `slot` → Gelişmiş › Yer |
| `text` (ortak şema dahil) (8) | `title` → Ne gösterir › Başlık; `text` → Ne gösterir › Not metni; `parts` → Ne gösterir › Birleşik içerik; `visibleWhen` → Davranış › Görünürlük; `slot` → Gelişmiş › Yer; `icon`, `variant`, `size` → Görünüm › Simge/ton/ölçek. Not slotunda desteklenmeyen görünüm prop'ları Gelişmiş'te korunur. |

**Ortak güvenli sunum propları:** `SafePropsV2`'deki tür için kabul edilen, yukarıda ayrı satırı olmayan `value`, `source`, `format`, `target`, `margin`, `padding`, `backgroundColor`, `textColor`, `borderRadius`, `css`, `javascript` gibi sunum/eski props, Gelişmiş › Uyumluluk altında korunur; çizici destekliyorsa düzenlenebilir kontrol açılır. `css`/`javascript` eski tanımlarda korunur, panelde kod editörü açılmaz. Bu eşleme tablodaki prop satırlarını tamamlar; hiçbir şema anahtarını silmez.

**Kalımayan/kullanılmayan durumlar:** `editableGrid` Kayıt sayfa içi `lines` yerinde kalıpta kullanılmaz; “Satır tablosu burada salt-okunur `dataTable` olur; düzenlenebilir satırlar pencere içine taşınır.” Belge'de `editableGrid` tümüyle kullanılmaz; “Belge satırları ve hesaplar model tarafından üretilir.” Belge'de `customFieldsBlock` kullanılmaz; “Belge modelinin alan listesi dışında dinamik özel alan bloğu yok.” `documentFields`, `documentLines`, `documentSummary` Kayıt kalıbında kullanılmaz; belge modeli olmadan çizilemez. `recordHeader` Belge kalıbında kullanılmaz; belge başlığı/özeti modelden gelir. Her kısıtlı prop gelişmiş panelde kalır ve gerekçe etiketiyle “Bu kalıpta kullanılmıyor” gösterir.

### Sayfa düzeyi ayar kapsamı

| Ayar | Yeni panel yeri | Kontrol / doğrulama |
|---|---|---|
| Sayfa adı | Sayfa ayarları › Kimlik | metin; zorunlu; 1–80 karakter; boş hata “Sayfa adı gerekli.” |
| Sayfa kodu | Sayfa ayarları › Kimlik | metin; benzersiz; harf/rakam/tire; kod yönlendirme kuralları |
| Kalıp | Sayfa ayarları › Yapı | segment Kayıt kartı/Belge; seçimden sonra zorunlu yerleşim özeti |
| Liste özeti | Sayfa ayarları › Kayıt özeti | veri seçici; Kayıt kalıbında `recordHeader` bileşeninden gelir; ayrı sayfa ayarı yok |
| Kayıt kaynağı | Sayfa ayarları › Veri | Veri seçici; Kayıt özeti/alan değerleri için okuma sorgusu; kayıtta zorunlu değil, seçilirse read olmalı |
| Kaydetme akışı | Sayfa ayarları › Kaydetme | sıralanabilir yazma sorgusu listesi; kayıt/özel alan/grid bağları doğrulanır; akışsız sayfada kaydet düğmesi gösterilmez |

## Sayım ve doğrulama

Kapsam, Kayıt/Belge başlığı dahil **17 tür/alt türü** kapsar: `recordHeader`, `formCard`, yedi ayrı `input` alt türü, `tabs`, `editableGrid`, `customFieldsBlock`, Kayıt `dataTable`, `documentFields`, `documentLines`, `documentSummary`, Kayıt notu (`text`). Sözlükte **139 adlandırılmış prop eşlemesi** bulunur; input ortak prop ailesi ayrı alt kartlarda yinelenebilir. Sayfa metadata'sı bu bileşen prop toplamına dahil değildir. Ortak şema sunum props da açıkça Gelişmiş › Uyumluluk'a eşlendi.

**Kapsanmayan prop: 0.** Şema prop adlarının her biri ya kullanıcı alanına ya Gelişmiş'e, ya da yukarıdaki kalıp kullanılamaz gerekçesine eşlenmiştir. `autoId` yalnız uygun input tipinde gösterilir; geçersiz kombinasyonda silinmez, gelişmiş uyarı olarak korunur. `documentSummary` için şema izinli alanlar yalnız `slot`, `vatBreakdown`, `activity`.

## Açık sorular

1. Belge `documentSummary.activity` ERP çiziminde işlem geçmişi mi, belge olay özeti mi olarak adlandırılmalı? Şema yalnız bayrak sağlıyor; gerçek kullanım örneklerinde alanın tüm işlevi belgelenmiyor.
2. `documentLines.density` için çizici kabul ettiği tam enum değerleri dışarıdan doğrulanmalı; panel seçeneklerini belge standardı örnekleri ile birebir eşlemek gerekir.
3. Sayfa adı/kodu doğrulama sınırları Studio metadata modelindedir; bu teslimde istemci/metadata akışından doğrulanmış değildir.
