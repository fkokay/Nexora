# Baskı Tasarımcısı: tamamlama planı

**Kapsam:** Nexora'daki satış siparişi baskı tasarımı. Tek serbest tasarım modu korunur. DevExpress Web Report Designer iş akışı referanstır, yeni bir ürün bağımlılığı değildir. Çalışma yerelde yapılır; bu plan canlı yayın onayı değildir.

| Sıra | İş paketi | Kabul ölçütü |
| --- | --- | --- |
| 1 | Alt raporlar ve İçindekiler | KDV, sevk ve kayıtlı şablon eki basılıyorsa yer imi doğru sayfaya ve içeriğe gider. Kaynak yoksa veya bant basılmıyorsa boşa düşen bağlantı çıkmaz. Önizleme ve PDF aynı hedefi kullanır. |
| 2 | Tekrarlanan üst ve alt bantlar | Üst/alt bantların içindeki koşullu alt bölüm yalnızca uygun siparişte ve doğru sayfada görünür. Kenar boşluğu sınırını aşmaz. Şablon ayarı kaydedilip yeniden açılabilir. Rapor altlığı seçilirse sayfa altına oturur. Rapor başlığı/altlığı bulunan sayfalar, tekrarlanan bantlardan isteğe bağlı dışlanabilir. Eski şablon görünümü değişmez. |
| 3 | Tablo düzenleme | Tablodan hücre ve satır sırası değiştirilebilir. Metin, veri bağlantısı, genişlik ve biçim birlikte taşınır. Seçim taşınan hücreyi izler; Geri Al tek adımda önceki durumu geri getirir. |
| 4 | Birleşik kabul testi | Satış Siparişi → Yazdır → Tasarımı düzenle akışını masaüstü ve dar ekranda çalıştır. Çok sayfalı örnekte her satırın tek kez basıldığını, sayfa/bant sınırlarını, alt rapor bağlantılarını ve gerçek PDF hedeflerini denetle. API doğrulamasını, geriye uyumluluğu, Web testlerini ve TypeScript derlemesini kontrol et. Canlı kayıt yazma. |

## Doğrulama

- İzole Edge 159: masaüstü 1440 × 900 açık tema, dar ekran 390 × 844 koyu tema. Dört senaryonun ikişer PDF çıktısı alındı: alt rapor yer imleri, koşullu tekrarlanan bantlar, altlık konumu ve sayfa dışlama, tablo sırası ve geri alma.
- PDF'deki şablon eki bağlantıları, basılan içeriğin gerçek konumuna gidiyor. Üst bant seçilen başlık/altlık sayfalarında basılmıyor. Rapor altlığı yazdırılabilir alanın alt kenarına yerleşiyor.
- 273 Baskı Tasarımcısı Web testi ve 103 izole API testi geçti. Tarayıcıda yalnızca test taslağı kaydedildi; canlı veri yazılmadı.

## Grup sayfalaması

Grup Başlığı → Yazdırma → **Sığan grupları bir arada yazdır** seçeneği yatay düzende bir sayfaya sığan grubu gerekirse sonraki sayfaya taşır. Tek sayfadan uzun gruplar, devam başlıkları ve toplamları korunarak bölünür. Ayar kapalıyken mevcut sayfalama değişmez. 23 kalemli örnek, masaüstü ve dar ekran önizlemesinde ve iki üç sayfalı PDF’de doğrulandı.

**Grup Altı → Grup altlığını devam sayfalarında tekrarla** seçeneği, yatay düzende devam eden grubun toplamını “(devam)” etiketiyle gösterir. Tutar sayfa tutarı değil, grubun tamamının toplamıdır. Asıl grup kapanışı ve belge toplamı yalnızca kendi yerlerinde basılır. 23 kalemli örneğin iki dört sayfalı PDF’sinde devam altlıkları ilk iki sayfada, kapanışlar üçüncü sayfada doğrulandı.

## Etiketi kutuya sığdırma

