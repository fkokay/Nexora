# Baskı Tasarımcısı: DevExpress Web bileşen karşılaştırması

Referans: [Web Report Designer Toolbox](https://docs.devexpress.com/XtraReports/17559/web-reporting/end-user-report-designer-for-web/interface-elements/toolbox). Buradaki kapsam, standart Web araç kutusundaki 22 bileşendir; masaüstü sürümleri veya özel eklentiler dahil değildir. Nexora, DevExpress kütüphanesini kullanmaz. Bu tablo işlev kapsamını gösterir, birebir eşdeğerlik iddiası değildir.

| Web bileşeni | Nexora durumu | Eksik kabul ölçütü |
| --- | --- | --- |
| Label | Kısmi: serbest metin, izinli hesaplanan içerik, sürükle-bırak veri bağı ve kompakt ölçü | Gelişmiş veri biçimi ve içerik sığdırma |
| Check Box | Kısmi: sınırlı belge koşulları | Bağ seçimi, desteklenen durumlar, yazdırılan görünüm |
| Rich Text | Yok | Güvenli biçimli metin parçaları; kayıt ve PDF |
| Picture Box | Kısmi: gömülü PNG/JPEG | Resim sığdırma modu, hizalama ve izinli kaynaklar |
| Panel | Yok | Çocukları yerel koordinatla barındırma, birlikte taşıma ve boyutlandırma |
| Table | Kısmi: bağımsız tablo; hücre düzenleme, belge alanına bağlama ve yapı işlemleri | Hücre seçimi aralıkları, iç kenardan ölçü ve hücre biçimi |
| Character Comb | Yok | Gerçek hücre başına karakter, kapasite ve ölçü ayarı, PDF eşleşmesi |
| Line | Kısmi: yatay çizgi | Yön/uç noktaları ve yazdırılan çizgi biçimi |
| Shape | Kısmi: dikdörtgen | Şekil türü, dönüş ve stil |
| Barcode | Kısmi: Code 39 ve iki kaynak | Ek semboloji ve uygun kaynaktan taranabilir baskı |
| Chart | Yok | Yetkili veri, seri, özet ve PDF |
| Gauge | Yok | Yetkili ölçüm, aralık ve tutarlı görsel |
| SparkLine | Yok | Sıralı, sınırlandırılmış veri serisi ve baskı |
| Cross Tab | Yok | Gerçek satır/sütun gruplama, özetler ve sayfalama |
| Subreport | Kısmi: sipariş KDV dağılımı | Genel izinli rapor kaynağı, bağımsız veri ve parametre |
| PDF Content | Yok | Gerçek PDF sayfalarını güvenli birleştirme; görüntü taklidi değil |
| PDF Signature | Yok | Sertifika temelli çıktı; görünür damga tek başına imza değildir |
| Table of Contents | Yok | Gerçek yer imleri ve doğrulanmış sayfa numarası |
| Page Info | Ayar var, palet nesnesi yok | Yerleştirilebilir değer; gerçek basılı sayfa/saat/tarih bilgisi |
| Page Break | Bant ayarı var, palet nesnesi yok | Serbestçe yerleştirilebilir, gerçek sayfa geçişi |
| Cross-Band Line | Yok | Ayrı başlangıç/bitiş bantlarına bağlı çizgi |
| Cross-Band Box | Yok | Ayrı başlangıç/bitiş bantlarına bağlı çerçeve |

Her bileşen için tuvale ekleme, düzenleme, geri alma, kaydet-yeniden aç, eski şablon uyumu ve gerçek PDF çıktısı doğrulanır. Veri kullanan bileşenler yalnızca yetkili ve açıkça tanımlanmış kaynaklara bağlanır. İşlevsiz palet girdisi eklenmez.
