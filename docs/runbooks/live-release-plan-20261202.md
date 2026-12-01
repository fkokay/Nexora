# Canlıya alma planı — B6 kalite kontrol, Duran Varlık, sürüm doğrulaması (2026-12-02)

**Durum: yalnızca plan.** Hiçbir adım çalıştırılmadı. Canlıya yazan her adım için ayrıca açık onay gerekir. Genel yöntem ve tuzaklar: `docs/release-migrations.md`, bekleyen şema listesi aşağıdadır.

## 0. Önce (salt okunur, onay sonrası)
1. Canlının hangi commit'te olduğunu doğrula: `docker --context nexora-remote inspect` ile `nexora-platform-api` ve `nexora-erp-web` imaj etiketi/`org.opencontainers.image.revision`. Tek PowerShell çağrısında yapılsın (SSH düşme geçmişi var).
2. Her hedef veritabanında `__EFMigrationsHistory` son satırını oku. Hedef listesini açıkça ver (`AIERPPlatform` + canlı kiracı DB'leri; `AIERPTenant_R9Rehearsal` eski prova kopyasıdır, dışarıda kalsın).
3. #288 (Operasyon kuyruğu, Üretim bildirimleri) ekranlarının canlıda olup olmadığını erp-web paketindeki metinlerden kontrol et.

## 1. Bekleyen migration'lar (canlıda yok varsayılıyor — adım 0 doğrulayacak)
Tenant (`Migrations/Tenant`), sırayla:
- `20261129231948_FixedAssetDepreciationRuns`
- `20261129235057_AddForeignTradeCostDistribution`
- `20261130072214_AddFixedAssetCategories`
- `20261130091548_AddManufacturingSetupFamilies`
- `20261130131003_AddManufacturingQualityInspections` (B6)
Platform (`Migrations/Platform`), sırayla: `20261129231859_FixedAssetDepreciationRuns`, `20261129235423_AddForeignTradeCostDistribution`, `20261130072246_AddFixedAssetCategories`, `20261130091356_AddManufacturingSetupFamilies`, `20261130130907_AddManufacturingQualityInspections`. Canlı geçmişin son satırı bunlardan hangilerinin zaten uygulandığını gösterir; betik `dotnet ef migrations script <from> <to> --idempotent` ile üretilir.

## 2. Uygulama sırası (her biri ayrı onay)
1. **Betik üret** (yerel, güvenli): Platform ve Tenant için incremental `--idempotent` .sql. `dotnet ef migrations has-pending-model-changes` temiz olmalı.
2. **Yedek:** `COPY_ONLY, CHECKSUM, COMPRESSION` ile Platform + her kiracı; `RESTORE VERIFYONLY`.
3. **Prova:** yedekleri `*_Rehearsal` adlı kopyalara geri yükle, betikleri `sqlcmd -b -I` ile uygula, `DBCC CHECKDB`, migration sayısı ve yeni tabloları doğrula. #303 ile gelen CI SQL Server provası zaten şema yeniden oynatmasını kapsar, ama veri taşıyan yedekte prova yine şart.
4. **Canlı uygula** (onay): aynı betikler, aynı sırayla; ardından CHECKDB ve sayım doğrulaması.
5. **İmaj:** `platform-api`, `erp-web` (ve gerekiyorsa `tenant-provisioning-worker`, `--profile tenant-provisioning`) için `rollback-<tarih>` etiketi, tek PowerShell çağrısında etiket + build + dry-run + `up -d --no-deps --no-build`. Yalnızca base compose.
6. **Doğrula:** konteyner sağlığı, `/health`, kimlik doğrulamalı bir B6 ve Duran Varlık okuması, paket içinde yeni ekran metinleri.

## 3. Geri dönüş
Etiketli önceki imajlar + yedekler. Kalite kontrol kayıtları oluştuktan sonra API'yi B6 öncesine döndürme (eski sürüm tabloyu bilmez).

## 4. tenant-provisioning-worker
#274'ten beri yeniden derlenmedi. Yeni firma açmadan önce master'dan derle ve profille yeniden oluştur; mevcut firma veritabanlarına dokunmaz.

## 5. Bu belgenin kapsamı dışında (ayrı onay)
Firma kopyalarının standarda sıfırlanması, eski `AIERPStudio` cutover'ı.
