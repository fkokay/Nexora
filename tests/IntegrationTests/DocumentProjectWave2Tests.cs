using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AIERP.Api.IntegrationTests;

/// <summary>Proje bağlantısı 2. dalga: standart ekran güncellemesi eski firma kopyasına uygulanır, kayıtlar proje kartında listelenir.</summary>
public sealed class DocumentProjectWave2Tests
{
    [Theory]
    [InlineData("inventory-stock-card")]
    [InlineData("inventory-stock")]
    [InlineData("inventory-transfers")]
    [InlineData("finance-accounts")]
    [InlineData("finance-banks")]
    [InlineData("manufacturing-order-create")]
    [InlineData("finance-journal-voucher-document")]
    public void Project_field_update_brings_an_older_copy_to_the_standard_once(string key)
    {
        var standard = SystemPageStandards.All[key];
        var update = Assert.Single(standard.Updates, x => x.Id == "project-field");
        var current = JsonNode.Parse(standard.DefinitionJson)!;
        var copy = JsonNode.Parse(standard.DefinitionJson)!.AsObject();
        foreach (var item in update.Add)
        {
            var parts = item.Split(':');
            var list = copy[parts[0] == "query" ? "queries" : "components"]!.AsArray();
            list.Remove(list.OfType<JsonObject>().Single(x => (string)x["id"]! == parts[1]));
        }
        foreach (var set in update.Set)
            SystemPageUpdates.Find(copy, set.Component)!["props"]![set.Prop] = set.From[0]!.DeepClone();
        foreach (var group in update.Parameters)
        {
            var parameters = copy["queries"]!.AsArray().OfType<JsonObject>().Single(x => (string)x["id"]! == group.Query)["parameters"]!.AsArray();
            foreach (var name in group.Names)
                parameters.Remove(parameters.OfType<JsonObject>().Single(x => (string)x["name"]! == name));
        }
        Assert.True(TenantCustomPageSchema.Validate(copy.ToJsonString(), out var before), before);

        Assert.True(SystemPageUpdates.TryApply(update, current, copy));
        Assert.True(TenantCustomPageSchema.Validate(copy.ToJsonString(), out var after), after);
        foreach (var group in update.Parameters)
            Assert.Contains(copy["queries"]!.AsArray().OfType<JsonObject>().Single(x => (string)x["id"]! == group.Query)["parameters"]!.AsArray(),
                x => (string)x!["name"]! == "projectId");
        Assert.False(SystemPageUpdates.TryApply(update, current, copy));
    }

    [Fact]
    public async Task Only_a_project_of_the_same_company_is_accepted()
    {
        var tenantId = Guid.NewGuid();
        var own = new OperationalProject { TenantId = tenantId, Code = "OWN", Name = "Own" };
        var foreign = new OperationalProject { TenantId = Guid.NewGuid(), Code = "OTHER", Name = "Other" };
        await using var db = new TenantDbContext(new DbContextOptionsBuilder<TenantDbContext>().UseInMemoryDatabase($"project-check-{Guid.NewGuid():N}").Options);
        db.OperationalProjects.AddRange(own, foreign);
        await db.SaveChangesAsync();

        Assert.Null(await ProjectLinks.CheckAsync(db, tenantId, null));
        Assert.Null(await ProjectLinks.CheckAsync(db, tenantId, own.Id));
        Assert.NotNull(await ProjectLinks.CheckAsync(db, tenantId, foreign.Id));
    }

    [Fact]
    public async Task Hand_entered_records_are_listed_on_the_project_without_changing_totals()
    {
        var tenantId = Guid.NewGuid(); var projectId = Guid.NewGuid(); var date = new DateOnly(2026, 12, 1);
        var database = $"project-wave2-{Guid.NewGuid():N}";
        var builder = WebApplication.CreateBuilder(); builder.WebHost.UseTestServer();
        builder.Services.AddDbContext<TenantDbContext>(options => options.UseInMemoryDatabase(database));
        builder.Services.AddAuthentication("project-test").AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("project-test", _ => { });
        builder.Services.AddAuthorization();
        await using var app = builder.Build(); app.UseAuthentication(); app.UseAuthorization(); app.MapOperationalProjectEndpoints(); await app.StartAsync();
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>(); await db.Database.EnsureCreatedAsync();
            db.Tenants.Add(new Tenant { Id = tenantId, Name = "Wave", Slug = $"wave-{tenantId:N}", BaseCurrencyCode = "TRY" });
            db.OperationalProjects.Add(new OperationalProject { Id = projectId, TenantId = tenantId, Code = "W2", Name = "Wave two" });
            var warehouse = new Warehouse { TenantId = tenantId, Code = "W-1", Name = "Warehouse" };
            var item = new StockItem { TenantId = tenantId, Code = "STK-1", Name = "Item", UnitCode = "ADET" };
            var account = new FinancialAccount { TenantId = tenantId, Code = "KASA-1", Name = "Cash", CurrencyCode = "TRY" };
            db.InventoryTransactions.Add(new InventoryTransaction { TenantId = tenantId, ProjectId = projectId, Warehouse = warehouse, StockItem = item, EntryDate = date, Quantity = 2m, UnitCostBase = 5m, Description = "manual" });
            db.InventoryTransfers.Add(new InventoryTransfer { TenantId = tenantId, ProjectId = projectId, FromWarehouseId = warehouse.Id, ToWarehouseId = Guid.NewGuid(), Code = "TR-1", TransferDate = date });
            db.FinancialAccountTransactions.Add(new FinancialAccountTransaction { TenantId = tenantId, ProjectId = projectId, FinancialAccount = account, CurrencyCode = "TRY", TransactionDate = date, Amount = 30m, Description = "cash" });
            db.FinancialAccountTransfers.Add(new FinancialAccountTransfer { TenantId = tenantId, ProjectId = projectId, Code = "VIR-1", TransferDate = date, CurrencyCode = "TRY", Amount = 40m, Description = "transfer" });
            db.JournalEntries.Add(new JournalEntry { TenantId = tenantId, ProjectId = projectId, Code = "YV-1", EntryDate = date, SourceType = "Manual", Description = "manual" });
            db.JournalEntries.Add(new JournalEntry { TenantId = tenantId, ProjectId = projectId, Code = "YV-AUTO", EntryDate = date, SourceType = "SalesInvoice", Description = "derived" });
            db.ManufacturingOrders.Add(new ManufacturingOrder { TenantId = tenantId, ProjectId = projectId, Code = "UE-1", BillOfMaterialId = Guid.NewGuid(), WarehouseId = warehouse.Id, PlannedDate = date, PlannedQuantity = 1m });
            await db.SaveChangesAsync();
        }
        using var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", tenantId.ToString("D")); client.DefaultRequestHeaders.Add("X-Test-User", Guid.NewGuid().ToString("D"));
        client.DefaultRequestHeaders.Add("X-Test-Role", "TenantAdmin");
        var response = await client.GetFromJsonAsync<JsonElement>($"/api/projects/{projectId}/documents");
        var types = response.GetProperty("documents").EnumerateArray().Select(x => x.GetProperty("type").GetString()).Order(StringComparer.Ordinal).ToArray();
        Assert.Equal(new[] { "cashMovement", "financialTransfer", "inventoryTransfer", "journalEntry", "manufacturingOrder", "stockMovement" }, types);
        Assert.Equal(0m, response.GetProperty("salesRevenueBase").GetDecimal());
        Assert.Equal(0m, response.GetProperty("purchaseCostBase").GetDecimal());
    }
}
