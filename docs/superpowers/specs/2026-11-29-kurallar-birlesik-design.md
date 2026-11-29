# Kurallar ekranı birleşimi — tasarım notu

Tarih: 2026-11-29  
Durum: Taslak; arayüz önerisi [23-kurallar-birlesik.html](../../design-proposals/studio-sadelestirme/23-kurallar-birlesik.html)

## Sorun

Studio'da belge geçiş kuralları, olay/koşul tabanlı iş kuralları ve bu kuralların başlattığı iş akışları ayrı ekranlarda düzenleniyor. Aynı kavramın tetikleyicisi ile çalıştırdığı akış farklı kayıtlarda ve farklı ekranlarda kaldığı için ilişkiyi takip etmek zorlaşıyor. Belge kuralları ekranı şu an yalnızca satış siparişinin `Onayla` geçişine ait; diğer belgeler seçicide yakında olarak gösteriliyor.

Önceki taramadaki kullanılabilirlik sorunları taslakta giderildi: sistem temalı belge seçicisi, her belgede bir kez gösterilen kural sayısı, SVG simgeler, tek satırda kalan etiketler ve gerekçesi görünen pasif Yayınla/Geçmiş. Pasif butonların nedeni `title` ve erişilebilir açıklamayla belirtiliyor. Boş belge, boş onay zinciri ve belgeye bağlı olmayan Genel görünümü ayrıca çizildi.

## Kararlar

- Studio'da tek **Kurallar** ekranı ve belge listesi kullanılır. Belge bağlamı soldan seçilir; belge kaydına bağlı olmayan olaylar **Genel** altında kalır.
- Belgeye bağlı **Onay** bölümü yalnız belge motorunun geçişi ve çekirdek kontrolleriyle başlar; belge adımları ile danışman onay adımları ayrımı korunur. Karar kişileri/rolleri açık yazılır.
- **Otomatik kurallar** satırı olay + koşul + çalıştırılan akış bilgisini beraber gösterir. Akış düzenleyici sağ panelde açılır; adımlar orada düzenlenir. İş akışları kataloğu ayrı ekran yerine aynı düzenleme bağlamına taşınır.
- **Dene**, deneme girdisi ve değerlendirme çıktısını aynı yerde gösterir. Belge kurallarının bugünkü `try` davranışı gibi yazma yapmayan bir önizlemedir.
- Taslak/Yayında sürümü, Yayınla ve Geçmiş ekran üst bilgisinde kalır. Salt okunur yetki tüm içeriği görünür bırakır; yazma kontrollerini kaldırır.
- Tasarım, 19 ve 20a/20b taslaklarının SVG çizgi simgelerini ve `studio-reference.css` açık Studio değişkenlerini izler.

## Koddan çıkarılan modeller

| Alan | Mevcut model | Mevcut yaşam döngüsü |
|---|---|---|
| Belge kuralı | `DocumentRule`: `code`, sıra, etkinlik, koşulsuz/alan/işleç/değer, `approval / warn / block`, `approverUserIds`, mesaj. `TenantDocumentRuleSet`: belge, geçiş, sürüm, durum, JSON kural listesi ve zaman bilgileri. | Sipariş onay kuralı bir arada taslak olarak kaydedilir; yayın bir önceki seti arşivler. Aynı anda en fazla bir taslak ve yayımlı sürüm. En çok 20 kural, bir onay kuralında 1–5 kişi. Birden çok eşleşen onay kuralı sıra ile tek karar akışına birleşir. |
| İş kuralı | `Rule`: kimlik/kod/ad/açıklama, `trigger`, koşul listesi (`field/operator/value`), `workflowCode`, sürüm ve durum. `Evaluation`: eşleşme, akış örneği kimliği ve ayrıntılar. | Taslak düzenlenir; tetikleyici başına yalnız bir yayımlı kural vardır. Yayın önceki aynı tetikleyiciyi arşivler. Yayın için seçilen akışın yayımlanmış olması gerekir. |
| İş akışı | `WorkflowDefinition`: kod/ad/açıklama/sürüm/durum ve sıralı `steps` (`name`, `approverRole`; API şeması ayrıca isteğe bağlı kişi listesi taşıyabilir). `WorkflowInstance`: tanım sürümü anlık görüntüsü, konu türü/kimliği/başlığı, bağlam, mevcut adım, başlatan, kararlar. | Tanım taslak düzenlenip ayrıca yayımlanır. Kural yalnız yayımlanmış akışa referans verir. Çalışan örneğin adımları başlangıç anında kopyalanır. Sistemce yönetilen `belge-kurali-*` akışları normal katalogdan düzenlenemez.

