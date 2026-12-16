using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class CustomerBankAccountTests
{
    private const string TurkishIban = "TR330006100519786457841326";
    private const string GermanIban = "DE89370400440532013000";

    [Fact]
    public void Migration_preserves_legacy_fields_and_refuses_lossy_schema_rollback()
    {
        using var db = new TenantDbContext(new DbContextOptionsBuilder<TenantDbContext>()
            .UseSqlServer("Server=localhost;Database=unused_script_only;Integrated Security=True;TrustServerCertificate=True").Options);
        Assert.False(db.Database.HasPendingModelChanges());
        const string previous = "20261214191317_AddStockCategoryHierarchy";
        const string current = "20261216213000_AddCustomerBankAccounts";
        var migrator = db.GetService<IMigrator>();
        var up = migrator.GenerateScript(previous, current);
        Assert.Contains("CREATE UNIQUE INDEX [IX_CustomerBankAccounts_TenantId_CustomerId]", up);
        Assert.Contains("SELECT [TenantId], [Id], [Id], [BankName], [BankBranchCode], [Iban], 1, 1", up);
        Assert.DoesNotContain("DROP COLUMN", up);
        var down = migrator.GenerateScript(current, previous);
        Assert.Contains("THROW 51001", down);
    }

    [Theory]
    [InlineData("GET", "", "read")]
    [InlineData("POST", "", "update")]
    [InlineData("PUT", "/{accountId:guid}", "update")]
    [InlineData("POST", "/{accountId:guid}/deactivate", "update")]
    public void Bank_accounts_use_customer_record_permissions(string verb, string suffix, string action)
    {
        var id = Guid.NewGuid();
        var path = $"/api/customers/{id:D}/bank-accounts" + suffix.Replace("{accountId:guid}", Guid.NewGuid().ToString("D"));
        Assert.True(PlatformPermissionCatalog.TryResolve(path, verb, "/api/customers/{id:guid}/bank-accounts" + suffix,
            new Dictionary<string, string?> { ["id"] = id.ToString("D") }, Guid.NewGuid(), Guid.NewGuid(), "TenantUser", out var result));
        Assert.Equal("erp.customers." + action, result!.Permission.Code);
    }

    [Fact]
    public async Task Legacy_values_are_visible_exactly_and_invalid_new_banks_are_rejected()
    {
        await using var factory = new ErpOperationCatalogTests.ErpOperationApiFactory();
        await ErpOperationCatalogTests.SeedAsync(factory, _ => { });
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        var legacy = new CustomerAccount { TenantId = ErpOperationCatalogTests.TenantA, Code = "QA-001", Name = "Deneme A.Ş.",
            Iban = "INVALID OLD VALUE", BankBranchCode = "0007" };
        db.CustomerAccounts.Add(legacy);
        await db.SaveChangesAsync();
        using var client = factory.CreateClient();
        ErpOperationCatalogTests.SetIdentity(client, ErpOperationCatalogTests.Admin, "TenantAdmin");
        var route = $"/api/customers/{legacy.Id:D}/bank-accounts";
        using var response = await client.GetAsync(route);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True(response.Headers.CacheControl?.NoStore == true);
        var row = Assert.Single(await response.Content.ReadFromJsonAsync<CustomerBankAccountView[]>() ?? []);
        Assert.Equal(legacy.Id, row.Id);
        Assert.Equal("INVALID OLD VALUE", row.Iban);
        Assert.Equal("0007", row.BankBranchCode);
        Assert.True(row.IsPrimary);
        using var invalid = await client.PostAsJsonAsync(route, new CustomerBankAccountWrite(null, null, "INVALID"));
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        Assert.Empty(await db.CustomerBankAccounts.ToListAsync());
    }

    [SqlServerAcceptanceFact]
    public async Task Primary_switches_and_deactivation_keep_legacy_mirror_and_other_customer_records()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("CustomerBank");
        var foreign = await harness.AddCompanyAsync();
        await using var db = harness.NewTenantDb();
        db.Tenants.Add(harness.Tenant);
        var customer = new CustomerAccount { TenantId = harness.TenantId, Code = "QA-002", Name = "Deneme A.Ş.",
            BankName = "İlk Banka", BankBranchCode = "0005", Iban = TurkishIban };
        var another = new CustomerAccount { TenantId = harness.TenantId, Code = "QA-003", Name = "Diğer A.Ş." };
        db.CustomerAccounts.AddRange(customer, another);
        await db.SaveChangesAsync();
        harness.StartApi();

        var path = $"/api/customers/{customer.Id:D}/bank-accounts";
        using var added = await harness.Client.PostAsJsonAsync(path, new CustomerBankAccountWrite("İkinci Banka", "0020", " de89 3704 0044 0532 0130 00 ", true));
        Assert.Equal(HttpStatusCode.Created, added.StatusCode);
        var row = Assert.IsType<CustomerBankAccountView>(await added.Content.ReadFromJsonAsync<CustomerBankAccountView>());
        Assert.True(row.IsPrimary);
        Assert.Equal(GermanIban, row.Iban);
        Assert.Equal(GermanIban, (await db.CustomerAccounts.AsNoTracking().SingleAsync(x => x.Id == customer.Id)).Iban);
        using var dup = await harness.Client.PostAsJsonAsync(path, new CustomerBankAccountWrite("Aynı hesap", null, GermanIban));
        Assert.Equal(HttpStatusCode.Conflict, dup.StatusCode);
        var dupBody = await dup.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("customer_bank_iban_duplicate", dupBody.GetProperty("code").GetString());
        using var wrongParent = await harness.Client.PutAsJsonAsync($"/api/customers/{another.Id:D}/bank-accounts/{row.Id:D}", new CustomerBankAccountWrite("Başka Banka", null, GermanIban));
        Assert.Equal(HttpStatusCode.NotFound, wrongParent.StatusCode);
        using var foreignClient = harness.ClientFor(foreign.UserId, foreign.TenantId);
        using var wrongTenant = await foreignClient.GetAsync(path);
        Assert.Equal(HttpStatusCode.NotFound, wrongTenant.StatusCode);

        using var inactive = await harness.Client.PostAsync($"{path}/{row.Id:D}/deactivate", null);
        Assert.Equal(HttpStatusCode.OK, inactive.StatusCode);
        var rows = await harness.Client.GetFromJsonAsync<CustomerBankAccountView[]>(path) ?? [];
        Assert.Equal(2, rows.Length);
        Assert.Equal(customer.Id, Assert.Single(rows, x => x.IsPrimary).Id);
        Assert.False(rows.Single(x => x.Id == row.Id).IsActive);
        Assert.Equal(TurkishIban, (await db.CustomerAccounts.AsNoTracking().SingleAsync(x => x.Id == customer.Id)).Iban);
    }
}
