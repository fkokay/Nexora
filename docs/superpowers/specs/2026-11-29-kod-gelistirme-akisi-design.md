# Kod geliştirme akışını sadeleştirme taslağı

Tarih: 2026-11-29  
Durum: Taslak; kullanıcı kararı bekleyen mimari tutarsızlıkları var.

## Sorun

Kullanıcı dosyaya kod yazdıktan sonra test, commit, sürüm adayı, paket ve dağıtım için birden fazla teknik ekranda ilerlemek zorunda kalıyor. Test hedefi seçimi teknik, onaylar farklı modal ve adımlara dağılmış, Contributor rolündeki kullanıcı teste geçemediğinde talebi devredemiyor. Hangi aşamada kimin yanıtının beklendiği de belirsiz. Kullanıcıya bir sonraki eylemi söyleyen, varsayılanları dolduran ve karar noktalarını tek ekranda anlaşılır kılan bir akış gerekli.

## Birleşen adımlar: bugün → yeni

| Bugünkü akış | Yeni arayüz akışı |
| --- | --- |
| Çalışma alanı isteği → onay → checkout oluştur → izole dal oluştur → dosyaları aç (4 ayrı tıklama) | Talep onayında checkout ve izole dal otomatik hazırlanır; hazırlık ilerlemesi gösterilir ve hazır olunca doğrudan dosyalar açılır. |
| “Onaylı yazma” modu → her Ctrl+S işleminde onay penceresi | “İzole çalışma alanı” başlığı; ilk kaydetmede oturum başına bir kez açık onay, sonraki Ctrl+S işlemleri onay olmadan. Değişen dosyalar görünür. |
| Test keşfi → hedefi teknik olarak seçme → onay penceresi → çalıştırma ve yoklama | Dene ekranında uygun hedef önseçili, “Hedefi değiştir” bağlantısı ve tek açık onay kutusu; tek ana eylem “Testleri çalıştır”. Contributor için “Test talep et” Maintainer'a yönlendirir. Sonuçta geçti/kaldı ve “AI ile hatayı açıkla”. |
| Git durumu → commit/test eylemi → commit mesajı → ayrı onay; 409 kayıtsız dosya | Gönder ekranında AI önerili commit mesajı, değişiklik özeti, aynı HEAD için test kanıtı ve tek açık “Sürüm adayı olarak incelemeye gönder” onayı. Kayıtsız dosya varsa dosya yolu ve “Dosyayı aç/kaydı oluştur” çözümü. |
| Adayı kaydet → farklı kişi incelemesi → SemVer → paket → staging için ayrı ekranlar | Yayınla sihirbazı: önerili SemVer, paket ve staging. Paket ve staging kendi açık onay kutularına sahip; her adımda tek bir ana eylem. |
| Üretim onay isteği → ayrı TenantAdmin kararı → üretime dağıt → migration onayı | Üretim için “Onay iste”; uygun TenantAdmin adları ve rolleri gösterilir. Dağıtım ve migration onayı ayrı açık kutular ve ayrı kararlar olarak kalır. |
| Kuyruk dolu, hedef yok, eski dosya gibi kısa/teknik hata mesajları | Her hata nedenini ve kullanıcının yapacağı tek sonraki eylemi anlatır: sıraya girince bildir, test dosyalarını göster, güncel dosyayla karşılaştır. |

## Akış kararı

- Kalıcı üst şerit: **Yaz → Dene → Gönder → Yayınla**. Her aşama bekliyor, sende veya adı verilen başka bir kişide bekliyor durumunu gösterir (ör. “Ayşe Yılmaz onayı bekliyor”).
- Talep onayından sonra checkout ve izole dal otomatik provision edilir. Ara işlem sayfası yerine hazırlanıyor durumu ve ilerleme gösterilir; tamamlanınca dosya gezgini açılır.
- Her görünümde birincil düğme, kullanıcının şu anda yapması gereken tek eylemi söyler. Talep başka roldeyse açıkça delege eder ve alıcıyı adıyla belirtir.
- Taslakta tek HTML, bu beş görünüm arasında geçiş sağlayan gezilebilir prototiptir: [22-kod-gelistirme-akisi.html](../../../design-proposals/studio-sadelestirme/22-kod-gelistirme-akisi.html).

## Değişmeyen güvenlik sınırları

Arayüz sadeleşmesi sunucu yetkisini genişletmez. Aşağıdaki kontroller ve kararlar değişmez:

- Sunucu tarafındaki onay bayrakları ve yetki kontrolleri gerçek otoritedir; arayüz onayı bunların yerine geçmez.
- Talep sahibi kendi talebini onaylayamaz kuralı ve aday/üretim kararlarındaki farklı kişi kuralları korunur; aşağıdaki iki mimari tutarsızlık ayrıca karara bağlanmalıdır.
- Kaydetme kod çalıştırmaz. Uygulama onayı, SHA-256 eski kaynak kontrolü, atomik yazma ve audit kalır.
- Test/build için sunucu onayı gerekir. Test snapshot'ı sınırlı kaynaklardan hazırlanır; sandbox ağsız, sırsız, veritabanı ve workspace erişimi olmadan çalışır. npm script'i veya keyfi paket kurulumunu çalıştırmaz.
- Commit yalnızca yalıtılmış yerel dalı günceller; mevcut HEAD ve seçili değişiklikler doğrulanır. Push/PR için ayrı inceleme ve onay gereksinimleri korunur.
- Sürüm adayı, aynı temiz HEAD için başarılı test kanıtı gerektirir; aday kararı değiştirilemez ve ayrı kişi onayı korunur.
- Üretim onayı, üretime dağıtım onayı ve migration onayı ayrı işlemlerdir. Migration kararı ayrıca onaylanır.

