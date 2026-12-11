using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AIERP.Api.IntegrationTests;

/// <summary>
/// Import cost distribution (bağlama, dağıtım, ters kayıt, yevmiye taslağı). Mostly runs on the in-memory provider; the
/// opt-in SQL case verifies bidirectional links, rollback and replay against real relational foreign keys.
/// </summary>
public sealed class ForeignTradeCostEndpointsIntegrationTests
{
    [Fact]
    public async Task Cost_routes_require_permission()
    {
        var tenantId = Guid.NewGuid();
        var databaseName = $"foreign-trade-costs-{Guid.NewGuid():N}";
        var tenant = new Tenant { Id = tenantId, Name = "Trade costs", Slug = $"trade-costs-{tenantId:N}" };
        var userId = Guid.Parse("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddDbContext<TenantDbContext>(options => options.UseInMemoryDatabase(databaseName));
        builder.Services.AddDbContext<PlatformDbContext>(options => options.UseInMemoryDatabase($"{databaseName}-platform"));
        builder.Services.AddScoped<IPlatformPermissionAuthorizer, PlatformPermissionAuthorizer>();
        builder.Services.AddAuthentication("trade-test").AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("trade-test", _ => { });
        builder.Services.AddAuthorization();
        await using var app = builder.Build();
        app.UseAuthentication(); app.UseAuthorization(); app.MapForeignTradeEndpoints();
        await app.StartAsync();
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PlatformDbContext>();
            var platformTenant = new Tenant { Id = tenantId, Name = tenant.Name, Slug = tenant.Slug, IsActive = true };
            var user = new AppUser { Id = userId, Email = "trade-user@example.invalid", DisplayName = "Trade User", IsActive = true };
            db.Tenants.Add(platformTenant); db.Users.Add(user);
            db.TenantMemberships.Add(new TenantMembership { TenantId = tenantId, UserId = userId, Tenant = platformTenant, User = user, Role = "TenantUser" });
            await db.SaveChangesAsync();
        }
        using var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", tenantId.ToString("D"));
        client.DefaultRequestHeaders.Add("X-Test-User", userId.ToString("D"));
        client.DefaultRequestHeaders.Add("X-Test-Role", "TenantUser");
        using var response = await client.GetAsync("/api/foreign-trade/cost-candidates");
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        using var linkResponse = await client.PostAsJsonAsync($"/api/foreign-trade/cases/{Guid.NewGuid()}/cost-links", new { lines = new[] { new { invoiceLineId = Guid.NewGuid(), costType = "Freight" } } });
        Assert.Equal(HttpStatusCode.Forbidden, linkResponse.StatusCode);
    }

    // ---- Task 4: link / unlink / candidates -------------------------------------------------------------------

    [Fact]
    public async Task Link_snapshots_amount_rate_and_expense_account()
    {
        await using var env = await Env.CreateAsync([(1m, 10m)]);
        var invoice = await env.AddInvoiceAsync("AF-1", "EUR", 35.5m, [(1000m, env.ExpenseA)]);
        using var response = await env.LinkAsync(env.CaseId, (invoice.LineIds[0], "Freight"));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var view = await Json(response);
        var line = Assert.Single(view.GetProperty("lines").EnumerateArray());
        Assert.Equal(35500.00m, line.GetProperty("amountBase").GetDecimal());
        Assert.Equal(1000m, line.GetProperty("amountTransaction").GetDecimal());
        Assert.Equal(35.5m, line.GetProperty("exchangeRate").GetDecimal());
        Assert.Equal("Pending", line.GetProperty("status").GetString());
        Assert.Equal("Freight", line.GetProperty("costType").GetString());
        Assert.Equal(35500.00m, view.GetProperty("pendingBase").GetDecimal());
        await env.WithDbAsync(async db =>
        {
            var stored = await db.ForeignTradeCostLines.SingleAsync(x => x.TenantId == env.TenantId);
            Assert.Equal(env.ExpenseA, stored.ExpenseAccountId);
            Assert.Equal(invoice.LineIds[0], stored.PurchaseInvoiceDraftLineId);
            Assert.Equal(1, await db.AuditEvents.CountAsync(x => x.TenantId == env.TenantId && x.Action == "foreign-trade-cost.linked"));
        });
    }

    [Fact]
    public async Task Link_uses_latest_rate_revision_when_invoice_has_no_stored_rate_and_none_is_newer_than_posting()
    {
        await using var env = await Env.CreateAsync([(1m, 10m)]);
        var invoice = await env.AddInvoiceAsync("AF-OLD", "EUR", null, [(100m, env.ExpenseA)]);
        await env.WithDbAsync(async db =>
        {
            db.TenantExchangeRates.Add(new TenantExchangeRate { TenantId = env.TenantId, CurrencyCode = "EUR", RateDate = new DateOnly(2026, 10, 1), Revision = 1, Rate = 34m, CreatedAt = DateTimeOffset.UtcNow.AddDays(-30) });
            await db.SaveChangesAsync();
        });
        using var response = await env.LinkAsync(env.CaseId, (invoice.LineIds[0], "Other"));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(3400.00m, (await Json(response)).GetProperty("lines")[0].GetProperty("amountBase").GetDecimal());
    }

    [Fact]
    public async Task Link_rejects_line_already_linked_to_another_case()
    {
        await using var env = await Env.CreateAsync([(1m, 10m)]);
        var other = await env.AddCaseAsync("IMP-OTHER", ForeignTradeDirection.Import, ForeignTradeStatus.Draft, null);
        var invoice = await env.AddInvoiceAsync("AF-2", "TRY", 1m, [(500m, env.ExpenseA)]);
        using (var first = await env.LinkAsync(other, (invoice.LineIds[0], "Freight"))) Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        using var second = await env.LinkAsync(env.CaseId, (invoice.LineIds[0], "Freight"));
        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
        Assert.Contains("IMP-OTHER", await second.Content.ReadAsStringAsync());
        using var same = await env.LinkAsync(other, (invoice.LineIds[0], "Freight"));
        Assert.Equal(HttpStatusCode.Conflict, same.StatusCode);
    }

    [Fact]
    public async Task Link_rejects_export_and_cancelled_cases()
    {
        await using var env = await Env.CreateAsync([(1m, 10m)]);
        var export = await env.AddCaseAsync("EXP-1", ForeignTradeDirection.Export, ForeignTradeStatus.Draft, null);
        var cancelled = await env.AddCaseAsync("IMP-CANCELLED", ForeignTradeDirection.Import, ForeignTradeStatus.Cancelled, null);
        var invoice = await env.AddInvoiceAsync("AF-3", "TRY", 1m, [(500m, env.ExpenseA)]);
        using (var exportResponse = await env.LinkAsync(export, (invoice.LineIds[0], "Freight"))) Assert.Equal(HttpStatusCode.Conflict, exportResponse.StatusCode);
        using (var cancelledResponse = await env.LinkAsync(cancelled, (invoice.LineIds[0], "Freight"))) Assert.Equal(HttpStatusCode.Conflict, cancelledResponse.StatusCode);
        await env.WithDbAsync(async db => Assert.Empty(await db.ForeignTradeCostLines.ToListAsync()));
    }

