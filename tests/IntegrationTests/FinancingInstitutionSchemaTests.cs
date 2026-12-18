using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class FinancingInstitutionSchemaTests
{
    // Generate offline SQL only: no reachable server, no connections, and no database writes.
    private const string OfflineConnection = "Server=127.0.0.1,1;Database=FinancingInstitutionSchemaNeverOpened;Integrated Security=True;Encrypt=False";

    [Fact]
    public void Tenant_and_platform_migrations_are_additive_and_cannot_drop_populated_institutions()
    {
        using var tenant = new TenantDbContext(new DbContextOptionsBuilder<TenantDbContext>().UseSqlServer(OfflineConnection).Options);
        using var platform = new PlatformDbContext(new DbContextOptionsBuilder<PlatformDbContext>().UseSqlServer(OfflineConnection).Options);
        AssertSchema(tenant, "20261218071500_AddFinancingInstitutions");
        AssertSchema(platform, "20261218071501_AddPlatformFinancingInstitutions");
    }

    [Theory]
    [InlineData("GET", "read", false)]
    [InlineData("POST", "create", false)]
    [InlineData("PUT", "update", true)]
    public void Institution_routes_reuse_existing_credit_facility_permissions(string method, string action, bool byId)
    {
        const string root = "/api/finance/credit-facilities/institutions";
        var id = Guid.NewGuid().ToString("D");
        var values = new Dictionary<string, string?>();
        if (byId) values["id"] = id;
        var tenant = Guid.NewGuid();
        Assert.True(PlatformPermissionCatalog.TryResolve(byId ? $"{root}/{id}" : root, method,
            byId ? $"{root}/{{id:guid}}" : root, values, tenant, Guid.NewGuid(), "TenantAdmin", out var resolved));
        Assert.Equal($"erp.finance.credit-facilities.{action}", resolved!.Permission.Code);
        Assert.Equal(tenant.ToString("D"), resolved.Attributes["resource.tenantId"]);
    }

    private static void AssertSchema(DbContext db, string migration)
    {
        var lender = db.Model.FindEntityType(typeof(FinancingInstitution))!;
        var credit = db.Model.FindEntityType(typeof(CreditFacility))!;
        var relationship = Assert.Single(credit.GetForeignKeys().Where(x => x.PrincipalEntityType == lender));
        Assert.Equal(new[] { "TenantId", "FinancingInstitutionId" }, relationship.Properties.Select(x => x.Name));
        Assert.Equal(new[] { "TenantId", "Id" }, relationship.PrincipalKey.Properties.Select(x => x.Name));
        Assert.False(relationship.IsRequired);
        Assert.Equal(DeleteBehavior.Restrict, relationship.DeleteBehavior);
        Assert.True(lender.FindProperty(nameof(FinancingInstitution.RowVersion))!.IsConcurrencyToken);
        var snapshot = db.GetService<IMigrationsAssembly>().ModelSnapshot!.Model;
        var snapshotCredit = snapshot.FindEntityType("AIERP.Platform.Domain.CreditFacility")!;
        var snapshotLender = snapshot.FindEntityType("AIERP.Platform.Domain.FinancingInstitution")!;
        Assert.True(snapshotCredit.FindProperty(nameof(CreditFacility.FinancingInstitutionId))!.IsNullable);
        Assert.True(snapshotLender.FindProperty(nameof(FinancingInstitution.RowVersion))!.IsConcurrencyToken);
        Assert.Contains(snapshotCredit.GetForeignKeys(), fk => fk.PrincipalEntityType == snapshotLender && !fk.IsRequired);
        var migrations = db.Database.GetMigrations().ToList();
        var index = migrations.IndexOf(migration);
        Assert.True(index > 0);
        var generator = db.GetService<IMigrator>();
        var up = generator.GenerateScript(migrations[index - 1], migration);
        Assert.Contains("CREATE TABLE [FinancingInstitutions]", up);
        Assert.Contains("[FinancingInstitutionId] uniqueidentifier NULL", up);
        Assert.Contains("FOREIGN KEY ([TenantId], [FinancingInstitutionId]) REFERENCES [FinancingInstitutions] ([TenantId], [Id])", up);
        Assert.DoesNotContain("INSERT INTO [FinancingInstitutions]", up, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("UPDATE [CreditFacilities]", up, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("ALTER TABLE [FinancialAccounts]", up, StringComparison.OrdinalIgnoreCase);
        var down = generator.GenerateScript(migration, migrations[index - 1]);
        Assert.Contains("IF EXISTS (SELECT 1 FROM [dbo].[FinancingInstitutions])", down);
        Assert.Contains("THROW 51001", down);
        Assert.True(down.IndexOf("THROW 51001", StringComparison.Ordinal) < down.IndexOf("DROP TABLE [FinancingInstitutions]", StringComparison.Ordinal));
        Assert.DoesNotContain("DROP COLUMN [LenderName]", down, StringComparison.OrdinalIgnoreCase);
    }
}
