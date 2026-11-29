# Canlı inceleme 2. tur (master f7d35a3e, 1440×900) — 2026-11-29

Ölçüm canlıda yapıldı; her madde gerçek tarayıcıda doğrulanmalı (jsdom yerleşim ölçmez).

## Studio · çalışma alanı (IDE)
- K1 ✗ Adım şeridi ve talep kartı ızgarada alan tanımsız → "error" satırının 46/248 px hücrelerine düşüyor; adımlar 28 px, üst üste. Düzeltme (canlıda denendi, çalışıyor): `.wx-ide` `grid-template-areas: "header header header" "flow flow flow" "summary summary summary" "error error error" "activity sidebar workbench" "footer footer footer"`, `grid-template-rows: 46px auto auto auto minmax(0,1fr) auto`; `.wx-flow{grid-area:flow}`, `.wx-request-summary{grid-area:summary}`. Mevcut kuralın tanımlandığı CSS'te yap (workspace-explorer.css / studio.css; dar ekran kırılımları da güncellensin).
- K2 ✗ Test ve build: başlıkta koyu degrade banner hâlâ var (W10); "Önerilen hedef ? değişikliklerinle eşleşiyor" — `?` bozuk karakter, `·` olmalı (kaynakta ara: grep "hedef ?"); onay kutusu etiketinden kopuk ortada ve "Testleri çalıştır"ın ALTINDA — sıra: hedef → "Hedefi değiştir" (düğme stili) → onay kutusu + etiket aynı satır → birincil "Testleri çalıştır".
- K3 Proje haritası modalı da aynı sade başlığa (banner yok) — canlıda kontrol et.

## Studio · tasarımcı
- K4 ✗ Katmanlar: "Göstergeler" grubu iki kez (ikincisi negatif stok **rozetleri** — tür "Rozet" olmalı, ayrı "Başlık rozetleri"/üst alan grubu); detay kartı adı "Bilgi kartı" (taslak "Stok kartı özeti"; kart başlığı bağlıysa "Detay kartı"); detay üyeleri ve eylem düğmeleri iki kez listeleniyor (Devre dışı bırak/Etkinleştir/Hareket gir tekrarları) — her bileşen ağaçta bir kez, kendi kabının altında; adsız gösterge/metin yalnız "Gösterge"/"Metin" — içeriğinden ad türet (örn. "Durum rozeti", "Seçim yokken metni"); **Pencereler grubu yok** (Stok hareketi + içindeki form/ızgara).
- K5 ✗ Süzgeç alanı panelinde etiket ile tür bitişik ("DepoSeçici", "Pasif kartları da gösterAnahtar") — ayrı satır/ayraç.
- K6 ✗ Bileşen paletinde "+ ekle" yok (taslak: kullanılabilir her satırda "+ ekle"); sol panel başlığı "Bileşenler" + sekme "Bileşen" tekrarı — başlık aktif sekmeyi tekrar etmesin.

## Studio · diğer
- K7 ✗ Kurallar: geçiş zinciri çiplerinde etiketler iki satıra sarıyor ("Onaylayan karar verir", "Faturala →"); sağ üstte "0 yayında" rozeti + pasif "Yayında" düğmesi + "Henüz yayımlanmadı" — tek durum göstergesi ve tek eylem ("Yayınla", değişiklik yoksa gerekçeli pasif).
- K8 ✗ Menüler önizlemesinde ray simge yerine tek harf (P S S S S F G D Ü İ D P Y) — ERP'nin modül simgeleri (lucide) kullanılsın, harf değil.
- K9 ✗ Özel alanlar: sayfa içinde ikinci konum yolu "Danışman › Özel alanlar" (üst çubukla tekrar) — kaldır; kayıt türleri listesinde "Depolar" iki kez — tekilleştir.
- K10 Taleplerim tablo başlıkları BÜYÜK HARF ve "İŞLEMLER" sütunu — diğer listelerle aynı başlık stili.

## ERP · Stok Kartları
- K11 ✗ Detay alt satırı boş kategoride "TEST · · EA" — boş parçalar atlanmalı (şablon ifadesi değil, kalıp/çizim tarafında `·` ile birleştirirken boşları ele).
- K12 ✗ Detay kartında "Depo bakiyesi 1.100", "Kullanılabilir 1.100" birimsiz — ölçü birimi eklenmeli (diğer satırlar "0 EA").
- K13 ✗ Hareket penceresi lot/seri ızgarasında "Durum" ve "İşlem" sütunları hâlâ var (editableGrid yerleşik sütunları) — taslakta yalnız Lot / seri no, Miktar, Son kullanma; satır silme simgesi satır sonunda başlıksız olabilir.

## ERP · Belge ve Kayıt kartı (ek)
- K14 ✗ Satış siparişi belgesinde arama alanlarında etiket iki kez: "Müşteri *" + iç "Müşteri", "Plasiyer" + "Plasiyer" (lookup bileşeni kendi etiketini de çiziyor) — belge alanlarında yalnız dış etiket.
- K15 ✗ Belge başlığı dört kez: kırıntı üstünde küçük "Satış siparişi", kırıntı "Ana Sayfa › Sipariş Belgesi", H1 "Satış siparişi (belge)", "Yeni sipariş · Taslak". Tek başlık: kırıntı (Satış › Satış siparişleri › Yeni sipariş) + H1 "Yeni sipariş" + durum rozeti; "(belge)" eki kaldırılsın. H1 altında boş beyaz şerit (boş eylem/üst alan kabı) — boşken çizilmesin.
- K16 ✗ "Kaydet" durum çiplerinin altında tek başına; işlem çubuğuna (Liste/Kayıt kartıyla aynı kabuk) taşınmalı.
- K17 ~ Belge alt bölüm başlıkları "İŞLEM GÜNLÜĞÜ", "TOPLAMLAR" büyük harf ve farklı boyut; "Satırlar" ile aynı başlık stili. Tarih alanları yerel "gg.aa.yyyy" — ERP tarih girişi stili.
- K18 ~ Cari kartı (Kayıt kartı): sekme şeridinin sağında anlamsız ▲▼ kaydırma okları; alt kenarda tek başına "Yeni kayıt" yazılı boş alt çubuk — kaldır/anlamlandır.
