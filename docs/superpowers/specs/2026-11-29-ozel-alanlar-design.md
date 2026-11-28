# Studio özel alanlar tasarım notu

## Sorunlar

- Özel alan tanımlama akışı ERP sayfalarında dağınık; danışman tanım düzenleme ile sayfa yerleşimi arasında gidip geliyor.
- Studio “Veri modelleri” bugün özel alanları değil, `custom-data` API’sindeki tenant mantıksal modellerini ve kayıtlarını yönetiyor. İki kavram aynı başlık altında birbirine karışmamalı.
- Sayfa tasarımcısındaki Özel alan bloğunun kaynak ve kullanım bağlamı, alan tanımına doğrudan geçiş sunmuyor.

## Karar

- Alan tanımları Studio’da **Veri modelleri › Özel alanlar** ekranında yönetilir. Ekran kayıt türü listesi, seçili türe ait sıralanabilir alan tablosu, ekle/düzenle paneli ve tanım geçmişi sunar.
- Sayfa tasarımcısında Özel alan bloğunun sağ panelindeki **Alanları yönet** bağlantısı aynı ekranı bloktaki kayıt türü filtresiyle açar.
- ERP’deki **Alan tanımla** düğmesi kaldırılır. ERP kayıt kartında alan değerleri görünür ve girilir; tanım düzenlenmez.
- Taslak, 19-stok-kartlari-sablon.html dilini ve 1440 Studio çerçevesini (rail 56 px, sol panel 260 px, içerik alanı) hedefler. İstenen 19 numaralı kaynak bu çalışma ağacında bulunmadı; mevcut 17-ozel-alan-satir-tablosu.html görsel dil referansı olarak incelendi.

## Mevcut backend

- `AIERP.Api` içinde müşteri, stok kartı, depo, satış teklifi, satış siparişi, satış faturası, satın alma talebi, tedarikçi teklifi, satın alma siparişi ve mal kabul için özel alan tanım/değer uçları bulunuyor.
- Domain tanımları her kayıt türü için ayrı Definition, DefinitionRevision, Value ve ValueRevision entity’leri. Tanımda kod, etiket, `CustomFieldDataType`, `MaxLength`, sürüm, zorunlu ve aktiflik bulunuyor.
- Desteklenen türler `Text`, `Decimal`, `Date`, `Boolean`. Metin uzunluğu 1–500 arası doğrulanıyor; diğer türlerde uzunluk kullanılmıyor. Tanım kodu oluşturulurken veriliyor ve update DTO’sunda değiştirilemiyor.
- Tanım güncellemesi yeni sürüm/revizyon ekliyor; geçmiş uçları revizyonları listeliyor. Geri yükleme geçmiş içeriği mevcut tanıma uygular ve yeni bir `Restored` revizyon yazar. Değer değişiklikleri için ayrıca önceki/yeni değer geçmişi ve değer geri yükleme akışı var.
- Pasifleştirme tanımı silmek yerine `IsActive=false` yapıyor, sürümü artırıyor ve revizyon oluşturuyor. Tanım okuma uçları genellikle yalnız aktif alanları döndürüyor; Studio’nun aktif/pasif birlikte listelemesi için kapsamlı yönetim sorgusu gerekebilir.
- `PlatformPermissionCatalog` ayrı özel alan kaynağı tanımlamıyor. Erişim, kayıt türünün mevcut ERP kaynak izinleriyle ilişkilidir: müşteriler, stok, depolar, satış teklif/sipariş/fatura, satın alma talebi/siparişi/mal kabulü. Tedarikçi teklifi için ayrı katalog kaynağı olup olmadığı endpoint route eşlemesinde netleştirilmeli. Mevcut alan yazma uçlarında TenantAdmin / TenantDeveloper rol kontrolleri ve zorunlu alanı değiştirmeye dair ek kısıtlar da var.

## Yeni backend gereksinimleri