Serbest metinde **Davranış → Baskıda metni kutuya sığdır** seçeneğiyle gerçek belge metni, kutu konumu ve kayıtlı yazı boyutu değiştirilmeden önizleme ve PDF’de 6 puntoya kadar küçültülür. Metin bu sınırda da sığmazsa yazı boyutu korunur ve Baskı Kontrolü uyarır. Ayar varsayılan olarak kapalıdır. Ayrı ekran boyutlarında hazırlanan iki PDF’de metnin tamamı ve ölçülen punto doğrulandı.

## İçeriğe göre etiket yüksekliği

**Serbest Metin → Davranış → Kutu yüksekliği** alanında sabit, büyüt, daralt veya her iki yön seçilebilir. Önizleme ve PDF yazı boyutunu, genişliği ve şablonun kayıtlı ölçülerini değiştirmez. Büyüme sayfa sınırını ya da aşağıdaki öğeyi aşacaksa kutu olduğu gibi kalır ve Baskı Kontrolü uyarır. Yazıyı küçültme ve kutu yüksekliğini değiştirme birbirinin yerine seçilir. İki PDF’de 16 puntoluk uzun etiketin tamamı aynı puntoda çıktı.

Baskı Kontrolü, otomatik etiket ayarını gerçek sayfalarda ölçer. Sığmayan etiketin yanında İçindekiler sayfası dâhil PDF sayfa numarası gösterilir. Sığan etiket, taslak ölçümünde farklı görünse bile gereksiz taşma uyarısı üretmez.

## Toplu kabul: PDF eki, imza ve veri kaynağı

- **PDF eki (izole teknik doğrulama):** Altı sayfalık sentetik satış siparişi PDF'sine 360 × 216 ve 432 × 648 pt boyutunda iki sayfa eklendi. Eklerin boyutları ve seçilebilir metinleri korundu. Belgedeki yedi İçindekiler bağlantısının hedef sayfası ve koordinatı değişmedi; ek içi bağlantı sekizinci sayfaya gidiyor. İki kaynak aynı hedef adını kullanırsa çakışma görüldü. Ürün entegrasyonunda eklerin bağlantıları birbirinden ayrılmalı veya ek bağlantıları kaldırılmalı.
- **PDF imzası (izole teknik doğrulama):** Sekiz sayfalık birleşik dosya, yalnızca test için bellekte üretilen sertifikayla imzalandı. İmza bütün dosyayı kapsadı; sayfa boyutu, metin ve bağlantı hedefleri korundu. Test sertifikası, yalnızca bu doğrulama için güvenilen kök olarak verildi; sistem güven deposuna, gerçek anahtara veya e-imza sağlayıcısına dokunulmadı. Aynı akış, Stok Rezervasyonları içeren 11 sayfalık test belgesine iki ek eklenerek 13 sayfada yeniden doğrulandı. Bu, üründe imzalı PDF indirme özelliğinin açık olduğu anlamına gelmez.
- **Kapsamı sınırlandırılmış bağımsız veri:** Alt Rapor → Stok Rezervasyonları mevcut yetkili siparişin rezervasyon satırlarını ayrı bir tablo olarak basar. Kullanıcı tüm kalemleri veya sadece rezervasyonu olanları seçebilir. Ek bir sorgu, kayıt değişikliği veya başka firmaya erişim yoktur. Alan Listesi → **Belge veri kümeleri** sırasında KDV dağılımı, sevk durumu ve stok rezervasyonlarının mevcut sütunları aranabilir; aynı yerden alt rapor eklenir veya mevcut ayarı açılır. Yeni veri erişimi yoktur. Genel veri kaynağı sihirbazı değildir. İki ekran boyutunda 54 satırlık siparişin 47 rezervasyonu 8–10. sayfalarda [18, 18, 11] olarak tekrar veya kayıp olmadan basıldı. Başlık tekrar etti; sipariş toplamı bir kez basıldı. Şablon ekleme, ayar değiştirme, kaydetme, yeniden açma ve kaldırma izole tarayıcıda doğrulandı.

## Ayrı PDF çıktı servisi (yerel pilot)

