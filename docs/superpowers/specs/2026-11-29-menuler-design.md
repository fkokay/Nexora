# Studio Menüler sadeleştirme tasarımı

Tarih: 2026-11-29  
Durum: Taslak / ürün kodu değişmedi  
Ekran taslağı: [`24-menuler.html`](../../design-proposals/studio-sadelestirme/24-menuler.html)

## Sorunlar

- `CustomMenusPage` tek ekranda ayrı amaçlı iki editörü birleştiriyor: standart ERP menü ad/sıra düzeni ve firma özel kısayol CRUD işlemleri. Standart editör üstte, özel kısayol formu/listesi/inceleyicisi altta ve yan yana; hangi düzenlemenin ERP menüsünde neyi etkilediği anlaşılmıyor.
- Sayfa başlığı, `TENANT UYARLAMA` etiketi ve 30 kısayol sayacı aynı bilgiyi tekrarlıyor. Özet kartları (“özel kısayol”, “kullanılabilir alan”, “ERP hedefi”) eyleme dönük bağlam vermiyor; 0/30 sayısı hem üstte hem kartlarda yineleniyor.
- `custom-menus.css` 9–11 px yardımcı metinler ve dar kartlar kullanıyor. Liste `max-height: calc(100vh - 230px)` ile kendi içinde kayıyor; sayfa da kaydığı için iç içe kaydırma oluşuyor.
- Seçili özel kayıt inceleyicisi kod, hedef anahtarı ve sıra numarasını tekrar sunuyor; asıl kullanıcı kararları (ERP’de nasıl görünür, kim görür, sayfaya/role erişimi) görünmüyor.
- “Mevcut ERP menüleri” adı gerçekte yanıltıcı: standart katalogdaki modül/sayfa adları ile firma özel kısayolları ayrı kaynaklardan geliyor. “Standart menü” sıralaması var olan alt menüde uygulanmıyor (ayrıntı aşağıda).

## Mevcut davranış ve veri modeli

### Standart modül menüsü

- Kaynak katalog `frontend/erp-web/src/shell/moduleMenus.ts`: `railId`, iki dilli modül adı ve sayfa anahtarları. `WorkspaceSubNav` (`frontend/erp-web/src/shell/WorkspaceSubNav.tsx`) mevcut sayfanın modülünü seçiyor; alt menü satırlarını bu sabit `menu.pages` listesinden çıkarıyor. `SUBROUTE_PARENTS` ile oluşturma/düzenleme rotaları ayrı satır olarak gizleniyor ve ana sayfayı etkin tutuyor.
- İkon rayı `shell/railItems.ts` ile ayrı bir katman. Ray sırası/gizliliği kullanıcıya özeldir; `/api/user-preferences/workspace-rail` üzerinden kullanıcının `orderedPageIds` ve `hiddenPageIds` tercihleri kaydedilir. Firma menü düzenlemesi bu kişisel rayı değiştirmemelidir.
- `GET /api/custom-menus/standard/` standart katalogdaki bütün sayfaları, varsayılan ad/grup ve firma özel adla döndürür. `PUT` bütün katalog öğelerini eksiksiz bekler; her öğede `page` ve opsiyonel `label` saklar, revizyon kontrolü ve audit uygular. Gizlilik alanı yoktur; grup değişikliği veya modül grupları arasında taşıma yoktur.
- `frontend/erp-web/src/App.tsx` bu endpoint’i açılışta/odaklanınca alır. Firma adı ve sırasını global arama sonuçlarına uygular; sıralama mevcut açıklama/grup içinde kalır. `WorkspaceSubNav` ise sabit `moduleMenus` sırasını çizer ve `pageLabels` üzerinden sadece görünen adı alır. Bu nedenle bugünkü API’deki “sıralama” firma alt menüsünün gerçek sırasını değiştirmiyor; yalnız global arama sırasını etkiliyor. Bu davranış ekranı uygularken açıkça düzeltilmeli.
- `StandardMenuEndpoints.Catalog` ve `moduleMenus.ts` sayfa/grup tanımları ayrı kopyalardır ve birebir hizalı değildir (ör. API’nin “Platform”, “Satış & cari”, “Platform Uyarlama” katalog grupları mevcut ray/modül ağacının grupları değildir). Yeni düzen tek ortak menü ağacını kaynak kabul etmeli.

### Firma özel kısayolları

