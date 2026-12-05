using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AIERP.Platform.Infrastructure.Migrations.Tenant
{
    /// <inheritdoc />
    public partial class AddDocumentProjectsWave2 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "ManufacturingOrders",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "JournalEntries",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "InventoryTransfers",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "InventoryTransactions",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "FinancialAccountTransfers",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "FinancialAccountTransactions",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_ManufacturingOrders_TenantId_ProjectId",
                table: "ManufacturingOrders",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.CreateIndex(
                name: "IX_JournalEntries_TenantId_ProjectId",
                table: "JournalEntries",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.CreateIndex(
                name: "IX_InventoryTransfers_TenantId_ProjectId",
                table: "InventoryTransfers",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.CreateIndex(
                name: "IX_InventoryTransactions_TenantId_ProjectId",
                table: "InventoryTransactions",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.CreateIndex(
                name: "IX_FinancialAccountTransfers_TenantId_ProjectId",
                table: "FinancialAccountTransfers",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.CreateIndex(
                name: "IX_FinancialAccountTransactions_TenantId_ProjectId",
                table: "FinancialAccountTransactions",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.AddForeignKey(
                name: "FK_FinancialAccountTransactions_OperationalProjects_TenantId_ProjectId",
                table: "FinancialAccountTransactions",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_FinancialAccountTransfers_OperationalProjects_TenantId_ProjectId",
                table: "FinancialAccountTransfers",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_InventoryTransactions_OperationalProjects_TenantId_ProjectId",
                table: "InventoryTransactions",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_InventoryTransfers_OperationalProjects_TenantId_ProjectId",
                table: "InventoryTransfers",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_JournalEntries_OperationalProjects_TenantId_ProjectId",
                table: "JournalEntries",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_ManufacturingOrders_OperationalProjects_TenantId_ProjectId",
                table: "ManufacturingOrders",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_FinancialAccountTransactions_OperationalProjects_TenantId_ProjectId",
                table: "FinancialAccountTransactions");

            migrationBuilder.DropForeignKey(
                name: "FK_FinancialAccountTransfers_OperationalProjects_TenantId_ProjectId",
                table: "FinancialAccountTransfers");

            migrationBuilder.DropForeignKey(
                name: "FK_InventoryTransactions_OperationalProjects_TenantId_ProjectId",
                table: "InventoryTransactions");

            migrationBuilder.DropForeignKey(
                name: "FK_InventoryTransfers_OperationalProjects_TenantId_ProjectId",
                table: "InventoryTransfers");

            migrationBuilder.DropForeignKey(
                name: "FK_JournalEntries_OperationalProjects_TenantId_ProjectId",
                table: "JournalEntries");

            migrationBuilder.DropForeignKey(
                name: "FK_ManufacturingOrders_OperationalProjects_TenantId_ProjectId",
                table: "ManufacturingOrders");

            migrationBuilder.DropIndex(
                name: "IX_ManufacturingOrders_TenantId_ProjectId",
                table: "ManufacturingOrders");

            migrationBuilder.DropIndex(
                name: "IX_JournalEntries_TenantId_ProjectId",
                table: "JournalEntries");

            migrationBuilder.DropIndex(
                name: "IX_InventoryTransfers_TenantId_ProjectId",
                table: "InventoryTransfers");

            migrationBuilder.DropIndex(
                name: "IX_InventoryTransactions_TenantId_ProjectId",
                table: "InventoryTransactions");

            migrationBuilder.DropIndex(
                name: "IX_FinancialAccountTransfers_TenantId_ProjectId",
                table: "FinancialAccountTransfers");

            migrationBuilder.DropIndex(
                name: "IX_FinancialAccountTransactions_TenantId_ProjectId",
                table: "FinancialAccountTransactions");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "ManufacturingOrders");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "JournalEntries");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "InventoryTransfers");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "InventoryTransactions");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "FinancialAccountTransfers");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "FinancialAccountTransactions");
        }
    }
}
