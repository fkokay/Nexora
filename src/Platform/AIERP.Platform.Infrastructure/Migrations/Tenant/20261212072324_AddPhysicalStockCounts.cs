using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AIERP.Platform.Infrastructure.Migrations.Tenant
{
    /// <inheritdoc />
    public partial class AddPhysicalStockCounts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "InventoryStockCounts",
                columns: table => new
                {
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    WarehouseId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LocationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedBy = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CutoffAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    MovementFingerprint = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    PostedFingerprint = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: true),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    SubmittedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    ReviewedBy = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    PostedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    JournalEntryId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ReversalJournalEntryId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ReversedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    ReversedBy = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ReversalReason = table.Column<string>(type: "nvarchar(240)", maxLength: 240, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_InventoryStockCounts", x => new { x.TenantId, x.Id });
                    table.ForeignKey(
                        name: "FK_InventoryStockCounts_WarehouseLocations_TenantId_WarehouseId_LocationId",
                        columns: x => new { x.TenantId, x.WarehouseId, x.LocationId },
                        principalTable: "WarehouseLocations",
                        principalColumns: new[] { "TenantId", "WarehouseId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "InventoryStockCountLines",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CountId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    StockItemId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ItemCode = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ItemName = table.Column<string>(type: "nvarchar(240)", maxLength: 240, nullable: false),
                    UnitCode = table.Column<string>(type: "nvarchar(8)", maxLength: 8, nullable: false),
                    TrackingMode = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    TrackingCode = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    ExpiryDate = table.Column<DateOnly>(type: "date", nullable: true),
                    ExpectedQuantity = table.Column<decimal>(type: "decimal(18,4)", precision: 18, scale: 4, nullable: false),
                    CountedQuantity = table.Column<decimal>(type: "decimal(18,4)", precision: 18, scale: 4, nullable: true),
                    Note = table.Column<string>(type: "nvarchar(240)", maxLength: 240, nullable: true),
                    MovementId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_InventoryStockCountLines", x => x.Id);
                    table.ForeignKey(
                        name: "FK_InventoryStockCountLines_InventoryStockCounts_TenantId_CountId",
                        columns: x => new { x.TenantId, x.CountId },
                        principalTable: "InventoryStockCounts",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_InventoryStockCountLines_InventoryTransactions_TenantId_MovementId",
                        columns: x => new { x.TenantId, x.MovementId },
                        principalTable: "InventoryTransactions",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_InventoryStockCountLines_StockItems_TenantId_StockItemId",
                        columns: x => new { x.TenantId, x.StockItemId },
                        principalTable: "StockItems",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_InventoryStockCountLines_TenantId_CountId_StockItemId_TrackingCode",
                table: "InventoryStockCountLines",
                columns: new[] { "TenantId", "CountId", "StockItemId", "TrackingCode" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_InventoryStockCountLines_TenantId_MovementId",
                table: "InventoryStockCountLines",
                columns: new[] { "TenantId", "MovementId" },
                unique: true,
                filter: "[MovementId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_InventoryStockCountLines_TenantId_StockItemId",
                table: "InventoryStockCountLines",
                columns: new[] { "TenantId", "StockItemId" });

            migrationBuilder.CreateIndex(
                name: "IX_InventoryStockCounts_TenantId_CutoffAt",
                table: "InventoryStockCounts",
                columns: new[] { "TenantId", "CutoffAt" });

            migrationBuilder.CreateIndex(
                name: "IX_InventoryStockCounts_TenantId_WarehouseId_LocationId_Status",
                table: "InventoryStockCounts",
                columns: new[] { "TenantId", "WarehouseId", "LocationId", "Status" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("IF EXISTS (SELECT 1 FROM dbo.InventoryStockCounts) THROW 51096, 'Physical stock counts exist; retain the schema and use a compatible application rollback.', 1;");

            migrationBuilder.DropTable(
                name: "InventoryStockCountLines");

            migrationBuilder.DropTable(
                name: "InventoryStockCounts");

        }
    }
}
