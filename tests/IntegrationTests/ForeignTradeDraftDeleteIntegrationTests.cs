using System.Net;
using System.Net.Http.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class ForeignTradeDraftDeleteIntegrationTests
{
    [Fact]
    public async Task Only_same_tenant_unlinked_drafts_delete_and_bulk_is_atomic_and_audited()
    {
        var tenantId = Guid.NewGuid();
        var otherTenantId = Guid.NewGuid();
        var adminId = Guid.Parse("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
        var memberId = Guid.NewGuid();
        var tenant = new Tenant { Id = tenantId, Name = "Trade A", Slug = "trade-a", IsActive = true };
        var otherTenant = new Tenant { Id = otherTenantId, Name = "Trade B", Slug = "trade-b", IsActive = true };
        var supplier = new CustomerAccount { TenantId = tenantId, Tenant = tenant, Code = "SUP-1", Name = "Synthetic supplier", Type = CounterpartyType.Supplier };
        var otherSupplier = new CustomerAccount { TenantId = otherTenantId, Tenant = otherTenant, Code = "SUP-2", Name = "Other synthetic supplier", Type = CounterpartyType.Supplier };
        var order = new PurchaseOrder { TenantId = tenantId, Tenant = tenant, SupplierId = supplier.Id, Supplier = supplier, Code = "ORDER-KEEP" };
        var otherOrder = new PurchaseOrder { TenantId = otherTenantId, Tenant = otherTenant, SupplierId = otherSupplier.Id, Supplier = otherSupplier, Code = "OTHER-ORDER" };
        ForeignTradeCase File(string reference, ForeignTradeStatus stage = ForeignTradeStatus.Draft, Guid? scope = null) =>
            new() { TenantId = scope ?? tenantId, Direction = ForeignTradeDirection.Import, Status = stage,
                PurchaseOrderId = scope == otherTenantId ? otherOrder.Id : order.Id, ReferenceCode = reference, OriginCountryCode = "DE", DestinationCountryCode = "TR" };
        var single = File("SINGLE");
        var draft1 = File("DRAFT-1");
        var draft2 = File("DRAFT-2");
        var booked = File("BOOKED");
        var cancelled = File("CANCELLED", ForeignTradeStatus.Cancelled);
        var otherFile = File("OTHER", scope: otherTenantId);
        var inventory = File("INVENTORY-LOCKED");
        inventory.PurchaseReceiptId = Guid.NewGuid();
        inventory.InventoryDocumentLinkedAt = DateTimeOffset.UtcNow;
        var hasCost = File("COST-LOCKED");
        var hasDistribution = File("DISTRIBUTION-LOCKED");

        var name = $"trade-delete-{Guid.NewGuid():N}";
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddDbContext<TenantDbContext>(options => options.UseInMemoryDatabase(name));
        builder.Services.AddDbContext<PlatformDbContext>(options => options.UseInMemoryDatabase(name + "-platform"));
        builder.Services.AddScoped<IPlatformPermissionAuthorizer, PlatformPermissionAuthorizer>();
        builder.Services.AddAuthentication("trade-test").AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("trade-test", _ => { });
        builder.Services.AddAuthorization();
        await using var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapForeignTradeEndpoints();
        await app.StartAsync();
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            db.Tenants.AddRange(tenant, otherTenant);
            db.CustomerAccounts.AddRange(supplier, otherSupplier);
            db.PurchaseOrders.AddRange(order, otherOrder);
            db.Set<ForeignTradeCase>().AddRange(single, draft1, draft2, booked, cancelled, otherFile, inventory, hasCost, hasDistribution);
            db.ForeignTradeCostLines.Add(new ForeignTradeCostLine
            {
                TenantId = tenantId, ForeignTradeCaseId = hasCost.Id, PurchaseInvoiceDraftId = Guid.NewGuid(), PurchaseInvoiceDraftLineId = Guid.NewGuid(),
                SupplierId = supplier.Id, ExpenseAccountId = Guid.NewGuid(), AmountBase = 100m
            });
            db.ForeignTradeCostDistributions.Add(new ForeignTradeCostDistribution
            {
                TenantId = tenantId, ForeignTradeCaseId = hasDistribution.Id, RequestId = Guid.NewGuid(), Code = "COST-KEEP"
            });
            await db.SaveChangesAsync();
            var platform = scope.ServiceProvider.GetRequiredService<PlatformDbContext>();
            var admin = new AppUser { Id = adminId, Email = "admin@example.invalid", DisplayName = "Admin", IsActive = true };
            var member = new AppUser { Id = memberId, Email = "member@example.invalid", DisplayName = "Member", IsActive = true };
            platform.Tenants.AddRange(tenant, otherTenant);
            platform.Users.AddRange(admin, member);
            platform.TenantMemberships.AddRange(
                new TenantMembership { TenantId = tenantId, Tenant = tenant, UserId = adminId, User = admin, Role = "TenantAdmin" },
                new TenantMembership { TenantId = tenantId, Tenant = tenant, UserId = memberId, User = member, Role = "TenantUser" });
            await platform.SaveChangesAsync();
        }

        using var client = app.GetTestClient();
        using var memberClient = app.GetTestClient();
        const string path = "/api/foreign-trade/cases";
        client.DefaultRequestHeaders.Add("X-Test-Tenant", tenantId.ToString("D"));
        memberClient.DefaultRequestHeaders.Add("X-Test-Tenant", tenantId.ToString("D"));
        memberClient.DefaultRequestHeaders.Add("X-Test-User", memberId.ToString("D"));
        memberClient.DefaultRequestHeaders.Add("X-Test-Role", "TenantUser");
        Task<HttpResponseMessage> Bulk(HttpClient who, params ForeignTradeCase[] files) =>
            who.PostAsJsonAsync(path + "/bulk-delete", new { files = files.Select(file => new { id = file.Id }) });

        Assert.Equal(HttpStatusCode.Forbidden, (await memberClient.DeleteAsync($"{path}/{single.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Bulk(memberClient, draft1, draft2)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync($"{path}/{otherFile.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Bulk(client, draft1, otherFile)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Bulk(client, draft1, draft1)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"{path}/{booked.Id}")).StatusCode);
        // A tablet may still display its earlier Draft row by the time another workflow advances the file.
        await using (var stageChange = app.Services.CreateAsyncScope())
        {
            var db = stageChange.ServiceProvider.GetRequiredService<TenantDbContext>();
            (await db.Set<ForeignTradeCase>().SingleAsync(file => file.Id == booked.Id)).Status = ForeignTradeStatus.Booked;
            await db.SaveChangesAsync();
        }
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var platform = scope.ServiceProvider.GetRequiredService<PlatformDbContext>();
            platform.TenantPermissionRules.AddRange(
                new TenantPermissionRule { TenantId = tenantId, SubjectRole = "TenantUser", PermissionCode = "erp.foreign-trade.delete",
                    SubjectType = TenantPermissionSubjectType.Role, Effect = TenantPermissionEffect.Allow },
                new TenantPermissionRule { TenantId = tenantId, SubjectRole = "TenantUser", PermissionCode = "erp.foreign-trade.delete",
                    SubjectType = TenantPermissionSubjectType.Role, Effect = TenantPermissionEffect.Deny,
                    AttributeName = "resource.route.id", AttributeOperator = TenantPermissionConditionOperator.Equals, AttributeValue = draft2.Id.ToString("D") });
            await platform.SaveChangesAsync();
        }
        Assert.Equal(HttpStatusCode.Forbidden, (await Bulk(memberClient, draft1, draft2)).StatusCode);
        foreach (var blocker in new[] { booked, cancelled, inventory, hasCost, hasDistribution })
        {
            Assert.Equal(HttpStatusCode.Conflict, (await client.DeleteAsync($"{path}/{blocker.Id}")).StatusCode);
            var batch = await Bulk(client, draft1, blocker);
            Assert.Equal(HttpStatusCode.Conflict, batch.StatusCode);
            Assert.Contains(blocker.ReferenceCode, await batch.Content.ReadAsStringAsync());
        }

        var deleted = await client.DeleteAsync($"{path}/{single.Id}");
        Assert.Equal(HttpStatusCode.OK, deleted.StatusCode);
        Assert.Equal(1, (await deleted.Content.ReadFromJsonAsync<DeleteResult>())!.AffectedRows);
        var bulk = await Bulk(client, draft1, draft2);
        Assert.Equal(HttpStatusCode.OK, bulk.StatusCode);
        Assert.Equal(2, (await bulk.Content.ReadFromJsonAsync<DeleteResult>())!.AffectedRows);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync($"{path}/{single.Id}")).StatusCode);

        await using var verification = app.Services.CreateAsyncScope();
        var saved = verification.ServiceProvider.GetRequiredService<TenantDbContext>();
        Assert.True(await saved.PurchaseOrders.AnyAsync(x => x.Id == order.Id));
        Assert.Equal(6, await saved.Set<ForeignTradeCase>().CountAsync());
        Assert.Equal(1, await saved.ForeignTradeCostLines.CountAsync());
        Assert.Equal(1, await saved.ForeignTradeCostDistributions.CountAsync());
        var audit = await saved.AuditEvents.Where(x => x.Action == "foreign-trade.case.deleted").ToListAsync();
        Assert.Equal(3, audit.Count);
        Assert.All(audit, entry => Assert.Equal(((Guid?)tenantId, (Guid?)adminId), (entry.TenantId, entry.UserId)));
        foreach (var file in new[] { single, draft1, draft2 })
            Assert.Contains(audit, entry => entry.Resource == $"Import:{file.ReferenceCode}:{file.Id:D}");
    }

    private sealed record DeleteResult(int AffectedRows);
}
