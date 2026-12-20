# Nexora yerel PDF çıktı servisi

Baskı önizlemesindeki **Yazdır / PDF kaydet** ile ana PDF'yi oluşturun. Ardından yerel serviste ana PDF'yi ve en fazla dört eki seçin. Servis sayfaları seçili sırada birleştirir. Her ekte **Sayfalar** boşsa bütün sayfalar eklenir; örneğin `2-4, 7` yalnızca bu dört sayfayı ekler. Tekrarlanan, olmayan ya da ters aralıklar çıktıyı durdurur. Ana PDF daima tüm sayfalarıyla kalır. İsteğe bağlı **Yer imi** başlığı PDF okuyucunun yer imleri listesinde ekin ilk seçili sayfasına götürür. Boş bırakırsanız o ek için yer imi eklenmez; mevcut İçindekiler bağlantıları etkilenmez. Dosya ekleri, boyutları değiştirilmeden sayfa olarak eklenir; eklerin bağlantıları taşınmaz. Ana belgenin desteklenen dahili İçindekiler bağlantıları korunur.

Bu ayrı yerel pilot mevcut Nexora Web/API paketine bağımlılık eklemez. Yerel geliştirme önizlemesinde, hem sayfaları önceden ölçülmüş hem standart satış siparişi için **Ekler için önizlemeyi aktar** mevcut baskı görünümünü yerel servis sekmesine taşır; ana PDF'yi dosya olarak kaydetmek gerekmez. Standart belgede Edge mevcut yazdırma stilini kullanarak sayfa sonlarını oluşturur. Servis ancak **PDF çıktısını hazırla** seçildikten sonra PDF üretir. Elle PDF seçme yolu korunur. Servis kendi oluşturduğu yerel sayfa dışında hiçbir ERP oturumu, şablon, sertifika veya dosya deposuna bağlanmaz. Yerel pilotu internete açmayın; harici kullanıcıların gönderdiği PDF'leri yüklemek için kullanmayın.

## Başlatma

Python 3.11+ ile klasörde ayrı bir sanal ortam kurun ve gereksinimleri yalnız o ortama kurun. Önizleme aktarımı için ayrıca kurulu Microsoft Edge, Node.js ve Nexora frontend geliştirme ortamının mevcut Playwright kurulumu gerekir; servis ayrı bir tarayıcı profili kullanır, JS/harici ağ erişimi kapalıdır.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -B server.py
```

Tarayıcıda **http://127.0.0.1:8766/** adresini açın. Port doluysa `--port` seçeneğiyle başka bir yerel port verin. Terminalde Ctrl+C ile durdurun. Temel testler: `python -B -m unittest discover -v`. Sandbox'lı Edge ile standart ve ölçülmüş uçtan uca HTTP kabulü için [staging kabul dokümanına](../../docs/pdf-cikti-staging-kabul.md) bakın.

## Çalışma sınırları

- En fazla **1 ana PDF + 4 ek; toplam 12 MiB ve 120 sayfa**. İmzalı, şifreli, form/etkin içerik taşıyan veya okunamayan dosyalar bu pilotta desteklenmez.
- Önizleme aktarımı yalnız `http://127.0.0.1:5173` veya `http://localhost:5173` geliştirme önizlemesinden, kullanıcı tıklaması ve tek kullanımlık eşleşmeyle çalışır. Önizleme en fazla 2 MiB ve 120 ölçülmüş sayfadır; aktarılmış HTML servis ekranına eklenmez. Her şey yerelde ve bellektedir.
- Bu, güvenilmeyen dosyalar için bir PDF temizleme servisi değildir. Yalnızca bilinen kaynaktan gelen dosyaları seçin. Yüklemeler ve çıktı sunucuda dosyaya yazılmaz. İşlem ayrı bir alt süreçte bir süre sınırı içinde çalışır. Girdi dosyaları değişmez.
- **Test imzası** kapalı başlar. Açıldığında, geçici test kimliğiyle tüm çıktıya dijital imza eklenir ve ayrı doğrulamadan geçer. Test sertifikası yalnız test bağlamında güvenilir; gerçek e-imza/mali mühür değildir. İşletim sistemi güven deposu değiştirilmez.
- Canlı entegrasyon, yetkili ERP belge/ek kaynağını sunucudan bağlamayı, PDF oluşturmayı izole işçiye taşımayı, dosya izolasyonu/iş kuyrukları ve yetkili gerçek imza sağlayıcısını gerektirir. Bu pilot bunun yerine geçmez.
