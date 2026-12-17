extern alias Api;

using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using AIERP.Api;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using PaymentPermissionRequirement = Api::PermissionRequirement;
using PaymentPermissionHandler = Api::PermissionAuthorizationHandler;

namespace AIERP.Api.IntegrationTests;

public sealed class StandaloneSupplierPaymentDetailTests
{
    [Fact]
    public async Task Only_the_authorized_unallocated_supplier_payment_is_linked_and_read()
    {
        var tenantId = Guid.NewGuid();
        var denied = Guid.NewGuid();
        var supplier = new CustomerAccount { TenantId = tenantId, Code = "SUP-04", Name = "Atlas Endüstri", Type = CounterpartyType.Supplier };
        var account = new FinancialAccount { TenantId = tenantId, Name = "QA Banka", Code = "QA-BANK", Type = FinancialAccountType.Bank };
        var free = new SupplierPayment { TenantId = tenantId, SupplierId = supplier.Id, Code = "PAY-2026-0024",
            PaymentDate = new DateOnly(2026, 12, 17), Amount = 2500, FinancialAccountId = account.Id };
        var allocated = new SupplierPayment { TenantId = tenantId, SupplierId = supplier.Id, Code = "PAY-ALLOCATED", PurchaseInvoiceId = Guid.NewGuid() };
        var refund = new SupplierPayment { TenantId = tenantId, SupplierId = supplier.Id, Code = "PAY-REFUND", IsCounterpartyRefund = true };
        var otherTenant = Guid.NewGuid();
        var foreign = new SupplierPayment { TenantId = otherTenant, SupplierId = supplier.Id, Code = "PAY-FOREIGN" };

        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddDbContext<TenantDbContext>(options => options.UseInMemoryDatabase(tenantId.ToString()));
        builder.Services.AddAuthentication("report-test")
            .AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("report-test", _ => { });
        builder.Services.AddAuthorization(options => options.DefaultPolicy = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().AddRequirements(new PaymentPermissionRequirement()).Build());
        builder.Services.AddSingleton<IPlatformPermissionAuthorizer>(new Reader(supplier.Id, denied));
        builder.Services.AddSingleton<IAuthorizationHandler, PaymentPermissionHandler>();
        await using var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapGet("/api/purchasing/payments/{id:guid}", StandaloneSupplierPaymentEndpoints.ReadAsync).RequireAuthorization();
        await app.StartAsync();
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        db.CustomerAccounts.Add(supplier);
        db.FinancialAccounts.Add(account);
        db.SupplierPayments.AddRange(free, allocated, refund, foreign);
        await db.SaveChangesAsync();

        var user = Guid.NewGuid();
        ClaimsPrincipal Principal(Guid id) => new(new ClaimsIdentity([new Claim("sub", id.ToString()), new Claim("role", "TenantUser")], "test"));
        var list = await CustomerStatementSources.ResolveAsync(db, tenantId,
            new[] { free, allocated, refund, foreign }.Select(p => (p.Id, (Guid?)null, new CustomerStatementSources.Keys(null, null, null, null, null, p.Id, null))).ToArray());
        Assert.Equal(("StandaloneSupplierPayment", (Guid?)free.Id), (list[free.Id].Type, list[free.Id].OpenId));
        Assert.Equal(("SupplierPayment", allocated.PurchaseInvoiceId), (list[allocated.Id].Type, list[allocated.Id].OpenId));
        Assert.Null(list[refund.Id].OpenId);
        Assert.Null(list[foreign.Id].OpenId);
        var authorizer = app.Services.GetRequiredService<IPlatformPermissionAuthorizer>();
        Assert.Contains(("StandaloneSupplierPayment", free.Id),
            await CustomerLedgerDocumentLinks.AllowedAsync(list.Values, db, authorizer, Principal(user), tenantId, default));
        Assert.Empty(await CustomerLedgerDocumentLinks.AllowedAsync([list[free.Id]], db, authorizer, Principal(denied), tenantId, default));

        using var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", tenantId.ToString());
        client.DefaultRequestHeaders.Add("X-Test-Role", "TenantUser");
        client.DefaultRequestHeaders.Add("X-Test-User", user.ToString());
        string Path(Guid id) => "/api/purchasing/payments/" + id;
        using var response = await client.GetAsync(Path(free.Id));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var detail = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(free.Code, detail.GetProperty("code").GetString());
        Assert.Equal(supplier.Name, detail.GetProperty("supplierName").GetString());
        Assert.Equal(free.Amount, detail.GetProperty("amount").GetDecimal());
        Assert.Equal(JsonValueKind.Null, detail.GetProperty("financialAccountId").ValueKind);
        Assert.Equal("", detail.GetProperty("financialAccountName").GetString());
        foreach (var record in new[] { allocated, refund, foreign })
            Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync(Path(record.Id))).StatusCode);
        client.DefaultRequestHeaders.Remove("X-Test-User");
        client.DefaultRequestHeaders.Add("X-Test-User", denied.ToString());
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync(Path(free.Id))).StatusCode);
        Assert.Equal(4, await db.SupplierPayments.CountAsync());
    }

    private sealed class Reader(Guid supplier, Guid denied) : IPlatformPermissionAuthorizer
    {
        public Task<bool> IsAllowedAsync(Guid tenantId, Guid userId, string role, ResolvedPlatformPermission permission, CancellationToken cancellationToken = default)
            => Task.FromResult(userId != denied && permission.Permission.Code == "erp.supplier-payments.read"
                && permission.Attributes.GetValueOrDefault("resource.supplierId") == supplier.ToString("D")
                && permission.Attributes.GetValueOrDefault("resource.status") == "Posted");
    }
}
