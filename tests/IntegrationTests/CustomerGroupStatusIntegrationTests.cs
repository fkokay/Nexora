using System.Net;
using System.Net.Http.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class CustomerGroupStatusIntegrationTests
{
    [Fact]
    public async Task Status_is_tenant_scoped_idempotent_and_keeps_existing_references()
    {
        var company = Guid.Parse("11111111-1111-1111-1111-111111111111");
        var anotherCompany = Guid.NewGuid();
        var groupId = Guid.NewGuid();
        var anotherGroupId = Guid.NewGuid();
        var customerId = Guid.NewGuid();
        var route = $"/api/customer-groups/{groupId:D}";
        Assert.True(PlatformPermissionCatalog.TryResolve(route + "/status", "PATCH", "/api/customer-groups/{id:guid}/status",
            new Dictionary<string, string?> { ["id"] = groupId.ToString() }, company, Guid.NewGuid(), "TenantUser", out var permission));
        Assert.Equal("erp.customer-groups.update", permission!.Permission.Code);
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        var database = "customer-group-status-" + Guid.NewGuid();
        builder.Services.AddDbContext<TenantDbContext>(options => options.UseInMemoryDatabase(database));
        builder.Services.AddAuthentication("report-test").AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("report-test", _ => { });
        builder.Services.AddAuthorization();
        await using var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapCustomerGroupEndpoints();
        await app.StartAsync();

        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            var tenant = new Tenant { Id = company, Name = "Rota Endüstri", Slug = "rota" };
            var other = new Tenant { Id = anotherCompany, Name = "Ada Sanayi", Slug = "ada" };
            var group = new CustomerGroup { Id = groupId, TenantId = company, Code = "ROTA", Name = "Kurumsal müşteriler", IsActive = true };
            db.Tenants.AddRange(tenant, other);
            db.CustomerGroups.AddRange(group, new CustomerGroup { Id = anotherGroupId, TenantId = other.Id, Code = "ADA", Name = "Ada grubu", IsActive = true });
            db.CustomerAccounts.Add(new CustomerAccount { Id = customerId, TenantId = company, Tenant = tenant,
                GroupId = groupId, Code = "120.01.001", Name = "Kuzey Rulman", Type = CounterpartyType.Customer });
            await db.SaveChangesAsync();
        }
        using var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", company.ToString());
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PatchAsJsonAsync(route + "/status", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PatchAsJsonAsync($"/api/customer-groups/{anotherGroupId:D}/status", new { isActive = false })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PatchAsJsonAsync(route + "/status", new { isActive = false })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PatchAsJsonAsync(route + "/status", new { isActive = false })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync(route, new { code = "ROTA", name = "Kurumsal müşteriler" })).StatusCode);
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            Assert.False((await db.CustomerGroups.SingleAsync(x => x.Id == groupId)).IsActive);
            Assert.True((await db.CustomerGroups.SingleAsync(x => x.Id == anotherGroupId)).IsActive);
            Assert.Equal(groupId, (await db.CustomerAccounts.SingleAsync(x => x.Id == customerId)).GroupId);
            Assert.Single(await db.AuditEvents.Where(x => x.Action == "customer-group.deactivated").ToListAsync());
        }
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync(route, new { code = "ROTA", name = "Kurumsal müşteriler", isActive = true })).StatusCode);
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            Assert.True((await db.CustomerGroups.SingleAsync(x => x.Id == groupId)).IsActive);
            Assert.Single(await db.AuditEvents.Where(x => x.Action == "customer-group.activated").ToListAsync());
        }
    }
}
