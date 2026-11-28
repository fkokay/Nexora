# Stok Kartları liste şablonu tasarım notu

## Sorunlar

ERP’de arama araç çubuğuna karışıyor; depo ve iki süzgeç ayrı yerde, göstergeler alt alta, negatif stok notu tam satır ve seçim yokken detay kartı boş kalıyor. Studio bileşen başlıklarında iç adlar ve ham ifadeler görünüyor; katalog mesajı ile eski ayarlar kafa karıştırıyor. Süzgeç alanı paneli iç içe başlık, çoklu sekme ve teknik parametrelerle kalabalıklaşıyor.

## Kararlar

- **ERP:** Yeni ve bağlamsal işlemleri tek işlem çubuğunda; arama, depo, Pasifler ve Minimum altı süzgeçlerini tek satırda; dört göstergeyi tek satırda (dar alanda 2×2) toplamak. Negatif stok kuralını başlık yanında bilgi rozeti yapmak. Listeyi tam genişlikte tutmak, satır seçilince sağ detay kartını açmak; seçimsiz durumda boş kart yerine kısa seçim yönlendirmesi göstermek. Hareket penceresi başlığında stok/depo adını okunur biçimde sunmak; formu iki sütun ve lot/seri satır tablosuyla göstermek.
- **Studio panelleri:** Tam tasarımcı çerçevesi 1440×900 görünümünde çizilir: 56 px ikon şeridi, 260 px sol içerik paneli, tuval ve 320 px sağ özellik paneli. Sol ve sağ panel kenarlarında sürükleme tutamacı ve katla düğmesi bulunur; sürükleyerek genişlik min. 220 px ve maks. 420 px arasında ayarlanır. Bugünkü karşılaştırmalar gerçek 236 px sol / 300 px sağ panel ölçülerini kullanır.
- **Studio panel içeriği:** Bileşen, katman, sorgu, değişken ve tüm türlerin özellik panelleri gerçek panel genişliğinde çizilir. Alanlar tek sütun, etiketler alanın üstünde olur; uzun metin kırpılmaz, uzun listeler panel içinde kayar ve simge işlemleri ⋯ menüsünde toplanır.
- **Studio silme:** Her bileşen başlığının ⋯ menüsünde en sonda kırmızı **Sil** bulunur. Silme onay ister ve Geri al ile geri döndürülebilir. Tuvalde Delete seçili bileşeni siler; Katmanlar satırında üzerine gelince çöp kutusu görünür.

### Sağ panel ortak iskeleti

- Tüm kalıplarda seçili bileşen aynı sırayı izler: **Başlık satırı** (simge + kullanıcı adı + tür rozeti + ⋯ menüsü: Kopyala, Sil, Yukarı, Aşağı) → **Ne gösterir** (içerik ve veri kaynağı) → **Davranış** (eylemler, koşullar, görünürlük ve düzenleme kuralları) → **Görünüm** (katlı) → **Gelişmiş** (katlı; teknik ad, ham ifade, slot, eşleme ve desteklenmeyen eski özellikler). Sırası kalıp kısıtlarına göre devre dışıysa menü eylemi gerekçesiyle açıklanır. Alan ekleme ve liste yönetimi bu iskeletin ilgili bölümünde kalır.
- Tür envanteri: `actionBar`, `button`, `metric`, `filterBar`, `dataTable`, `contextPanel`, `card`, `recordHeader`, `formCard`, `input`, `tabs`, `text`, `customFieldsBlock`, `dialog`, `editableGrid`, `documentFields`, `documentLines`, `documentSummary`, `heading`, `label`, `section`, `alert`, `list`, `progress`, `badge`, `image` ve katalogdan gelen yazılımcı bileşenleri. Aynı tür farklı kalıplarda farklı içerik ve davranış ayarları alır.
- Kalıp yerleşimi: **Liste** `actionBar` komutlar, `metric` göstergeler, `filterBar` süzgeçler, `dataTable` liste, `button` eylem/satır eylemi; ayrıntıda `contextPanel` veya `card`; ayrıca üst/alt ek alan, pencereler ve pencere içeriği (`editableGrid`, `customFieldsBlock`). **Kayıt** `recordHeader` özeti, `tabs`, `formCard` bölümleri, `input` alanları, `dataTable` satırlar, `text` not, özel alan bloğu ve eylemler. **Belge** yalnız belge modeline bağlı `documentFields`, `documentLines` (belge ve modelin satır grupları), `documentSummary`, eylem düğmeleri ve üst/alt ek alanlar; alan/kolon ve toplam kuralları modelden gelir. **Serbest** `section` blok ve tek `tabs` sarmalayıcısı altında `heading`, `text`, `label`, `alert`, `card`, `list`, `metric`, `progress`, `badge`, `image`, okuma kaynağına bağlı `dataTable`, düğme ve yazılımcı bileşenleri; slot kuralları ve iç içe bileşen sınırı korunur. Serbest kalıbın öğe listesi sunucu kuralındaki `FreeItemTypes` ile sınırlıdır.

### Sol panel

