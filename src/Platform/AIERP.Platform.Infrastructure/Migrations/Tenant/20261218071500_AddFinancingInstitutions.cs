using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AIERP.Platform.Infrastructure.Migrations.Tenant;

[DbContext(typeof(TenantDbContext))]
[Migration("20261218071500_AddFinancingInstitutions")]
public sealed class AddFinancingInstitutions : Migration
{
    protected override void Up(MigrationBuilder builder) => FinancingInstitutionMigrationOperations.Up(builder);
    protected override void Down(MigrationBuilder builder) => FinancingInstitutionMigrationOperations.Down(builder);
}
