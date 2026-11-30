# Studio yazılımcı ekranı: taslak ve mevcut durum farkları

Tarih: 2026-11-30  
Kapsam: salt-okunur kaynak incelemesi. Durumlar, taslak 06/10 ve bugün Studio menüsünden erişilebilirlik açısından değerlendirilmiştir.

## Kısa sonuç

Yazılımcı ekranı tamamen eksik değil. `Firma modülü` menüsünün altındaki proje/çalışma alanında, kaynak klasör düzeni tanınırsa `Yapı taşları` görünümüne geçiliyor. Veri kaynağı, eylem ve yazılımcı bileşeni formları, SQL önizleme ve katalog sürüm taslağı/etkinleştirme akışı çalışır biçimde kodlanmış. İlk kez kullanan için menüden keşfedilmesi zor; uzantı (WASM) formu/denemesi, çalışma alanı içinde deneme firmasını açma ve talebe doğrudan yanıt yazma taslakta var, burada yok. Ekran tasarlama ise ayrı `Ekranlar` menüsünde mevcut.

## Mockup alanları

| Mockup alanı | Durum | Bugün nerede / erişim yolu |
|---|---|---|
| Rol ve ana gezinme (07; 06) | Var | `shell/studioNav.ts`: Developer menüsünde Ana sayfa, Gelen talepler, Firma modülü, Ekranlar, Kurallar, Yayınlar. `App.tsx` Firma modülünde `StudioProjects` açar. Yazılımcı: Firma modülü → proje → çalışma talebi/branch çalışma alanını aç. |
| Ekran oluşturma | Var, ayrı akış | Firma modülünün içinde değil. Yazılımcı menüsündeki **Ekranlar** → native sayfa tasarımcısı. Kaynaklar ve bileşenler ayrı düzenlenir. |
| Sol yapı taşı ağacı | Kısmen | `studio-projects/catalog/CatalogWorkbench.tsx`: Veri kaynakları, Eylemler, Bileşenler, Dosyalar grupları ve `+ Yeni`. Görünüm yalnız katalog kökü tespit edilirse oluşur. Mockuptaki Uzantılar grubu yok. |
| Yapı taşları / dosya düzenleme | Var, koşullu erişim | `StudioProjects.tsx` (`useCatalogWorkspace`, `catalogToggle`): açık workspace’te `Yapı taşları` ↔ `Dosyalar`; tanınan `modules/<kod>` veya katalog klasörleri gerekir. Katalog formları Git’teki JSON/SQL/CSS/JS dosyalarına yazar; dosya görünümünde doğrudan düzenleme de var. |
| Talep özeti | Kısmen | `studio-projects/WorkspaceExplorer.tsx`: talep başlığı/açıklaması gösterilir. Taslaktaki tek satır “Talep #214 …” şeridi ve `Talebe yanıt yaz` eylemi yok. Sohbet/kod inceleme yorumları mevcut; talep yanıtı olarak tasarlanmamış. |
| Branch çipi | Var | `WorkspaceExplorer.tsx`: workspace branch adı görüntüleniyor. Firma modülü → proje → çalışma alanı açınca görülür. |
| “Deneme ortamında aç” | Kısmen / farklı kapsam | Workspace sürüm akışında yerel Staging dağıtımı `studio-projects/ReleaseDialog.tsx` içinde var; katalog/uzantı düzenleyicisinde tek tıkla deneme ortamı açma yok. SQL kaynağının “Önizle”si aşağıda ayrı. |
| Veri kaynağı: SQL/ERP işlemi, parametre ve kolonlar | Var | `catalog/DataSourceForm.tsx`, `catalog/catalogFormModel.ts`: Veri kaynakları → öğe veya + Yeni. Form ve SQL dosyası düzenlenebilir; ERP işlemi seçeneği de var. |
| Veri kaynağı “Önizle”, yeni kolon tespiti | Var | `DataSourceForm.tsx`: “Önizle”; sonuç kolonları/örnek satırlar ve kolon düzenleme alanı. API en çok 50 sonuç satırı döndürür. |
| Eylem formu | Var | `catalog/ActionForm.tsx`: Eylemler altında SQL veya ERP işlemi, parametreler/hedef/onay metni. |
| Uzantı formu ve “Dene” | Yok (Studio UI ve katalog API’si) | `catalogFiles.ts` katalog türleri yalnız dataSource/action/component. `ModuleSDK` WASM modülleri ayrı Platform modül kataloğunda paket olarak yüklenebilir; Studio’da firma modülüne uzantı ekleyip test eden editör yok. |
| Yazılımcı bileşeni formu | Var | `catalog/ComponentForm.tsx`: kod, ad, açıklama, yükseklik, en çok 10 danışman ayarı, CSS/JS; `ComponentPreview.tsx` “Önizle/Çalıştır”. Studio → Firma modülü → workspace → Yapı taşları → Bileşenler. |
| Sürüm yayınla / taslak katalog sürümü | Kısmen | `CatalogWorkbench.tsx` → `CatalogReleaseDialog.tsx`: semver ile taslak oluştur, sürümleri gör ve etkinleştir/geri dön. Commit edilmemiş katalog dosyaları yayını engeller. Sunucu şema ve etkilenebilecek sayfa kontrollerini yapar; bileşen içeren değişikliği yalnız TenantAdmin etkinleştirir. Mockuptaki test paketi, deneme ortamı ve kod incelemesi ön-koşul özeti yok. |