- `GET /api/custom-menus/` kayıtları sıra numarasına göre verir; `GET /targets` sabit ERP hedeflerini ve yayımlanmış, arşivlenmemiş firma özel sayfalarını listeler. Sadece katalogdaki güvenli hedeflere link verilebilir.
- `POST /api/custom-menus/` ekler; `PUT /api/custom-menus/{id}` kod, görünen ad ve hedefi değiştirir; `DELETE` siler; `PUT /api/custom-menus/order` tüm firma kayıtlarının sırasını değiştirir. En çok 30 kayıt vardır. İşlemler anında kaydedilir, taslak/yayın akışı yoktur.
- ERP `WorkspaceSubNav` özel sayfaları modül alt menüsünün “Özel” bölümünde gösterir. İsim hedeften bağımsızdır; simge, rol hedefi veya gizlilik alanı yoktur. Özel sayfa hedefi için sayfa görünürlük hakkı olmayan kullanıcıya kayıt listede dönmez. Diğer hedefler tüm firma menü yetkisine sahip kullanıcılara gösterilir.
- Arayüz sayaçta `{entryCount} / 30 özel kısayol` ve KPI kartlarında tekrar sayım gösterir; bu teknik limitin nedenini veya sıradaki adımı anlatmaz.

### İzinler

- Endpoint’ler oturum ister ve `erp.custom-menus` kaynağında `read`, `create`, `update`, `delete` eylemleri için `IPlatformPermissionAuthorizer` kararı verir. Standart menü okuması `read`, kaydı `update`; özel kayıt oluşturma/silme/sıralama/düzenleme de ilgili eylemleri ister. İzin kararları tenant kapsamındadır.
- Studio sayfası `role === "TenantAdmin"` koşuluyla yazma arayüzünü açıyor; API yine kaynak/eylem izin denetimini uygular. Özel kayıt hedefinde ayrıca özel sayfa görüntüleme hakkı kontrolü bulunur. Tasarımda “her kullanıcı menüyü görür” kuralı ile hedef sayfayı açma izni birbirinden ayrılmalıdır.

## Tasarım kararları

- 1440 × 900 Studio açık tema çerçevesi; `studio-reference.css` ile aynı `--ns-*` renk ailesi, 19/23 taslaklarıyla aynı ince çizgili panel, küçük inline SVG ve sınırlı vurgu kullanımı.
- Tek hiyerarşi: modül grupları → sayfalar. Solda ERP’deki ray ve açık modül alt menüsünün firma görünümündeki önizlemesi; ortada filtrelenebilir, sürükle-sıralı ağaç; sağda seçili öğe ayarları. Her panel kendi başlığına sahip, sayfa başlığı bir kez görünür.
- Ağaç satırında göz görünür/gizli durumunu; satır içi ad ise yeniden adlandırmayı ifade eder. Varsayılan adla aynı değer için rozet yoktur. Standart addan farklı ad “Değiştirildi” rozetini ve satır düzeyinde “Standarda dön” eylemini gösterir.
- Sağ panel öğe bağlamında görünen ad, simge, hedef sayfa, rol/kimlerin göreceği ve “Özel menülere ekle” seçeneğini sunar. 30 sınırı yalnız kısayol etkinleştirme kontrolünde, `n / 30` olarak bir kez görünür.
- Üst eylemler: “Özel sayfa ekle”, “Standarda sıfırla”. Başlık alanında taslak/yayın durumu ve “Yayınla” bulunur. Kullanıcı değişiklikleri firma genelinde anında uygulandığı sanısına kapılmamalı; yayın öncesi taslak olarak gösterilir.
- Boş durum, yükleme hatası ve izin yok durumları taslakta ayrı ekran durumlarıdır. İzin yok ekranı içeriği ve yazma eylemlerini gizler; boş durum hata değildir ve ekleme/standarda dönme yolu sunar.

## Mevcut API’ye eşleme ve gereken değişiklikler