### Olayların belgeyle ilişkisi

`TenantBusinessRuleEngine.SupportedTriggers` ve `BusinessRuleEndpoints` çağrıları:

| Tetikleyici | Bağlı kayıt | Birleşik ekrandaki yeri |
|---|---|---|
| `sales-quote.accepted` — Satış teklifi kabul edildi | Satış teklifi; kabul edilince siparişe dönüşümden önce değerlendirilir | Satış teklifi |
| `purchase-order.created` — Satın alma siparişi oluşturuldu | Satın alma siparişi | Satın alma siparişi |
| `purchase-request.submitted` — Satın alma talebi gönderildi | Satın alma talebi | Satın alma talebi |
| `project.task-completed` — Proje görevi tamamlandı | Proje görevi, belge değil görev kaydı | Genel; ilgili kayıt türü “Proje görevi” filtresi/etiketiyle belirtilir |
| `custom-form.submitted` — Özel form gönderildi | Form gönderimi, belge modeli değil | Genel; form kodu/adı gösterilir |

Şu an satış siparişine özel belge kuralı `/api/document-rules/satis.siparis/onayla` ile çalışır; bu, olay kataloğundaki bir iş kuralı tetikleyicisi değildir. Diğer sipariş/teklif/fatura/irsaliye geçişlerinin belge kuralı API modeli henüz yoktur. Ekranda gösterilen satış faturası, irsaliye ve belge sayıları tasarım yer tutucusudur; gerçek kural sayıları API modelinden yüklenmeli, uygulama öncesi sayım yapılmadan örnekler canlı veri gibi sunulmamalıdır.

Genel iş akışları ayrıca doğrudan başlatılabilir (`POST /api/workflows/definitions/{id}/instances`); bunlar kural/tetikleyici olmadan başlatılabildiği için Genel'e aittir. Bunların var olan örnekleri belge sayılmaz ve belge kural sayısına eklenmemelidir. Özel form ve proje görevi tetikleyicileri de satış/satın alma belgelerine yanlış bağlanmamalıdır.

## API eşlemesi

| Amaç | Mevcut API |
|---|---|
| Belge kural seti oku | `GET /api/document-rules/satis.siparis/onayla` → alanlar, işleçler, taslak/yayımlı set ve geçmiş |
| Belge kural taslağı kaydet | `PUT /api/document-rules/satis.siparis/onayla/draft` → `rules`, `expectedUpdatedAt`, `expectDraft` |
| Belge kurallarını yayımla | `POST /api/document-rules/satis.siparis/onayla/publish` → `expectedUpdatedAt` |
| Belge kuralını dene / onaylayıcıları getir | `POST /api/document-rules/satis.siparis/onayla/try`; `GET /api/document-rules/people` |
| İş kuralları ve olay kataloğu | `GET /api/business-rules/`, `GET /api/business-rules/catalog` |
| İş kuralı oluştur/düzenle/yayımla/taslağa al | `POST /api/business-rules/`, `PUT /api/business-rules/{id}`, `POST /api/business-rules/{id}/publish`, `POST /api/business-rules/{id}/draft` |
| İş kuralı değerlendirme geçmişi | `GET /api/business-rules/evaluations` |
| İş akışı tanımları ve örnekleri | `GET /api/workflows/definitions`, `GET /api/workflows/instances` |
| İş akışı oluştur/düzenle/yayımla/taslağa al | `POST /api/workflows/definitions`, `PUT /api/workflows/definitions/{id}`, `POST /api/workflows/definitions/{id}/publish`, `POST /api/workflows/definitions/{id}/draft` |
| Akış başlat/karar ver | `POST /api/workflows/definitions/{id}/instances`, `POST /api/workflows/instances/{id}/decision` |

### Tek ekran sunucu değişmeden yapılabilir mi?

Salt okunur birleştirilmiş katalog ve her tür kaydı kendi API'sine kaydeden arayüz, birden fazla çağrıyla sunucu değişmeden yapılabilir. Ancak tek **taslak**, tek **Yayınla** ve kuralla akışın birlikte tutarlı yayımlanması mevcut uçlarla garanti edilemez: belge kuralı, iş kuralı ve akış ayrı sürüm/durum ve yayın işlemlerine sahiptir. İş kuralı `workflowCode` ile yalnız yayımlanmış akışı seçer. Akışı önce yayımlayıp sonra kuralı yayımlamak arada kullanılabilir bir akış bırakır; tersi durumda yayın başarısız olabilir. Bu yüzden birleşik ekran görünümünü frontend'de prototiplemek mümkün, birleşik yayın semantiği için sunucu eklemesi gerekir.

