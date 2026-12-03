using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AIERP.Platform.Infrastructure.Migrations.Platform
{
    /// <inheritdoc />
    public partial class AddDocumentProjects : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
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

            migrationBuilder.CreateTable(
                name: "OperationalProject",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    CustomerAccountId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    StartDate = table.Column<DateOnly>(type: "date", nullable: true),
                    EndDate = table.Column<DateOnly>(type: "date", nullable: true),
                    Status = table.Column<int>(type: "int", nullable: false),
                    BudgetAmount = table.Column<decimal>(type: "decimal(18,2)", nullable: false),
                    CurrencyCode = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Notes = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UpdatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OperationalProject", x => x.Id);
                    table.UniqueConstraint("AK_OperationalProject_TenantId_Id", x => new { x.TenantId, x.Id });
                });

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

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseInvoices_OperationalProject_TenantId_ProjectId",
                table: "PurchaseInvoices",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProject",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseOrders_OperationalProject_TenantId_ProjectId",
                table: "PurchaseOrders",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProject",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseReceipts_OperationalProject_TenantId_ProjectId",
                table: "PurchaseReceipts",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProject",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseRequests_OperationalProject_TenantId_ProjectId",
                table: "PurchaseRequests",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProject",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_SalesDeliveries_OperationalProject_TenantId_ProjectId",
                table: "SalesDeliveries",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProject",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_SalesInvoices_OperationalProject_TenantId_ProjectId",
                table: "SalesInvoices",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProject",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_SalesOrders_OperationalProject_TenantId_ProjectId",
                table: "SalesOrders",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProject",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_SalesQuotes_OperationalProject_TenantId_ProjectId",
                table: "SalesQuotes",
                columns: new[] { "TenantId", "ProjectId" },
                principalTable: "OperationalProject",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseInvoices_OperationalProject_TenantId_ProjectId",
                table: "PurchaseInvoices");

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseOrders_OperationalProject_TenantId_ProjectId",
                table: "PurchaseOrders");

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseReceipts_OperationalProject_TenantId_ProjectId",
                table: "PurchaseReceipts");

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseRequests_OperationalProject_TenantId_ProjectId",
                table: "PurchaseRequests");

            migrationBuilder.DropForeignKey(
                name: "FK_SalesDeliveries_OperationalProject_TenantId_ProjectId",
                table: "SalesDeliveries");

            migrationBuilder.DropForeignKey(
                name: "FK_SalesInvoices_OperationalProject_TenantId_ProjectId",
                table: "SalesInvoices");

            migrationBuilder.DropForeignKey(
                name: "FK_SalesOrders_OperationalProject_TenantId_ProjectId",
                table: "SalesOrders");

            migrationBuilder.DropForeignKey(
                name: "FK_SalesQuotes_OperationalProject_TenantId_ProjectId",
                table: "SalesQuotes");

            migrationBuilder.DropTable(
                name: "OperationalProject");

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
        }
    }
}