- **Yeni:** Kayıt türüne göre aktif ve pasif tanımları, sayfalama/arama, alan sayısı ve Studio görünümü için tek bir yönetim okuma sözleşmesi. Şu an list uçları aktiflerle sınırlı; bazı kayıt türlerinin listesi yalnız Etiket’e göre sıralı geliyor.
- **Yeni:** Tanım başına sıralama alanı ve güvenli reorder endpoint’i. Tanım entity’lerinde sıralama saklanmıyor.
- **Yeni:** Seçim kutusu türü, seçenek listesi ve seçenek varsayılanı için sözleşme, doğrulama ve saklama. `Choice`, mevcut ERP custom field enum’unda yok (custom-data mantıksal modelindeki Choice bunu sağlamaz).
- **Yeni:** Varsayılan değer ve yardım metni tanım alanları ile kayıt oluşturma/değer doğrulama kuralları.
- **Yeni:** Kullanılan sayfalar envanteri; tenant sayfa şemalarındaki custom-fields bloklarını kayıt türüyle eşleyip sayfa adlarını ve yerlerini döndürmeli. Şimdiki API/Domain tanımında bu tüketim özeti yok.
- **Yeni:** Kodun etiketten otomatik üretilmesi. Mevcut uçlar kodu istemciden alıyor; benzersizlik tenant + kayıt türü kapsamındadır. Yayımlanmış kodu değiştirmeme mevcut davranışla uyumludur.
- **Yeni:** Yönetim ekranının izin kabiliyeti: okuma, oluşturma, güncelleme, pasifleştirme, sıralama ve geçmişi görme. Var olan genel PlatformPermissionCatalog ERP kaynaklarında read/create/update/delete sunar; alan kapsamlı yetki tanımlamaz. Rol tabanlı endpoint kurallarıyla katalog kararının tek politikaya bağlanması gerekir.
- **Yeni:** Alan sürüm geçmişini Studio ekranında bütün destekli türlerde aynı biçimde sunan sözleşme. Mevcut history/restore uçları türlere göre eşit kapsama sahip olmayabilir; örneğin tedarikçi teklifi ve mal kabul uçlarını karşılaştırmalı olarak tamamlamak gerekir.

## Desteklenen kayıt türleri

Şu an tanım entity’leri ve tenant özelleştirme paketindeki açık eşlemeye göre: Müşteriler, Stok kartları, Depolar, Satın alma talepleri, Tedarikçi teklifleri, Satın alma siparişleri, Mal kabulleri, Satış teklifleri, Satış siparişleri, Satış faturaları. Bunların dışında kalan entity’ler için özel alanı tasarımda sunma; yeni kayıt türü ancak backend uçları ve entity/değer bağları eklendikten sonra listeye girer.

## Açık sorular

1. Yeni `Choice` türünde seçenekler mevcut kayıt değerleriyle uyuşmuyorsa alan güncellemesi engellensin mi; yoksa eşleşmeyen eski değerler korunup kullanıcıya uyarı mı verilsin?
2. “Kullanan sayfalar” envanteri yayınlanmamış taslakları da göstermeli mi, yalnız etkin sayfaları mı?
3. Pasif alanı tekrar etkinleştirme, geçmiş revizyon geri yükleme mi olmalı; ayrı bir etkinleştirme eylemi mi?

## Onaylanan yanıtlar (2026-11-29)

1. Seçenek listesi değişince eşleşmeyen eski değerler korunur; kayıtta ve ekranda uyarı gösterilir.
2. "Kullanan sayfalar" yayınlanmamış taslakları "taslak" etiketiyle gösterir.
3. Pasif alan ayrı "Etkinleştir" eylemiyle açılır (yeni revizyon yazar).

## Yerleşim kararı (2026-11-29, güncelleme)

Özel alanlar ekranı Studio **Danışman** menüsünde ayrı bir öğe ("Özel alanlar") olur; Yazılımcı › Firma modülü › Veri modelleri (custom-data mantıksal modeller) ayrı kavram olarak orada kalır. Taslaktaki diğer her şey aynen geçerlidir; "Alanları yönet" bağlantısı bu Danışman ekranını açar.