    [Fact]
    public async Task Link_rejects_draft_invoice_and_stock_line()
    {
        await using var env = await Env.CreateAsync([(1m, 10m)]);
        var draft = await env.AddInvoiceAsync("AF-DRAFT", "TRY", null, [(500m, env.ExpenseA)], posted: false);
        var stock = await env.AddInvoiceAsync("AF-STOCK", "TRY", 1m, [(500m, null)]);
        using (var draftResponse = await env.LinkAsync(env.CaseId, (draft.LineIds[0], "Freight"))) Assert.Equal(HttpStatusCode.Conflict, draftResponse.StatusCode);
        using (var stockResponse = await env.LinkAsync(env.CaseId, (stock.LineIds[0], "Freight"))) Assert.Equal(HttpStatusCode.Conflict, stockResponse.StatusCode);
    }

    [Fact]
    public async Task Link_rejects_foreign_currency_invoice_with_rate_revised_after_posting()
    {
        await using var env = await Env.CreateAsync([(1m, 10m)]);
        var invoice = await env.AddInvoiceAsync("AF-REV", "EUR", null, [(100m, env.ExpenseA)]);
        await env.WithDbAsync(async db =>
        {
            db.TenantExchangeRates.AddRange(
                new TenantExchangeRate { TenantId = env.TenantId, CurrencyCode = "EUR", RateDate = new DateOnly(2026, 10, 1), Revision = 1, Rate = 34m, CreatedAt = DateTimeOffset.UtcNow.AddDays(-30) },
                new TenantExchangeRate { TenantId = env.TenantId, CurrencyCode = "EUR", RateDate = new DateOnly(2026, 10, 1), Revision = 2, Rate = 36m, CreatedAt = DateTimeOffset.UtcNow });
            await db.SaveChangesAsync();
        });
        using var response = await env.LinkAsync(env.CaseId, (invoice.LineIds[0], "Freight"));
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Contains("Fatura kaydından sonra kur değişmiş; tutar doğrulanamıyor.", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Link_is_atomic_when_one_line_is_invalid()
    {
        await using var env = await Env.CreateAsync([(1m, 10m)]);
        var good = await env.AddInvoiceAsync("AF-GOOD", "TRY", 1m, [(500m, env.ExpenseA)]);
        var bad = await env.AddInvoiceAsync("AF-BAD", "TRY", 1m, [(500m, null)]);
        using var response = await env.LinkAsync(env.CaseId, (good.LineIds[0], "Freight"), (bad.LineIds[0], "Insurance"));
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        await env.WithDbAsync(async db =>
        {
            Assert.Empty(await db.ForeignTradeCostLines.ToListAsync());
            Assert.Equal(0, await db.AuditEvents.CountAsync(x => x.Action == "foreign-trade-cost.linked"));
        });
    }

    [Fact]
    public async Task Candidates_exclude_linked_lines_and_other_tenants()
    {
        await using var env = await Env.CreateAsync([(1m, 10m)]);
        var free = await env.AddInvoiceAsync("AF-FREE", "TRY", 1m, [(100m, env.ExpenseA)]);
        var linked = await env.AddInvoiceAsync("AF-LINKED", "TRY", 1m, [(200m, env.ExpenseA)]);
        var foreign = await env.AddInvoiceAsync("AF-OTHER-TENANT", "TRY", 1m, [(300m, env.ExpenseA)], otherTenant: true);
        var stock = await env.AddInvoiceAsync("AF-STOCK", "TRY", 1m, [(400m, null)]);
        var draft = await env.AddInvoiceAsync("AF-DRAFT", "TRY", null, [(500m, env.ExpenseA)], posted: false);
        using (var link = await env.LinkAsync(env.CaseId, (linked.LineIds[0], "Freight"))) Assert.Equal(HttpStatusCode.OK, link.StatusCode);
        var ids = (await env.Client.GetFromJsonAsync<JsonElement[]>("/api/foreign-trade/cost-candidates"))!.Select(x => x.GetProperty("invoiceLineId").GetGuid()).ToArray();
        Assert.Equal([free.LineIds[0]], ids);
        Assert.DoesNotContain(foreign.LineIds[0], ids); Assert.DoesNotContain(stock.LineIds[0], ids); Assert.DoesNotContain(draft.LineIds[0], ids);
        var filtered = (await env.Client.GetFromJsonAsync<JsonElement[]>($"/api/foreign-trade/cost-candidates?supplierId={Guid.NewGuid()}"))!;
        Assert.Empty(filtered);
    }

    [Fact]
    public async Task Unlink_removes_pending_line_and_audits()
    {
        await using var env = await Env.CreateAsync([(1m, 100m)]);
        var invoice = await env.AddInvoiceAsync("AF-UNLINK", "TRY", 1m, [(500m, env.ExpenseA)]);
        var view = await Json(await env.LinkAsync(env.CaseId, (invoice.LineIds[0], "Freight")));
        var costLineId = view.GetProperty("lines")[0].GetProperty("id").GetGuid();
        using var response = await env.Client.PostAsync($"/api/foreign-trade/cases/{env.CaseId}/cost-links/{costLineId}/unlink", null);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Empty((await Json(response)).GetProperty("lines").EnumerateArray());
        await env.WithDbAsync(async db =>
        {
            Assert.Empty(await db.ForeignTradeCostLines.ToListAsync());
            Assert.Equal(1, await db.AuditEvents.CountAsync(x => x.Action == "foreign-trade-cost.unlinked"));
        });

        // Linked again, distributed: the link can no longer be removed.
        var again = await Json(await env.LinkAsync(env.CaseId, (invoice.LineIds[0], "Freight")));
        var distributedLineId = again.GetProperty("lines")[0].GetProperty("id").GetGuid();
        using (var distribute = await env.DistributeAsync(env.CaseId, Guid.NewGuid(), new DateOnly(2026, 11, 1), "Value")) Assert.Equal(HttpStatusCode.Created, distribute.StatusCode);
        using var blocked = await env.Client.PostAsync($"/api/foreign-trade/cases/{env.CaseId}/cost-links/{distributedLineId}/unlink", null);
        Assert.Equal(HttpStatusCode.Conflict, blocked.StatusCode);
    }

    // ---- Task 5: distribution and reversal -------------------------------------------------------------------

    [Fact]
    public async Task Distribution_requires_linked_receipt()
    {
        await using var env = await Env.CreateAsync([(1m, 10m)]);
        var noReceipt = await env.AddCaseAsync("IMP-NO-RECEIPT", ForeignTradeDirection.Import, ForeignTradeStatus.Draft, null);
        var invoice = await env.AddInvoiceAsync("AF-NR", "TRY", 1m, [(100m, env.ExpenseA)]);
        using (var link = await env.LinkAsync(noReceipt, (invoice.LineIds[0], "Freight"))) Assert.Equal(HttpStatusCode.OK, link.StatusCode);
        using var response = await env.DistributeAsync(noReceipt, Guid.NewGuid(), new DateOnly(2026, 11, 1), "Value");
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var costs = await env.Client.GetFromJsonAsync<JsonElement>($"/api/foreign-trade/cases/{noReceipt}/costs");
        Assert.False(costs.GetProperty("canDistribute").GetBoolean());
        Assert.Equal("Önce stok belgesini bağlayın.", costs.GetProperty("distributeBlockedReason").GetString());
    }

    [Theory]
    [InlineData("Value", "17.65", "82.36")]
    [InlineData("Quantity", "30.00", "70.01")]
    [InlineData("Equal", "50.01", "50.00")]
    public async Task Distribution_by_value_quantity_equal_is_cent_exact(string method, string first, string second)
    {
        // Receipt lines: 3 x 10.00 (value 30) and 7 x 20.00 (value 140); total cost 100.01.
        await using var env = await Env.CreateAsync([(3m, 10m), (7m, 20m)]);
        var invoice = await env.AddInvoiceAsync("AF-CENT", "TRY", 1m, [(100.01m, env.ExpenseA)]);
        using (var link = await env.LinkAsync(env.CaseId, (invoice.LineIds[0], "Freight"))) Assert.Equal(HttpStatusCode.OK, link.StatusCode);
        using var response = await env.DistributeAsync(env.CaseId, Guid.NewGuid(), new DateOnly(2026, 11, 1), method);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var view = await Json(response);
        Assert.Equal(100.01m, view.GetProperty("distributions")[0].GetProperty("capitalizedBase").GetDecimal());
        await env.WithDbAsync(async db =>
        {
            var adjustment = await db.InventoryCostAdjustments.Include(x => x.Lines).SingleAsync(x => x.TenantId == env.TenantId && x.Kind == InventoryCostAdjustmentKind.LandedCost);
            Assert.Equal(100.01m, adjustment.Lines.Sum(x => x.AmountBase));
            Assert.Equal(env.ReceiptId, adjustment.PurchaseReceiptId);
            Assert.Equal(decimal.Parse(first, System.Globalization.CultureInfo.InvariantCulture), adjustment.Lines.Single(x => x.PurchaseReceiptLineId == env.ReceiptLineIds[0]).AmountBase);
            Assert.Equal(decimal.Parse(second, System.Globalization.CultureInfo.InvariantCulture), adjustment.Lines.Single(x => x.PurchaseReceiptLineId == env.ReceiptLineIds[1]).AmountBase);
            Assert.NotNull(adjustment.ForeignTradeCostDistributionId);
            Assert.Null(adjustment.StandalonePurchaseReceiptId);
            Assert.Equal(1, await db.AuditEvents.CountAsync(x => x.Action == "foreign-trade-cost.distributed"));
        });
    }

    [Fact]
    public async Task Distribution_splits_consumed_share_into_consumed_base()
    {
        await using var env = await Env.CreateAsync([(10m, 100m)]);
        await env.WithDbAsync(async db =>
        {
            db.InventoryTransactions.Add(new InventoryTransaction { TenantId = env.TenantId, WarehouseId = env.WarehouseId, StockItemId = env.StockItemIds[0],
                EntryDate = new DateOnly(2026, 10, 20), Direction = InventoryDirection.Issue, Quantity = 4m, UnitCostBase = 100m, Description = "Sale",
                CreatedAt = DateTimeOffset.UtcNow.AddMinutes(1) });
            await db.SaveChangesAsync();
        });
        var invoice = await env.AddInvoiceAsync("AF-CONSUMED", "TRY", 1m, [(1000m, env.ExpenseA)]);
        using (var link = await env.LinkAsync(env.CaseId, (invoice.LineIds[0], "Freight"))) Assert.Equal(HttpStatusCode.OK, link.StatusCode);
        using var response = await env.DistributeAsync(env.CaseId, Guid.NewGuid(), new DateOnly(2026, 11, 1), "Value");
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var distribution = (await Json(response)).GetProperty("distributions")[0];
        Assert.Equal(400.00m, distribution.GetProperty("consumedBase").GetDecimal());
        Assert.Equal(600.00m, distribution.GetProperty("capitalizedBase").GetDecimal());
        Assert.Equal(1000.00m, distribution.GetProperty("totalBase").GetDecimal());
        await env.WithDbAsync(async db =>
        {
            var adjustment = await db.InventoryCostAdjustments.Include(x => x.Lines).SingleAsync(x => x.TenantId == env.TenantId);
            Assert.Equal(600.00m, adjustment.Lines.Sum(x => x.AmountBase));
            Assert.Equal(6m, adjustment.Lines.Single().QuantitySnapshot);
            // The receipt void rule (Program.cs) looks for an un-reversed LandedCost adjustment on the receipt: it exists.
            Assert.True(await db.InventoryCostAdjustments.AnyAsync(x => x.TenantId == env.TenantId && x.PurchaseReceiptId == env.ReceiptId
                && x.Kind == InventoryCostAdjustmentKind.LandedCost && !db.InventoryCostAdjustments.Any(r => r.ReversalOfId == x.Id)));
        });
    }

    [Fact]
    public async Task Distribution_rejects_closed_period_and_future_or_early_date()
    {
        await using var env = await Env.CreateAsync([(1m, 100m)]);
        var invoice = await env.AddInvoiceAsync("AF-DATES", "TRY", 1m, [(100m, env.ExpenseA)]);
        using (var link = await env.LinkAsync(env.CaseId, (invoice.LineIds[0], "Freight"))) Assert.Equal(HttpStatusCode.OK, link.StatusCode);
        using (var early = await env.DistributeAsync(env.CaseId, Guid.NewGuid(), new DateOnly(2026, 10, 1), "Value")) Assert.Equal(HttpStatusCode.Conflict, early.StatusCode);
        using (var future = await env.DistributeAsync(env.CaseId, Guid.NewGuid(), DateOnly.FromDateTime(DateTime.UtcNow).AddDays(5), "Value")) Assert.Equal(HttpStatusCode.Conflict, future.StatusCode);
        await env.WithDbAsync(async db =>
        {
            db.JournalEntries.Add(new JournalEntry { TenantId = env.TenantId, Code = "FY-CLOSE-20260101-20261231", EntryDate = new DateOnly(2026, 12, 31),
                Description = "Closed test period", SourceType = "FiscalYearClose", SourceId = Guid.NewGuid() });
            await db.SaveChangesAsync();
        });
        using (var closed = await env.DistributeAsync(env.CaseId, Guid.NewGuid(), new DateOnly(2026, 11, 1), "Value")) Assert.Equal(HttpStatusCode.Conflict, closed.StatusCode);
        await env.WithDbAsync(async db =>
        {
            Assert.Empty(await db.ForeignTradeCostDistributions.ToListAsync());
            Assert.Empty(await db.InventoryCostAdjustments.ToListAsync());
        });
    }

    [Fact]
    public async Task Distribution_is_idempotent_by_request_id()
    {
        await using var env = await Env.CreateAsync([(1m, 100m)]);
        var invoice = await env.AddInvoiceAsync("AF-IDEM", "TRY", 1m, [(100m, env.ExpenseA)]);
        using (var link = await env.LinkAsync(env.CaseId, (invoice.LineIds[0], "Freight"))) Assert.Equal(HttpStatusCode.OK, link.StatusCode);
        var requestId = Guid.NewGuid();
        using var first = await env.DistributeAsync(env.CaseId, requestId, new DateOnly(2026, 11, 1), "Value");
        using var second = await env.DistributeAsync(env.CaseId, requestId, new DateOnly(2026, 11, 1), "Value");
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        await env.WithDbAsync(async db =>
        {
            Assert.Equal(1, await db.ForeignTradeCostDistributions.CountAsync());
            Assert.Equal(1, await db.InventoryCostAdjustments.CountAsync());
        });
        // A new request has nothing pending left to distribute: the same line is never capitalized twice.
        using var third = await env.DistributeAsync(env.CaseId, Guid.NewGuid(), new DateOnly(2026, 11, 1), "Value");
        Assert.Equal(HttpStatusCode.Conflict, third.StatusCode);
    }

    [Fact]
    public async Task Reverse_returns_lines_to_pending_and_allows_redistribution()
    {
        await using var env = await Env.CreateAsync([(10m, 100m)]);
        var invoice = await env.AddInvoiceAsync("AF-REVERSE", "TRY", 1m, [(1000m, env.ExpenseA)]);
        using (var link = await env.LinkAsync(env.CaseId, (invoice.LineIds[0], "Freight"))) Assert.Equal(HttpStatusCode.OK, link.StatusCode);
        using var distribute = await env.DistributeAsync(env.CaseId, Guid.NewGuid(), new DateOnly(2026, 11, 1), "Value");
        var firstId = (await Json(distribute)).GetProperty("distributions")[0].GetProperty("id").GetGuid();

        using var missingReason = await env.ReverseAsync(env.CaseId, firstId, "");
        Assert.Equal(HttpStatusCode.BadRequest, missingReason.StatusCode);
        using var reverse = await env.ReverseAsync(env.CaseId, firstId, "Hatalı dağıtım");
        Assert.Equal(HttpStatusCode.Created, reverse.StatusCode);
        var reversed = await Json(reverse);
        Assert.Equal("Pending", reversed.GetProperty("lines")[0].GetProperty("status").GetString());
        Assert.Equal(1000m, reversed.GetProperty("pendingBase").GetDecimal());
        Assert.Equal(0m, reversed.GetProperty("distributedBase").GetDecimal());
        var distributions = reversed.GetProperty("distributions").EnumerateArray().ToList();
        Assert.Equal(2, distributions.Count);
        Assert.True(distributions.Single(x => x.GetProperty("id").GetGuid() == firstId).GetProperty("isReversed").GetBoolean());
        Assert.Equal(-1000m, distributions.Single(x => x.GetProperty("reversalOfId").ValueKind != JsonValueKind.Null).GetProperty("totalBase").GetDecimal());
        await env.WithDbAsync(async db =>
        {
            var adjustments = await db.InventoryCostAdjustments.Include(x => x.Lines).Where(x => x.TenantId == env.TenantId).ToListAsync();
            Assert.Equal(2, adjustments.Count);
            Assert.Equal(0m, adjustments.SelectMany(x => x.Lines).Sum(x => x.AmountBase));
            Assert.Single(adjustments, x => x.Kind == InventoryCostAdjustmentKind.Reversal);
            Assert.Equal(1, await db.AuditEvents.CountAsync(x => x.Action == "foreign-trade-cost.reversed"));
        });

        using var second = await env.ReverseAsync(env.CaseId, firstId, "Tekrar");
        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);

        using var redistribute = await env.DistributeAsync(env.CaseId, Guid.NewGuid(), new DateOnly(2026, 11, 2), "Value");
        Assert.Equal(HttpStatusCode.Created, redistribute.StatusCode);
        var again = await Json(redistribute);
        Assert.Equal("Distributed", again.GetProperty("lines")[0].GetProperty("status").GetString());
        Assert.Equal(0m, again.GetProperty("pendingBase").GetDecimal());
    }

    [Fact]
    public async Task Case_cancel_blocked_while_distribution_active()
    {
        await using var env = await Env.CreateAsync([(1m, 100m)]);
        var invoice = await env.AddInvoiceAsync("AF-CANCEL", "TRY", 1m, [(100m, env.ExpenseA)]);
        using (var link = await env.LinkAsync(env.CaseId, (invoice.LineIds[0], "Freight"))) Assert.Equal(HttpStatusCode.OK, link.StatusCode);
        using var distribute = await env.DistributeAsync(env.CaseId, Guid.NewGuid(), new DateOnly(2026, 11, 1), "Value");
        var distributionId = (await Json(distribute)).GetProperty("distributions")[0].GetProperty("id").GetGuid();
        using var cancel = await env.Client.PostAsJsonAsync($"/api/foreign-trade/cases/{env.CaseId}/transition", new { status = "Cancelled" });
        Assert.Equal(HttpStatusCode.Conflict, cancel.StatusCode);
        Assert.Contains("masraf dağıtımı", await cancel.Content.ReadAsStringAsync());
        using (var reverse = await env.ReverseAsync(env.CaseId, distributionId, "İptal öncesi")) Assert.Equal(HttpStatusCode.Created, reverse.StatusCode);
        using var cancelAfter = await env.Client.PostAsJsonAsync($"/api/foreign-trade/cases/{env.CaseId}/transition", new { status = "Cancelled" });
        Assert.Equal(HttpStatusCode.OK, cancelAfter.StatusCode);
    }

    // ---- Task 6: journal ---------------------------------------------------------------------------------------

    [Fact]
    public async Task Distribution_journal_draft_balances_and_credits_expense_accounts()
    {
        await using var env = await Env.CreateAsync([(10m, 100m)]);
        await env.AddIssueAsync(4m);
        var invoice = await env.AddInvoiceAsync("AF-GL", "TRY", 1m, [(700m, env.ExpenseA), (300m, env.ExpenseB)]);
        using (var link = await env.LinkAsync(env.CaseId, (invoice.LineIds[0], "Freight"), (invoice.LineIds[1], "Insurance"))) Assert.Equal(HttpStatusCode.OK, link.StatusCode);
        using var distribute = await env.DistributeAsync(env.CaseId, Guid.NewGuid(), new DateOnly(2026, 11, 1), "Value");
        var distributionId = (await Json(distribute)).GetProperty("distributions")[0].GetProperty("id").GetGuid();

        var preview = await env.PreviewAsync("ForeignTradeCostDistribution", distributionId);
        Assert.True(preview.GetProperty("canTransfer").GetBoolean(), preview.ToString());
        Assert.Equal(1000m, preview.GetProperty("totalDebit").GetDecimal());
        Assert.Equal(1000m, preview.GetProperty("totalCredit").GetDecimal());
        var lines = preview.GetProperty("lines").EnumerateArray().ToList();
        Assert.Equal(600m, lines.Single(x => x.GetProperty("accountId").GetGuid() == env.InventoryAccount).GetProperty("debit").GetDecimal());
        Assert.Equal(400m, lines.Single(x => x.GetProperty("accountId").GetGuid() == env.CogsAccount).GetProperty("debit").GetDecimal());
        Assert.Equal(700m, lines.Single(x => x.GetProperty("accountId").GetGuid() == env.ExpenseA).GetProperty("credit").GetDecimal());
        Assert.Equal(300m, lines.Single(x => x.GetProperty("accountId").GetGuid() == env.ExpenseB).GetProperty("credit").GetDecimal());
        Assert.Equal(4, lines.Count);

        using var transfer = await env.Client.PostAsJsonAsync("/api/finance/general-ledger/transfer", new { sourceType = "ForeignTradeCostDistribution", sourceId = distributionId });
        Assert.Equal(HttpStatusCode.Created, transfer.StatusCode);
        using var again = await env.Client.PostAsJsonAsync("/api/finance/general-ledger/transfer", new { sourceType = "ForeignTradeCostDistribution", sourceId = distributionId });
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
    }

    [Fact]
    public async Task Distribution_inventory_adjustment_cannot_be_transferred_separately()
    {
        await using var env = await Env.CreateAsync([(10m, 100m)]);
        var invoice = await env.AddInvoiceAsync("AF-GL2", "TRY", 1m, [(1000m, env.ExpenseA)]);
        using (var link = await env.LinkAsync(env.CaseId, (invoice.LineIds[0], "Freight"))) Assert.Equal(HttpStatusCode.OK, link.StatusCode);
        using var distribute = await env.DistributeAsync(env.CaseId, Guid.NewGuid(), new DateOnly(2026, 11, 1), "Value");
        Assert.Equal(HttpStatusCode.Created, distribute.StatusCode);
        Guid adjustmentId = default;
        await env.WithDbAsync(async db => adjustmentId = (await db.InventoryCostAdjustments.SingleAsync(x => x.TenantId == env.TenantId)).Id);
        var preview = await env.PreviewAsync("InventoryCostAdjustment", adjustmentId);
        Assert.False(preview.GetProperty("canTransfer").GetBoolean());
        Assert.Contains("dış ticaret", preview.GetProperty("blockingReason").GetString());
        using var transfer = await env.Client.PostAsJsonAsync("/api/finance/general-ledger/transfer", new { sourceType = "InventoryCostAdjustment", sourceId = adjustmentId });
        Assert.Equal(HttpStatusCode.Conflict, transfer.StatusCode);
    }

    [Fact]
    public async Task Reversal_journal_draft_is_exact_opposite()
    {
        await using var env = await Env.CreateAsync([(10m, 100m)]);
        await env.AddIssueAsync(4m);
        var invoice = await env.AddInvoiceAsync("AF-GL3", "TRY", 1m, [(700m, env.ExpenseA), (300m, env.ExpenseB)]);
        using (var link = await env.LinkAsync(env.CaseId, (invoice.LineIds[0], "Freight"), (invoice.LineIds[1], "Insurance"))) Assert.Equal(HttpStatusCode.OK, link.StatusCode);
        using var distribute = await env.DistributeAsync(env.CaseId, Guid.NewGuid(), new DateOnly(2026, 11, 1), "Value");
        var firstId = (await Json(distribute)).GetProperty("distributions")[0].GetProperty("id").GetGuid();
        using var reverse = await env.ReverseAsync(env.CaseId, firstId, "Geri al");
        var reversalId = (await Json(reverse)).GetProperty("distributions").EnumerateArray().Single(x => x.GetProperty("reversalOfId").ValueKind != JsonValueKind.Null).GetProperty("id").GetGuid();

        var original = await env.PreviewAsync("ForeignTradeCostDistribution", firstId);
        var opposite = await env.PreviewAsync("ForeignTradeCostDistribution", reversalId);
        Assert.True(opposite.GetProperty("canTransfer").GetBoolean(), opposite.ToString());
        Assert.Equal(1000m, opposite.GetProperty("totalDebit").GetDecimal());
        Assert.Equal(1000m, opposite.GetProperty("totalCredit").GetDecimal());
        var originalByAccount = original.GetProperty("lines").EnumerateArray().ToDictionary(x => x.GetProperty("accountId").GetGuid(), x => (Debit: x.GetProperty("debit").GetDecimal(), Credit: x.GetProperty("credit").GetDecimal()));
        var oppositeByAccount = opposite.GetProperty("lines").EnumerateArray().ToDictionary(x => x.GetProperty("accountId").GetGuid(), x => (Debit: x.GetProperty("debit").GetDecimal(), Credit: x.GetProperty("credit").GetDecimal()));
        Assert.Equal(originalByAccount.Keys.OrderBy(x => x), oppositeByAccount.Keys.OrderBy(x => x));
        foreach (var (account, amounts) in originalByAccount)
            Assert.Equal((amounts.Credit, amounts.Debit), oppositeByAccount[account]);

        // The reversal entry is independent of whether the original was transferred.
        using var transfer = await env.Client.PostAsJsonAsync("/api/finance/general-ledger/transfer", new { sourceType = "ForeignTradeCostDistribution", sourceId = reversalId });
        Assert.Equal(HttpStatusCode.Created, transfer.StatusCode);
    }


    [SqlServerAcceptanceFact]
    public async Task SqlServer_distribution_and_reversal_stage_both_links_and_roll_back_if_adjustment_fails()
    {
        var sql = Environment.GetEnvironmentVariable("AIERP_REPORT_TEST_SQL_CONNECTION_STRING")!;
        var observer = new StagedDistributionObserver();
        await using var env = await Env.CreateAsync([(4m, 29550m), (2m, 17976.25m)], sql, observer);
        var invoice = await env.AddInvoiceAsync("AF-SQL-EUR", "EUR", 49.25m, [(100m, env.ExpenseA), (50m, env.ExpenseB)]);
        using (var link = await env.LinkAsync(env.CaseId, (invoice.LineIds[0], "Freight"), (invoice.LineIds[1], "Insurance")))
            Assert.Equal(HttpStatusCode.OK, link.StatusCode);

        // NOCHECK leaves the existing original untouched during the reversal failure probe.
        const string rejectAdjustment = """
            ALTER TABLE dbo.InventoryCostAdjustments WITH NOCHECK ADD CONSTRAINT CK_Test_RejectNewDistributionAdjustment
            CHECK (ForeignTradeCostDistributionId IS NULL);
            """;
        const string allowAdjustment = "ALTER TABLE dbo.InventoryCostAdjustments DROP CONSTRAINT CK_Test_RejectNewDistributionAdjustment;";
        var requestId = Guid.NewGuid();
        var date = new DateOnly(2026, 11, 1);

        // A constraint failure on the second insert must roll back the staged header, its items, and the audit.
        await env.WithDbAsync(db => db.Database.ExecuteSqlRawAsync(rejectAdjustment));
        var postFailure = await Assert.ThrowsAsync<DbUpdateException>(() => env.DistributeAsync(env.CaseId, requestId, date, "Value"));
        var postSqlError = Assert.IsType<SqlException>(postFailure.InnerException);
        Assert.True(postSqlError.Number == 547, postSqlError.Message);
        Assert.Contains("CK_Test_RejectNewDistributionAdjustment", postSqlError.Message);
        var failedDistributionId = Assert.Single(observer.DistributionIds);
        await env.WithDbAsync(async db =>
        {
            Assert.Empty(await db.ForeignTradeCostDistributions.ToListAsync());
            Assert.Empty(await db.ForeignTradeCostDistributionItems.ToListAsync());
            Assert.Empty(await db.InventoryCostAdjustments.ToListAsync());
            Assert.DoesNotContain(await db.AuditEvents.ToListAsync(), x => x.Action == "foreign-trade-cost.distributed");
            await db.Database.ExecuteSqlRawAsync(allowAdjustment);
        });

        using var posted = await env.DistributeAsync(env.CaseId, requestId, date, "Value");
        Assert.Equal(HttpStatusCode.Created, posted.StatusCode);
        var id = (await Json(posted)).GetProperty("distributions")[0].GetProperty("id").GetGuid();
        Assert.NotEqual(failedDistributionId, id);
        Assert.Equal(new[] { failedDistributionId, id }, observer.DistributionIds);
        using var retry = await env.DistributeAsync(env.CaseId, requestId, date, "Value");
        Assert.Equal(HttpStatusCode.OK, retry.StatusCode);
        Assert.Equal(id, (await Json(retry)).GetProperty("distributions")[0].GetProperty("id").GetGuid());

        await env.WithDbAsync(async db =>
        {
            var stored = await db.ForeignTradeCostDistributions.SingleAsync();
            var adjustment = await db.InventoryCostAdjustments.Include(x => x.Lines).SingleAsync();
            Assert.Equal(adjustment.Id, stored.InventoryCostAdjustmentId);
            Assert.Equal(id, adjustment.ForeignTradeCostDistributionId);
            Assert.Equal(7387.50m, stored.TotalBase);
            Assert.Equal($"FTC-{date.Year}-000001", stored.Code);
            Assert.Equal(new[] { 1722.96m, 5664.54m }, adjustment.Lines.Select(x => x.AmountBase).OrderBy(x => x).ToArray());
            await db.Database.ExecuteSqlRawAsync(rejectAdjustment);
        });
        var reverseFailure = await Assert.ThrowsAsync<DbUpdateException>(() => env.ReverseAsync(env.CaseId, id, "Forced rollback"));
        var reversalSqlError = Assert.IsType<SqlException>(reverseFailure.InnerException);
        Assert.True(reversalSqlError.Number == 547, reversalSqlError.Message);
        Assert.Contains("CK_Test_RejectNewDistributionAdjustment", reversalSqlError.Message);
        Assert.Equal(3, observer.DistributionIds.Count);
        var failedReversalId = observer.DistributionIds[2];
        await env.WithDbAsync(async db =>
        {
            Assert.Equal(id, (await db.ForeignTradeCostDistributions.SingleAsync()).Id);
            Assert.Single(await db.InventoryCostAdjustments.ToListAsync());
            Assert.DoesNotContain(await db.AuditEvents.ToListAsync(), x => x.Action == "foreign-trade-cost.reversed");
            await db.Database.ExecuteSqlRawAsync(allowAdjustment);
        });

        using var reversal = await env.ReverseAsync(env.CaseId, id, "Test reversal");
        Assert.Equal(HttpStatusCode.Created, reversal.StatusCode);
        using var duplicateReversal = await env.ReverseAsync(env.CaseId, id, "Second reversal");
        Assert.Equal(HttpStatusCode.Conflict, duplicateReversal.StatusCode);
        await env.WithDbAsync(async db =>
        {
            var reverse = await db.ForeignTradeCostDistributions.SingleAsync(x => x.ReversalOfId == id);
            Assert.NotEqual(failedReversalId, reverse.Id);
            Assert.Equal($"FTCV-{DateTime.UtcNow.AddHours(3).Year}-000001", reverse.Code);
            Assert.Equal(4, observer.DistributionIds.Count);
            Assert.Equal(reverse.Id, observer.DistributionIds[3]);
            var adjustment = await db.InventoryCostAdjustments.Include(x => x.Lines).SingleAsync(x => x.Id == reverse.InventoryCostAdjustmentId);
            Assert.Equal(reverse.Id, adjustment.ForeignTradeCostDistributionId);
            Assert.Equal(-7387.50m, adjustment.Lines.Sum(x => x.AmountBase));
            var series = await db.TenantDocumentNumberCounters.Where(x => x.DocumentType.StartsWith("ForeignTradeCost")).ToListAsync();
            Assert.Equal(2, series.Count);
            Assert.Equal(1L, Assert.Single(series, x => x.DocumentType == "ForeignTradeCostDistribution").LastValue);
            Assert.Equal(1L, Assert.Single(series, x => x.DocumentType == "ForeignTradeCostReversal").LastValue);
            Assert.Equal(1, await db.AuditEvents.CountAsync(x => x.Action == "foreign-trade-cost.distributed"));
            Assert.Equal(1, await db.AuditEvents.CountAsync(x => x.Action == "foreign-trade-cost.reversed"));
        });
    }


    private sealed class StagedDistributionObserver : SaveChangesInterceptor
    {
        public List<Guid> DistributionIds { get; } = [];

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData,
            InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (eventData.Context is not TenantDbContext db) return result;
            foreach (var entry in db.ChangeTracker.Entries<InventoryCostAdjustment>()
                .Where(x => x.State == EntityState.Added && x.Entity.ForeignTradeCostDistributionId.HasValue))
            {
                var row = entry.Entity;
                var id = row.ForeignTradeCostDistributionId!.Value;
                var transaction = db.Database.CurrentTransaction ?? throw new InvalidOperationException("Adjustment is not staged inside the distribution transaction.");
                await using var command = db.Database.GetDbConnection().CreateCommand();
                command.Transaction = transaction.GetDbTransaction();
                command.CommandText = """
                    SELECT COUNT(*)
                    FROM dbo.ForeignTradeCostDistributions d
                    WHERE d.TenantId = @tenant AND d.Id = @distribution AND d.InventoryCostAdjustmentId IS NULL
                      AND (SELECT COUNT(*) FROM dbo.ForeignTradeCostDistributionItems i
                           WHERE i.TenantId = d.TenantId AND i.DistributionId = d.Id) = 2;
                    """;
                var tenant = command.CreateParameter(); tenant.ParameterName = "@tenant"; tenant.Value = row.TenantId;
                var distribution = command.CreateParameter(); distribution.ParameterName = "@distribution"; distribution.Value = id;
                command.Parameters.Add(tenant);
                command.Parameters.Add(distribution);
                Assert.Equal(1, Assert.IsType<int>(await command.ExecuteScalarAsync(cancellationToken)));
                DistributionIds.Add(id);
            }
            return result;
        }
    }

