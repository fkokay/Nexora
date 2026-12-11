using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Api;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using System.Text.RegularExpressions;
using Xunit;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class StandaloneSalesInvoiceReplaySqlAcceptanceTests
{
    [SqlServerAcceptanceFact]
    public async Task Goods_and_service_replay_only_the_original_request_without_duplicate_stock_or_receivables()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("InvoiceReplay");
        await using var db = harness.NewTenantDb();
        var tenant = new Tenant { Id = harness.TenantId, Name = "Synthetic Invoice QA", Slug = harness.Tenant.Slug, BaseCurrencyCode = "TRY" };
        db.Tenants.Add(tenant);
        var buyer = new CustomerAccount { TenantId = tenant.Id, Code = "BUY-TEST", Name = "Synthetic Client", Type = CounterpartyType.Customer };
        db.CustomerAccounts.Add(buyer);
        var unit = "EA";
        var goods = new StockItem { TenantId = tenant.Id, Code = "QA-MACHINE", Name = "Synthetic Machine", UnitCode = unit };
        var service = new StockItem { TenantId = tenant.Id, Code = "QA-SERVICE", Name = "Synthetic Service", UnitCode = unit, ItemKind = StockItemKind.Service };
        db.StockItems.AddRange(goods, service);
        var warehouse = new Warehouse { TenantId = tenant.Id, Code = "QA-RM", Name = "Synthetic Warehouse", IsActive = true };
        db.Warehouses.Add(warehouse);
        var date = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(3));
        db.InventoryTransactions.Add(new InventoryTransaction { TenantId = tenant.Id, WarehouseId = warehouse.Id,
            StockItemId = goods.Id, Direction = InventoryDirection.Receipt, Quantity = 7m, UnitCostBase = 25m, EntryDate = date.AddDays(-1) });
        db.SalesInvoiceCustomFieldDefinitions.AddRange(
            new SalesInvoiceCustomFieldDefinition { TenantId = tenant.Id, Code = "CHANNEL", Label = "Channel", DataType = CustomFieldDataType.Text, MaxLength = 64 },
            new SalesInvoiceCustomFieldDefinition { TenantId = tenant.Id, Code = "REMARK", Label = "Remark", DataType = CustomFieldDataType.Text, MaxLength = 64 });
        await db.SaveChangesAsync();
        await using var platform = harness.NewPlatformDb();
        await ApplyFingerprintMigrationAsync(platform, tenant.Id,
            "20261211113000_AddTenantArchive", "20261212005600_AddSalesInvoiceRequestFingerprint");
        await ApplyFingerprintMigrationAsync(db, tenant.Id,
            "20261207203115_AllowServicePurchaseInvoices", "20261212005601_AddSalesInvoiceRequestFingerprint");
        harness.StartApi();
        Console.WriteLine($"INVOICE_REPLAY_CATALOGS: {harness.Suffix}|{tenant.Id:N}");

        async Task<JsonElement> Post(StandaloneSalesInvoiceWriteRequest body, HttpStatusCode expected)
        {
            using var response = await harness.Client.PostAsJsonAsync("/api/sales/invoices/", body);
            var text = await response.Content.ReadAsStringAsync();
            Assert.True(response.StatusCode == expected, $"Expected HTTP {(int)expected}, got {(int)response.StatusCode}: {text}");
            using var json = JsonDocument.Parse(text);
            return json.RootElement.Clone();
        }

        var customFields = new Dictionary<string, string?> { ["CHANNEL"] = "Dealer", ["REMARK"] = "Synth" };
        var orderChanged = new Dictionary<string, string?> { ["remark"] = " Synth ", ["channel"] = "Dealer" };
        var goodsLine = new SalesQuoteLineWriteRequest(goods.Id, 1m, 50m, UnitCode: unit);
        var goodsRequest = new StandaloneSalesInvoiceWriteRequest(Guid.NewGuid(), buyer.Id, warehouse.Id, date, [goodsLine],
            CustomFields: customFields, EDocument: new(Scenario: "EARSIV"), Notes: "First goods note");
        var serviceLine = new SalesQuoteLineWriteRequest(service.Id, 2m, 75m, UnitCode: unit);
        var serviceRequest = new StandaloneSalesInvoiceWriteRequest(Guid.NewGuid(), buyer.Id, Guid.Empty, date, [serviceLine],
            CustomFields: customFields, EDocument: new(Scenario: "EARSIV"), Notes: "First service note");
        var goodsId = (await Post(goodsRequest, HttpStatusCode.Created)).GetProperty("id").GetGuid();
        var serviceId = (await Post(serviceRequest, HttpStatusCode.Created)).GetProperty("id").GetGuid();
        foreach (var (command, id) in new[] { (goodsRequest, goodsId), (serviceRequest, serviceId) })
        {
            Assert.Equal(id, (await Post(command with
            {
                Notes = "  " + command.Notes + "  ", CustomFields = orderChanged, EDocument = new(Scenario: " EARSIV "),
                Lines = [command.Lines[0] with { UnitCode = " ea ", DiscountPercent = 0.00m }]
            }, HttpStatusCode.OK)).GetProperty("id").GetGuid());
            foreach (var changed in new[]
            {
                command with { Notes = "Changed note" },
                command with { Lines = [command.Lines[0] with { Quantity = 3m }] },
                command with { ProjectId = Guid.NewGuid() },
                command with { EDocument = new(Scenario: "OTHER") },
                command with { CustomFields = new Dictionary<string, string?> { ["CHANNEL"] = "Online", ["REMARK"] = "Synth" } }
            })
                Assert.Equal("sales_invoice_request_conflict", (await Post(changed, HttpStatusCode.Conflict)).GetProperty("code").GetString());
        }

        // Replay metadata is persisted once; two exact retries do not write another document, shipment, movement or debt.
        var issued = await db.SalesInvoices.AsNoTracking().Where(x => x.TenantId == tenant.Id).ToListAsync();
        Assert.Equal(2, issued.Count);
        Assert.Equal(60m, issued.Single(x => x.Id == goodsId).GrandTotal);
        Assert.Equal(180m, issued.Single(x => x.Id == serviceId).GrandTotal);
        Assert.Equal("First goods note", issued.Single(x => x.Id == goodsId).Notes);
        Assert.Equal("First service note", issued.Single(x => x.Id == serviceId).Notes);
        Assert.Single(await db.SalesDeliveries.AsNoTracking().Where(x => x.TenantId == tenant.Id).ToListAsync());
        var issue = Assert.Single(await db.InventoryTransactions.AsNoTracking().Where(x => x.TenantId == tenant.Id && x.Direction == InventoryDirection.Issue).ToListAsync());
        Assert.Equal(goods.Id, issue.StockItemId);
        Assert.Equal(1m, issue.Quantity);
        foreach (var id in new[] { goodsId, serviceId })
        {
            var receivable = Assert.Single(await db.CustomerLedgerEntries.AsNoTracking().Where(x => x.TenantId == tenant.Id && x.SalesInvoiceId == id).ToListAsync());
            Assert.Equal(CustomerLedgerDirection.Debit, receivable.Direction);
            Assert.Equal(issued.Single(x => x.Id == id).GrandTotal, receivable.Amount);
        }
        var fingerprints = await db.TenantDocumentActivities.AsNoTracking().Where(x => x.TenantId == tenant.Id && x.DocumentType == "satis.fatura")
            .Select(x => x.RequestFingerprint).ToListAsync();
        Assert.Equal(2, fingerprints.Count);
        Assert.All(fingerprints, x => Assert.StartsWith("v1:", x));
        using var visibleActivity = await harness.Client.GetAsync($"/api/sales/invoices/{goodsId}/document");
        Assert.Equal(HttpStatusCode.OK, visibleActivity.StatusCode);
        Assert.DoesNotContain("RequestFingerprint", await visibleActivity.Content.ReadAsStringAsync(), StringComparison.OrdinalIgnoreCase);

        // Simulate old rows: only fully provable old content is accepted; editable field history cannot be reconstructed.
        var legacy = serviceRequest with { RequestId = Guid.NewGuid(), CustomFields = null };
        var legacyId = (await Post(legacy, HttpStatusCode.Created)).GetProperty("id").GetGuid();
        await db.TenantDocumentActivities.Where(x => x.TenantId == tenant.Id && (x.DocumentId == legacyId || x.DocumentId == goodsId))
            .ExecuteUpdateAsync(setter => setter.SetProperty(x => x.RequestFingerprint, (string?)null));
        Assert.Equal(legacyId, (await Post(legacy, HttpStatusCode.OK)).GetProperty("id").GetGuid());
        Assert.Equal("sales_invoice_request_conflict", (await Post(legacy with { Notes = "Changed legacy note" }, HttpStatusCode.Conflict)).GetProperty("code").GetString());
        Assert.Equal("sales_invoice_request_conflict", (await Post(goodsRequest, HttpStatusCode.Conflict)).GetProperty("code").GetString());
        var unresolvedId = Guid.NewGuid();
        var invalid = goodsRequest with { RequestId = unresolvedId, Lines = [goodsLine with { Quantity = 1000m }] };
        Assert.Equal("sales_invoice_not_posted", (await Post(invalid, HttpStatusCode.Conflict)).GetProperty("code").GetString());
        Assert.False(await db.TenantDocumentActivities.AsNoTracking().AnyAsync(x => x.TenantId == tenant.Id && x.RequestId == unresolvedId));
        var corrected = invalid with { Notes = "Corrected attempt", Lines = [goodsLine] };
        var correctedId = (await Post(corrected, HttpStatusCode.Created)).GetProperty("id").GetGuid();
        Assert.Equal("sales_invoice_request_conflict", (await Post(invalid, HttpStatusCode.Conflict)).GetProperty("code").GetString());
        Assert.Equal(correctedId, (await Post(corrected, HttpStatusCode.OK)).GetProperty("id").GetGuid());
        Assert.Single(await db.TenantDocumentActivities.AsNoTracking().Where(x => x.TenantId == tenant.Id && x.RequestId == unresolvedId).ToListAsync());
        Assert.Single(await db.CustomerLedgerEntries.AsNoTracking().Where(x => x.TenantId == tenant.Id && x.SalesInvoiceId == correctedId).ToListAsync());
        Assert.Equal(2, await db.InventoryTransactions.AsNoTracking().CountAsync(x => x.TenantId == tenant.Id && x.Direction == InventoryDirection.Issue));
        Console.WriteLine("INVOICE_REPLAY_CORRECTION: route-confirmed 409; no write; correction under original key 201; delayed original 409; one correction receivable and issue.");
        Console.WriteLine("INVOICE_REPLAY_VERIFIED: goods=60 TRY, one warehouse issue and one receivable; service=180 TRY, no warehouse issue and one receivable; exact normalized replay 200; changed note/line/project/metadata/custom 409; safe legacy.");
    }

    private static async Task ApplyFingerprintMigrationAsync(DbContext db, Guid tenantId, string previous, string current)
    {
        var seedId = Guid.NewGuid();
        db.Set<TenantDocumentActivity>().Add(new TenantDocumentActivity
        {
            Id = seedId, TenantId = tenantId, DocumentId = Guid.NewGuid(), DocumentType = "synthetic.migration",
            Transition = "seed", Step = "Pre-upgrade activity"
        });
        await db.SaveChangesAsync();
        await db.Database.ExecuteSqlRawAsync("""
            ALTER TABLE [TenantDocumentActivities] DROP COLUMN [RequestFingerprint];
            CREATE TABLE [__EFMigrationsHistory] ([MigrationId] nvarchar(150) NOT NULL PRIMARY KEY, [ProductVersion] nvarchar(32) NOT NULL);
            """);
        var upgrade = db.GetService<IMigrator>().GenerateScript(previous, current, MigrationsSqlGenerationOptions.NoTransactions);
        Assert.Contains("ALTER TABLE [TenantDocumentActivities] ADD [RequestFingerprint] varchar(80) NULL", upgrade, StringComparison.OrdinalIgnoreCase);
        foreach (var batch in Regex.Split(upgrade, @"(?m)^GO\s*$").Where(x => !string.IsNullOrWhiteSpace(x)))
#pragma warning disable EF1002 // Trusted SQL generated from the two repository migrations, executed only in acceptance catalogs.
            await db.Database.ExecuteSqlRawAsync(batch);
#pragma warning restore EF1002
        var seed = await db.Set<TenantDocumentActivity>().AsNoTracking().SingleAsync(x => x.TenantId == tenantId && x.Id == seedId);
        Assert.Null(seed.RequestFingerprint);
        Assert.Equal("Pre-upgrade activity", seed.Step);
        Console.WriteLine($"INVOICE_REPLAY_MIGRATION_UP: {current}; existing row unchanged, fingerprint null.");
    }
}
