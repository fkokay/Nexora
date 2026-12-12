# Fiziksel stok sayımı: ilk kapsam

- Tek etkin depo ve tek raf, çevrimiçi masaüstü veya klavye gibi çalışan el terminali. Barkod/ürün kodu okutmak satırı ekler veya açar; tek başına miktarı artırmaz. Birden çok lot/seri olan üründe kesin lot/seri kodu gerekir.
- Sayım başlatılırken raftaki hareketlerden sistem miktarı alınır. Boş miktar “sayılmadı”, 0 “fiziksel olarak yok” demektir. Her fark için açıklama zorunlu; seri miktarı yalnız 0 veya 1 olabilir. Taslak ve inceleme stok yazmaz.
- Bir başka, yürütme yetkili kullanıcı farkları uyguladığında asıl stok defterine yalnız farklar girer. Değerli farklar, etkin ve ayrı Stok Varlığı / Stok Sayım Noksanı / Stok Sayım Fazlası hesapları gerektirir; eksi ve artı farkların fiş yönü ters olur. Maliyeti olmayan bir fark veya kapalı dönem işlemi engeller. Şablon hesap numarası seçmez.
- Kesimden sonra sayılan rafa işlenen hareket (aynı net bakiyeye dönse bile) eski sayımı geçersiz kılar. Başka raftaki hareket tek başına bunu yapmaz. Eski gözlem saklanır; yeni kesim ve yeniden sayım gerekir. Kayıt ânındaki yeniden kontrol ve yazımlar tek serializable SQL işlemi içindedir.
- Sayımı yapan kendi sayımını onaylayamaz veya geri alamaz. Onay ve geri alma kanıtı saklanır. Raf daha sonra değişmişse geri alma engellenir; işlem açık bir dönemde, bağlı ters stok ve ters yevmiye ile yapılır. Tek bir hareketin ayrı ters kaydı engellenir. Satış rezervasyonları korunur. Karantina deposu seçilemez.
- Stok Sayımı izinleri açıkça tanımlanır: read / create / update / execute. Bu sürüm depo bazında yeni erişim yetkisi modeli, çevrimdışı eşitleme, kameradan barkod veya genel depo kilidi getirmez.

## Dağıtım güvenliği

Platform izin tanımları ve mevcut ERP tenant katalogları ayrı şema geçişi gerektirir. İlk gönderim yalnız mevcut kontrollü yayın akışı, doğrulanmış test katalogları ve yedekler üzerinden yapılır. Sayım kaydı varsa Tenant şeması geriye doğru silinmez. İlk sayım farkı kaydedildikten sonra, sayım hareketlerinin ayrı ters kaydını engellemeyen eski API sürümüne trafik döndürmek güvenli değildir; ileri düzeltme veya bu korumayı içeren geri dönüş sürümü gerekir.