## Sunucu tarafı gereksinimler

1. Onaylı çalışma alanı talebi tamamlanınca API/Runner mevcut yetki, depo allowlist'i ve audit kontrolleriyle checkout ve izole dalı otomatik hazırlamalı; UI yalnızca provision durumunu göstermeli. Başarısız/tekrar denenen provision güvenli ve idempotent olmalı.
2. Ctrl+S oturum başına bir defa arayüz onayı almalı; yazma işlemi her dosyada mevcut sunucu onay bayrağı, SHA-256 doğrulaması, güvenli yol ve audit denetimlerini tekrar uygulamalı. Oturum onayı sunucu kontrollerini atlamamalı.
3. Test hedefi varsayılanı sunucunun keşfettiği izinli hedeflerden seçilmeli. Gönderilen hedef Runner tarafından yeniden doğrulanmalı; sandbox sınırı, onay, kaynak sınırları ve kuyruk politikası aynı kalmalı.
4. Contributor test eylemi test çalıştırmamalı; yetkili Maintainer'a açık bir test talebi oluşturmalı. Talep, proje/çalışma alanı/HEAD/hedef ile bağlanmalı, audit edilmeli ve yinelenen talebi güvenle ele almalı. Durum ve beklenen Maintainer adı istemciye dönmeli.
5. Gönderme eylemi kayıtsız dosya listesini sunucu tarafında belirgin ve dosya bazında dönmeli. Commit mesajı, seçili değişiklikler, beklenen HEAD, test kanıtı ve onay tek akışta sunulabilir; ancak mevcut commit onay bayrağı ve HEAD/hash denetimleri atlanmamalı.
6. Yayın sihirbazı UI düzeyinde paket ve staging onaylarını ayrı toplamalı. Backend işlemleri bağımsız ve audit'li kalmalı; SemVer ve paket hash doğrulamaları sunucuda yapılmalı.
7. Üretim onayı isteği yalnızca uygun kişilere yönlendirilmeli. Üretim dağıtımı ve migration için ayrı sunucu onayı, adaydan farklı TenantAdmin koşulu ve değiştirilemez audit kararı korunmalı.
8. Kuyruk dolu, test hedefi bulunamadı ve 409 eski dosya yanıtları UI'nın eylem metni oluşturabilmesi için kararlı hata kodu ve ilgili dosya/hedef bilgisi sağlamalı; istemci genel hata metnine düşmemeli.

## Architecture ile kod arasındaki tutarsızlıklar — karar gerekli

Bu iki maddeyi tasarım kendiliğinden çözmez; davranış kararı kullanıcıya aittir.

1. **TenantAdmin kendi çalışma alanı talebini onaylayabiliyor.** Kod yolunda requester için self-approval yasağı TenantAdmin'i dışarıda bırakıyor; [architecture.md](../../../architecture.md) ise “A requester cannot approve their own workspace request” diyerek rol ayrımı olmadan yasak koyuyor. Hangi kaynak davranışı bağlayıcı olmalı?
2. **AI kodunu uygulayan kişi testi kendisi çalıştırabiliyor.** Kodda test çalıştırma, rol/izin kontrolleriyle yapılmakta; AI önerisini uygulayan kişinin test başlatmasını engelleyen bir farklı kişi kontrolü yok. [architecture.md](../../../architecture.md) test çalıştırmayı Maintainer/TenantAdmin onayıyla tarif ediyor, ancak AI kodunu uygulayan kişi ile test çalıştıran kişinin farklı olacağını söylemiyor. Kişi ayrılığı güvenlik kuralı mı, yoksa rol onayı yeterli mi?

İki karar alınana dek prototipte kişi adları ve mevcut test/aday/üretim onay adımları görünürdür; sunucu davranışı değiştirilecek bir öneri yapılmamıştır.

## Açık sorular

1. TenantAdmin, kendi çalışma alanı talebini onaylayabilmeli mi? (Yukarıdaki tutarsızlık 1.)
2. AI kodunu uygulayan kişi testleri başlatabilmeli mi, yoksa ayrı bir Maintainer/TenantAdmin zorunlu mu? (Tutarsızlık 2.)
3. Oturum başına kaydetme onayı Studio sekmesi açık kaldığı süre boyunca mı, yoksa kullanıcı çalışma alanından çıkana kadar mı geçerli sayılmalı?

## Onaylanan yanıtlar (2026-11-29)

1. TenantAdmin kendi çalışma alanı talebini onaylayabilir (tek yöneticili firmalar); `docs/architecture.md` buna göre güncellenir. Maintainer kendi talebini onaylayamaz.
2. AI kodunu uygulayan kişi testleri başlatabilir; testler ağsız/sırsız sandbox'ta çalıştığından ayrı kişi şartı aranmaz. `docs/architecture.md` ve CLAUDE.md'deki "applied AI code is never executed by the applier" ifadesi "uygulayan servis (Runner) kodu çalıştırmaz; testler yalnız sandbox'ta, ayrı onayla" olarak düzeltilir.
3. Kaydetme onayı kullanıcı çalışma alanından çıkana kadar geçerlidir (çalışma alanı + kullanıcı başına; sunucuya her kayıtta `approvalConfirmed` yine gönderilir).