Önerilen ekleme: bileşik kaynak (`GET /api/studio/rules` gibi) belge kataloğu, belge onay setleri, olaylar, akış tanımları, etkin bağlar, yetenekler ve sürümleri tek yanıtla döndürsün. Bileşik taslak kaydetme/yayınlama endpoint'i doğrulamaları ve beklenen sürüm karşılaştırmasını tek transaction içinde yapsın; yayımlanacak akışları önce tanım kimliği/sürümüyle sabitlesin, ardından bağlı kural ve belge setlerini tek atomik işlemle etkinleştirsin. `Dene` için olay/koşul ve akış simülasyonunu yazmasız sağlayan bir endpoint gerekir; belge kuralı `try` mevcutken iş kuralı için eşdeğer genel deneme ucu yoktur. Geçmiş görünümü belge rule set geçmişi, iş kuralı sürümleri, akış sürümleri ve değerlendirme olaylarını kaynak ve zaman damgasıyla birleştirmelidir.

## İzinler ve görünürlük

- Kaynak izin kataloglarında `erp.document-rules`, `erp.business-rules` ve `erp.workflows` için `read/create/update/delete/execute` eylemleri tanımlı.
- İş kuralı ve iş akışı endpoint'leri `IPlatformPermissionAuthorizer` ile eylem izni kontrol ediyor. Tanımların okunmasında yalnız okuma izni olan kullanıcıya yayımlanmış kayıtlar veriliyor; taslaklar gizleniyor. Oluşturma `create`, güncelleme `update`, yayımlama `execute` izni istiyor. Bazı tanım düzenleyicileri UI'da yalnız `TenantAdmin` rolüne açılmış; API'nin izin politikası ayrıca uygulanıyor.
- Belge kuralı uçları `MapGroup("/api/document-rules").RequireAuthorization()` ile varsayılan politikaya bağlı; bu politika `PermissionRequirement` üzerinden izin kataloğundaki `erp.document-rules` kaynağını rota ve yönteme göre sunucuda denetler (doğrulandı, 2026-11-29). Birleşik ekranda yalnız arayüzün düğmeleri gizlemesi için kaynak başına yetenek bilgisi (`capabilities`) gerekir; yetki denetimi sunucuda zaten vardır.
- `read` varsa ekranı görüntüle. Her kaynak için yazma, deneme ve yayınlama eylemlerini ayrı yetenek bayraklarıyla denetle. Kaynaklardan biri okunamıyorsa diğer yetkili kaynakları göstermeye devam et, erişilemeyen bölümü açıklamayla belirt. İş akışı karar izinleri, tasarım zamanı tanım izinlerinden ayrı kalır.

## Sorunlar / karar gerektiren noktalar

1. Belge kurallarının `Onay` adımları ile otomatik olay kuralları aynı “kural sayısı”na dahil mi? Taslak, sayacı açıkça **kural kaydı** olarak tanımlar; sistemin salt okunur çekirdek kontrollerini saymaz. Kişi etiketleri de mevcut iş akışı adımındaki rol tabanlı atamayı, belge kuralındaki kişi kimlikli atamadan ayırmalı.
2. Özel form gönderimleri “Genel”de kalmalı mı, yoksa her yayımlanmış form Genel altında alt kaynak olarak listelenmeli mi? Şimdilik Genel altında.
3. Bileşik yayın endpoint'i ilk geçişte yalnız bir türün taslağını mı atomik yayımlasın, yoksa kural + akış + belge onay setini sürüme bağlı bir bütün olarak mı yayımlasın? Öneri, yalnız birbirine bağlı değişiklikleri atomik yayımlayan sürüm paketi.

## Uygulama sınırı

Bu teslim yalnızca HTML etkileşimli taslak ve bu nottur. Ürün kodu veya API değişikliği içermez. Taslakta örnek satırlar görsel anlatım içindir; mevcut API kapsamını ve gerçek kayıt sayısını temsil ettiği varsayılmamalıdır.

## Kararlar (2026-11-29, kullanıcının "onay isteme, tüm planı uygula" talimatıyla)

1. Kural sayacı yalnız kullanıcının tanımladığı kural kayıtlarını sayar (onay kuralları + otomatik kurallar); sistemin salt okunur çekirdek kontrolleri sayılmaz.
2. Özel form gönderimleri ve belgeye bağlı olmayan akışlar "Genel" altında tek listede kalır.
3. İlk sürümde her tür kendi taslağını yayımlar (mevcut uçlar); birleşik atomik yayın paketi sonraki adım. Sunucuya yalnız salt okunur `GET /api/rules/overview` (belge başına sayılar + yetenekler) eklenir.
