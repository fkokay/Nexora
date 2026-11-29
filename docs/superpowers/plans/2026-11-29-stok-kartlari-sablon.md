# Stok Kartları şablonu uygulama planı

> Yürütme: Codex görev görev yazar; ana oturum doğrular, commit/PR açar, CI yeşilse otomatik birleşir.

**Hedef:** Onaylı taslağı (19, 20a, 20b) Stok Kartları üzerinde uçtan uca uygulamak; Liste kalıbı davranışları tüm Liste ekranlarına kalıp düzeyinde gelir.
**Spec:** `docs/superpowers/specs/2026-11-29-stok-kartlari-sablon-design.md` (+ onaylı yanıtlar), `2026-11-29-sag-panel-ozellik-sozlugu-liste.md`, `2026-11-29-sag-panel-ozellik-sozlugu-kayit-belge.md`; çizimler `docs/design-proposals/studio-sadelestirme/19,20a,20b`.

## Global kısıtlar
- Tenant kapsamı yalnız `tenant_id` claim'inden; yeni uç nokta gerekmez, gerekirse izin kataloğu girdisi.
- Standart JSON değişirse `version` artar, `updates.from` eski değer, `SystemPageStandards.versions.txt` yenilenir.
- Kalıp kuralları (`PageTemplateRules.cs`) gevşetilmez; yeni prop eklenmez (sözlük mevcut 211 prop'u kapsar).
- UTF-8 BOM'suz, Türkçe karakter gerçek, `\uXXXX` kaçışı yok.

## Review Focus
1. Süzgeç satırı dar ekranda sarılmalı, yatay kaydırma olmamalı.
2. Seçili satır silinir/süzgeçle kaybolursa detay alanı kapanmalı.
3. Göstergeler 4'ten az/çok olduğunda da tek satır (dar alanda 2×2) kalmalı.
4. Studio'da silinen bileşen Geri al ile aynı yere dönmeli; dialog içeriği silinince bağlı komut uyarı vermeli.
5. Kalıp dışı/eski sayfalar (şablonsuz) bozulmamalı.

### Görev 1 — ERP Liste kalıbı + Stok Kartları
Dosyalar: `frontend/erp-web/src/TenantCustomPage.tsx`, `custom-page/FilterBar.tsx`, ilgili CSS, `system-pages/inventoryStockStandard.test.tsx`, `src/Hosts/AIERP.Api/SystemPages/Standards/inventory-stock.json`.
- Arama + tüm süzgeç alanları tek satır (FilterBar içinde arama ilk öğe); göstergeler tek satır grid (`repeat(auto-fit,minmax(180px,1fr))`, <720px 2×2).
- `contextPanel` yalnız seçili satır varken render; seçim yokken liste tam genişlik.
- Negatif stok bilgisi başlık yanında rozet (Açık/Kapalı, açıklama title'da).
- Hareket penceresi başlığı stok/depo adı; form iki sütun.
- Test: seçimsizken detay yok, seçince var; süzgeç satırında arama + 3 süzgeç aynı kapsayıcıda.

### Görev 2 — Studio sol panel + silme (PR #237 birleştikten sonra)
Dosyalar: `frontend/development-studio/src/platform-tools/erp-src/page-designer/LeftPanel.tsx`, `leftPanelModel.ts`, `LowCodeDesignerPage.tsx`, css.
- Sekmeler: Bileşenler (kalıba göre gruplu, kullanılamazlar gerekçeli) / Katmanlar (insan adlı ağaç, sürükle sırala, hover çöp) / Veri kaynakları (okuma/yazma rozeti, kullanan bileşenler, bekleme süresi) / Kullanılabilir veriler (gruplu, Türkçe etiket, ham ifade Gelişmiş'te).
- Panel genişlikleri 260/320, sürükleme 220–420, katla.
- Silme: başlık ⋯ menüsü (Kopyala, Taşı, kırmızı Sil), Delete tuşu, onay + Geri al.
- Test: leftPanelModel sayaçları ağaçla aynı; silme + geri alma.

### Görev 3 — Studio sağ panel ortak iskeleti
Dosyalar: sağ panel bileşenleri (`page-designer/*Inspector*` / `PropertyPanel*`).
- Her türde Başlık satırı → Ne gösterir → Davranış → Görünüm (katlı) → Gelişmiş (katlı); türlere göre alanlar sözlük belgelerindeki tabloya göre.
- `steps` paneli: sıralanabilir adımlar + etkinlik koşulu.
- Test: her tür için bölüm sırası; teknik alanlar yalnız Gelişmiş'te.

### Görev 4 — Doğrulama ve yayılım
- erp-web + studio `npm run build`, ilgili vitest, `SystemPageStandardsTests`; PR, `--auto`.
- Sonra Liste kalıbını kullanan diğer standartlarda ekran ekran kontrol.
