# Nexora ERP sayfa şablonları

Yeni standart bir ERP ekranını baştan tasarlamak yerine `frontend/erp-web/src/page-templates` altındaki şablonlardan birini seçin. Şablon başlığı, boşlukları ve işlemlerin yerleşimini belirler. Sayfa tanımı veriyi, alanları, yetkileri ve iş kurallarını belirler.

| Ekran türü | Şablon | Yerleşim |
| --- | --- | --- |
| Liste | `list` / `ListTemplate` | Başlık ve işlemler → varsa özet kartları → filtreler → ortak grid → sayfalama |
| Kayıt kartı | `record` / `RecordTemplate` | Başlık, kayıt özeti ve işlemler → gruplanmış alanlar → varsa alt içerik |
| Belge | `belge` / `DocumentTemplate` | Başlık, durum ve işlemler → belge alanları → satırlar → toplam ve işlem geçmişi |
| Rapor / serbest | `free` / `FreeTemplate` | Ortak başlık; basit, elle çalıştırılan raporlarda `ReportTemplate` ile parametreler → sonuçlar |

- Ortak başlık `PageShell` ve `PageHeadingFrame` üzerinden gelir. Özel ERP sayfaları kendi gövdelerini korurken aynı başlığı kullanabilir. Örneğin asistanın gövdesi `AssistantTemplate` içindedir.
- Standart liste özetini filtrelerin üstünde gösterin. Özet verisi olmayan bir ekranda, sayfalanmış sonuçlardan toplam veya durum göstergesi üretmeyin.
- Etkileşimli liste tablolarında [ortak ERP grid’ini](erp-shared-grid.md) tercih edin. Düzenlenebilir belge satırları, özel rapor/hesaplama tabloları ve kiracıya özel görünümler ayrı davranış gerektirebilir. Studio ve oturum açma ayrı arayüzlerdir.
- `src/Hosts/AIERP.Api/SystemPages/Standards` içindeki gömülü ekran tanımlarına desteklenen bir `definition.template` ekleyin. ERP Web testleri geçersiz ya da eksik bir şablonun standart ekranı sessizce eski düzene döndürmesini engeller. Bu kural kiracıya özel ekran tanımlarına uygulanmaz.

## Yayın öncesi firma kontrolü

- Salt okunur `GET /api/system-pages/runtime` yanıtında ilgili ekranı arayın. `mode: standard` için `revision` yerleşik sürümdür; `override` için firmanın yayımlanmış kopyasının revizyonudur. Taslak kullanımda değildir. Anahtar yoksa standart veya yayımlanmış kopya bu firma için sunulmuyor.
- Satınalma Teklifleri (`sales-purchase-quotes`) yerleşik v4’te üç durum kartını gösterir. Firma kopyaları otomatik değiştirilmez. Kartları bir kopyaya eklemeden önce Studio’da farkı inceleyin; mevcut kolonları, filtreleri ve işlemleri koruyun. Kopya kayıt sonrası yalnız listeyi yeniliyorsa, yeni teklif sayacının da yenilendiğini ayrıca kontrol edin.
- Yalnızca salt okunur kontrol yaparken `/published` veya `/new-items` uçlarını kullanmayın. Bunlar varsa bekleyen zorunlu güncellemeleri uygulayıp firma ekranına yeni revizyon yazabilir.
