# Sektör profilleri: mevcut uyum ve öneri

## Mevcut uyum

Nexora şu an yatay, çok kiracılı bir ERP çekirdeğine sahip. Depo/stok, satış-satınalma, finans, üretim, CRM, İK, dış ticaret ve duran varlık alanları API ve web arayüzünde yer alıyor (`src/Hosts/AIERP.Api/Program.cs`, `*Endpoints.cs`; `frontend/erp-web/src`). Aşağıdaki uyum değerlendirmesi, görülen modül ve akış kapsamına göredir; yerel mevzuat veya sektör sertifikasyonu anlamına gelmez.

| Sektör | Bugünkü uyum | Kanıta dayalı sınır |
|---|---|---|
| Üretim | Yüksek temel uyum | Ürün reçetesi, rota, iş merkezi, kapasite, MRP ve üretim emri akışları var (`ManufacturingEndpoints.cs`). APS/ileri çizelgeleme veya makine bağlantısı kapsamı doğrulanmadı. |
| Toptan ticaret ve dağıtım | Yüksek temel uyum | Cari, stok/depo, satış, satınalma, teslimat, fatura ve stok maliyeti akışları mevcut (`Program.cs`, `Sales*Endpoints.cs`, `Stock*Endpoints.cs`). Sektöre özel WMS/rota optimizasyonu doğrulanmadı. |
| Profesyonel hizmetler | Orta | Cari, satış, finans, CRM ve İK modülleri mevcut. Proje, zaman çizelgesi ve proje kârlılığı uçtan uca alanları bu incelemede bulunmadı. |
| Gıda ve izlenebilir üretim | Orta | Stok/üretim ve lot-seri izleme alanları mevcut (`Entities.cs`, `ManufacturingEndpoints.cs`). Gıda mevzuatı, kalite laboratuvarı, reçete besin/alergen yönetimi ve geri çağırma uygunluğu doğrulanmadı. |
| İnşaat ve taahhüt | Düşük-orta | Finans, satınalma, stok ve duran varlık temeli kullanılabilir. Proje/şantiye bütçesi, hakediş, metraj ve taşeron yönetimi bu incelemede bulunmadı. |
| Sağlık, kamu ve yoğun düzenlemeli alanlar | Düşük/doğrulanmamış | Genel ERP modülleri var; sektörel mevzuat, klinik süreç, kamu muhasebesi veya düzenleyici raporlama uygunluğu kanıtlanmadı. |

## Bugün parametrelenebilen parçalar

- **Modüller:** imzalı katalog sürümü tenant için etkinleştirilebilir; manifest bağımlılıkları ve yetkiler denetlenir (`Program.cs`, `TenantModuleActivation`, `ModuleSDK`). Bu, yerleşik ERP modüllerinin tümünü tek tek kapatan bir sektör profili olduğunu tek başına göstermez.
- **Menü:** yerleşik ekranların tenant bazında sıralama/görünürlük düzeni ve tenant özel menü girdileri saklanır (`TenantStandardMenuLayout`, `TenantCustomMenuEntry`, `TenantScreenViewEndpoints.cs`, `CustomMenuEndpoints.cs`).
- **Özel alanlar ve formlar:** çeşitli iş kayıtları için tipli özel alan tanımları/değerleri ve sürüm geçmişleri bulunur (`Entities.cs`, `CustomField*Endpoints.cs`). Ayrıca JSON alan tanımlı, taslak/yayın ve revizyon akışlı tenant özel formları vardır (`TenantCustomFormDefinition`, `CustomFormEndpoints.cs`). Her iş kaydının özel alanı desteklediği doğrulanmadı.
- **Ekran/standart ayarları:** tenant ekran görünümleri taslak, yayın, geçmiş ve geri alma ile yönetilir (`TenantScreenViewEndpoints.cs`, `TenantScreenView`). Bu özellik izin verilen liste/ızgara düzeni alanları içindir; tüm standart formların alan ve davranışları değiştirilebilir sonucu çıkarılamaz. `TenantCustomPage` ayrı bir low-code sayfa mekanizmasıdır; güvenli izin listeleri ve sürümleme ile çalışır.
- **Hesap planı:** firma kapsamlı hesap kodu/adı, hesap türü, normal bakiye ve finansal tablo sınıflandırmaları modellenmiştir (`LedgerAccount`, `LedgerAccountMapping`, `TenantDbContext.cs`, `FinanceSystemPageEndpoints.cs`). Sektöre göre hazır hesap planı seçme/paketleme akışı bulunmadı.
- **Tanımlar ve kurallar:** kurulum aileleri/iş merkezi kuralları, iş akışı ve iş kuralı tanımları gibi kiracı kapsamlı parametreler vardır (`ManufacturingEndpoints.cs`, `TenantWorkflowDefinition`, `TenantBusinessRuleDefinition`). Bunlar tek bir sektör kataloğu altında paketlenmiş görünmüyor.

## Öneri: şirket açılışında sektör profili paketi

İlk firma oluşturma adımında opsiyonel bir profil seçilsin: ör. Genel, Üretim, Dağıtım, Hizmet. Profil bir **kurulum paketi** olsun; ayrı bir kod dalı veya tenant'a özel davranış çatallaması olmasın. İçerik, türlenmiş ve sürümlü bir manifestte şu blokları taşısın:

1. Profil kodu/sürümü, açıklama ve uyumluluk aralığı.
2. Varsayılan modül etkinleştirmeleri ve gerekli bağımlılıklar.
3. Menü sırası, görünürlük ve başlangıç sayfaları.
4. İzin verilen özel alan/form ve liste görünümü başlangıçları.
5. Hesap planı ve hesap eşleme başlangıç verileri.
6. Profilin oluşturduğu kayıtların kaynağı/sürümü, tekrar uygulama politikası ve önizleme özeti.

Seçim firma oluşturulurken kaydedilsin; paket önce önizlensin, sonra tek işlem/yeniden denenebilir kurulumla tenant verisine kopyalansın. Sonraki paket sürümü mevcut müşteri düzenlemelerini sessizce ezmemeli; fark raporu ve açık yükseltme adımı gerektirmeli. İmza, bütünlük, yetki ve modül etkinleştirmedeki mevcut kontroller bu kurulum akışında da korunmalı.

**Açık boşluklar:** sektör/profil seçimi ve profil paketi şeması bu incelemede bulunmadı; şirket açılışı bu seçimle modül, hesap planı ve ekran/form ayarlarını tek seferde uygulamıyor. Modül katalogu mevcut olsa da finansal ve ekran yapılandırmalarının aynı sürümlü paketten atomik ve güvenli biçimde kurulması gösterilmedi. Yerel sektör mevzuatı, her modülün gerçek üretim kapsamı, lisans/tier politikası ve mevcut tenant'lara geriye dönük uygulama gereksinimleri ayrıca doğrulanmalı.

## Efor tahmini

Kod tabanını değiştirmeden hazırlanmış kaba geliştirme tahmini; bir geliştirici, mevcut API/UI kalıpları ve entegrasyon dahil, **1–2 haftalık keşif + temel profil akışı için 4–7 mühendis-hafta**. Profil manifesti/şeması, doğrulama ve önizleme 1–2 hf; firma oluşturma ve idempotent kurulum 1–2 hf; modül/menü/alan/form/hesap planı paketleme ve fark/güncelleme akışı 2–3 hf. Çoklu başlangıç profilleri, mevcut tenant'lara yükseltme ve mevzuat bazlı sektör içerikleri bu tahmine dahil değil; gerçek planlama öncesi doğrulanmalı.