## Mevcut backend yetenekleri

| İşlem | API ve gerçek kapsam |
|---|---|
| Yapı taşı dosyalarını oku/yaz | AIService: `GET /studio/projects/{projectId}/workspace-requests/{requestId}/files`, `/file-content`; `POST .../apply-code-suggestion`. Katalog için CRUD endpoint’i değil, Git çalışma alanındaki dosya API’si kullanılır. |
| Veri kaynağı önizle | Platform API: `POST /api/custom-pages/catalog/previews` geçici paketi saklar; `POST /api/custom-pages/catalog/previews/{id}/items/{code}/run` SQL kaynağını çalıştırır, en çok 50 satır/kolon döndürür. ERP işlemi kaynağı bu SQL preview API’sinde çalıştırılmaz. |
| Katalog sürüm oluştur/oku/etkinleştir | `POST /api/custom-pages/catalog/releases` doğrulanmış **Draft** oluşturur; `GET /api/custom-pages/catalog/releases`, `GET /api/custom-pages/catalog`, `POST /api/custom-pages/catalog/releases/{id}/activate`. Ayrı `publish` endpoint’i yok. Etkinleştirme sayfa referanslarını ve bileşen-yetkisini denetler. |
| Uzantı/WASM paket yükle-yayınla | Platform API `src/Hosts/AIERP.Api/Program.cs`: `/api/platform/modules` grubu; `POST /releases` imzalı ZIP’i doğrular/yükler, `POST /releases/{id}/publish` platform kataloğuna yayımlar. Studio’ya bağlı firma kataloğundan farklı lifecycle. |
| Uzantıyı dene/çağır | Uzantı için taslak paket üzerinde ayrı bir test endpoint’i bulunamadı. `POST /api/tenant/modules/{moduleCode}/invoke` yalnız firmada etkin modülü çağırır; `ModuleSDK` manifest/capability doğrulaması ve PluginHost WASM çalıştırması var. “Test adresi”ne yönlendiren Studio akışı yok. |
| Bileşen yayınla | Ayrı component endpoint’i yok; `components[]` katalog paketine dahil edilerek aynı Draft/activate API’sinden geçer. Önizleme tarayıcıdaki sandbox iframe’inde, `ComponentPreview.tsx`; API’ye JS çalıştırma isteği göndermez. |

## Uygulama önerisi (küçükten büyüğe)

