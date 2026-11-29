# Dış Ticaret: ithalat masraf dağıtımı (tasarım)

Tarih: 2026-11-30 · Taban: `origin/master` `7559aa05` · Durum: kullanıcı onayı bekliyor

## Amaç ve neden

İthalat dosyasının gerçek maliyetini stoğa yansıtmak. Navlun, sigorta, gümrük müşavirliği, ardiye ve gümrükçünün
yansıttığı vergiler gibi masraflar bugün tedarikçi faturası olarak Satınalma'da işleniyor ve gider hesabında kalıyor.
Bu masrafların hangi ithalata ait olduğu kayıtlı değil, ithal edilen malın birim maliyetine de eklenmiyor.

Kullanıcının istediği:

- Masraflar faturalardan **kalem kalem** gelecek.
- Her kalem **cariye ve faturaya bağlı** olacak.
- Faturalar Satınalma'da girilmeye devam edecek. Dış ticaret dosyası yalnızca bağlayacak ve dağıtacak (yaklaşım A).

Başarı ölçütü: Bir ithalat dosyasında, o dosyaya ait bütün masraf faturası satırları cari, fatura ve tutarlarıyla tek
listede görünür. Tek düğmeyle dosyanın mal kabulündeki stoklara dağıtılır. Dağıtım stok birim maliyetine ve yevmiyeye
doğru yansır, ters kayıtla geri alınabilir.

## Hedefler

1. İthalat dosyasına, kayıtlı (Posted) siparişten bağımsız tedarikçi faturalarının (`PurchaseInvoiceDraft`)
   **gider satırlarını** bağlamak. Gider satırı, `ExpenseAccountId` dolu olan satırdır.
2. Her bağlı satıra bir **masraf türü** atamak: Navlun, Sigorta, Gümrük müşavirliği, Gümrük vergisi/yansıtma, Ardiye
   ve liman, Diğer.
3. Bekleyen satırları seçilen yönteme göre dosyanın mal kabulüne **dağıtmak**. Yöntemler: Değer, Miktar ve Eşit; bu üçü
   mevcut ek maliyetle aynıdır.
4. Dağıtımı **ters kayıtla** geri almak. Geri alınan satırlar yeniden "Bekliyor" durumuna döner ve tekrar dağıtılabilir.
5. Dağıtılmamış satırın bağını **kaldırmak**.
6. Bütün yazmaları denetim kaydına (audit) yazmak.

## Hedef dışı

- **İhracat dosyaları.** İhracat masrafı stoğa girmez, gider olarak kalır. Masraflar sekmesi yalnızca ithalat
  dosyasında görünür.
- **Satır bölme.** Bir fatura satırı bütün olarak ve yalnızca bir dosyaya bağlanır.
- **Siparişe bağlı alış faturaları** (`PurchaseInvoice`). Bunlar malın kendisinin faturasıdır, masraf faturası değildir.
- **Doğrudan gümrüğe ödenen vergiler.** Beyanname ve banka ödemesi ayrı bir iştir (gümrük beyannamesi ekranı). Gümrükçünün
  yansıtma faturasıyla gelen vergi kapsamdadır.
- **Fatura girişinde dosya seçimi** (yaklaşım B). İleride hızlandırıcı olarak eklenebilir.
- Kur farkı ve değerleme. Tutar, faturanın TL karşılığı olarak sabitlenir.

## Anti-hedefler (çalışsa bile başarısız sayılacak durumlar)

- Aynı fatura satırının iki dosyada ya da aynı dosyada iki kez maliyete girmesi.
- Stokta, yevmiyede ve fatura muhasebesinde tutarların birbirini tutmaması: Gider hesabı borçlu kalırken stok da
  artarsa maliyet iki kez yazılmış olur.
- Mal kabulden sonra stok çıkışı yapıldı diye dağıtımın tamamen reddedilmesi. İthalat masrafları genellikle haftalar
  sonra geldiği için bu durum işi kullanılamaz hale getirir.
