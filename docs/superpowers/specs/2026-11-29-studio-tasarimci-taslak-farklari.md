# Canlı ile onaylı taslak 19 farkları — ayrıntılı (2026-11-29)

Ölçüm: canlı (master e74af438), QA Test Firma, 1440×900. Kaynak: `docs/design-proposals/studio-sadelestirme/19-stok-kartlari-sablon.html` bölümleri A, B, C, D ve "Tasarımcı — tam çerçeve". ✗ = taslaktan farklı, ~ = kısmen.

## A · ERP Stok Kartları
- A1 ✗ Göstergeler 1440 px'te 2×2 (satır içi `grid-column: span 3`). Taslak: tek satır, dar alanda 2×2. → ayrı PR (liste kalıbı düzeni).
- A2 ✗ Süzgeç satırında **Temizle** yok; etiket "Pasif kartları da göster" (taslak "Pasifler"); "Minimum altı" satırın sağ ucunda ayrık. Taslak: Ara · Depo · Pasifler · Minimum altı · Temizle bitişik.
- A3 ✗ Liste 10 sütun (Rezerve, Stok değeri, Maliyetsiz miktar fazladan) → 1440'ta yatay kaydırma (1254 > 1148). Taslak 7 sütun: Kod, Stok adı, Kategori, Depo bakiyesi, Kullanılabilir, Minimum, Durum. Fazlalar detay kartında.
- A4 ~ Gösterge alt metinleri: Minimum altı "seçili depolarda (arama hariç)" → taslak "tüm sonuçlar"; Stok değeri "TRY · bu sayfa".
- A5 ✗ Detay kartı: başlık yalnız stok adı; taslakta alt satır "Kod · Kategori · Birim", rozetler (durum + Lot takibi), 2 sütunlu değer ızgarası; "Depo bakiyesi 1.100", "Kullanılabilir 1.100" birimsiz (taslak "120 adet").
- A6 ~ Bağlamsal komut sırası: canlı "Devre dışı bırak, Hareket gir, Hareketler"; taslak "Hareket gir, Hareketler, Devre dışı bırak".
- A7 ~ Hareket penceresi başlığı "Stok hareketi · TEST · MERKEZ"; taslak "Stok hareketi — STK-0101 · Merkez Depo" (kod + depo adı). Lot/seri tablosunda fazladan "Durum" ve "İşlem" sütunları; taslak: Lot / seri no, Miktar, Son kullanma.

## Tasarımcı çerçevesi
- F1 ✗ Tuval çerçevesi 1150 px, orta alan 816 px; `scaleX(1)` — sağ panelin altına taşıyor.
- F2 ✗ Tuval başlığında yakınlaştırma yüzdesi yok (taslak "Tuval · ERP Stok Kartları · %80"); "25 bileşen · ERP önizlemesi · otomatik yerleşim" metni sağ panele dayanıyor.

## C · Sol panel
- C1 ✗ Sekmeler sıkışık/kırpık; taslak kısa etiketler **Bileşen · Katman · Kaynak · Veri**.
- C2 ✗ Bileşenler: kalıp başlığı ("Stok Kartları kalıbı"), "Liste kalıbı · kullanılabilir" grubunda her öğede **+ ekle**; "Kalıpta kullanılamaz" grubunda neden + kullanılabileceği kalıp. Canlı: karışık liste, "Bu bileşen sonraki sürümde gelir".
- C3 ✗ Katmanlar: düz liste, 32 satır; ad/tür tekrarı ("İşlem Çubuğu / İşlem Çubuğu", "Bağlam paneli / Bağlam paneli"); **iç adlar** (`detayKarti`, `detayDurum`, `hareketPenceresi`, `ozetPaneli`); uzun açıklama metinleri ad olarak; gizli eski "Negatif stok kuralı" görünür. Taslak: başlık "Stok Kartları · 27 bileşen · tüm sayfa", "Katman ara", ağaç: İşlem çubuğu (Eylem alanı) · Göstergeler (4 bileşen · Stok özeti) · Süzgeç alanı (3 alan · Depo · Pasifler · Minimum altı) · Stok kartları listesi (Liste · tablo) · Stok kartı özeti (Detay grubu · 4 üye) · Pencereler › Stok hareketi; tutamakla sırala, göz simgesi, sayaç = görünen.
- C4 ✗ Kaynaklar: ham kimlikler (bakiye, kartSil…), her satırda bekleme süresi alanı. Taslak: Tümü/Okuma/Yazma/Kullanılmayan çipleri, arama, insan adı + "Liste · 9 sütun · sayfalı" + "N bileşen"; **Kaynak ekle** (modüle göre aranabilir işlem kataloğu → parametre eşleme adımı); seçince sağ panelde **Kaynak ayrıntısı**: Ne döndürür (sütunlar), Parametreler (← Süzgeç: Depo / Liste sayfalaması / Süzgeç: Ara), Ne zaman çalışır, Kullanan bileşenler (tıklanabilir), Önizleme (3 örnek satır), Gelişmiş (işlem kodu, @param). Kullanan bileşenler tuvalde halka ile vurgulanır.
- C5 ✗ Veriler: "Bugun", "Ay Basi", "Uc Ay Once" ASCII; taslak başlık "241 alan · 4 kaynak", arama, gruplar Seçili satır / Süzgeçler / Sayfa parametreleri / Firma; her satırda "Tür · Kaynak" alt metni; ham ifade yalnız Kopyala/Gelişmiş.

