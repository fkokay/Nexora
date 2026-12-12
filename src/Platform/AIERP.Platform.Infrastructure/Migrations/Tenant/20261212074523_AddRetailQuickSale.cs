using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AIERP.Platform.Infrastructure.Migrations.Tenant
{
    /// <inheritdoc />
    public partial class AddRetailQuickSale : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "RetailQuickSaleIntents",
                columns: table => new
                {
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OperatorId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    WarehouseId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CustomerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CashAccountId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    InvoiceDate = table.Column<DateOnly>(type: "date", nullable: false),
                    RequestFingerprint = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    LinesJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    CashRequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CashAmount = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: true),
                    CashDate = table.Column<DateOnly>(type: "date", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RetailQuickSaleIntents", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_RetailQuickSaleIntents_Cash", "([CashRequestId] IS NULL AND [CashAmount] IS NULL AND [CashDate] IS NULL) OR ([CashRequestId] IS NOT NULL AND [CashAmount] IS NOT NULL AND [CashAmount] > 0 AND [CashDate] IS NOT NULL)");
                });

            migrationBuilder.CreateTable(
                name: "RetailQuickSaleRegisters",
                columns: table => new
                {
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OperatorId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    WarehouseId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CustomerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CashAccountId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    StoreName = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    AllowManualGrossPrice = table.Column<bool>(type: "bit", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RetailQuickSaleRegisters", x => new { x.TenantId, x.OperatorId });
                    table.ForeignKey(
                        name: "FK_RetailQuickSaleRegisters_CustomerAccounts_TenantId_CustomerId",
                        columns: x => new { x.TenantId, x.CustomerId },
                        principalTable: "CustomerAccounts",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_RetailQuickSaleRegisters_FinancialAccounts_TenantId_CashAccountId",
                        columns: x => new { x.TenantId, x.CashAccountId },
                        principalTable: "FinancialAccounts",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_RetailQuickSaleRegisters_Warehouses_TenantId_WarehouseId",
                        columns: x => new { x.TenantId, x.WarehouseId },
                        principalTable: "Warehouses",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_RetailQuickSaleIntents_TenantId_CashRequestId",
                table: "RetailQuickSaleIntents",
                columns: new[] { "TenantId", "CashRequestId" },
                unique: true,
                filter: "[CashRequestId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_RetailQuickSaleIntents_TenantId_OperatorId_CreatedAt",
                table: "RetailQuickSaleIntents",
                columns: new[] { "TenantId", "OperatorId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_RetailQuickSaleRegisters_TenantId_CashAccountId",
                table: "RetailQuickSaleRegisters",
                columns: new[] { "TenantId", "CashAccountId" });

            migrationBuilder.CreateIndex(
                name: "IX_RetailQuickSaleRegisters_TenantId_CustomerId",
                table: "RetailQuickSaleRegisters",
                columns: new[] { "TenantId", "CustomerId" });

            migrationBuilder.CreateIndex(
                name: "IX_RetailQuickSaleRegisters_TenantId_WarehouseId",
                table: "RetailQuickSaleRegisters",
                columns: new[] { "TenantId", "WarehouseId" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("IF EXISTS (SELECT 1 FROM dbo.RetailQuickSaleIntents) OR EXISTS (SELECT 1 FROM dbo.RetailQuickSaleRegisters) THROW 51097, 'Quick sale state exists; retain the schema and use a compatible application rollback.', 1;");

            migrationBuilder.DropTable(
                name: "RetailQuickSaleIntents");

            migrationBuilder.DropTable(
                name: "RetailQuickSaleRegisters");
        }
    }
}