- Ledger satırlarının güncellenmesi ya da silinmesi. Düzeltme yalnızca ters kayıtla yapılır.

## Bugünkü durum (kod okunarak)

- `ForeignTradeCase` (`Domain/ForeignTradeEntities.cs`): ithalatta `PurchaseOrderId` ve bağlı mal kabul
  `PurchaseReceiptId` tutulur. Mal kabul ancak kayıtlıysa ve satırlarının etkin stok hareketi varsa bağlanabilir.
- Mal kabul ek maliyeti (`Program.cs:6740-6847`): `POST /api/purchasing/receipts/{id}/landed-costs` tek bir TL tutarı
  alır ve VALUE, QUANTITY ya da EQUAL yöntemiyle `InventoryCostAdjustment` + satırlarına dağıtır. Bu işlem yalnızca
  TenantAdmin'e açıktır. Mal kabulden sonra depodan çıkış yapılmışsa reddeder. Ters kayıt `Kind = Reversal` ve
  `ReversalOfId` ile yazılır. Mal kabul iptali, ters kaydı yapılmamış ek maliyet varken engellenir (`Program.cs:6873`).
- Siparişten bağımsız tedarikçi faturası (`PurchaseInvoiceDraftEndpoints.cs`): satırlar `ExpenseAccountId` (gider)
  ya da `StandalonePurchaseReceiptLineId` (stok) taşır. Post sırasında kur, fatura tarihine göre geçerli olan son kur
  revizyonundan alınır (`:417`), ancak **faturaya yazılmaz**. Gider satırları, gider hesabı bazında gruplanarak doğrudan
  yevmiyeye borç yazılır. Faturanın **iptal ucu yoktur**.
- Tüketilmiş stoka düşen maliyet farkının Satılan Mal Maliyeti'ne ayrılması:
  `AllocateConsumedCostDifferenceAsync` (`PurchaseInvoiceDraftEndpoints.cs:671`, private). Tutarı, bir mal kabul hareketi
  ve tarih için kalan stok (depo bazında) ile tüketilen pay arasında böler.
- Ek maliyetin yevmiye aktarımı (`GeneralLedgerTransferEndpoints.cs:610-625`): Kaynak, Aktarılabilir Kaynaklar'dan elle
  aktarılır. Borç Stok (`InventoryAsset`), alacak `InventoryLandedCostOffset` eşlemesi. `PurchaseInvoiceDraftId` dolu
  olan düzeltmeler "fatura yevmiyesinde zaten muhasebeleştirildi" gerekçesiyle aktarılmaz.
- Dosya kartı standardı: `SystemPages/Standards/foreign-trade-case.json` (sürüm 3, üç sekme). Liste standardı:
  `foreign-trade.json`.

## Yaklaşımlar

| | Yaklaşım | Artı | Eksi |
|---|---|---|---|
| **A (seçildi)** | Kayıtlı masraf faturası satırları dosyadan bağlanır ve dağıtılır | Tek ekranda biter; fatura girişi değişmez; mevcut fatura ve dağıtım altyapısını kullanır | Faturayı giren kişi bağlamayı unutabilir (dosyada "bekleyen" görünür, ama kaçan fatura görünmez) |
| B | Fatura girişinde satıra "dış ticaret dosyası" alanı | Bağlantı kaynakta kurulur | Satınalma formu ve standardı değişir, iş iki modüle yayılır |
| C | Masraf faturası dosya ekranından girilir | Kullanıcı tek yerde çalışır | Fatura girişi kopyalanır; numaralama ve e-fatura eşleşmesi çatallanır |

Kullanıcı A'yı seçti (2026-11-30).

## Kararlar

Kullanıcının 2026-11-30'da onayladığı kurgu:

### Veri modeli (yeni Tenant varlıkları, `ForeignTradeEntities.cs`)

