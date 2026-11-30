using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace AIERP.Platform.Infrastructure.Migrations.Platform
{
    /// <inheritdoc />
    public partial class AddForeignTradeCostDistribution : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ForeignTradeCostDistributionId",
                table: "InventoryCostAdjustments",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.InsertData(
                table: "PermissionDefinitions",
                columns: new[] { "Code", "Action", "Description", "ResourceType" },
                values: new object[,]
                {
                    { "erp.document-number-templates.create", "create", "create · Company document numbering templates", "erp.document-number-templates" },
                    { "erp.document-number-templates.delete", "delete", "delete · Company document numbering templates", "erp.document-number-templates" },
                    { "erp.document-number-templates.execute", "execute", "execute · Company document numbering templates", "erp.document-number-templates" },
                    { "erp.document-number-templates.read", "read", "read · Company document numbering templates", "erp.document-number-templates" },
                    { "erp.document-number-templates.update", "update", "update · Company document numbering templates", "erp.document-number-templates" }
                });

            migrationBuilder.CreateIndex(
                name: "IX_InventoryCostAdjustments_TenantId_ForeignTradeCostDistributionId",
                table: "InventoryCostAdjustments",
                columns: new[] { "TenantId", "ForeignTradeCostDistributionId" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_InventoryCostAdjustments_TenantId_ForeignTradeCostDistributionId",
                table: "InventoryCostAdjustments");

            migrationBuilder.DeleteData(
                table: "PermissionDefinitions",
                keyColumn: "Code",
                keyValue: "erp.document-number-templates.create");

            migrationBuilder.DeleteData(
                table: "PermissionDefinitions",
                keyColumn: "Code",
                keyValue: "erp.document-number-templates.delete");

            migrationBuilder.DeleteData(
                table: "PermissionDefinitions",
                keyColumn: "Code",
                keyValue: "erp.document-number-templates.execute");

            migrationBuilder.DeleteData(
                table: "PermissionDefinitions",
                keyColumn: "Code",
                keyValue: "erp.document-number-templates.read");

            migrationBuilder.DeleteData(
                table: "PermissionDefinitions",
                keyColumn: "Code",
                keyValue: "erp.document-number-templates.update");

            migrationBuilder.DropColumn(
                name: "ForeignTradeCostDistributionId",
                table: "InventoryCostAdjustments");
        }
    }
}
