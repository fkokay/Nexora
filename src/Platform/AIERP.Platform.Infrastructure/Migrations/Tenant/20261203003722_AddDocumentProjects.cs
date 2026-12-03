using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AIERP.Platform.Infrastructure.Migrations.Tenant
{
    /// <inheritdoc />
    public partial class AddDocumentProjects : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "StandaloneSalesDeliveries",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "StandalonePurchaseReceipts",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "SalesQuotes",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "SalesOrders",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "SalesInvoices",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "SalesDeliveries",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "PurchaseRequests",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "PurchaseReceipts",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "PurchaseOrders",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "PurchaseInvoices",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProjectId",
                table: "PurchaseInvoiceDrafts",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_StandaloneSalesDeliveries_TenantId_ProjectId",
                table: "StandaloneSalesDeliveries",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.CreateIndex(
                name: "IX_StandalonePurchaseReceipts_TenantId_ProjectId",
                table: "StandalonePurchaseReceipts",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.CreateIndex(
                name: "IX_SalesQuotes_TenantId_ProjectId",
                table: "SalesQuotes",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.CreateIndex(
                name: "IX_SalesOrders_TenantId_ProjectId",
                table: "SalesOrders",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.CreateIndex(
                name: "IX_SalesInvoices_TenantId_ProjectId",
                table: "SalesInvoices",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.CreateIndex(
                name: "IX_SalesDeliveries_TenantId_ProjectId",
                table: "SalesDeliveries",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseRequests_TenantId_ProjectId",
                table: "PurchaseRequests",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseReceipts_TenantId_ProjectId",
                table: "PurchaseReceipts",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseOrders_TenantId_ProjectId",
                table: "PurchaseOrders",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseInvoices_TenantId_ProjectId",
                table: "PurchaseInvoices",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseInvoiceDrafts_TenantId_ProjectId",
                table: "PurchaseInvoiceDrafts",
                columns: new[] { "TenantId", "ProjectId" });

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseInvoiceDrafts_OperationalProjects_TenantId_ProjectId",
                table: "PurchaseInvoiceDrafts",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseInvoices_OperationalProjects_TenantId_ProjectId",
                table: "PurchaseInvoices",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseOrders_OperationalProjects_TenantId_ProjectId",
                table: "PurchaseOrders",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseReceipts_OperationalProjects_TenantId_ProjectId",
                table: "PurchaseReceipts",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseRequests_OperationalProjects_TenantId_ProjectId",
                table: "PurchaseRequests",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_SalesDeliveries_OperationalProjects_TenantId_ProjectId",
                table: "SalesDeliveries",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_SalesInvoices_OperationalProjects_TenantId_ProjectId",
                table: "SalesInvoices",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_SalesOrders_OperationalProjects_TenantId_ProjectId",
                table: "SalesOrders",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_SalesQuotes_OperationalProjects_TenantId_ProjectId",
                table: "SalesQuotes",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_StandalonePurchaseReceipts_OperationalProjects_TenantId_ProjectId",
                table: "StandalonePurchaseReceipts",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_StandaloneSalesDeliveries_OperationalProjects_TenantId_ProjectId",
                table: "StandaloneSalesDeliveries",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProjects",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseInvoiceDrafts_OperationalProjects_TenantId_ProjectId",
                table: "PurchaseInvoiceDrafts");

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseInvoices_OperationalProjects_TenantId_ProjectId",
                table: "PurchaseInvoices");

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseOrders_OperationalProjects_TenantId_ProjectId",
                table: "PurchaseOrders");

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseReceipts_OperationalProjects_TenantId_ProjectId",
                table: "PurchaseReceipts");

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseRequests_OperationalProjects_TenantId_ProjectId",
                table: "PurchaseRequests");

            migrationBuilder.DropForeignKey(
                name: "FK_SalesDeliveries_OperationalProjects_TenantId_ProjectId",
                table: "SalesDeliveries");

            migrationBuilder.DropForeignKey(
                name: "FK_SalesInvoices_OperationalProjects_TenantId_ProjectId",
                table: "SalesInvoices");

            migrationBuilder.DropForeignKey(
                name: "FK_SalesOrders_OperationalProjects_TenantId_ProjectId",
                table: "SalesOrders");

            migrationBuilder.DropForeignKey(
                name: "FK_SalesQuotes_OperationalProjects_TenantId_ProjectId",
                table: "SalesQuotes");

            migrationBuilder.DropForeignKey(
                name: "FK_StandalonePurchaseReceipts_OperationalProjects_TenantId_ProjectId",
                table: "StandalonePurchaseReceipts");

            migrationBuilder.DropForeignKey(
                name: "FK_StandaloneSalesDeliveries_OperationalProjects_TenantId_ProjectId",
                table: "StandaloneSalesDeliveries");

            migrationBuilder.DropIndex(
                name: "IX_StandaloneSalesDeliveries_TenantId_ProjectId",
                table: "StandaloneSalesDeliveries");

            migrationBuilder.DropIndex(
                name: "IX_StandalonePurchaseReceipts_TenantId_ProjectId",
                table: "StandalonePurchaseReceipts");

            migrationBuilder.DropIndex(
                name: "IX_SalesQuotes_TenantId_ProjectId",
                table: "SalesQuotes");

            migrationBuilder.DropIndex(
                name: "IX_SalesOrders_TenantId_ProjectId",
                table: "SalesOrders");

            migrationBuilder.DropIndex(
                name: "IX_SalesInvoices_TenantId_ProjectId",
                table: "SalesInvoices");

            migrationBuilder.DropIndex(
                name: "IX_SalesDeliveries_TenantId_ProjectId",
                table: "SalesDeliveries");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseRequests_TenantId_ProjectId",
                table: "PurchaseRequests");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseReceipts_TenantId_ProjectId",
                table: "PurchaseReceipts");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseOrders_TenantId_ProjectId",
                table: "PurchaseOrders");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseInvoices_TenantId_ProjectId",
                table: "PurchaseInvoices");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseInvoiceDrafts_TenantId_ProjectId",
                table: "PurchaseInvoiceDrafts");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "StandaloneSalesDeliveries");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "StandalonePurchaseReceipts");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "SalesQuotes");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "SalesOrders");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "SalesInvoices");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "SalesDeliveries");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "PurchaseRequests");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "PurchaseReceipts");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "PurchaseOrders");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "PurchaseInvoices");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "PurchaseInvoiceDrafts");
        }
    }
}
