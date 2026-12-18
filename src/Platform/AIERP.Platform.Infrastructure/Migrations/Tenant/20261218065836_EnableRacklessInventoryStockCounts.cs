using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AIERP.Platform.Infrastructure.Migrations.Tenant
{
    /// <inheritdoc />
    public partial class EnableRacklessInventoryStockCounts : Migration
    {
        private const string Counts = "InventoryStockCounts";
        private const string BinKey = "FK_InventoryStockCounts_WarehouseLocations_TenantId_WarehouseId_LocationId";
        private const string ScopeIndex = "IX_InventoryStockCounts_TenantId_WarehouseId_LocationId_Status";

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Preserve existing rack links and the serializable scope-search index.
            DropBinObjects(migrationBuilder);
            migrationBuilder.AlterColumn<Guid>(
                name: "LocationId",
                table: "InventoryStockCounts",
                type: "uniqueidentifier",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier");

            migrationBuilder.AddForeignKey(
                name: "FK_InventoryStockCounts_Warehouses_TenantId_WarehouseId",
                table: "InventoryStockCounts",
                columns: new[] { "TenantId", "WarehouseId" },
                principalTable: "Warehouses",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);
            RestoreBinObjects(migrationBuilder);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Warehouse-wide stock counts cannot be cast back to any rack. Stop
            // before schema changes, without deleting or making up a bin.
            migrationBuilder.Sql("""
                IF EXISTS (SELECT 1 FROM [dbo].[InventoryStockCounts] WITH (TABLOCKX, HOLDLOCK) WHERE [LocationId] IS NULL)
                    THROW 51041, 'Warehouse-wide stock counts exist. This migration cannot be reverted without losing their scope.', 1;
                """);
            DropBinObjects(migrationBuilder);
            migrationBuilder.DropForeignKey(
                name: "FK_InventoryStockCounts_Warehouses_TenantId_WarehouseId",
                table: "InventoryStockCounts");

            migrationBuilder.AlterColumn<Guid>(
                name: "LocationId",
                table: "InventoryStockCounts",
                type: "uniqueidentifier",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier",
                oldNullable: true);
            RestoreBinObjects(migrationBuilder);
        }

        private static void DropBinObjects(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(name: BinKey, table: Counts);
            migrationBuilder.DropIndex(name: ScopeIndex, table: Counts);
        }

        private static void RestoreBinObjects(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(name: ScopeIndex, table: Counts, columns: new[] { "TenantId", "WarehouseId", "LocationId", "Status" });
            migrationBuilder.AddForeignKey(name: BinKey, table: Counts,
                columns: new[] { "TenantId", "WarehouseId", "LocationId" }, principalTable: "WarehouseLocations",
                principalColumns: new[] { "TenantId", "WarehouseId", "Id" }, onDelete: ReferentialAction.Restrict);
        }
    }
}
