using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AIERP.Platform.Infrastructure.Migrations.Tenant
{
    /// <inheritdoc />
    public partial class AddForeignTradeCostDistribution : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "ExchangeRate",
                table: "PurchaseInvoiceDrafts",
                type: "decimal(18,6)",
                precision: 18,
                scale: 6,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ForeignTradeCostDistributionId",
                table: "InventoryCostAdjustments",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ForeignTradeCostDistributions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ForeignTradeCaseId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(48)", maxLength: 48, nullable: false),
                    RequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EntryDate = table.Column<DateOnly>(type: "date", nullable: false),
                    AllocationMethod = table.Column<int>(type: "int", nullable: false),
                    TotalBase = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    CapitalizedBase = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    ConsumedBase = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    InventoryCostAdjustmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ReversalOfId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Description = table.Column<string>(type: "nvarchar(240)", maxLength: 240, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ForeignTradeCostDistributions", x => x.Id);
                    table.UniqueConstraint("AK_ForeignTradeCostDistributions_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_ForeignTradeCostDistributions_Total", "[TotalBase] = [CapitalizedBase] + [ConsumedBase]");
                    table.ForeignKey(
                        name: "FK_ForeignTradeCostDistributions_ForeignTradeCases_TenantId_ForeignTradeCaseId",
                        columns: x => new { x.TenantId, x.ForeignTradeCaseId },
                        principalTable: "ForeignTradeCases",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ForeignTradeCostDistributions_ForeignTradeCostDistributions_TenantId_ReversalOfId",
                        columns: x => new { x.TenantId, x.ReversalOfId },
                        principalTable: "ForeignTradeCostDistributions",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ForeignTradeCostDistributions_InventoryCostAdjustments_TenantId_InventoryCostAdjustmentId",
                        columns: x => new { x.TenantId, x.InventoryCostAdjustmentId },
                        principalTable: "InventoryCostAdjustments",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ForeignTradeCostLines",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ForeignTradeCaseId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PurchaseInvoiceDraftId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PurchaseInvoiceDraftLineId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SupplierId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CostType = table.Column<int>(type: "int", nullable: false),
                    CurrencyCode = table.Column<string>(type: "nchar(3)", fixedLength: true, maxLength: 3, nullable: false),
                    AmountTransaction = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    ExchangeRate = table.Column<decimal>(type: "decimal(18,6)", precision: 18, scale: 6, nullable: false),
                    AmountBase = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    ExpenseAccountId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LinkedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    LinkedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ForeignTradeCostLines", x => x.Id);
                    table.UniqueConstraint("AK_ForeignTradeCostLines_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_ForeignTradeCostLines_AmountBase", "[AmountBase] > 0");
                    table.CheckConstraint("CK_ForeignTradeCostLines_CostType", "[CostType] IN (1,2,3,4,5,9)");
                    table.ForeignKey(
                        name: "FK_ForeignTradeCostLines_CustomerAccounts_TenantId_SupplierId",
                        columns: x => new { x.TenantId, x.SupplierId },
                        principalTable: "CustomerAccounts",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ForeignTradeCostLines_ForeignTradeCases_TenantId_ForeignTradeCaseId",
                        columns: x => new { x.TenantId, x.ForeignTradeCaseId },
                        principalTable: "ForeignTradeCases",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ForeignTradeCostLines_LedgerAccounts_TenantId_ExpenseAccountId",
                        columns: x => new { x.TenantId, x.ExpenseAccountId },
                        principalTable: "LedgerAccounts",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ForeignTradeCostLines_PurchaseInvoiceDraftLines_TenantId_PurchaseInvoiceDraftLineId",
                        columns: x => new { x.TenantId, x.PurchaseInvoiceDraftLineId },
                        principalTable: "PurchaseInvoiceDraftLines",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ForeignTradeCostLines_PurchaseInvoiceDrafts_TenantId_PurchaseInvoiceDraftId",
                        columns: x => new { x.TenantId, x.PurchaseInvoiceDraftId },
                        principalTable: "PurchaseInvoiceDrafts",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ForeignTradeCostDistributionItems",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DistributionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CostLineId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AmountBase = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ForeignTradeCostDistributionItems", x => x.Id);
                    table.UniqueConstraint("AK_ForeignTradeCostDistributionItems_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.ForeignKey(
                        name: "FK_ForeignTradeCostDistributionItems_ForeignTradeCostDistributions_TenantId_DistributionId",
                        columns: x => new { x.TenantId, x.DistributionId },
                        principalTable: "ForeignTradeCostDistributions",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ForeignTradeCostDistributionItems_ForeignTradeCostLines_TenantId_CostLineId",
                        columns: x => new { x.TenantId, x.CostLineId },
                        principalTable: "ForeignTradeCostLines",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_InventoryCostAdjustments_TenantId_ForeignTradeCostDistributionId",
                table: "InventoryCostAdjustments",
                columns: new[] { "TenantId", "ForeignTradeCostDistributionId" });

            migrationBuilder.CreateIndex(
                name: "IX_ForeignTradeCostDistributionItems_TenantId_CostLineId",
                table: "ForeignTradeCostDistributionItems",
                columns: new[] { "TenantId", "CostLineId" });

            migrationBuilder.CreateIndex(
                name: "IX_ForeignTradeCostDistributionItems_TenantId_DistributionId",
                table: "ForeignTradeCostDistributionItems",
                columns: new[] { "TenantId", "DistributionId" });

            migrationBuilder.CreateIndex(
                name: "IX_ForeignTradeCostDistributions_TenantId_ForeignTradeCaseId_RequestId",
                table: "ForeignTradeCostDistributions",
                columns: new[] { "TenantId", "ForeignTradeCaseId", "RequestId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ForeignTradeCostDistributions_TenantId_InventoryCostAdjustmentId",
                table: "ForeignTradeCostDistributions",
                columns: new[] { "TenantId", "InventoryCostAdjustmentId" });

            migrationBuilder.CreateIndex(
                name: "IX_ForeignTradeCostDistributions_TenantId_ReversalOfId",
                table: "ForeignTradeCostDistributions",
                columns: new[] { "TenantId", "ReversalOfId" },
                unique: true,
                filter: "[ReversalOfId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_ForeignTradeCostLines_TenantId_ExpenseAccountId",
                table: "ForeignTradeCostLines",
                columns: new[] { "TenantId", "ExpenseAccountId" });

            migrationBuilder.CreateIndex(
                name: "IX_ForeignTradeCostLines_TenantId_ForeignTradeCaseId",
                table: "ForeignTradeCostLines",
                columns: new[] { "TenantId", "ForeignTradeCaseId" });

            migrationBuilder.CreateIndex(
                name: "IX_ForeignTradeCostLines_TenantId_PurchaseInvoiceDraftId",
                table: "ForeignTradeCostLines",
                columns: new[] { "TenantId", "PurchaseInvoiceDraftId" });

            migrationBuilder.CreateIndex(
                name: "IX_ForeignTradeCostLines_TenantId_PurchaseInvoiceDraftLineId",
                table: "ForeignTradeCostLines",
                columns: new[] { "TenantId", "PurchaseInvoiceDraftLineId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ForeignTradeCostLines_TenantId_SupplierId",
                table: "ForeignTradeCostLines",
                columns: new[] { "TenantId", "SupplierId" });

            migrationBuilder.AddForeignKey(
                name: "FK_InventoryCostAdjustments_ForeignTradeCostDistributions_TenantId_ForeignTradeCostDistributionId",
                table: "InventoryCostAdjustments",
                columns: new[] { "TenantId", "ForeignTradeCostDistributionId" },
                principalTable: "ForeignTradeCostDistributions",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_InventoryCostAdjustments_ForeignTradeCostDistributions_TenantId_ForeignTradeCostDistributionId",
                table: "InventoryCostAdjustments");

            migrationBuilder.DropTable(
                name: "ForeignTradeCostDistributionItems");

            migrationBuilder.DropTable(
                name: "ForeignTradeCostDistributions");

            migrationBuilder.DropTable(
                name: "ForeignTradeCostLines");

            migrationBuilder.DropIndex(
                name: "IX_InventoryCostAdjustments_TenantId_ForeignTradeCostDistributionId",
                table: "InventoryCostAdjustments");

            migrationBuilder.DropColumn(
                name: "ExchangeRate",
                table: "PurchaseInvoiceDrafts");

            migrationBuilder.DropColumn(
                name: "ForeignTradeCostDistributionId",
                table: "InventoryCostAdjustments");
        }
    }
}
