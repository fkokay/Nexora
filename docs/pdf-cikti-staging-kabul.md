# PDF çıktı servisi: izole kabul ve dağıtım kapıları

Mevcut teslim Windows döngü adresindeki yerel pilottur. Standart/ölçülmüş PDF aktarımı ve test imzası yerel sentetik kabul kapsamındadır; ayrı staging hedefi ve gerçek sağlayıcı kabulü NOT RUN. Yayın veya Linux/IIS hedefi değildir. Üretim Web derlemesi yerel servis bağlantısını içermez.

## Sentetik kabulü çalıştırma

`tools/pdf-output-service` klasöründe README'deki ayrı Python sanal ortamını kurun. Mevcut frontend geliştirme Playwright kurulumu, Node.js ve sandbox'lı Microsoft Edge gerekir. Komutlar harici ERP'ye bağlanmaz; HTTP kabulü dinamik bir yerel portta açılır ve test bittiğinde durur.

```powershell
$env:NEXORA_RUN_RENDER_ACCEPTANCE='1'
.\.venv\Scripts\python.exe -B -m unittest discover -v
node --test test_render.cjs
```

- Standart ve ölçülmüş raporları gerçek yerel HTTP servisiyle PDF'e dönüştür; ana sayfaların metni, sayfa boyutu, düzeni ve seçili ekin ilk sayfasına giden yer imi değişmesin.
- Geçersiz sayfa/aralık, şifreli/imzalı/etkin PDF, yetkisiz origin, geçersiz yerel token, boyut ve sayfa sınırı işleme alınmasın. Olay kaydı belge veya token içermesin.
- Test sertifikası yalnız tek işte ve bellekte üretilsin. Birleşik PDF doğrulansın; test modu dışında gerçek imzalı çıktı iddia edilmesin.

## Ayrı staging için NO-GO kapıları

1. **Hedef:** ERP'ye veya canlı entegrasyonlara yazamayan, erişimi ayrıca onaylanmış staging. Yalnız sentetik tenant ve dosyalar. Yerel prototipi internete açma.
2. **Yetki:** ERP'nin sunucu tarafında zaten doğruladığı sipariş ve ek referansları. Doküman aktarmadan önce izin/tenant yeniden doğrulaması. İki sentetik tenantla aynı belge/ek ve farklı tenant reddi. İşleme servisi ERP oturumu, açık URL, SQL ve üretim kimlik bilgisi kabul etmez.
3. **İzolasyon:** Arka uç bağlantısı özel ağ veya doğrulanmış servis kimliği üzerinden; doğrudan tarayıcıya açılmaz. Ayrı ağsız PDF işçisi, geçici işlem alanı, iş başı boyut/sayfa/süre sınırları, kapalı varsayılan, sağlık ve geri dönüş. Mevcut localhost servis, bu sunucu tasarımının yerine geçmez.
4. **Gerçek imza:** Önce sağlayıcı ve izin profili seçilir. Sistem imzadan önce kesin birleşik çıktıyı oluşturur; sertifika anahtarı ERP'ye veya PDF işçisine taşınmaz, yetkili sağlayıcıda kalır. Kullanıcı onayı, izin kontrolü, sağlayıcı testi, güven zinciri doğrulaması ve imza başarısızsa imzasız dosyayı imzalı diye sunmama kapıları ayrı çalıştırılır. Bu pakette gerçek imza sağlayıcısı bağlanmadı; gerçek sertifika veya anahtar kullanılmadı.
5. **Kabul kanıtı:** Belgelerin ve izinlerin görülmesi, hatalı/duble iş, tarayıcı ve işçi ayrımı, sürüm ve rollback. Her kapı için PASS/FAIL/NOT RUN yaz; yerel sonucu uzak staging PASS olarak kullanma.