    private static async Task<JsonElement> Json(HttpResponseMessage response)
    {
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, text);
        return JsonDocument.Parse(text).RootElement.Clone();
    }

    private sealed class AllowAllPermissions : IPlatformPermissionAuthorizer
    {
        public Task<bool> IsAllowedAsync(Guid tenantId, Guid userId, string role, ResolvedPlatformPermission permission, CancellationToken cancellationToken = default) => Task.FromResult(true);
    }

    private sealed record InvoiceInfo(Guid InvoiceId, Guid[] LineIds);

    private sealed class Env : IAsyncDisposable
    {
        private WebApplication app = null!;
        private string? ownedSqlConnection;
        private Guid? purchaseOrderId;
        public HttpClient Client { get; private set; } = null!;
        public Guid TenantId { get; } = Guid.NewGuid();
        public Guid OtherTenantId { get; } = Guid.NewGuid();
        public Guid SupplierId { get; private set; }
        public Guid OtherSupplierId { get; private set; }
        public Guid WarehouseId { get; private set; }
        public Guid ExpenseA { get; } = Guid.NewGuid();
        public Guid ExpenseB { get; } = Guid.NewGuid();
        public Guid InventoryAccount { get; } = Guid.NewGuid();
        public Guid CogsAccount { get; } = Guid.NewGuid();
        public Guid ReceiptId { get; private set; }
        public Guid CaseId { get; private set; }
        public Guid[] ReceiptLineIds { get; private set; } = [];
        public Guid[] StockItemIds { get; private set; } = [];

        public static async Task<Env> CreateAsync((decimal Quantity, decimal UnitCost)[] receiptLines, string? sqlConnection = null, SaveChangesInterceptor? observer = null)
        {
            var env = new Env();
            var dbName = $"foreign-trade-costs-{Guid.NewGuid():N}";
            var builder = WebApplication.CreateBuilder();
            builder.WebHost.UseTestServer();
            if (sqlConnection is null)
                builder.Services.AddDbContext<TenantDbContext>(options => options.UseInMemoryDatabase(dbName).ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning)));
            else
            {
                var connection = new SqlConnectionStringBuilder(sqlConnection) { InitialCatalog = $"AIERP_ForeignTradeCosts_{Guid.NewGuid():N}", AttachDBFilename = "" };
                env.ownedSqlConnection = connection.ConnectionString;
                builder.Services.AddDbContext<TenantDbContext>(options =>
                {
                    options.UseSqlServer(env.ownedSqlConnection);
                    if (observer is not null) options.AddInterceptors(observer);
                });
            }
            builder.Services.AddDbContext<PlatformDbContext>(options => options.UseInMemoryDatabase($"{dbName}-platform").ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning)));
            builder.Services.AddScoped<IPlatformPermissionAuthorizer, AllowAllPermissions>();
            builder.Services.AddAuthentication("trade-test").AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("trade-test", _ => { });
            builder.Services.AddAuthorization();
            env.app = builder.Build();
            env.app.UseAuthentication(); env.app.UseAuthorization();
            env.app.MapForeignTradeEndpoints();
            env.app.MapGroup("/api/finance/general-ledger").RequireAuthorization().MapGeneralLedgerTransferEndpoints();
            await env.app.StartAsync();
            env.Client = env.app.GetTestClient();
            env.Client.DefaultRequestHeaders.Add("X-Test-Tenant", env.TenantId.ToString("D"));
            env.Client.DefaultRequestHeaders.Add("X-Test-Role", "TenantAdmin");
            try { await env.SeedAsync(receiptLines); } catch { await env.DisposeAsync(); throw; }
            return env;
        }

        private async Task SeedAsync((decimal Quantity, decimal UnitCost)[] receiptLines)
        {
            var tenant = new Tenant { Id = TenantId, Name = "Cost tenant", Slug = $"cost-{TenantId:N}", BaseCurrencyCode = "TRY" };
            var other = new Tenant { Id = OtherTenantId, Name = "Other cost tenant", Slug = $"cost-{OtherTenantId:N}", BaseCurrencyCode = "TRY" };
            var supplier = new CustomerAccount { TenantId = TenantId, Tenant = tenant, Code = "SUP-C", Name = "Logistics supplier", Type = CounterpartyType.Supplier, CurrencyCode = "TRY", IsActive = true };
            var otherSupplier = new CustomerAccount { TenantId = OtherTenantId, Tenant = other, Code = "SUP-O", Name = "Other supplier", Type = CounterpartyType.Supplier, CurrencyCode = "TRY", IsActive = true };
            SupplierId = supplier.Id; OtherSupplierId = otherSupplier.Id;
            var warehouse = new Warehouse { TenantId = TenantId, Tenant = tenant, Code = "WH-C", Name = "Cost warehouse" };
            WarehouseId = warehouse.Id;
            var order = new PurchaseOrder { TenantId = TenantId, Tenant = tenant, SupplierId = supplier.Id, Supplier = supplier, Code = "PO-C", OrderDate = new DateOnly(2026, 10, 1), CurrencyCode = "TRY", GrandTotal = 1m, Status = PurchaseOrderStatus.Open };
            purchaseOrderId = order.Id;
            var receipt = new PurchaseReceipt { TenantId = TenantId, Tenant = tenant, PurchaseOrderId = order.Id, PurchaseOrder = order, WarehouseId = warehouse.Id, Warehouse = warehouse,
                RequestId = Guid.NewGuid(), Code = "GR-C", ReceiptDate = new DateOnly(2026, 10, 15), Status = PurchaseReceiptStatus.Posted };
            ReceiptId = receipt.Id;
            var stockItems = new List<StockItem>(); var movements = new List<InventoryTransaction>(); var lineIds = new List<Guid>();
            for (var i = 0; i < receiptLines.Length; i++)
            {
                var stock = new StockItem { TenantId = TenantId, Tenant = tenant, Code = $"ITEM-{i + 1}", Name = $"Item {i + 1}" };
                stockItems.Add(stock);
                var orderLine = new PurchaseOrderLine { TenantId = TenantId, PurchaseOrderId = order.Id, PurchaseOrder = order, LineNumber = i + 1, StockItemId = stock.Id, StockItem = stock,
                    StockCode = stock.Code, StockName = stock.Name, UnitCode = "EA", Quantity = receiptLines[i].Quantity, UnitPrice = receiptLines[i].UnitCost,
                    LineSubtotal = receiptLines[i].Quantity * receiptLines[i].UnitCost, LineTotal = receiptLines[i].Quantity * receiptLines[i].UnitCost };
                order.Lines.Add(orderLine);
                var line = new PurchaseReceiptLine { Id = Guid.Parse($"00000000-0000-0000-0000-{i + 1:D12}"), TenantId = TenantId, ReceiptId = receipt.Id, Receipt = receipt, PurchaseOrderId = order.Id,
                    OrderLineNumber = i + 1, OrderLine = orderLine, StockItemId = stock.Id, StockCode = stock.Code, StockName = stock.Name, UnitCode = "EA", Quantity = receiptLines[i].Quantity };
                receipt.Lines.Add(line); lineIds.Add(line.Id);
                movements.Add(new InventoryTransaction { TenantId = TenantId, WarehouseId = warehouse.Id, Warehouse = warehouse, StockItemId = stock.Id, StockItem = stock,
                    PurchaseReceiptLineId = line.Id, PurchaseReceiptLine = line, EntryDate = receipt.ReceiptDate, Direction = InventoryDirection.Receipt, Quantity = receiptLines[i].Quantity,
                    UnitCostBase = receiptLines[i].UnitCost, Description = "Posted purchase receipt", CreatedAt = DateTimeOffset.UtcNow.AddDays(-30) });
            }
            ReceiptLineIds = lineIds.ToArray(); StockItemIds = stockItems.Select(x => x.Id).ToArray();
            await WithDbAsync(async db =>
            {
                db.Tenants.AddRange(tenant, other); db.CustomerAccounts.AddRange(supplier, otherSupplier); db.Warehouses.Add(warehouse); db.StockItems.AddRange(stockItems);
                db.PurchaseOrders.Add(order); db.PurchaseReceipts.Add(receipt); db.InventoryTransactions.AddRange(movements);
                db.LedgerAccounts.AddRange(
                    new LedgerAccount { Id = ExpenseA, TenantId = TenantId, Code = "770", Name = "Freight expense", StatementSection = LedgerAccountStatementSection.Expense },
                    new LedgerAccount { Id = ExpenseB, TenantId = TenantId, Code = "771", Name = "Insurance expense", StatementSection = LedgerAccountStatementSection.Expense },
                    new LedgerAccount { Id = InventoryAccount, TenantId = TenantId, Code = "153", Name = "Inventory", StatementSection = LedgerAccountStatementSection.Asset },
                    new LedgerAccount { Id = CogsAccount, TenantId = TenantId, Code = "621", Name = "Cost of goods sold", StatementSection = LedgerAccountStatementSection.Expense });
                db.LedgerAccountMappings.AddRange(
                    new LedgerAccountMapping { TenantId = TenantId, MappingKey = LedgerMappingKeys.InventoryAsset, AccountId = InventoryAccount },
                    new LedgerAccountMapping { TenantId = TenantId, MappingKey = LedgerMappingKeys.SalesCost, AccountId = CogsAccount });
                await db.SaveChangesAsync();
            });
            CaseId = await AddCaseAsync("IMP-1", ForeignTradeDirection.Import, ForeignTradeStatus.Draft, ReceiptId);
        }

        public async Task<Guid> AddCaseAsync(string reference, ForeignTradeDirection direction, ForeignTradeStatus status, Guid? receiptId)
        {
            var tradeCase = new ForeignTradeCase { TenantId = TenantId, Direction = direction, Status = status, ReferenceCode = reference, OriginCountryCode = "DE", DestinationCountryCode = "TR",
                PurchaseOrderId = direction == ForeignTradeDirection.Import ? purchaseOrderId : null, PurchaseReceiptId = receiptId, InventoryPostingRequired = receiptId.HasValue, InventoryDocumentLinkedAt = receiptId.HasValue ? DateTimeOffset.UtcNow : null };
            await WithDbAsync(async db => { db.Set<ForeignTradeCase>().Add(tradeCase); await db.SaveChangesAsync(); });
            return tradeCase.Id;
        }

        public async Task AddIssueAsync(decimal quantity) => await WithDbAsync(async db =>
        {
            db.InventoryTransactions.Add(new InventoryTransaction { TenantId = TenantId, WarehouseId = WarehouseId, StockItemId = StockItemIds[0], EntryDate = new DateOnly(2026, 10, 20),
                Direction = InventoryDirection.Issue, Quantity = quantity, UnitCostBase = 100m, Description = "Sale", CreatedAt = DateTimeOffset.UtcNow.AddMinutes(1) });
            await db.SaveChangesAsync();
        });

        public async Task<InvoiceInfo> AddInvoiceAsync(string number, string currency, decimal? rate, (decimal Net, Guid? Expense)[] lines, bool posted = true, bool otherTenant = false)
        {
            var tenantId = otherTenant ? OtherTenantId : TenantId; var supplierId = otherTenant ? OtherSupplierId : SupplierId;
            var invoice = new PurchaseInvoiceDraft { TenantId = tenantId, SupplierId = supplierId, RequestId = Guid.NewGuid(), InvoiceNumber = number, NormalizedInvoiceNumber = number,
                InvoiceDate = new DateOnly(2026, 10, 25), CurrencyCode = currency, ExchangeRate = rate, Subtotal = lines.Sum(x => x.Net), GrandTotal = lines.Sum(x => x.Net),
                Status = posted ? PurchaseInvoiceDraftStatus.Posted : PurchaseInvoiceDraftStatus.Draft, PostedAt = posted ? DateTimeOffset.UtcNow.AddDays(-5) : null, PostedByUserId = posted ? Guid.NewGuid() : null, CreatedByUserId = Guid.NewGuid() };
            for (var i = 0; i < lines.Length; i++)
                invoice.Lines.Add(new PurchaseInvoiceDraftLine { TenantId = tenantId, PurchaseInvoiceDraftId = invoice.Id, LineNumber = i + 1, Description = $"{number} line {i + 1}",
                    Subtotal = lines[i].Net, DiscountAmount = 0m, TaxAmount = 0m, Total = lines[i].Net, ExpenseAccountId = lines[i].Expense });
            await WithDbAsync(async db => { db.PurchaseInvoiceDrafts.Add(invoice); await db.SaveChangesAsync(); });
            return new InvoiceInfo(invoice.Id, invoice.Lines.OrderBy(x => x.LineNumber).Select(x => x.Id).ToArray());
        }

        public Task<HttpResponseMessage> LinkAsync(Guid caseId, params (Guid InvoiceLineId, string CostType)[] lines) =>
            Client.PostAsJsonAsync($"/api/foreign-trade/cases/{caseId}/cost-links", new { lines = lines.Select(x => new { invoiceLineId = x.InvoiceLineId, costType = x.CostType }).ToArray() });

        public Task<HttpResponseMessage> DistributeAsync(Guid caseId, Guid requestId, DateOnly entryDate, string method) =>
            Client.PostAsJsonAsync($"/api/foreign-trade/cases/{caseId}/cost-distributions", new { requestId, entryDate = entryDate.ToString("yyyy-MM-dd"), allocationMethod = method, description = "Test" });

        public Task<HttpResponseMessage> ReverseAsync(Guid caseId, Guid distributionId, string reason) =>
            Client.PostAsJsonAsync($"/api/foreign-trade/cases/{caseId}/cost-distributions/{distributionId}/reverse", new { reason });

        public async Task<JsonElement> PreviewAsync(string sourceType, Guid sourceId)
        {
            using var response = await Client.PostAsJsonAsync("/api/finance/general-ledger/transfer/preview", new { sourceType, sourceId });
            return await Json(response);
        }

        public async Task WithDbAsync(Func<TenantDbContext, Task> action)
        {
            await using var scope = app.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            await db.Database.EnsureCreatedAsync();
            await action(db);
        }

        public async ValueTask DisposeAsync()
        {
            Client.Dispose();
            try
            {
                if (ownedSqlConnection is not null)
                {
                    await using var scope = app.Services.CreateAsyncScope();
                    await scope.ServiceProvider.GetRequiredService<TenantDbContext>().Database.EnsureDeletedAsync();
                }
            }
            finally { await app.DisposeAsync(); }
        }
    }
}