1. **Var olan ekranı görünür ve kestirme yap.** UI: `shell/studioNav.ts`, `App.tsx`, `StudioProjects.tsx`, `WorkspaceExplorer.tsx`; workspace açılınca katalog varsa `Yapı taşları` CTA’sını belirginleştir, katalog kökü yoksa yönlendirici boş durum göster. Branch/talep başlığını aynı araç çubuğunda toparla. API: mevcut workspace files ve `GET git-status`; yeni API gerekmez. Test: `shell/studioNav.test.ts`, `catalog/useCatalogWorkspace.test.tsx`, `WorkspaceExplorer` testi (boş katalog/CTA/branch görünürlüğü).

2. **Talep yanıtını ekle.** UI: `WorkspaceExplorer.tsx` talep şeridine yanıt paneli ekle; var olan sohbetle karıştırmadan talep kaydına bağlı yanıtları göster. API: AIService’de `GET/POST /studio/requests/{id}/replies` benzeri talep kapsamlı uçlar; üyelik/katılımcı yetkisi ve denetim kaydı. Test: AIService integration testleri (sahip/atanan kullanıcı, yetkisiz erişim, yanıt listesi/yazma), Studio component testi.

3. **Uzantı deneme akışını getir.** UI: CatalogWorkbench’e Uzantılar grubu; `catalog/ExtensionForm.tsx` veya Rust/WASM dosya editörü, Dene sonucu ve onaylı bağlantı seçimi. API: katalog uzantı şeması + `POST /api/custom-pages/catalog/previews/.../extensions/{code}/run` benzeri yalnız izole PluginHost/staging çağrısı; taslak paket hash’i, test bağlantısı ve kısa ömürlü imzalı çağrı. Mevcut `ModuleSDK`, paket doğrulayıcı ve PluginHost’u yeniden kullan; genel ağ/secret erişimi verme. Test: ModuleSDK/PluginHost unit ve API integration (geçersiz imza, capability/yetki, test endpoint’i etkinleşmemiş taslak, test sonucunun denetimi).

4. **Yayın iletişimini 06/10 ile tamamla.** UI: `CatalogReleaseDialog.tsx`, `ReleaseDialog.tsx` veya yeni katalog deneme adımı; ön kontrol özeti, taslak sürümü, varsa staging test ve kod inceleme durumunu göster. API: katalog Draft/activate uçları mevcut; gerekiyorsa katalog sürümüne bağlı test kanıtı/approval endpoint’i ekle, aktivasyonu kanıt olmadan geçirme. Test: mevcut `TenantCatalogEndpoints` integration testlerini ön-kontrol/başarısız test/bileşen-admin-yetkisi/bozuk sayfa uyumluluğu senaryolarıyla genişlet; dialog testlerinde adım durumları.

## Başvurulan tasarım ve kod

- Taslaklar: `docs/design-proposals/studio-sadelestirme/06-yazilimci-ekrani.html`, `10-yazilimci-bileseni.html`, `07-studio-yapisi.html`, `03-bilesenler.html`.
- İlgili tasarım kararı: `docs/superpowers/specs/2026-11-18-uyarlanabilir-erp-design.md` (katalog/Studio kaynak ilişkisi); mevcut Studio tasarım farkı raporu: `docs/superpowers/specs/2026-11-29-studio-tasarimci-taslak-farklari.md` (tasarımcı ekranı; yazılımcı ekranının envanteri değil).
- Frontend: `frontend/development-studio/src/shell/studioNav.ts`, `App.tsx`, `StudioProjects.tsx`, `studio-projects/WorkspaceExplorer.tsx`; `studio-projects/catalog/{CatalogWorkbench,DataSourceForm,ActionForm,ComponentForm,ComponentPreview,CatalogReleaseDialog}.tsx`; `catalog/{catalogFiles,catalogApi,catalogWorkspace}.ts`.
- Backend/SDK: `src/AI/AIERP.AIService/Program.cs`, `src/Hosts/AIERP.Api/Catalog/TenantCatalogEndpoints.cs`, `src/Hosts/AIERP.Api/Catalog/TenantCatalogSchema.cs`, `src/Hosts/AIERP.Api/Program.cs`, `src/Extensions/AIERP.ModuleSDK/README.md`.
