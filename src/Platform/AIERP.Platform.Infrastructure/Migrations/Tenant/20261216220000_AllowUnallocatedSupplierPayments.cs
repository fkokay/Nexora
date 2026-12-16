using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AIERP.Platform.Infrastructure.Migrations.Tenant;

[DbContext(typeof(TenantDbContext))]
[Migration("20261216220000_AllowUnallocatedSupplierPayments")]
public sealed class AllowUnallocatedSupplierPayments : Migration
{
    private const string Table = "SupplierPayments";
    private const string InvoiceForeignKey = "FK_SupplierPayments_PurchaseInvoices_TenantId_PurchaseInvoiceId_SupplierId";
    private const string InvoiceSupplierIndex = "IX_SupplierPayments_TenantId_PurchaseInvoiceId_SupplierId";
    private const string InvoiceStatusIndex = "IX_SupplierPayments_TenantId_PurchaseInvoiceId_Status_PaymentDate";
    private const string StandaloneCheck = "CK_SupplierPayments_StandaloneAccount";

    protected override void Up(MigrationBuilder migrationBuilder)
    {
        DropInvoiceDependencies(migrationBuilder);
        migrationBuilder.AlterColumn<Guid>(name: "PurchaseInvoiceId", table: Table, type: "uniqueidentifier",
            nullable: true, oldClrType: typeof(Guid), oldType: "uniqueidentifier");
        AddInvoiceDependencies(migrationBuilder);
        migrationBuilder.AddCheckConstraint(StandaloneCheck, Table, "[PurchaseInvoiceId] IS NOT NULL OR [FinancialAccountId] IS NOT NULL");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            IF EXISTS (SELECT 1 FROM [dbo].[SupplierPayments] WHERE [PurchaseInvoiceId] IS NULL)
                THROW 50001, 'Unallocated supplier payments exist; no rows can be discarded during rollback.', 1;
            """);
        migrationBuilder.DropCheckConstraint(StandaloneCheck, Table);
        DropInvoiceDependencies(migrationBuilder);
        migrationBuilder.AlterColumn<Guid>(name: "PurchaseInvoiceId", table: Table, type: "uniqueidentifier",
            nullable: false, oldClrType: typeof(Guid), oldType: "uniqueidentifier", oldNullable: true);
        AddInvoiceDependencies(migrationBuilder);
    }

    private static void DropInvoiceDependencies(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(InvoiceForeignKey, Table);
        migrationBuilder.DropIndex(InvoiceSupplierIndex, Table);
        migrationBuilder.DropIndex(InvoiceStatusIndex, Table);
    }

    private static void AddInvoiceDependencies(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateIndex(InvoiceSupplierIndex, Table, new[] { "TenantId", "PurchaseInvoiceId", "SupplierId" });
        migrationBuilder.CreateIndex(InvoiceStatusIndex, Table, new[] { "TenantId", "PurchaseInvoiceId", "Status", "PaymentDate" });
        migrationBuilder.AddForeignKey(name: InvoiceForeignKey, table: Table,
            columns: new[] { "TenantId", "PurchaseInvoiceId", "SupplierId" }, principalTable: "PurchaseInvoices",
            principalColumns: new[] { "TenantId", "Id", "SupplierId" }, onDelete: ReferentialAction.Restrict);
    }
}
