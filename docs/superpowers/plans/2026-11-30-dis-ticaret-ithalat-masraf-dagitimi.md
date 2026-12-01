# Dış Ticaret ithalat masraf dağıtımı: uygulama planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** İthalat dosyasına kayıtlı masraf faturası gider satırları bağlanır, dosyanın mal kabulüne dağıtılır, ters
kayıtla geri alınır ve yevmiyeye aktarılır. Bütün bu işler dosya kartındaki "Masraflar" sekmesinden yapılır.

**Architecture:** Dosya ile fatura satırı arasındaki bağ için yeni Tenant varlıkları (`ForeignTradeCostLine`) ve
append-only dağıtım kayıtları (`ForeignTradeCostDistribution` ve kalemleri) eklenir. Dağıtımın stoğa giden kısmı mevcut
`InventoryCostAdjustment` (LandedCost/Reversal) olarak yazılır. Tüketilmiş paya düşen kısım ortak yardımcıyla ayrıştırılır.
Yevmiye için yeni bir kaynak türü (`ForeignTradeCostDistribution`) eklenir. Ekran, `foreign-trade-case` standardının
4. sürümüdür.

**Tech Stack:** .NET 10 minimal API, EF Core (SQL Server + InMemory testler), xUnit, React/Vite sistem sayfası
standartları (JSON), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-dis-ticaret-ithalat-masraf-dagitimi-design.md`. Her görevden önce okuyun;
kurallar oradadır, plan tekrarlamaz.

## Global Constraints

- Tenant kapsamı yalnızca `tenant_id` claim'inden gelir; her sorgu `TenantId` ile süzülür.
- Ledger satırları (dağıtım, `InventoryCostAdjustment`) güncellenmez ve silinmez; düzeltme yalnızca ters kayıtla yapılır.
  Bağ satırı (`ForeignTradeCostLine`) ledger değildir ve "Bekliyor" durumundayken silinebilir.
- Migration'lar expand-only'dir (`docs/release-migrations.md`). Yeni nullable kolon ve yeni tablolar eklenir, rename
  ya da drop yapılmaz.
- Para: `decimal(18,2)` tutar, `decimal(18,6)` kur. Kuruş artığı son satıra eklenir
  (`MidpointRounding.AwayFromZero`).
- Bütün yazmalar `AuditEvents`'e yazılır. Eylemler: `foreign-trade-cost.linked`, `foreign-trade-cost.unlinked`,
  `foreign-trade-cost.distributed`, `foreign-trade-cost.reversed`. Kaynak alanı `AuditResourceSanitizer`'dan geçer.
- İzin: yazma uçları `erp.foreign-trade.execute`, okuma uçları `erp.foreign-trade.read` ister. TenantAdmin rol kısıtı
  **yoktur**.
- Hata metinleri Türkçedir. 409 gövdesi `{ error = "…" }`, doğrulama hatası `Results.ValidationProblem` ile döner.
- `dotnet test` paylaşılan kilitle ve tek seferde bir tane çalıştırılır (CLAUDE.md). Hızlı geliştirme kuralı:
  odaklı testler + CI.
- Ekran için elle yazılmış React bileşeni yazılmaz; yalnızca standart JSON kullanılır, gerekirse en küçük motor
  eklemesi yapılır.

## Review Focus

1. **Aynı fatura satırının iki kez maliyete girmesi.** Satır ikinci bir dosyaya ya da aynı dosyaya tekrar bağlanmak
   istenir; iki dağıtım isteği eş zamanlı gelir. Beklenen: 409 ve tek dağıtım. Test: Görev 4 ve Görev 5.
2. **Dağıtımdan sonra mal kabul satırında çıkış var.** Tutar kalan ve tüketilen pay olarak ayrılır; reddedilmez. Test:
   Görev 5 `Distribution_splits_consumed_share_into_consumed_base`.
3. **Dövizli eski fatura, kur sonradan revize edilmiş.** Bağlama 409 ile reddedilir. Test: Görev 4
   `Link_rejects_foreign_currency_invoice_with_rate_revised_after_posting`.
4. **Ters kayıttan sonra yeniden dağıtım.** Satırlar "Bekliyor" durumuna döner, ikinci dağıtım yalnızca bunları alır.
   İkinci ters kayıt 409 döner. Test: Görev 5.
5. **Yevmiyede çift sayım.** Dağıtıma bağlı `InventoryCostAdjustment` ayrıca aktarılamaz. Dağıtım fişi dengelidir ve
   alacak tarafı gider hesaplarıdır. Test: Görev 6.

---

### Task 1: Veri modeli, kur sabitlemesi, migration'lar

**Files:**
- Modify: `src/Platform/AIERP.Platform.Domain/ForeignTradeEntities.cs`
- Modify: `src/Platform/AIERP.Platform.Domain/Entities.cs` (`InventoryCostAdjustment` `:1441`)
- Modify: `src/Platform/AIERP.Platform.Domain/PurchaseInvoiceDraft.cs`
- Modify: `src/Platform/AIERP.Platform.Infrastructure/TenantDbContext.cs` (`ForeignTradeCase` eşlemesinin yanına, `:437`)
- Modify: `src/Platform/AIERP.Platform.Infrastructure/PlatformDbContext.cs` (yalnızca iki yeni kolon; dış ticaret
  tabloları Platform'da eşlenmez, bugünkü `ForeignTradeCase` gibi)
- Modify: `src/Hosts/AIERP.Api/PurchaseInvoiceDraftEndpoints.cs` (post: `:417` kuru `draft.ExchangeRate`'e yaz)
- Create: Tenant ve Platform migration'ları
- Test: `tests/IntegrationTests/StandaloneSupplierInvoiceDraftIntegrationTests.cs`

**Interfaces:**
- Produces (Domain):
  - `enum ForeignTradeCostType { Freight = 1, Insurance = 2, CustomsBroker = 3, CustomsDuty = 4, Storage = 5, Other = 9 }`
  - `enum ForeignTradeCostAllocationMethod { Value = 1, Quantity = 2, Equal = 3 }`
  - `ForeignTradeCostLine { Id, TenantId, ForeignTradeCaseId, PurchaseInvoiceDraftId, PurchaseInvoiceDraftLineId, SupplierId, CostType, CurrencyCode, AmountTransaction, ExchangeRate, AmountBase, ExpenseAccountId, LinkedAt, LinkedByUserId }`
  - `ForeignTradeCostDistribution { Id, TenantId, ForeignTradeCaseId, Code, RequestId, EntryDate, AllocationMethod, TotalBase, CapitalizedBase, ConsumedBase, InventoryCostAdjustmentId?, ReversalOfId?, Description, CreatedAt, CreatedByUserId?, ICollection<ForeignTradeCostDistributionItem> Items }`
  - `ForeignTradeCostDistributionItem { Id, TenantId, DistributionId, CostLineId, AmountBase }`
  - `InventoryCostAdjustment.ForeignTradeCostDistributionId : Guid?`
  - `PurchaseInvoiceDraft.ExchangeRate : decimal?`
- Tablolar ve indeksler:
  - `ForeignTradeCostLines`: benzersiz `(TenantId, PurchaseInvoiceDraftLineId)`, indeks `(TenantId, ForeignTradeCaseId)`,
    CK `[AmountBase] > 0`, CK `[CostType] IN (1,2,3,4,5,9)`.
  - `ForeignTradeCostDistributions`: benzersiz `(TenantId, ForeignTradeCaseId, RequestId)`, süzgeçli benzersiz
    `(TenantId, ReversalOfId) WHERE [ReversalOfId] IS NOT NULL`, CK `[TotalBase] = [CapitalizedBase] + [ConsumedBase]`.
  - `ForeignTradeCostDistributionItems`: indeks `(TenantId, CostLineId)`.
  - FK'ler `DeleteBehavior.Restrict` (bkz. `LedgerForeignKeyDeleteBehaviorTests`).

- [ ] **Step 1: Failing test.** `StandaloneSupplierInvoiceDraftIntegrationTests` dosyasına
  `Post_stores_exchange_rate_used_for_journal` testi eklenir. EUR fatura, 2026-10-01 tarihli kur 35,123456 ve post
  sonrasında `Assert.Equal(35.123456m, draft.ExchangeRate)` beklenir. TL faturada `Assert.Equal(1m, draft.ExchangeRate)`.
- [ ] **Step 2:** `dotnet test tests/IntegrationTests --filter "FullyQualifiedName~StandaloneSupplierInvoiceDraftIntegrationTests"`
  çalıştırılır (kilitle). Beklenen: derleme hatası ya da FAIL.
- [ ] **Step 3:** Varlıklar, eşlemeler ve post'ta kur ataması yazılır.
- [ ] **Step 4:** `dotnet tool restore`, ardından `dotnet ef migrations add AddForeignTradeCostDistribution --context TenantDbContext --output-dir Migrations/Tenant`
  ve `… --context PlatformDbContext` (CLAUDE.md'deki tam komutlar) çalıştırılır. Ardından her üç context için
  `has-pending-model-changes` çalıştırılır. Beklenen: "No changes".
- [ ] **Step 5:** Test ve `ArchitectureBoundaryTests` çalıştırılır. Beklenen: PASS.
- [ ] **Step 6:** Commit `feat(dis-ticaret): masraf bağı ve dağıtım veri modeli`.

### Task 2: İzin yönlendirmesi

**Files:**
- Modify: `src/Platform/AIERP.Platform.Application/PlatformPermissionCatalog.cs` (`IsExecutionRoute` `:446`,
  `operationSegments`)
- Create: `tests/UnitTests/AIERP.Platform.UnitTests/ForeignTradeCostPermissionRoutingTests.cs`

**Interfaces:**
- Produces: route kalıpları (Görev 4–5 bunları kullanır):
  - `GET  /api/foreign-trade/cases/{id:guid}/costs`
  - `GET  /api/foreign-trade/cost-candidates`
  - `POST /api/foreign-trade/cases/{id:guid}/cost-links`
  - `POST /api/foreign-trade/cases/{id:guid}/cost-links/{costLineId:guid}/unlink`
  - `POST /api/foreign-trade/cases/{id:guid}/cost-distributions`
  - `POST /api/foreign-trade/cases/{id:guid}/cost-distributions/{distributionId:guid}/reverse`
- `operationSegments`'e `"cost-links"`, `"unlink"`, `"cost-distributions"` eklenir (bugün bu kuyrukla biten başka
  route yoktur; ekleyen kişi `grep` ile yeniden kontrol eder).

- [ ] **Step 1: Failing test.** `SalesOrderTransitionPermissionRoutingTests` desenindeki `[Theory]` ile dört POST
  kalıbının `erp.foreign-trade.execute`, iki GET kalıbının ise `erp.foreign-trade.read` sonucu verdiği doğrulanır.
- [ ] **Step 2:** `dotnet test tests/UnitTests/AIERP.Platform.UnitTests --filter "FullyQualifiedName~ForeignTradeCostPermissionRoutingTests"`
  çalıştırılır. Beklenen: `cost-links`, `unlink` ve `cost-distributions` için FAIL (`create` döner).
- [ ] **Step 3:** Segmentler eklenir.
- [ ] **Step 4:** Test çalıştırılır. Beklenen: PASS.
- [ ] **Step 5:** Commit.

### Task 3: Tüketim ayrıştırma yardımcısını ortaklaştır

**Files:**
- Create: `src/Hosts/AIERP.Api/InventoryCostDifferenceAllocator.cs`
- Modify: `src/Hosts/AIERP.Api/PurchaseInvoiceDraftEndpoints.cs:671-780` (yöntem ve iki record buraya taşınır,
  çağrı noktası `:450` güncellenir)

**Interfaces:**
- Produces:
  ```csharp
  internal static class InventoryCostDifferenceAllocator
  {
      internal static Task<ConsumedCostDifferenceAllocation> AllocateAsync(TenantDbContext db, Guid tenantId,
          InventoryTransaction receiptMovement, DateOnly entryDate, decimal differenceBase, CancellationToken ct);
  }
  internal sealed record WarehouseCostDifferenceAllocation(Guid WarehouseId, decimal Quantity, decimal AmountBase);
  internal sealed record ConsumedCostDifferenceAllocation(decimal ConsumedAmountBase, decimal RemainingAmountBase,
      IReadOnlyList<WarehouseCostDifferenceAllocation> RemainingByWarehouse, string? Error);
  ```
- Gövde **birebir** taşınır, davranış değişmez.

- [ ] **Step 1:** Taşıma yapılır.
- [ ] **Step 2:** `dotnet test tests/IntegrationTests --filter "FullyQualifiedName~StandaloneSupplierInvoiceDraft"`
  çalıştırılır. Beklenen: PASS (mevcut testler davranışı korur).
- [ ] **Step 3:** Commit `refactor: tüketim maliyet ayrıştırmasını ortak yardımcıya taşı`.

### Task 4: Masraf listesi, aday satırlar, bağlama ve bağ kaldırma

**Files:**
- Create: `src/Hosts/AIERP.Api/ForeignTradeCostEndpoints.cs` (`MapForeignTradeCostEndpoints(this RouteGroupBuilder group)`;
  `ForeignTradeEndpoints` içindeki `/api/foreign-trade` grubundan çağrılır, `IsAllowedAsync` deseni kullanılır)
- Create: `tests/IntegrationTests/ForeignTradeCostEndpointsIntegrationTests.cs` (kurulum
  `ForeignTradeEndpointsIntegrationTests`'ten kopyalanır, gerekirse ortak bir fixture metoduna çıkarılır)

**Interfaces:**
- Consumes: Görev 1 varlıkları, Görev 2 route'ları.
- Produces (request/response record'ları `ForeignTradeCostEndpoints.cs` sonunda):
  - `ForeignTradeCostLinkRequest(IReadOnlyList<ForeignTradeCostLinkItem> Lines)`,
    `ForeignTradeCostLinkItem(Guid InvoiceLineId, string CostType)`
  - `ForeignTradeCostCandidateView(Guid InvoiceLineId, Guid InvoiceId, string InvoiceNumber, DateOnly InvoiceDate, Guid SupplierId, string SupplierName, int LineNumber, string Description, string CurrencyCode, decimal AmountTransaction, string ExpenseAccountName)`
  - `ForeignTradeCostLineView(Guid Id, string CostType, Guid SupplierId, string SupplierName, Guid InvoiceId, string InvoiceNumber, DateOnly InvoiceDate, string Description, string CurrencyCode, decimal AmountTransaction, decimal ExchangeRate, decimal AmountBase, string Status /* "Pending" | "Distributed" */, Guid? DistributionId)`
  - `ForeignTradeCostDistributionView(Guid Id, string Code, DateOnly EntryDate, string AllocationMethod, decimal TotalBase, decimal CapitalizedBase, decimal ConsumedBase, Guid? ReversalOfId, bool IsReversed, string Description)`
  - `ForeignTradeCostsView(IReadOnlyList<ForeignTradeCostLineView> Lines, IReadOnlyList<ForeignTradeCostDistributionView> Distributions, decimal TotalBase, decimal DistributedBase, decimal PendingBase, bool CanDistribute, string? DistributeBlockedReason)`
  - `GET …/costs` sonucu `ForeignTradeCostsView`, `GET /cost-candidates?supplierId=&q=` sonucu
    `IReadOnlyList<ForeignTradeCostCandidateView>` (en çok 100). `POST …/cost-links` sonucu 200 ve güncel
    `ForeignTradeCostsView`. `…/unlink` sonucu 200 ve güncel `ForeignTradeCostsView`.
- Kurallar: spec "Kurallar › Bağlama / Bağ kaldırma" ve "Veri modeli" (kur). Bağlama tek istek içinde atomiktir:
  bir satır geçersizse hiçbiri bağlanmaz.

- [ ] **Step 1: Failing tests** (her biri ayrı `[Fact]`):
  - `Link_snapshots_amount_rate_and_expense_account`: EUR satırı, net 1.000,00, kur 35,5 → `AmountBase == 35500.00m`,
    `ExpenseAccountId` satırınki, `Status == "Pending"`, audit `foreign-trade-cost.linked`.
  - `Link_rejects_line_already_linked_to_another_case`: 409 ve gövde diğer dosyanın `ReferenceCode`'unu içerir.
  - `Link_rejects_export_and_cancelled_cases`: ikisi de 409.
  - `Link_rejects_draft_invoice_and_stock_line`: Draft fatura ya da `ExpenseAccountId == null` satır → 409.
  - `Link_rejects_foreign_currency_invoice_with_rate_revised_after_posting`: `ExchangeRate == null`, post sonrası
    `CreatedAt`'li yeni revizyon → 409 "Fatura kaydından sonra kur değişmiş; tutar doğrulanamıyor."
  - `Link_is_atomic_when_one_line_is_invalid`: iki satırdan biri geçersiz → hiçbiri bağlanmaz.
  - `Candidates_exclude_linked_lines_and_other_tenants`.
  - `Unlink_removes_pending_line_and_audits`; dağıtılmış satır için 409.
  - `Cost_routes_require_permission`: izinsiz TenantUser → 403.
- [ ] **Step 2:** Testler çalıştırılır. Beklenen: FAIL.
- [ ] **Step 3:** Uçlar yazılır. Dosya satırı kilidi ve serileştirilebilir işlem, belge bağlamadaki desenle
  (`ForeignTradeEndpoints.cs:205-207`, `IsRelational` dalı) kurulur.
- [ ] **Step 4:** Testler çalıştırılır. Beklenen: PASS.
- [ ] **Step 5:** Commit.

### Task 5: Dağıtım ve ters kayıt

**Files:**
- Modify: `src/Hosts/AIERP.Api/ForeignTradeCostEndpoints.cs`
- Modify: `src/Hosts/AIERP.Api/TenantDocumentNumbering.cs` (`Internal.ForeignTradeCostDistribution = "ForeignTradeCostDistribution"`
  → `"FTC-{YYYY}-{SEQ:6}"`, `Internal.ForeignTradeCostDistributionReversal` → `"FTCV-{YYYY}-{SEQ:6}"`, `:133` yanına)
- Modify: `src/Hosts/AIERP.Api/ForeignTradeEndpoints.cs` (iptal geçişi: ters kaydı yapılmamış dağıtım varsa 409)
- Test: `tests/IntegrationTests/ForeignTradeCostEndpointsIntegrationTests.cs`

**Interfaces:**
- Consumes: Görev 3 `InventoryCostDifferenceAllocator.AllocateAsync`, Görev 4 view'ları.
- Produces:
  - `ForeignTradeCostDistributeRequest(Guid RequestId, DateOnly EntryDate, string AllocationMethod /* Value|Quantity|Equal */, string? Description)`
    → 201 ve `ForeignTradeCostsView`. Aynı `RequestId` ile gelen istek → 200 ve aynı sonuç.
  - `ForeignTradeCostReverseRequest(string Reason)` → 201 ve `ForeignTradeCostsView`.
  - Dağıtımın `InventoryCostAdjustment`'ı: `Kind = LandedCost`, `PurchaseReceiptId = case.PurchaseReceiptId`,
    `ForeignTradeCostDistributionId = distribution.Id`, `Code` = `LandedCost` serisi, `Description = "{FTC kodu} · {dosya referansı}"`.
    Ters kaydı: `Kind = Reversal`, `ReversalOfId` ve `LandedCostReversal` serisi.
- Algoritma (spec "Dağıtım hesabı"):
  1. Ağırlıklar mevcut ek maliyetle aynıdır (`Program.cs:6784-6790`). Satır payı kuruşa yuvarlanır, artık son satıra
     eklenir.
  2. Her satır payı `AllocateAsync(db, tenantId, movement, entryDate, pay)` ile ayrıştırılır. `Error` dönerse 409 ve
     `"Mal kabul satırı {n}: {Error}"`. `RemainingByWarehouse` sonucundan depo başına bir `InventoryCostAdjustmentLine`
     yazılır, `ConsumedAmountBase` değerleri toplanır.
  3. `CapitalizedBase` 0 ise `InventoryCostAdjustment` yazılmaz (`InventoryCostAdjustmentId = null`).
  4. Belge numarası, varlıklar eklenmeden **önce** alınır (`NextAsync` `SaveChanges` çağırır).

- [ ] **Step 1: Failing tests:**
  - `Distribution_requires_linked_receipt`: `PurchaseReceiptId == null` → 409. `GET …/costs`
    `CanDistribute == false`, `DistributeBlockedReason == "Önce stok belgesini bağlayın."`
  - `Distribution_by_value_quantity_equal_is_cent_exact`: iki mal kabul satırı, toplam 100,01 → üç yöntemde satır
    toplamı 100,01. Değere göre beklenen paylar test içinde elle hesaplanır.
  - `Distribution_splits_consumed_share_into_consumed_base`: 10 adet giriş, 4 adet çıkış, 1.000,00 masraf →
    `ConsumedBase == 400.00m`, `CapitalizedBase == 600.00m`.
  - `Distribution_rejects_closed_period_and_future_or_early_date`.
  - `Distribution_is_idempotent_by_request_id`: aynı `RequestId` → tek kayıt.
  - `Reverse_returns_lines_to_pending_and_allows_redistribution`, ardından ikinci ters kayıt → 409.
  - `Receipt_void_blocked_while_distribution_active`: `POST /api/purchasing/receipts/{id}/void` → 409 (mevcut kural).
  - `Case_cancel_blocked_while_distribution_active`.
- [ ] **Step 2:** Testler çalıştırılır. Beklenen: FAIL.
- [ ] **Step 3:** Uçlar ve iptal kuralı yazılır.
- [ ] **Step 4:** Testler çalıştırılır. Beklenen: PASS.
- [ ] **Step 5:** Commit.

### Task 6: Yevmiye aktarımı

**Files:**
- Modify: `src/Platform/AIERP.Platform.Application/GeneralLedgerRules.cs:17,26` (kaynak listesi ve etiket:
  `["ForeignTradeCostDistribution"] = "Dış ticaret masraf dağıtımı"`)
- Modify: `src/Hosts/AIERP.Api/GeneralLedgerTransferEndpoints.cs` (`IsSupportedSourceType` `:43`, `BuildJournalTransferAsync`
  yeni dal, `InventoryCostAdjustment` dalında `:613` yanına `ForeignTradeCostDistributionId` engeli)
- Modify: `src/Hosts/AIERP.Api/Program.cs:7963-` (`/sources` cevabına `foreignTradeCostDistributions` listesi)
- Modify: `frontend/erp-web/src/GeneralLedgerPage.tsx:75,94,785` (kaynak türü ve listeye ekleme)
- Test: `tests/IntegrationTests/ForeignTradeCostEndpointsIntegrationTests.cs`; varsa ilgili
  `GeneralLedgerPage` vitest'i
- Test: `*FiscalCloseRouteSqlAcceptanceTests` desenine yeni kaynak türü için bir vaka (SQL olmadan atlanır)

**Interfaces:**
- Fiş (spec "Yevmiye"): Borç `InventoryAsset` (stok satırları bazında `CapitalizedBase`), Borç `SalesCost`
  (`ConsumedBase`), Alacak her `ExpenseAccountId` için ilgili `AmountBase` toplamı. Ters kayıt kaynağında yönler
  terstir. Eşleme eksikse "Stok hareketinin kullandığı hesap eşleştirmeleri tamamlanmamış…" desenindeki `Blocked` döner.
- `/sources` öğesi: `{ id, code, entryDate, amount = TotalBase, description = "{dosya referansı} · {Description}" }`.

- [ ] **Step 1: Failing tests:**
  - `Distribution_journal_draft_balances_and_credits_expense_accounts`: iki gider hesabı, kısmi tüketim → borç Stok 600,
    borç SMM 400, alacak hesap başına satır tutarları, `TotalDebit == TotalCredit`.
  - `Distribution_inventory_adjustment_cannot_be_transferred_separately`: `InventoryCostAdjustment` kaynağı `Blocked`.
  - `Reversal_journal_draft_is_exact_opposite`.
- [ ] **Step 2:** Testler çalıştırılır. Beklenen: FAIL.
- [ ] **Step 3:** Uygulama yazılır.
- [ ] **Step 4:** .NET testleri ve `cd frontend/erp-web && npx vitest run src/GeneralLedger && npm run build`
  çalıştırılır. Beklenen: PASS.
- [ ] **Step 5:** Commit.

### Task 7: Dosya kartında "Masraflar" sekmesi (standart sürüm 4)

**Files:**
- Modify: `src/Hosts/AIERP.Api/SystemPages/Standards/foreign-trade-case.json` (`version: 4`, `updates` girdisi,
  yeni `items` ve `definition` parçaları)
- Modify (yalnızca gerekirse): sayfa motoru. Önce `foreign-trade.json`'daki "Stok belgesi seç" penceresi
  (`dialog` + `dataTable` seçimi) ve `tabs` / `visibleWhen` kullanımı incelenir; mevcut tipler (`tabs`, `dataTable`,
  `dialog`, `button`, `metric`, `alert`) yetiyorsa motora dokunulmaz.
- Test: `frontend/erp-web/src/system-pages/foreignTradeCaseStandard.test.tsx`, `tests/IntegrationTests/ForeignTradeSystemPagesTests.cs`

**Interfaces:**
- Consumes: Görev 4–5 uçları ve view alanları (camelCase JSON).
- Yerleşim spec'teki çizimle birebir aynıdır. Sekme `visibleWhen`: kayıt var ve `direction == "Import"`.
- Bileşen anahtarları: `component:masrafSekmesi`, `component:masrafTablosu`, `component:dagitimTablosu`,
  `component:masrafBagla` (pencere), `component:maliyeteDagit` (pencere), `query:masraflar`, `query:masrafAdaylari`,
  `query:masrafBagla`, `query:masrafBagKaldir`, `query:masrafDagit`, `query:masrafTersKayit`.
- Metinler: sekme "Masraflar", düğmeler "Fatura satırı bağla", "Maliyete dağıt", "Bağı kaldır", "Ters kayıt".
  Durumlar "Bekliyor" / "Dağıtıldı". Yöntemler "Değere göre" / "Miktara göre" / "Eşit". Türler "Navlun", "Sigorta",
  "Gümrük müşavirliği", "Gümrük vergisi / yansıtma", "Ardiye ve liman", "Diğer". Pasif düğme nedeni API'nin
  `distributeBlockedReason` alanından gelir.

- [ ] **Step 1: Failing tests** (vitest):
  - `masraflar sekmesi yalnız ithalat kaydında görünür`: ihracat ve yeni kayıtta yoktur.
  - `bağla penceresi seçili satırları türleriyle gönderir`: gövde `{ lines: [{ invoiceLineId, costType: "Freight" }] }`.
  - `maliyete dağıt requestId, tarih ve yöntem gönderir`, ayrıca `canDistribute false iken düğme nedenli pasif`.
  .NET: `ForeignTradeSystemPagesTests` standardın yüklenmesi ve şemadan geçmesi (sürüm 4).
- [ ] **Step 2:** Testler çalıştırılır. Beklenen: FAIL.
- [ ] **Step 3:** Standart (ve gerekirse en küçük motor eklemesi) yazılır.
- [ ] **Step 4:** `npx vitest run src/system-pages/foreignTradeCase` + `npm run build` + .NET testi çalıştırılır.
  Beklenen: PASS.
- [ ] **Step 5:** Commit.

### Task 8: Belgeler, etkilenen testler, PR

**Files:**
- Modify: `docs/foreign-trade-permissions.md` (`execute` artık masraf bağlama, dağıtma ve ters kaydı da kapsar)
- Modify: `docs/product-scope-status.md:25` ("landed-cost capitalization remain open" → kısmi; neyin yapıldığı ve
  açık kalanlar: doğrudan gümrük vergisi, fatura yevmiyesi ters çevrilirse bağ denetimi)
- Modify: `docs/phase-status.md` (yeni bölüm; **doğrulanan** ve **doğrulanmayan** ayrımıyla: canlı görsel kontrol ve
  SQL kabul testi çalışmadıysa öyle yazılır)

- [ ] **Step 1:** Belgeler güncellenir.
- [ ] **Step 2:** `powershell -ExecutionPolicy Bypass -File scripts/Test-Affected.ps1` çalıştırılır. Beklenen: hepsi
  PASS.
- [ ] **Step 3:** Commit, push, PR açılır ve `gh pr merge --auto --merge` çalıştırılır.
- [ ] **Step 4:** Canlıya çıktıktan sonra 1440px'te ekran spec çizimiyle madde madde karşılaştırılır.
