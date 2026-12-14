# Doğrudan nakit bütçesi

Sayfa container'ı API, durum ve işlemleri yönetir. `components/` içindeki TSX dosyaları sunum katmanını içerir:

- `DirectCashBudgetForecast`: onaylı planların tahmin tablosu (listenin altında tek kart)
- `DirectCashBudgetPlanList`: ortak liste düzeni — sol durum filtresi ve Sıfırla, kiracı ekran görünümüne göre sütunlar, Yeni / Aç komutları ve alt bilgide onay bekleyen plan sayısı. Plan düzenleyicisi, ayrıntı ve nakit tahmini kendi iş akışlarını korur.
- `DirectCashBudgetEditor`: taslak formu ve aylık satırlar
- `DirectCashBudgetDetail`: açılan plan belge yüzeyinde; Düzenle ve Onayla İşlemler menüsünde

Paylaşılan veri tipleri ve biçimlendirme yardımcıları `types.ts` içinde tutulur.