## B/D · Sağ panel
- B1 ✗ Başlık satırı: tür rozeti hep "Bileşen" (taslak: "Gösterge", "Süzgeç alanı"…); **⋯ menüsü yok** (Kopyala, Yukarı/Aşağı taşı, kırmızı Sil).
- B2 ✗ Gösterge: "Ne gösterilsin? Etkin katalog sürümü yok…" — bileşen `bakiye` sorgusuna bağlı. Taslak: Ad, Değer ("Stok değeri (TRY)"), "Veri kaynağı: Stok bakiyesi · birim TRY", Biçim (Para birimi), Renk/simge, Görünürlük; Gelişmiş'te teknik alan.
- B3 ✗ Süzgeç alanı: "Ne gösterir" boş; "Süzgeçler 3 öğe" sayıdan ibaret; "Arama parametresi q" teknik değer görünür. Taslak: alan satırları (Depo · Seçici · Varsayılan: Tüm depolar; Pasifler · Anahtar; Minimum altı · Anahtar), **+ Alan ekle**, Arama kutusu (yer tutucu + aranan sütun çipleri Kod/Stok adı/Kategori), Gelişmiş: warehouseId · includeInactive · belowMinimumOnly.
- B4 ✗ Detay kartı/grup: başlık "GRUP · {{LİSTE.SECİLİSATİR.BALANCE.NAME}}", üyeler ham (`{{liste.seciliSatir.status}}`, `ozetPaneli`), her üyede ↑↓✕. Taslak: Başlık "Seçili satırdan: Stok adı", Açıklama "Seçili satırdan: Stok kodu", Üyeler sürükle-sırala + tür (Durum · Rozet, Depo bakiyesi · Gösterge…), "Seçim yokken" metni ayrı alan.
- B5 ✗ İşlem çubuğu: seçince sayfa paneli açılıyor; bağlamsal komutlar (Hareket gir, Hareketler, Devre dışı bırak) listede yok; "Danışman sırayı değiştirmez". Taslak: komut satırları göz (görünür/gizli) + sıra tutamacı.
- B6 ✗ Liste: "Liste başlığı" + "Etkin katalog sürümü yok; liste için yazılımcıdan bir veri kaynağı isteyin" — liste `bakiye`ye bağlı. Taslak: Kaynak (insan adı), sütun ekle/sırala/etiketle, biçimler; Davranış: satır eylemleri, seçili kayıt, sayfalama.
- B7 ✗ Pencereler: ham `{{…}}` başlık, hap etiket. Taslak: "Stok hareketi · Orta boy · Form" satırı; seçince başlık/boyut/alanlar/satır tablosu.
- B8 ✗ Sayfa paneli: "Önce ne listeleneceğini seçin." (liste tanımlı). Taslak: Sayfa → Ne gösterir: sayfa adı, kaynak ve kolon özeti; Davranış: sayfa eylemleri; Gelişmiş: kimlik/slot.
- D1 Ortak kural: her türde aynı bölüm sırası; "Etkin katalog sürümü yok" gibi seçime uymayan uyarılar yalnız gerçekten katalog bileşeninde; boş durumlar açıklamalı.
