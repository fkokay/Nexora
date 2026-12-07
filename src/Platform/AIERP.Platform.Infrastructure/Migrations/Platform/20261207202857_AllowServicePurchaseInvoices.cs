using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AIERP.Platform.Infrastructure.Migrations.Platform
{
    /// <inheritdoc />
    public partial class AllowServicePurchaseInvoices : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_PurchaseInvoices_TenantId_PurchaseReceiptId",
                table: "PurchaseInvoices");

            migrationBuilder.AlterColumn<Guid>(
                name: "PurchaseReceiptId",
                table: "PurchaseInvoices",
                type: "uniqueidentifier",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier");

            migrationBuilder.AlterColumn<Guid>(
                name: "PurchaseReceiptLineId",
                table: "PurchaseInvoiceLines",
                type: "uniqueidentifier",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier");

            migrationBuilder.AlterColumn<Guid>(
                name: "PurchaseReceiptId",
                table: "PurchaseInvoiceLines",
                type: "uniqueidentifier",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier");

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseInvoices_TenantId_PurchaseReceiptId",
                table: "PurchaseInvoices",
                columns: new[] { "TenantId", "PurchaseReceiptId" },
                unique: true,
                filter: "[Status] = 1 AND [PurchaseReceiptId] IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_PurchaseInvoiceLines_ReceiptPair",
                table: "PurchaseInvoiceLines",
                sql: "([PurchaseReceiptId] IS NULL AND [PurchaseReceiptLineId] IS NULL) OR ([PurchaseReceiptId] IS NOT NULL AND [PurchaseReceiptLineId] IS NOT NULL)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_PurchaseInvoices_TenantId_PurchaseReceiptId",
                table: "PurchaseInvoices");

            migrationBuilder.DropCheckConstraint(
                name: "CK_PurchaseInvoiceLines_ReceiptPair",
                table: "PurchaseInvoiceLines");

            migrationBuilder.AlterColumn<Guid>(
                name: "PurchaseReceiptId",
                table: "PurchaseInvoices",
                type: "uniqueidentifier",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier",
                oldNullable: true);

            migrationBuilder.AlterColumn<Guid>(
                name: "PurchaseReceiptLineId",
                table: "PurchaseInvoiceLines",
                type: "uniqueidentifier",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier",
                oldNullable: true);

            migrationBuilder.AlterColumn<Guid>(
                name: "PurchaseReceiptId",
                table: "PurchaseInvoiceLines",
                type: "uniqueidentifier",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier",
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseInvoices_TenantId_PurchaseReceiptId",
                table: "PurchaseInvoices",
                columns: new[] { "TenantId", "PurchaseReceiptId" },
                unique: true,
                filter: "[Status] = 1");
        }
    }
}
