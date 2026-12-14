using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AIERP.Platform.Infrastructure.Migrations.Platform
{
    /// <inheritdoc />
    public partial class AddStockCategoryHierarchy : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ParentCategoryId",
                table: "StockItemCategories",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddUniqueConstraint(
                name: "AK_StockItemCategories_TenantId_Id",
                table: "StockItemCategories",
                columns: new[] { "TenantId", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_StockItemCategories_TenantId_ParentCategoryId",
                table: "StockItemCategories",
                columns: new[] { "TenantId", "ParentCategoryId" });

            // SQL Server binds CHECK expressions before the batch executes. Defer the statement
            // so both direct EF migration and transaction-batched release scripts see the new column.
            migrationBuilder.Sql(
                "EXEC(N'ALTER TABLE [StockItemCategories] ADD CONSTRAINT [CK_StockItemCategories_NotOwnParent] " +
                "CHECK ([ParentCategoryId] IS NULL OR [ParentCategoryId] <> [Id]);');");

            migrationBuilder.AddForeignKey(
                name: "FK_StockItemCategories_StockItemCategories_TenantId_ParentCategoryId",
                table: "StockItemCategories",
                columns: new[] { "TenantId", "ParentCategoryId" },
                principalTable: "StockItemCategories",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_StockItemCategories_StockItemCategories_TenantId_ParentCategoryId",
                table: "StockItemCategories");

            migrationBuilder.DropUniqueConstraint(
                name: "AK_StockItemCategories_TenantId_Id",
                table: "StockItemCategories");

            migrationBuilder.DropIndex(
                name: "IX_StockItemCategories_TenantId_ParentCategoryId",
                table: "StockItemCategories");

            migrationBuilder.DropCheckConstraint(
                name: "CK_StockItemCategories_NotOwnParent",
                table: "StockItemCategories");

            migrationBuilder.DropColumn(
                name: "ParentCategoryId",
                table: "StockItemCategories");
        }
    }
}
