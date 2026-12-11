using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AIERP.Platform.Infrastructure.Migrations.Platform;

[DbContext(typeof(PlatformDbContext))]
[Migration("20261212005600_AddSalesInvoiceRequestFingerprint")]
public sealed class AddSalesInvoiceRequestFingerprint : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.AddColumn<string>("RequestFingerprint", "TenantDocumentActivities", "varchar(80)",
            unicode: false, maxLength: 80, nullable: true);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.DropColumn("RequestFingerprint", "TenantDocumentActivities");
}
