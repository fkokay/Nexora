using AIERP.Platform.Infrastructure.Migrations;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AIERP.Platform.Infrastructure.Migrations.Tenant;

[DbContext(typeof(TenantDbContext))]
[Migration("20261129000000_AddCustomFieldAdminFields")]
public sealed class AddCustomFieldAdminFields : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => CustomFieldAdminMigrationSupport.Up(migrationBuilder);
    protected override void Down(MigrationBuilder migrationBuilder) => CustomFieldAdminMigrationSupport.Down(migrationBuilder);
}
