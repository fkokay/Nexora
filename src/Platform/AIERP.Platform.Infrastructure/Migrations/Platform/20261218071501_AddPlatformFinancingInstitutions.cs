using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AIERP.Platform.Infrastructure.Migrations;

[DbContext(typeof(PlatformDbContext))]
[Migration("20261218071501_AddPlatformFinancingInstitutions")]
public sealed class AddPlatformFinancingInstitutions : Migration
{
    protected override void Up(MigrationBuilder builder) => FinancingInstitutionMigrationOperations.Up(builder);
    protected override void Down(MigrationBuilder builder) => FinancingInstitutionMigrationOperations.Down(builder);
}
