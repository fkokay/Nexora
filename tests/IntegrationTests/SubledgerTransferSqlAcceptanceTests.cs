using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;
using Xunit;
using Xunit.Abstractions;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class SubledgerTransferSqlAcceptanceTests(ITestOutputHelper output)
{
    private const string Ledger = "/api/finance/general-ledger";
    private const string Sales = "/api/sales/invoices/";
    private const string Orders = "/api/purchasing/orders/";
    private const string Transferred = "finance.general-ledger.transferred";

    [SqlServerAcceptanceFact]
    public async Task Posted_sources_transfer_once_and_exact_previews_block_incomplete_or_closed_postings()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("SubledgerProof");
        var tenant = harness.TenantId;
        output.WriteLine($"Synthetic fixture: {harness.Suffix}|{tenant:N}");
        var receivable = FiscalCloseRouteSqlAcceptanceHarness.Account(tenant, "120-QA", "Receivable", LedgerAccountStatementSection.Asset);
        var revenue = FiscalCloseRouteSqlAcceptanceHarness.Account(tenant, "600-QA", "Revenue", LedgerAccountStatementSection.Revenue);
        var tax = FiscalCloseRouteSqlAcceptanceHarness.Account(tenant, "391-QA", "Output tax", LedgerAccountStatementSection.Liability);
        var stock = FiscalCloseRouteSqlAcceptanceHarness.Account(tenant, "150-QA", "Stock", LedgerAccountStatementSection.Asset);
        var accrual = FiscalCloseRouteSqlAcceptanceHarness.Account(tenant, "329-QA", "Receipt accrual", LedgerAccountStatementSection.Liability);
        var equity = FiscalCloseRouteSqlAcceptanceHarness.Account(tenant, "570-QA", "Retained result", LedgerAccountStatementSection.Equity);
        var buyer = new CustomerAccount { TenantId = tenant, Code = "BUY-QA", Name = "Synthetic Customer", Type = CounterpartyType.Customer, IsActive = true, CurrencyCode = "TRY" };
        var supplier = new CustomerAccount { TenantId = tenant, Code = "SUP-QA", Name = "Synthetic Supplier", Type = CounterpartyType.Supplier, IsActive = true, CurrencyCode = "TRY" };
        var service = new StockItem { TenantId = tenant, Code = "SRV-QA", Name = "Synthetic Service", UnitCode = "EA", ItemKind = StockItemKind.Service, IsActive = true };
        var goods = new StockItem { TenantId = tenant, Code = "PRT-QA", Name = "Synthetic Part", UnitCode = "EA", IsActive = true };
        var warehouse = new Warehouse { TenantId = tenant, Code = "WH-QA", Name = "Synthetic Warehouse", IsActive = true };
        var date = new DateOnly(2026, 11, 20);
        await using (var db = harness.NewTenantDb())
        {
            db.Tenants.Add(harness.Tenant);
            db.LedgerAccounts.AddRange(receivable, revenue, tax, stock, accrual, equity);
            db.CustomerAccounts.AddRange(buyer, supplier); db.StockItems.AddRange(service, goods); db.Warehouses.Add(warehouse);
            await db.SaveChangesAsync();
        }
        harness.StartApi();
        var client = harness.Client;

        async Task<JsonElement> Send(HttpMethod method, string route, HttpStatusCode expected, object? body = null)
        {
            using var request = new HttpRequestMessage(method, route) { Content = body is null ? null : JsonContent.Create(body) };
            using var response = await client.SendAsync(request);
            return await Read(response, expected, route);
        }
        static async Task<JsonElement> Read(HttpResponseMessage response, HttpStatusCode expected, string route)
        {
            var text = await response.Content.ReadAsStringAsync();
            Assert.True(response.StatusCode == expected, $"{route}: expected {(int)expected}, got {(int)response.StatusCode}: {text}");
            return text.Length == 0 ? default : JsonDocument.Parse(text).RootElement.Clone();
        }
        object For(string kind, Guid sourceId) => new { sourceType = kind, sourceId };
        Task<JsonElement> Preview(string kind, Guid id) => Send(HttpMethod.Post, Ledger + "/transfer/preview", HttpStatusCode.OK, For(kind, id));
        Task<JsonElement> Post(string kind, Guid id, HttpStatusCode expected = HttpStatusCode.Created) =>
            Send(HttpMethod.Post, Ledger + "/transfer", expected, For(kind, id));
        Task<JsonElement> Sources() => Send(HttpMethod.Get, Ledger + "/sources", HttpStatusCode.OK);
        async Task Map(string key, LedgerAccount account)
        {
            var mapped = await Send(HttpMethod.Put, $"{Ledger}/mappings/{Uri.EscapeDataString(key)}", HttpStatusCode.OK, new { mappingKey = key, accountId = account.Id });
            Assert.Equal(account.Id, mapped.GetProperty("accountId").GetGuid());
        }
        static JsonElement FindSource(JsonElement all, string group, Guid id) =>
            Assert.Single(all.GetProperty(group).EnumerateArray(), s => s.GetProperty("id").GetGuid() == id);
        static bool Exists(JsonElement all, string group, Guid id) => all.GetProperty(group).EnumerateArray().Any(s => s.GetProperty("id").GetGuid() == id);
        static (int Line, Guid Account, string? Text, decimal Debit, decimal Credit)[] Lines(JsonElement obj) =>
            obj.GetProperty("lines").EnumerateArray().Select(l => (l.GetProperty("lineNumber").GetInt32(), l.GetProperty("accountId").GetGuid(),
                l.GetProperty("description").GetString(), l.GetProperty("debit").GetDecimal(), l.GetProperty("credit").GetDecimal())).ToArray();

        var saleRequest = new StandaloneSalesInvoiceWriteRequest(Guid.NewGuid(), buyer.Id, Guid.Empty, date,
            [new SalesQuoteLineWriteRequest(service.Id, 2m, 42.51m, DiscountPercent: 5m, VatPercent: 20m, UnitCode: "EA")]);
        var sale = await Send(HttpMethod.Post, Sales, HttpStatusCode.Created, saleRequest);
        var saleId = sale.GetProperty("id").GetGuid();
        // 2 x 42.51 = 85.02, 5% rounded = 4.25; VAT 20% of 80.77 rounds to 16.15.
        Assert.Equal(96.92m, sale.GetProperty("grandTotal").GetDecimal());
        var saleSource = FindSource(await Sources(), "salesInvoices", saleId);
        Assert.Equal(96.92m, saleSource.GetProperty("amount").GetDecimal());
        Assert.Equal("TRY", saleSource.GetProperty("currencyCode").GetString());

        await Map(LedgerMappingKeys.SalesReceivable, receivable);
        await Map(LedgerMappingKeys.SalesRevenue, revenue);
        var blockedMapping = await Preview("SalesInvoice", saleId);
        Assert.False(blockedMapping.GetProperty("canTransfer").GetBoolean());
        Assert.Contains("eşleştirilmemiş", blockedMapping.GetProperty("blockingReason").GetString()!);
        var mappingResponse = await Post("SalesInvoice", saleId, HttpStatusCode.Conflict);
        Assert.Equal(blockedMapping.GetProperty("blockingReason").GetString(), mappingResponse.GetProperty("error").GetString());
        await AssertPersisted(0, 0, 0, 1);

        await Map(LedgerMappingKeys.SalesTaxPayable, tax);
        var salePreview = await Preview("SalesInvoice", saleId);
        Assert.True(salePreview.GetProperty("canTransfer").GetBoolean(), salePreview.ToString());
        Assert.Equal(new[] { (receivable.Id, 96.92m, 0m), (revenue.Id, 0m, 80.77m), (tax.Id, 0m, 16.15m) },
            Lines(salePreview).Select(x => (x.Account, x.Debit, x.Credit)));
        await AssertPersisted(0, 0, 0, 1);

        using var race1 = client.PostAsJsonAsync(Ledger + "/transfer", For("SalesInvoice", saleId));
        using var race2 = client.PostAsJsonAsync(Ledger + "/transfer", For("SalesInvoice", saleId));
        var outcomes = await Task.WhenAll(race1, race2);
        using var primary = Assert.Single(outcomes, x => x.StatusCode == HttpStatusCode.Created);
        using var duplicate = Assert.Single(outcomes, x => x.StatusCode == HttpStatusCode.Conflict);
        var saleJournal = await Read(primary, HttpStatusCode.Created, "sale transfer");
        Assert.Contains("daha önce", (await Read(duplicate, HttpStatusCode.Conflict, "sale duplicate")).GetProperty("error").GetString()!);
        await VerifyJournal("SalesInvoice", saleId, salePreview, saleJournal, 96.92m);
        Assert.False(Exists(await Sources(), "salesInvoices", saleId));
        Assert.False((await Preview("SalesInvoice", saleId)).GetProperty("canTransfer").GetBoolean());
        await AssertPersisted(1, 1, 0, 1);

        var order = await Send(HttpMethod.Post, Orders, HttpStatusCode.Created, new
        {
            code = "QA-PO-SUBLEDGER", supplierId = supplier.Id, orderDate = date, currencyCode = "TRY",
            lines = new[] { new { stockItemId = goods.Id, quantity = 3m, unitPrice = 35.5555m, vatPercent = 20m },
                            new { stockItemId = goods.Id, quantity = 2m, unitPrice = 12.5025m, vatPercent = 20m } }
        });
        var orderId = order.GetProperty("id").GetGuid();
        var receipt = await Send(HttpMethod.Post, Orders + $"{orderId:D}/receipts", HttpStatusCode.Created, new
        {
            requestId = Guid.NewGuid(), warehouseId = warehouse.Id, receiptDate = date,
            lines = new[] { new { orderLineNumber = 1, quantity = 3m }, new { orderLineNumber = 2, quantity = 2m } }
        });
        var receiptId = receipt.GetProperty("id").GetGuid();
        var receiptSource = FindSource(await Sources(), "purchaseReceipts", receiptId);
        await Map(LedgerMappingKeys.InventoryAsset, stock);
        var blockedReceipt = await Preview("PurchaseReceipt", receiptId);
        Assert.False(blockedReceipt.GetProperty("canTransfer").GetBoolean());
        var blockedReceiptTransfer = await Post("PurchaseReceipt", receiptId, HttpStatusCode.Conflict);
        Assert.Equal(blockedReceipt.GetProperty("blockingReason").GetString(), blockedReceiptTransfer.GetProperty("error").GetString());
        await Map(LedgerMappingKeys.PurchaseReceiptAccrual, accrual);

        var receiptPreview = await Preview("PurchaseReceipt", receiptId);
        Assert.True(receiptPreview.GetProperty("canTransfer").GetBoolean(), receiptPreview.ToString());
        // Per-movement cents: 3 x 35.5555 = 106.6665 -> 106.67, 2 x 12.5025 = 25.005 -> 25.01.
        Assert.Equal(new[] { (stock.Id, 131.68m, 0m), (accrual.Id, 0m, 131.68m) },
            Lines(receiptPreview).Select(x => (x.Account, x.Debit, x.Credit)));
        await AssertPersisted(1, 1, 2, 1);
        var receiptJournal = await Post("PurchaseReceipt", receiptId);
        await VerifyJournal("PurchaseReceipt", receiptId, receiptPreview, receiptJournal, 131.68m);
        await Post("PurchaseReceipt", receiptId, HttpStatusCode.Conflict);
        Assert.False(Exists(await Sources(), "purchaseReceipts", receiptId));
        await AssertPersisted(2, 2, 2, 1);

        var toRemain = await Send(HttpMethod.Post, Sales, HttpStatusCode.Created, saleRequest with { RequestId = Guid.NewGuid() });
        var toRemainId = toRemain.GetProperty("id").GetGuid();
        Assert.True((await Preview("SalesInvoice", toRemainId)).GetProperty("canTransfer").GetBoolean());
        await harness.CloseAsync(new DateOnly(2026, 1, 1), new DateOnly(2026, 12, 31), equity.Id);
        var closed = await Preview("SalesInvoice", toRemainId);
        Assert.False(closed.GetProperty("canTransfer").GetBoolean());
        Assert.Contains("dönemi kapalı", closed.GetProperty("blockingReason").GetString()!);
        var closedPost = await Post("SalesInvoice", toRemainId, HttpStatusCode.Conflict);
        Assert.Equal(closed.GetProperty("blockingReason").GetString(), closedPost.GetProperty("error").GetString());
        await AssertPersisted(4, 2, 2, 2); // Two originals plus structural closing and opening; no third transfer.
        Assert.True(Exists(await Sources(), "salesInvoices", toRemainId));
        output.WriteLine($"Purchase receipt source listing={receiptSource.GetProperty("amount").GetDecimal():F8}; preview/persisted=131.68");
        Assert.Equal(131.68m, receiptSource.GetProperty("amount").GetDecimal());

        async Task AssertPersisted(int journals, int transfers, int inventoryMoves, int customerLedger)
        {
            await using var db = harness.NewTenantDb();
            Assert.Equal(journals, await db.JournalEntries.AsNoTracking().CountAsync(x => x.TenantId == tenant));
            Assert.Equal(transfers, await db.AuditEvents.AsNoTracking().CountAsync(x => x.TenantId == tenant && x.Action == Transferred));
            Assert.Equal(inventoryMoves, await db.InventoryTransactions.AsNoTracking().CountAsync(x => x.TenantId == tenant));
            Assert.Equal(customerLedger, await db.CustomerLedgerEntries.AsNoTracking().CountAsync(x => x.TenantId == tenant));
        }
        async Task VerifyJournal(string kind, Guid sourceId, JsonElement preview, JsonElement journal, decimal amount)
        {
            var id = journal.GetProperty("id").GetGuid();
            Assert.Equal(kind, journal.GetProperty("sourceType").GetString());
            Assert.Equal(sourceId, journal.GetProperty("sourceId").GetGuid());
            Assert.Equal(amount, journal.GetProperty("totalDebit").GetDecimal());
            Assert.Equal(amount, journal.GetProperty("totalCredit").GetDecimal());
            var detail = await Send(HttpMethod.Get, $"{Ledger}/entries/{id:D}", HttpStatusCode.OK);
            Assert.Equal(Lines(preview), Lines(detail));
            await using var db = harness.NewTenantDb();
            var persisted = await db.JournalEntries.AsNoTracking().Include(x => x.Lines).SingleAsync(x => x.TenantId == tenant && x.Id == id);
            Assert.Equal(kind, persisted.SourceType);
            Assert.Equal(sourceId, persisted.SourceId);
            Assert.Equal(date, persisted.EntryDate);
            Assert.Equal("TDHP", persisted.AccountingBasis);
            Assert.Equal(Lines(preview), persisted.Lines.OrderBy(x => x.LineNumber)
                .Select(x => (x.LineNumber, x.AccountId, (string?)x.Description, x.Debit, x.Credit)).ToArray());
        }
    }
}
