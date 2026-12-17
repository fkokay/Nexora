using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AIERP.Platform.Infrastructure.Migrations.Tenant;

[DbContext(typeof(TenantDbContext))]
[Migration("20261217203100_AddDocumentPrintTemplateSettings")]
public sealed class AddDocumentPrintTemplateSettings : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.CreateTable(
            name: "TenantDocumentPrintTemplateSettings",
            columns: table => new
            {
                TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                DocumentKind = table.Column<string>(type: "varchar(32)", unicode: false, maxLength: 32, nullable: false),
                SettingsJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                UpdatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_TenantDocumentPrintTemplateSettings", x => new { x.TenantId, x.DocumentKind });
                table.ForeignKey("FK_TenantDocumentPrintTemplateSettings_Tenants_TenantId", x => x.TenantId, "Tenants", "Id",
                    onDelete: ReferentialAction.Restrict);
                table.CheckConstraint("CK_TenantDocumentPrintTemplateSettings_DocumentKind",
                    "[DocumentKind] IN ('sales-request', 'sales-order', 'sales-delivery', 'sales-invoice', 'purchase-request', 'purchase-order', 'purchase-delivery', 'purchase-invoice')");
                table.CheckConstraint("CK_TenantDocumentPrintTemplateSettings_SettingsJson", "ISJSON([SettingsJson]) = 1");
            });

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.DropTable("TenantDocumentPrintTemplateSettings");
}
