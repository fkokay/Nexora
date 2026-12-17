using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AIERP.Platform.Infrastructure.Migrations.Tenant;

[DbContext(typeof(TenantDbContext))]
[Migration("20261218002000_AddServiceUnitTariffs")]
public sealed class AddServiceUnitTariffs : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.CreateTable(
            name: "ServiceUnitTariffs",
            columns: table => new
            {
                TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                StockItemId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                UnitCode = table.Column<string>(type: "varchar(8)", unicode: false, maxLength: 8, nullable: false),
                MeasureUnitId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                PriceCurrencyCode = table.Column<string>(type: "varchar(3)", unicode: false, maxLength: 3, nullable: false),
                PurchaseListPrice = table.Column<decimal>(type: "decimal(18,4)", precision: 18, scale: 4, nullable: true),
                SalesListPrice = table.Column<decimal>(type: "decimal(18,4)", precision: 18, scale: 4, nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_ServiceUnitTariffs", x => new { x.TenantId, x.StockItemId, x.UnitCode });
                table.ForeignKey("FK_ServiceUnitTariffs_StockItems_TenantId_StockItemId",
                    x => new { x.TenantId, x.StockItemId }, "StockItems", new[] { "TenantId", "Id" }, onDelete: ReferentialAction.Cascade);
                table.CheckConstraint("CK_ServiceUnitTariffs_UnitCode", "[UnitCode] IN ('SAAT', 'GUN')");
                table.CheckConstraint("CK_ServiceUnitTariffs_Prices", "([PurchaseListPrice] IS NOT NULL OR [SalesListPrice] IS NOT NULL) AND [PurchaseListPrice] >= 0 AND [SalesListPrice] >= 0");
            });

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.DropTable("ServiceUnitTariffs");
}