`tools/pdf-output-service` ana PDF ve en fazla dört eki birleştirir; istenirse yalnızca test sertifikasıyla bütün çıktıyı imzalar. Yerel geliştirme önizlemesinde **PDF ekleri ve test imzası** bağlantısı bulunur. Standart ve sayfaları ölçülmüş siparişlerde **Ekler için önizlemeyi aktar** doğrudan yerel servis sekmesini hazırlar. Standart şablon, mevcut yazdırma stiliyle çok sayfaya akar; ölçülmüş sayfalarda sayfa düzeni birebir korunur. 96 satırlı standart siparişin altı ana sayfası, masaüstü ve dar ekran testlerinde tarayıcı baskısıyla metin, sıra, sayfa ölçüsü ve piksel düzeyinde eşleşti. Her çıktıya bir seçili ek eklendi; dar ekranda test imzası doğrulandı. Kullanıcı çıktı düğmesine basana kadar PDF üretilmez; elle PDF seçme yolu da korunur. Bu bağlantı canlı derlemeye girmez; ERP Web/API bağımlılıkları değişmez. Servis yalnızca yerel bağlantı kabul eder ve dosyaları kalıcı olarak kaydetmez. Eklerin sayfa boyutları ve metni korunur, ek bağlantıları taşınmaz. Edge masaüstü/açık ve 390 px dar ekranda gerçek yerel HTTP servisiyle 13 sayfalık dosya indirildi; dar ekran çıktısındaki test imzası tüm dosyayı kapsadı. Aynı eki iki kez ekleme denemesinde, ana belgenin yedi İçindekiler bağlantısının hedefi ve koordinatı değişmedi. Doğrudan aktarımda 5 ana sayfa ve 2 ek, 1440 ve 390 px testlerinde 7 sayfa verdi; ana sayfalar tarayıcı çıktısıyla piksel, metin, ölçü ve İçindekiler hedefi düzeyinde aynıydı. 390 px çıktısındaki test imzası tüm dosyada doğrulandı.

Her PDF ekinde **Sayfalar** alanı boş bırakılırsa ekin tamamı alınır. Örneğin `2-4, 7` yazılan sayfaları verilen sırada ekler. Geçersiz, tekrar eden veya kaynakta bulunmayan sayfa seçimi çıktı üretmez. Ana belgenin sayfaları ve İçindekiler hedefleri değiştirilmez. Ekin **Yer imi** başlığı isteğe bağlıdır ve PDF okuyucuda ekin ilk seçili sayfasını açar. İki ek yer değiştirince başlıklar doğru eki izler. Masaüstü/dar ekran PDF'leri, doğrudan aktarım ve test imzası ile doğrulandı.

## Bu paketten sonra açık kalan ürün kararları

- **PDF İçeriği:** Şu an çıktı tarayıcının HTML yazdırmasıyla oluşuyor. Gerçek içe aktarma, PDF sayfalarını metin/vektör ve sayfa ölçüleriyle birleştirebilen bir çıktı katmanı gerektiriyor. Bağlantı, iframe veya ekran görüntüsü eşdeğer sayılmaz. Kabul: farklı ölçülerdeki iki ek sayfa gerçek PDF'de doğru sırada açılır ve metin seçilebilir kalır. [DevExpress PDF Content](https://docs.devexpress.com/eud/eud-for-devexpress-reports/reporting-for-web/report-designer/use-report-elements/use-basic-report-controls/pdf-content)
- **PDF İmzası:** Görünen imza kutusu gerçek imza değildir. Sağlayıcı/sertifika, yetki ve doğrulanabilir PDF çıktı akışı ayrı karar gerektirir. Mevcut tasarım ve yerel test kapsamı imza üretme yetkisi vermez. [DevExpress PDF Signature](https://docs.devexpress.com/eud/eud-for-devexpress-reports/reporting-for-web/report-designer/create-reports/reports-with-visual-pdf-signature)
- **Bağımsız raporlar ve veri kaynakları:** Kayıtlı şablon eki aynı firmanın yetkili satış siparişi verisiyle çalışır. Genel veri kaynağı bağlama, bağımsız veri kümeleriyle iç içe Detail Report ve genel ifade düzenleyicisi birebir eşdeğer değildir. Desteklenecek veri kaynakları ve diğer belge türleri ayrı kapsam olarak belirlenmeli. [DevExpress bantlı raporlar](https://docs.devexpress.com/eud/eud-for-devexpress-reports/reporting-for-web/report-designer/introduction-to-banded-reports)
