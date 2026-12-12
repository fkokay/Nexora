using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace AIERP.Platform.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddPhysicalStockCountPermissions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.InsertData(
                table: "PermissionDefinitions",
                columns: new[] { "Code", "Action", "Description", "ResourceType" },
                values: new object[,]
                {
                    { "erp.inventory-stock-counts.create", "create", "create · Physical inventory counts", "erp.inventory-stock-counts" },
                    { "erp.inventory-stock-counts.delete", "delete", "delete · Physical inventory counts", "erp.inventory-stock-counts" },
                    { "erp.inventory-stock-counts.execute", "execute", "execute · Physical inventory counts", "erp.inventory-stock-counts" },
                    { "erp.inventory-stock-counts.read", "read", "read · Physical inventory counts", "erp.inventory-stock-counts" },
                    { "erp.inventory-stock-counts.update", "update", "update · Physical inventory counts", "erp.inventory-stock-counts" }
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DeleteData(
                table: "PermissionDefinitions",
                keyColumn: "Code",
                keyValue: "erp.inventory-stock-counts.create");

            migrationBuilder.DeleteData(
                table: "PermissionDefinitions",
                keyColumn: "Code",
                keyValue: "erp.inventory-stock-counts.delete");

            migrationBuilder.DeleteData(
                table: "PermissionDefinitions",
                keyColumn: "Code",
                keyValue: "erp.inventory-stock-counts.execute");

            migrationBuilder.DeleteData(
                table: "PermissionDefinitions",
                keyColumn: "Code",
                keyValue: "erp.inventory-stock-counts.read");

            migrationBuilder.DeleteData(
                table: "PermissionDefinitions",
                keyColumn: "Code",
                keyValue: "erp.inventory-stock-counts.update");
        }
    }
}
