# Şube, fabrika ve depo bazlı erişim

## Bugünkü durum

Tenant kimliği şirket sınırını belirliyor. Mevcut işlem yetkileri bir menüyü veya işlemi açabiliyor; bazı modüller durum, cari veya belge sahibi üzerinden satır ayırıyor. Bu kurallar, aynı firma içindeki depo veya fabrika erişimini kendiliğinden ayırmıyor. Raporlardaki depo seçimi bir görüntüleme filtresi; yetki değil.

Depo kartı ve üretim iş merkezi kendi firma kimliğine bağlı. İK işyeri ve takvim kayıtları bordro amaçlı. Bunları fabrika veya şube güvenlik sınırı olarak kullanmayalım. Şube ve fabrika ile depo ve iş merkezi ilişkileri açıkça tanımlanmalı. Varsayılan veya son kullanılan depo izin vermemeli.

## Önerilen sıra

1. **Salt okunur depo pilotu:** Atanmış, etkin depoların bakiye, hareket, raf ve transfer raporları. Transfer belgesi iki deponun adını gösterdiği için iki uç da atanmış olmalı. Depo dışı hareketler, bağlı olmayan stok kartları, atanmamış raflar ve sistem karantinası sonuç veya toplamlara girmemeli. Boş atama sıfır sonuç demek. Ekran filtresi yalnız bu kümeyi daraltır.
2. **Üyelik ve yönetim:** Firma üyeliğine bağlı açık bir pilot profili, yönetici tarafından verilen depo atamaları ve atama/kaldırma denetim kaydı. Uygulama yetkisi ile konum ataması kesişir; konum ataması tek başına işlem yetkisi vermez. Firma çapında çalışan mevcut kullanıcıların yetkisi kendiliğinden değişmez. Pilot profili açıldıysa atama kaydının bulunmaması, etkin olmayan üyelik veya hatalı kapsam çözümü hiçbir erişim vermemeli.
3. **Alternatif erişim noktaları:** İlk kullanıcıyı atamadan önce depo listesi, raf/lot/seri, stok kartının yan ekranları, çıktı ve CSV, özel sayfa sorguları, Rapor Oluşturucu ve ERP Asistanı aynı sınırı kullanmalı; henüz kapsamı doğrulanmayan yol, pilot kullanıcıya açılmamalı. Yalnız menüyü gizlemek yeterli değil.
4. **Depo işlemleri:** İç giriş/çıkış, sayım, düzeltme, iade ve alınan/gönderilen transfer. Yetki işlemin yazıldığı yerde tekrar kontrol edilir. Transfer veya sevk iki farklı konumu etkiliyorsa her iki yer için ayrı işlem yetkisi gerekir; bir ayağı yetkisiz işlem kısmen kaydedilmemeli. Onaylayan kullanıcının da işlem ve konum yetkisi doğrulanmalı.
5. **Fabrika ve şube:** Yetkili iş merkezleri, kapasite, operasyon kuyruğu, üretim bildirimi ve başka konumdan malzeme çekme. Sonra şube satış/satınalma, bağlı stok ve yöneticilere özel birleştirilmiş raporlar. Sahipliği tanımlanmayan eski kayıt bir konuma tahminle atanmaz. Ortak cari ve ürün kartlarının hangi alanlarının paylaşılacağı ayrı tanımlanır.

## Yayın koşulları

- Aynı firmada en az iki depo ve ayrı bir firma kullanarak izin verilen satırları, toplamları, boş atamayı ve eski/yeni atamayı doğrula.
- Üretim kayıtlarında yanlış görünürlük testi yapma; sentetik kullanıcılarla liste, detay, rapor, dışa aktarma ve yazma senaryoları çalıştır.
- Pilot kapsamı etkinleştirilmeden önce uygulama izinleri, yönetim ekranı, denetim kaydı ve kapsam dışı yolların kapanması birlikte doğrulanmalı. Eksik bir yolu açık bırakıp pilotu “kısıtlı” diye tanıtma.
- Bir yetki ataması kalktıktan sonra sonraki istek yeni yetkiyi okumalı. Varsa önbellek ve devam eden işlem kuralları ayrı test edilmeli. Tüm firmayı kilitlemeden bir pilot kullanıcının profilini geri alma yolu korunmalı.

## Bu dalın kapsamı

Yalnız dört depo/stok raporunun ortak sorgu sınırı. İç sorgulara atanmış veya mevcut firma çaplı kapsam açıkça veriliyor. Pilot kapsamı sunucu tarafından oluşturulabiliyor, ancak gerçek üyelik çözümleyicisine veya menüye henüz bağlı değil. Mevcut HTTP rotaları ve canlı kullanıcı atamaları değişmiyor. Bu dal tek başına yetkilendirme yayını değildir.
