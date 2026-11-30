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

            migrationBuilder.DropColumn(
                name: "ForeignTradeCostDistributionId",
                table: "InventoryCostAdjustments");
        }
    }
}