- `ForeignTradeCostType` enum: `Freight = 1, Insurance = 2, CustomsBroker = 3, CustomsDuty = 4, Storage = 5, Other = 9`.
- `ForeignTradeCostLine`: dosya ile fatura satırı arasındaki bağ.
  - `Id`, `TenantId`, `ForeignTradeCaseId`, `PurchaseInvoiceDraftId`, `PurchaseInvoiceDraftLineId`, `SupplierId`
    (gösterim ve süzgeç için kopya), `CostType`.
  - `CurrencyCode`, `AmountTransaction` (satır net tutarı: `Subtotal - DiscountAmount`, KDV hariç), `ExchangeRate`,
    `AmountBase`. Bu değerler bağlama anında **sabitlenir**.
  - `ExpenseAccountId`: satırın gider hesabının kopyası. Yevmiye alacak tarafı bu hesaptır.
  - `LinkedAt`, `LinkedByUserId`.
  - `(TenantId, PurchaseInvoiceDraftLineId)` **benzersizdir**. Bu, satırın iki dosyaya bağlanmasını veritabanı
    düzeyinde engeller.
- `ForeignTradeCostDistribution`: bir dağıtım çalıştırması (append-only).
  - `Id`, `TenantId`, `ForeignTradeCaseId`, `Code` (belge numarası), `EntryDate`, `AllocationMethod`, `TotalBase`,
    `CapitalizedBase` (stoğa giden), `ConsumedBase` (Satılan Mal Maliyeti'ne giden), `InventoryCostAdjustmentId`
    (stoğa giden kısım için; tamamı tüketilmişse null), `ReversalOfId`, `CreatedAt`, `CreatedByUserId`, `Description`.
  - `ForeignTradeCostDistributionItem`: `DistributionId`, `CostLineId`, `AmountBase`. Hangi masraf satırının hangi
    dağıtıma girdiğini kaydeder.
  - Ters kayıt, eksi tutarlı yeni bir `ForeignTradeCostDistribution` olarak yazılır (`ReversalOfId` dolu, kalemler
    eksi). `ReversalOfId` üzerinde benzersiz süzgeçli indeks bulunur, böylece ikinci ters kayıt engellenir.
- Satırın **durumu türetilir**: satır, ters kaydı olmayan bir dağıtımın kalemiyse "Dağıtıldı", değilse "Bekliyor".
- `InventoryCostAdjustment`'a nullable `ForeignTradeCostDistributionId` eklenir. Kind `LandedCost` / `Reversal` olarak
  kalır ve `PurchaseReceiptId` dosyanın mal kabulüdür. Böylece mevcut "ek maliyet varken mal kabul iptal edilemez"
  kuralı bu dağıtımları da kendiliğinden kapsar.
- `PurchaseInvoiceDraft`'a nullable `ExchangeRate` eklenir ve post sırasında kullanılan kur yazılır (expand). Eski
  faturalarda bu alan boş kalır. Bağlama sırasında aynı sorgu (fatura tarihine kadarki son kur revizyonu) tekrar
  çalıştırılır ve sonuç bağ satırına sabitlenir. *(Benim kararım)* Alacak tutarı, fatura yevmiyesinin gider hesabına
  borç yazdığı tutarla birebir tutmalıdır. TL faturada kur 1'dir. Kuru kaydedilmemiş eski bir dövizli faturada, o
  fatura tarihi için faturanın `PostedAt` anından **sonra** girilmiş bir kur revizyonu varsa bağlama 409 ile reddedilir:
  "Fatura kaydından sonra kur değişmiş; tutar doğrulanamıyor." Böylece yeniden hesaplanan kur, post sırasında
  kullanılan kurla aynı olur.
- Varlıklar hem `TenantDbContext` hem `PlatformDbContext` eşlemesine girer. Platform ve Tenant migration'ları
  expand-only'dir.

### Uç noktalar (`ForeignTradeEndpoints.cs`)

Hepsi tenant kapsamlıdır, idempotency/eşzamanlılık kuralları aşağıdadır.

| Uç | İş | İzin |
|---|---|---|
| `GET /api/foreign-trade/cases/{id}/costs` | Bağlı satırlar (durumlarıyla), dağıtımlar, toplamlar | `read` |
| `GET /api/foreign-trade/cost-candidates?supplierId=&q=` | Seçilen carinin kayıtlı faturalarındaki, henüz hiçbir dosyaya bağlanmamış gider satırları | `read` |
| `POST /api/foreign-trade/cases/{id}/cost-links` | Bir ya da daha fazla satırı türüyle bağlar: `{ lines: [{ invoiceLineId, costType }] }` | `execute` |
| `POST /api/foreign-trade/cases/{id}/cost-links/{costLineId}/unlink` | Bekleyen satırın bağını kaldırır (DELETE kullanılmaz: katalogda `delete` eylemi tanımlı değil) | `execute` |
| `POST /api/foreign-trade/cases/{id}/cost-distributions` | Bekleyen bütün satırları dağıtır: `{ requestId, entryDate, allocationMethod, description? }` | `execute` |
| `POST /api/foreign-trade/cases/{id}/cost-distributions/{distId}/reverse` | Ters kayıt: `{ reason }` | `execute` |

- Yazma uçları `PlatformPermissionCatalog` içindeki `IsExecutionRoute` listesine eklenir. Böylece genel denetim ve
  işleyicinin kendi denetimi aynı izni (`execute`) ister. Belge bağlamada bugün yaşanan "create + execute" ikiliği
  burada tekrarlanmaz.
- Aday listesi, bugünkü `GET /orders` gibi yalnızca `erp.foreign-trade.read` ister ve satınalma okuma iznine bakmaz.
  Gösterilen alanlar: fatura no, tarih, cari adı, satır açıklaması, döviz, net tutar, gider hesabı adı.
- Dağıtım isteği `requestId` (idempotency anahtarı) taşır. Aynı anahtarla gelen tekrar istek ilk sonucu döner.

### Kurallar

- **Bağlama:** Dosya ithalattır ve İptal durumunda değildir. Fatura Posted durumdadır, satır gider satırıdır ve
  aynı firmadadır. Satır başka bir dosyaya bağlı değildir (bağlıysa 409 ve o dosyanın referansı döner). Bağlama, Kapandı
  durumundaki dosyada da serbesttir, çünkü masraf faturaları kapanıştan sonra gelebilir.
- **Bağ kaldırma:** Yalnızca "Bekliyor" durumundaki satırın bağı kaldırılabilir. Bağ satırı bir ledger olmadığı için
  silinir ve denetim kaydına yazılır.
- **Dağıtım ön koşulları:** Dosyanın bağlı mal kabulü vardır (`PurchaseReceiptId`), mal kabul Posted durumdadır ve
  her satırın ters kaydı olmayan, değerlenmiş (`UnitCostBase` dolu) stok girişi vardır. En az bir bekleyen satır
  bulunur. `entryDate`, mal kabul tarihinden ve bağlı faturaların en geç tarihinden önce olamaz, bugünden ileri olamaz
  ve kapalı döneme düşemez (`FiscalYearCloseEndpoints`).
- **Dağıtım hesabı:** Toplam tutar (bekleyen satırların `AmountBase` toplamı), mevcut ek maliyetle aynı ağırlıklarla
  mal kabul satırlarına bölünür. Kuruş artığı son satıra eklenir. Her mal kabul satırının payı, o satırın stok hareketi
  ve `entryDate` için tüketim ayrıştırmasından geçer (ortak yardımcıya taşınmış
  `AllocateConsumedCostDifferenceAsync`). Siparişe bağlı mal kabulün (`PurchaseReceiptLineId`) stok hareketi de bu
  yardımcıya geçerli bir girdi olur. Mevcut ek maliyetteki "mal kabulden sonra çıkış varsa reddet" kontrolü (`:6780`)
  **bilerek uygulanmaz**; tek koruma bu yardımcıdır. Kalan stoka düşen pay, yardımcının `RemainingByWarehouse` sonucuna
  göre depo başına birer `InventoryCostAdjustmentLine` olur; bu nedenle bir mal kabul satırından birden çok düzeltme
  satırı çıkabilir. Düzeltme başlığında yalnızca `PurchaseReceiptId` doldurulur, `StandalonePurchaseReceiptId` boş
  kalır. Tüketilmiş paya düşen tutar `ConsumedBase`'e eklenir. Ayrıştırma hata dönerse (ör. sonradan ters çevrilmiş çıkış)
  dağıtım 409 ile reddedilir ve gerekçe gösterilir.
- **Yevmiye:** Dağıtım, Aktarılabilir Kaynaklar'da yeni bir kaynak türü olarak listelenir ve diğer stok maliyet
  hareketleri gibi elle aktarılır. Fiş:
  - Borç **Stok** (`InventoryAsset`): `CapitalizedBase` (stok satırları bazında).
  - Borç **Satılan Mal Maliyeti** (`SalesCost`): `ConsumedBase`.
  - Alacak **her bağ satırının gider hesabı** (`ExpenseAccountId`): o satırın `AmountBase`'i, hesap bazında gruplanır.
  - Ters kaydın fişi bunun tam tersidir.
  - Bu dağıtıma ait `InventoryCostAdjustment`, mevcut ek maliyet kaynağı olarak **ayrıca aktarılamaz**. Bugün
    `PurchaseInvoiceDraftId` için yapıldığı gibi "dağıtım yevmiyesinde muhasebeleştiriliyor" gerekçesiyle engellenir.
- **Ters kayıt:** Dağıtım daha önce ters çevrilmemiştir. Ters kayıt tarihi bugündür ve kapalı dönem denetiminden geçer.
  Bağlı `InventoryCostAdjustment` için mevcut ters kayıt mantığıyla bir `Reversal` düzeltmesi yazılır. *(Benim
  kararım, mevcut ek maliyetle aynı)* Dağıtım ile ters kaydı yevmiye açısından birbirinden bağımsızdır: Her biri
  Aktarılabilir Kaynaklar'da ayrı bir kaynaktır ve ters kaydın fişi asıl fişin tam tersidir. Ters kayıt, asıl fişin
  aktarılmış olup olmamasına bakmaz.
- **Yetki:** *(Kullanıcı onayladı, 2026-11-30)* Bağlama, dağıtım ve ters kayıt için `erp.foreign-trade.execute`
  yeterlidir. Satınalma'daki ek maliyetin TenantAdmin kısıtı buraya **taşınmaz**.
- **Fatura durumu:** *(Benim kararım)* Bağlama ve dağıtım anında fatura Posted durumdadır. Faturanın yevmiyesinin elle
  ters çevrilmesi durumu (bugün faturanın iptal ucu yok) kapsam dışıdır ve `phase-status`'ta açık nokta olarak yazılır.
- **Mal kabul iptali:** Değişmez. Ters kaydı yapılmamış dağıtım varken mevcut kural iptali engeller.
- **Dosya iptali:** Ters kaydı yapılmamış dağıtımı olan dosya iptal edilemez. Bugün iptal zaten yalnızca
  Taslak/Planlandı durumunda mümkün olduğu için bu kural pratikte çakışmaz, yine de açıkça yazılır.
- **Eşzamanlılık:** Bağlama ve dağıtım, dosya satırı `UPDLOCK, ROWLOCK` ile kilitlenerek serileştirilebilir işlemde
  yapılır (belge bağlamadaki desen). Dağıtım ayrıca `LockTenantForPostingAsync` kullanır.
- **Denetim kaydı:** Eylemler `foreign-trade-cost.linked`, `foreign-trade-cost.unlinked`,
  `foreign-trade-cost.distributed` ve `foreign-trade-cost.reversed`. Kaynak alanı dosya referansı ve belge kodudur
  (`AuditResourceSanitizer`).
- **Belge numarası:** `TenantDocumentNumbering.Internal` altına iki yeni iç seri eklenir: dağıtım ve dağıtım ters
  kaydı.

### Ekran

`foreign-trade-case.json` sürüm 4. Dördüncü sekme olarak "Masraflar" eklenir ve yalnızca kayıtlı ithalat dosyasında
görünür (`visibleWhen`). Kullanıcının onayladığı yerleşim:

```
[Dosya] [Değer ve planlama] [Referanslar ve not] [Masraflar]
┌ Masraflar ─────────────────────────────── [+ Fatura satırı bağla] [Maliyete dağıt] ┐
│ Tür        Cari              Fatura      Satır açıklaması     Tutar (TL)  Durum      │
│ Navlun     ABC Lojistik      AF2026-031  Hamburg–Mersin navlun 42.500,00  Dağıtıldı │
│ Gümrükçü   XYZ Gümrük Müş.   AF2026-044  Müşavirlik + yansıtma 18.200,00  Bekliyor  │
│                                          Toplam: 60.700,00 · Dağıtılan: 42.500,00    │
├ Dağıtımlar ─────────────────────────────────────────────────────────────────────────┤
│ EKM-0012  12.11.2026  Değere göre  42.500,00   [Ters kayıt]                          │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

- **Fatura satırı bağla** penceresi: Önce cari seçilir, ardından aday satırlar işaretli bir tabloda listelenir.
  Her işaretli satır için masraf türü seçilir (varsayılan Diğer).
- **Maliyete dağıt** penceresi: tarih (varsayılan bugün), yöntem (varsayılan Değer) ve açıklama girilir. Pencerede
  bekleyen toplam gösterilir. Mal kabul bağlı değilse düğme nedenli pasiftir: "Önce stok belgesini bağlayın."
- Satır düzeyinde **Bağı kaldır** (yalnızca Bekliyor), dağıtım düzeyinde **Ters kayıt** (gerekçe sorulur) bulunur.
- Dövizli satırda Tutar sütununun altında küçük punto ile döviz tutarı ve kur gösterilir.
- Liste ekranı (`foreign-trade.json`) bu işte değişmez.

### Testler

- Entegrasyon (`ForeignTradeEndpointsIntegrationTests` ya da yeni `ForeignTradeCostEndpointsIntegrationTests`):
  bağlama, ikinci dosyaya bağlamada 409, ihracat ve iptal dosyasında red, bağ kaldırma, mal kabul yokken dağıtımda red,
  üç yöntemle kuruş tutarlı dağıtım, kısmi tüketimde `ConsumedBase`, ters kayıt ve yeniden dağıtım, firma izolasyonu,
  izin reddi (403), idempotent tekrar istek, mal kabul iptalinin engellenmesi.
- Yevmiye aktarım taslağının borç/alacak dengesi ve gider hesabı gruplaması. Aynı düzeltmenin ek maliyet kaynağı olarak
  ikinci kez aktarılamaması.
- Kapalı dönem: yeni kaynak türü için `*FiscalCloseRouteSqlAcceptanceTests` deseninde bir kabul testi (SQL olmadan
  atlanır).
- Frontend: standardın yüklenip şemadan geçmesi, sekmenin yalnızca ithalatta görünmesi, bağlama isteğinin gövdesi.

## Builder'a bırakılanlar

- Standart motorunun sekmede alt tablo, işaretli seçim penceresi ve satır komutunu bugün destekleyip desteklemediği.
  Destekliyorsa yalnızca JSON yazılır. Desteklemiyorsa **en küçük** motor eklemesi yapılır ve
  `docs/phase-status.md`'de ayrıca yazılır. Ekran için yerleşik (elle yazılmış) bileşen yazılmaz.
- `AllocateConsumedCostDifferenceAsync`'in hangi ortak sınıfa taşınacağı. Fatura postundaki davranışı değişmemelidir;
  mevcut testler bunu korur.
- Aktarılabilir Kaynaklar'da yeni kaynak türünün adı ve etiketi ("Dış ticaret masraf dağıtımı").
- Masraf türlerinin Türkçe/İngilizce etiketleri ve AI asistanı projeksiyonuna eklenip eklenmeyeceği (önerilmez, kapsam
  dışı).
- `docs/foreign-trade-permissions.md` ve `docs/phase-status.md` güncellemeleri.