- Dört bölüm (Bileşenler, Katmanlar, Sorgular, Kullanılabilir veriler) sekme ya da akordeon olarak sunulur; aynı anda yalnız biri açık kalır ve açık bölüm panel yüksekliğinin tamamını kullanır. Arama açık bölümün içeriğini filtreler.
- **Bileşenler:** Liste kalıbına göre gruplandır; kullanılabilir ve kullanılamaz bileşenleri ayır, kullanılamaz olanın nedenini ve hangi kalıpta kullanılabileceğini yaz.
- **Katmanlar:** Sayfa yapısını insan adlarıyla ağaçta göster (İşlem çubuğu › komutlar; Göstergeler; Süzgeç alanı › alanlar; Liste; Detay kartı › üyeler; Pencereler › Stok hareketi). Adı tekrarlama ve ham ifadeyi başlık yapma. Sıralama sürükle-bırakla; görünürlük, arama ve tuvalle eşzamanlı seçim desteklenir. Sayaç, ağaçta gösterilen bileşenlerle aynı kapsamı sayar.
- **Sorgular / Veri kaynakları:** Sorguları insan adlarıyla, okuma/yazma rozeti ve kullanan bileşenlerle listele. Ham işlem adı yalnız “Gelişmiş” bölümünde görünür.
- **Kullanılabilir veriler:** Değişkenleri Seçili satır, Süzgeçler, Sayfa parametreleri ve Firma kaynaklarında grupla; arama ve Türkçe alan etiketleri sun. `{{…}}` ifadesini doğrudan listelemek yerine alanı kopyalama veya “Gelişmiş” üzerinden göster. Grup ve toplam sayıları aynı filtre kapsamından hesaplanır.

## Yayılım sınırı

**Liste kalıbı / bileşen düzeyi:** ERP’de işlem çubuğu, birleşik süzgeç satırı, gösterge hizası, seçime bağlı detay paneli ve Studio’daki gösterge, süzgeç alanı, grup, pencere ve işlem çubuğu düzenleme sunumu tüm Liste ekranlarına uygulanabilir. Responsive 2×2 gösterge düzeni de kalıp davranışıdır.

**Sol panel yayılımı / kalıp düzeyi:** Dört bölümlü panel düzeni, bileşen kullanılabilirlik gerekçeleri, katman ağacı ve tutarlı sayaçlar, insan adlı veri kaynakları ile gruplu kullanılabilir veriler tüm sayfa kalıplarına yayılır. İçerik grupları ve kullanılabilir bileşenler seçili kalıba göre değişir; ağaç adları ve sorgu kullanımları sayfa tanımından gelir.

**Sağ panel yayılımı / tüm kalıplar:** Ortak başlık ve Ne gösterir → Davranış → Görünüm → Gelişmiş sırası ile teknik alanları Gelişmiş'e taşıma Liste, Kayıt, Belge ve Serbest kalıplarındaki her tür için geçerlidir. Veri seçicileri, eylem/koşul editörleri, alan/sütun listeleri ve belge modelinden gelen sabit alanlar türe göre değişir; aynı başlıklar ve insan dilindeki açıklama biçimi değişmez. Sürükleme tutamacı sıralanabilir listelerde ↑↓ yığınının yerini alır; ⋯ menüsü yalnız geçerli işlemleri sunar.

**Yalnız `inventory-stock` standardı:** Stok değeri, kullanılabilir, minimum altı ve maliyetsiz gösterge ad/değerleri; Depo/Pasifler/Minimum altı süzgeçleri; negatif stok kuralı rozeti; stok detay kartındaki takip türleri ve stok hareket penceresinin alanları ile lot/seri satırları bu standarda özgüdür.

## Açık sorular

1. “Minimum altı” sayacı tüm sonuçları, gösterge değeri ise yalnız yüklü sayfayı mı saymalı?
2. Negatif stok rozeti hem “Açık/Kapalı” durumunu hem de hareketlerin sıralı kaydedildiği bilgisini göstermeli mi?
3. Seçimsiz detay alanı tamamen gizlensin mi, yoksa taslaktaki kısa seçim yönlendirmesi korunsun mu?

## Onaylanan yanıtlar (2026-11-29)

1. "Minimum altı" gösterge ve süzgeç sayımı tüm sonuçlar üzerinden yapılır (sunucu sayar).
2. Negatif stok rozeti Açık/Kapalı durumunu gösterir; sıralı kayıt bilgisi üzerine gelince açıklamada görünür.
3. Seçim yokken detay alanı gizlenir, liste tam genişlik kalır.
4. Paylaşılan özellikler (başlık, görünürlük, genişlik) tüm türlerde tek ortak denetimle düzenlenir.
5. Resim kaynağı: adres veya yüklenen dosya.
6. Katalog bileşen ayarları Gelişmiş bölümünde durur.
7. Kayıt `activity` bölümü etiketi: "Geçmiş". Yoğunluk seçenekleri: Sıkı / Normal.
8. Sayfa adı/kodu yazılırken anında doğrulanır.
9. Sorgu `runDebounceMs` Veri kaynakları panelinde "Bekleme süresi (ms)".
