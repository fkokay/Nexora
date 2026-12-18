using System.Net;
using System.Net.Http.Json;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class FinancingInstitutionSqlAcceptanceTests
{
    [SqlServerAcceptanceFact]
    public async Task New_catalog_migration_preserves_existing_lenders_and_enforces_same_tenant_on_sql_server()
    {
        var suffix = Guid.NewGuid().ToString("N");
        var configured = Environment.GetEnvironmentVariable("AIERP_REPORT_TEST_SQL_CONNECTION_STRING");
        Assert.False(string.IsNullOrWhiteSpace(configured));
        var connection = new SqlConnectionStringBuilder(configured)
        {
            InitialCatalog = $"AIERP_FundingMigrationAcceptance_{suffix}", TrustServerCertificate = true, ConnectTimeout = 15
        }.ConnectionString;
        var options = new DbContextOptionsBuilder<TenantDbContext>().UseSqlServer(connection).Options;
        await using var db = new TenantDbContext(options);
        var created = false;
        try
        {
            created = await db.Database.EnsureCreatedAsync();
            Assert.True(created);
            var tenant = Guid.NewGuid();
            var foreignTenant = Guid.NewGuid();
            var legacy = new CreditFacility { TenantId = tenant, Code = "LEGACY", LenderName = "Bağlanmamış tarihsel ad",
                ApprovedLimit = 2400m, StartDate = new DateOnly(2026, 1, 1) };
            db.Tenants.AddRange(new Tenant { Id = tenant, Name = "Synthetic funding A", Slug = $"fund-a-{suffix}" },
                new Tenant { Id = foreignTenant, Name = "Synthetic funding B", Slug = $"fund-b-{suffix}" });
            db.CreditFacilities.Add(legacy);
            await db.SaveChangesAsync();
            db.ChangeTracker.Clear();

            // Make yesterday's empty-catalog shape, then execute the actual additive operations against a real historical row.
            var migrations = db.GetService<IMigrationsAssembly>();
            var migration = migrations.CreateMigration(migrations.Migrations["20261218071500_AddFinancingInstitutions"], db.Database.ProviderName!);
            await ApplyAsync(db, migration.DownOperations);
            await ApplyAsync(db, migration.UpOperations);
            Assert.Empty(await db.FinancingInstitutions.ToListAsync());
            var unchanged = await db.CreditFacilities.AsNoTracking().SingleAsync(x => x.Id == legacy.Id);
            Assert.Equal("Bağlanmamış tarihsel ad", unchanged.LenderName);
            Assert.Null(unchanged.FinancingInstitutionId);

            var bank = new FinancingInstitution { TenantId = tenant, Code = "B-1", Name = "Sentetik kayıtlı banka", Kind = "Bank" };
            var foreign = new FinancingInstitution { TenantId = foreignTenant, Code = "B-1", Name = "Başka şirket bankası", Kind = "Bank" };
            db.FinancingInstitutions.AddRange(bank, foreign);
            await db.SaveChangesAsync();
            var foreignKeyViolation = await Assert.ThrowsAsync<SqlException>(async () =>
            {
                await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE [CreditFacilities] SET [FinancingInstitutionId] = {foreign.Id} WHERE [Id] = {legacy.Id}");
            });
            Assert.Equal(547, foreignKeyViolation.Number);

            var builder = WebApplication.CreateBuilder();
            builder.WebHost.UseTestServer();
            builder.Services.AddDbContext<TenantDbContext>(o => o.UseSqlServer(connection));
            builder.Services.AddAuthentication("report-test")
                .AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("report-test", _ => { });
            builder.Services.AddAuthorization();
            await using var app = builder.Build();
            app.UseAuthentication(); app.UseAuthorization(); app.MapFinanceCreditFacilityEndpoints();
            await app.StartAsync();
            using var client = app.GetTestClient();
            client.DefaultRequestHeaders.Add("X-Test-Tenant", tenant.ToString("D"));
            var create = new CreditFacilityCreateRequest("SQL-LINK", "Gönderenin sahte adı", "Loan", "TRY", 1000m,
                new DateOnly(2026, 2, 1), null, null, null, bank.Id);
            using var reply = await client.PostAsJsonAsync("/api/finance/credit-facilities/", create);
            Assert.Equal(HttpStatusCode.Created, reply.StatusCode);
            var linked = await db.CreditFacilities.AsNoTracking().SingleAsync(x => x.Code == "SQL-LINK");
            Assert.Equal(bank.Id, linked.FinancingInstitutionId);
            Assert.Equal(bank.Name, linked.LenderName);
            Assert.Empty(await db.FinancialAccountTransactions.ToListAsync());
            Assert.Empty(await db.JournalEntries.ToListAsync());

            var unsafeDown = await Assert.ThrowsAsync<SqlException>(() => ApplyAsync(db, migration.DownOperations));
            Assert.Equal(51001, unsafeDown.Number);
            Assert.Equal(2, await db.FinancingInstitutions.CountAsync());
            Assert.Equal("Bağlanmamış tarihsel ad", await db.CreditFacilities.Where(x => x.Id == legacy.Id).Select(x => x.LenderName).SingleAsync());
        }
        finally
        {
            if (created) await db.Database.EnsureDeletedAsync();
        }
    }

    private static async Task ApplyAsync(TenantDbContext db, IReadOnlyList<MigrationOperation> operations)
    {
        var commands = db.GetService<IMigrationsSqlGenerator>().Generate(operations, db.GetService<IDesignTimeModel>().Model);
        await using var transaction = await db.Database.BeginTransactionAsync();
        foreach (var command in commands) await db.Database.ExecuteSqlRawAsync(command.CommandText);
        await transaction.CommitAsync();
    }
}
