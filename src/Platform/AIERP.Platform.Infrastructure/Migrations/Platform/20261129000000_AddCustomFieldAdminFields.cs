using AIERP.Platform.Infrastructure.Migrations;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AIERP.Platform.Infrastructure.Migrations.Platform;

[DbContext(typeof(PlatformDbContext))]
[Migration("20261129000000_AddCustomFieldAdminFields")]
public sealed class AddCustomFieldAdminFields : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        CustomFieldAdminMigrationSupport.Up(migrationBuilder);
        migrationBuilder.InsertData(
            table: "PermissionDefinitions",
            columns: ["Code", "Action", "Description", "ResourceType"],
            columnTypes: ["varchar(120)", "varchar(32)", "nvarchar(240)", "varchar(80)"],
            values: new object[,]
            {
                { "custom-field-admin.read", "read", "read · Tenant custom field definitions", "custom-field-admin" },
                { "custom-field-admin.create", "create", "create · Tenant custom field definitions", "custom-field-admin" },
                { "custom-field-admin.update", "update", "update · Tenant custom field definitions", "custom-field-admin" }
            });
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DeleteData(table: "PermissionDefinitions", keyColumn: "Code", keyColumnType: "varchar(120)", keyValue: "custom-field-admin.read");
        migrationBuilder.DeleteData(table: "PermissionDefinitions", keyColumn: "Code", keyColumnType: "varchar(120)", keyValue: "custom-field-admin.create");
        migrationBuilder.DeleteData(table: "PermissionDefinitions", keyColumn: "Code", keyColumnType: "varchar(120)", keyValue: "custom-field-admin.update");
        CustomFieldAdminMigrationSupport.Down(migrationBuilder);
    }
}
