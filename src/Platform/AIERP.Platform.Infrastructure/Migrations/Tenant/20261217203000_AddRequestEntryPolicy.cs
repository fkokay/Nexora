using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AIERP.Platform.Infrastructure.Migrations.Tenant;

[DbContext(typeof(TenantDbContext))]
[Migration("20261217203000_AddRequestEntryPolicy")]
public sealed class AddRequestEntryPolicy : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey("FK_SalesRequests_CustomerAccounts_TenantId_CustomerId", "SalesRequests");
        migrationBuilder.DropIndex("IX_SalesRequests_TenantId_CustomerId", "SalesRequests");
        migrationBuilder.AlterColumn<Guid>(
            name: "CustomerId", table: "SalesRequests", type: "uniqueidentifier", nullable: true,
            oldClrType: typeof(Guid), oldType: "uniqueidentifier");
        migrationBuilder.CreateIndex("IX_SalesRequests_TenantId_CustomerId", "SalesRequests", new[] { "TenantId", "CustomerId" });
        migrationBuilder.AddForeignKey(name: "FK_SalesRequests_CustomerAccounts_TenantId_CustomerId", table: "SalesRequests",
            columns: new[] { "TenantId", "CustomerId" }, principalTable: "CustomerAccounts", principalColumns: new[] { "TenantId", "Id" }, onDelete: ReferentialAction.Restrict);

        migrationBuilder.AddColumn<decimal>(name: "EstimatedUnitPrice", table: "SalesRequestLines", type: "decimal(18,4)", nullable: true);
        migrationBuilder.AddCheckConstraint("CK_SalesRequestLines_EstimatedUnitPrice", "SalesRequestLines", "[EstimatedUnitPrice] >= 0");
        migrationBuilder.AddColumn<decimal>(name: "EstimatedUnitPrice", table: "PurchaseRequestLines", type: "decimal(18,4)", nullable: true);
        migrationBuilder.AddColumn<string>(name: "EstimatedPriceUnitCode", table: "PurchaseRequestLines", type: "nvarchar(8)", maxLength: 8, nullable: true);
        migrationBuilder.AddCheckConstraint("CK_PurchaseRequestLines_EstimatedUnitPrice", "PurchaseRequestLines", "[EstimatedUnitPrice] >= 0");
        migrationBuilder.AddColumn<Guid>(name: "PreferredSupplierId", table: "PurchaseRequests", type: "uniqueidentifier", nullable: true);
        migrationBuilder.CreateIndex("IX_PurchaseRequests_TenantId_PreferredSupplierId", "PurchaseRequests", new[] { "TenantId", "PreferredSupplierId" });
        migrationBuilder.AddForeignKey(name: "FK_PurchaseRequests_CustomerAccounts_TenantId_PreferredSupplierId", table: "PurchaseRequests",
            columns: new[] { "TenantId", "PreferredSupplierId" }, principalTable: "CustomerAccounts", principalColumns: new[] { "TenantId", "Id" }, onDelete: ReferentialAction.Restrict);

        migrationBuilder.CreateTable(
            name: "TenantRequestEntryPolicies",
            columns: table => new
            {
                TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                SalesCustomerRequired = table.Column<bool>(type: "bit", nullable: false),
                SalesEstimatedUnitPriceRequired = table.Column<bool>(type: "bit", nullable: false),
                PurchaseSupplierRequired = table.Column<bool>(type: "bit", nullable: false),
                PurchaseEstimatedUnitPriceRequired = table.Column<bool>(type: "bit", nullable: false),
                PurchaseProjectRequired = table.Column<bool>(type: "bit", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_TenantRequestEntryPolicies", x => x.TenantId);
                table.ForeignKey("FK_TenantRequestEntryPolicies_Tenants_TenantId", x => x.TenantId, "Tenants", "Id",
                    onDelete: ReferentialAction.Restrict);
            });
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // Do not silently fabricate a customer when a newer request legitimately has none.
        migrationBuilder.Sql("IF EXISTS (SELECT 1 FROM [SalesRequests] WHERE [CustomerId] IS NULL) THROW 51000, 'Assign customers to all sales requests before reverting request entry policy.', 1;");
        migrationBuilder.DropTable("TenantRequestEntryPolicies");

        migrationBuilder.DropForeignKey("FK_PurchaseRequests_CustomerAccounts_TenantId_PreferredSupplierId", "PurchaseRequests");
        migrationBuilder.DropIndex("IX_PurchaseRequests_TenantId_PreferredSupplierId", "PurchaseRequests");
        migrationBuilder.DropColumn("PreferredSupplierId", "PurchaseRequests");
        migrationBuilder.DropCheckConstraint("CK_PurchaseRequestLines_EstimatedUnitPrice", "PurchaseRequestLines");
        migrationBuilder.DropColumn("EstimatedUnitPrice", "PurchaseRequestLines");
        migrationBuilder.DropColumn("EstimatedPriceUnitCode", "PurchaseRequestLines");
        migrationBuilder.DropCheckConstraint("CK_SalesRequestLines_EstimatedUnitPrice", "SalesRequestLines");
        migrationBuilder.DropColumn("EstimatedUnitPrice", "SalesRequestLines");

        migrationBuilder.DropForeignKey("FK_SalesRequests_CustomerAccounts_TenantId_CustomerId", "SalesRequests");
        migrationBuilder.DropIndex("IX_SalesRequests_TenantId_CustomerId", "SalesRequests");
        migrationBuilder.AlterColumn<Guid>(name: "CustomerId", table: "SalesRequests", type: "uniqueidentifier",
            nullable: false, oldClrType: typeof(Guid), oldType: "uniqueidentifier", oldNullable: true);
        migrationBuilder.CreateIndex("IX_SalesRequests_TenantId_CustomerId", "SalesRequests", new[] { "TenantId", "CustomerId" });
        migrationBuilder.AddForeignKey(name: "FK_SalesRequests_CustomerAccounts_TenantId_CustomerId", table: "SalesRequests",
            columns: new[] { "TenantId", "CustomerId" }, principalTable: "CustomerAccounts", principalColumns: new[] { "TenantId", "Id" }, onDelete: ReferentialAction.Restrict);
    }
}