| Tasarım davranışı | Bugünkü eşleme | Açık ihtiyaç |
| --- | --- | --- |
| Standart adları yükleme / değiştirme | `GET/PUT /api/custom-menus/standard/` (`page`, `label`, `expectedRevision`) | Kullanılabilir; API’de grup/sıra katalog verisi `moduleMenus.ts` ile ortaklaştırılmalı. |
| Standart ada dön | `label: null` mevcut PUT ile mümkün | Satır düzeyinde tek öğeyi sıfırlayan mutation yok; bütün öğe listesini PUT etmek veya küçük reset endpoint’i eklemek. |
| Standart sayfayı gizleme/gösterme | Mevcut standart şema gizlilik tutmuyor. Kullanıcı rayındaki gizlilik farklı kişisel tercih. | Sunucu modeli/endpoint şeması ve ERP gezinme tüketicileri `visible` alanını desteklemeli. |
| Standart modül içi sayfa sırası | API sırası saklıyor; ERP `WorkspaceSubNav` sabit `moduleMenus` sırası çiziyor | ERP alt menü ve arama aynı yayımlanmış ağaç sırasını tüketmeli. Modüller arası sıralama da ürün kararıyla kapsama alınmalı. |
| Özel sayfa ekleme/hedef seçimi | `GET /targets`; CRUD yalnız yayımlanmış özel sayfa kodunu hedefleyebilir | Yeni sayfa oluşturma/yayınlama mevcut özel sayfa akışına yönlendirilebilir; menü taslağına ekleme ayrıca kaydedilmeli. |
| Kısayol ekle/sıra/sil | `POST/PUT/DELETE /api/custom-menus/`, `/order` | Mevcut mutasyonlar anında kaydedilir. Taslak/Yayınla için değişiklikleri staging’de tutan menü sürümlemesi veya Studio taslak API’si ve yayın endpoint’i gerekli. |
| Simge seçme | Özel menü kaydında simge alanı yok | Simge anahtarı model/API ve ERP renderer’ında whitelist eşlemesi gerektirir; serbest SVG kabul edilmemeli. |
| Rol/kullanıcı hedefleme | Menü kaydında görünürlük/rol alanı yok | Sunucuda menü görünürlük kuralı saklanmalı ve listeleme + hedef sayfa erişimiyle birlikte enforce edilmeli. Yalnız UI filtrelemesi güvenlik değildir. |
| Yetki yok / okuma / yazma | `erp.custom-menus` read/create/update/delete authorizer; Studio yazma kontrolleri TenantAdmin rolü | Yetki etiketi arayüze net dilde çevrilmeli; yayımlama için izin eylemi ayrıca belirlenmeli. |
| Standarta sıfırla | Endpoint’te bütün öğelerin varsayılan ad/sıra/görünürlüğünü tek hamlede sıfırlayan eylem yok | Mevcut katalog varsayılanlarını kullanan reset mutation’ı; taslakta önizleme ve yayın öncesi onay durumu gerekli. |

### Yayın modeli notu

Standart menü düzeni `TenantStandardMenuLayout` ve özel kısayollar `TenantCustomMenuEntry` halinde ayrı saklanıyor; hiçbirinde bu alan için taslak/yayın ayrımı yok. İstenen başlık ve yayın akışı gerçek ürün davranışı olacaksa her iki veri kümesini kapsayan tek tenant menü taslağı/yayımlanmış sürümü gerekir. Başka tenant özelleştirmelerindeki paket/snapshot API’sine bağlamak mümkün olabilir; fakat mevcut kod menü için bu paketten atomik yayın yapıldığını göstermiyor. Sunucu tarafı sürümleme gerekli kabul edilmiştir.

## Açık sorular

1. Gizlilik ve rol filtresi firma genelindeki alt menüye mi uygulanmalı, yoksa var olan kullanıcıya özel ikon rayı tercihi gibi kişisel menüde mi tutulmalı? Bu taslak firma alt menüsünü varsayıyor.
2. “Özel sayfa ekle” menüye yalnız yayımlanmış sayfayı mı eklesin, yoksa aynı akış içinde yeni özel sayfa oluşturup sonra hedeflesin mi? Taslak yayımlanmış sayfaya bağlamayı varsayıyor.
3. Firma özel kısayolları ile standart sayfa ad/sıra/görünürlüğü tek sürümde mi yayımlanmalı? Taslak atomik, tek “Yayınla” sürümünü varsayıyor.

## Kararlar (2026-11-29, "onay isteme" talimatıyla)
1. Gizlilik firma genelindeki alt menüye uygulanır (kişisel ray tercihi ayrı kalır).
2. "Özel sayfa ekle" yalnız yayımlanmış sayfaya bağlar.
3. Aşama 1: yeni ekran mevcut uçlarla anında kaydeder (ad, sıra, kısayol) + standart sayfa gizle/göster (mevcut düzen kaydına eklenebiliyorsa migration'sız; değilse yalnız ekleme yapan migration). Aşama 2 (ayrı iş): rol hedefleme (sunucuda enforce) ve atomik taslak/yayın sürümü.
