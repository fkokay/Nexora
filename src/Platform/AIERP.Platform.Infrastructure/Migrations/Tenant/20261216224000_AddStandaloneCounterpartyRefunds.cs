using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AIERP.Platform.Infrastructure.Migrations.Tenant;

[DbContext(typeof(TenantDbContext))]
[Migration("20261216224000_AddStandaloneCounterpartyRefunds")]
public sealed class AddStandaloneCounterpartyRefunds : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        foreach (var table in new[] { "CustomerCollections", "SupplierPayments" })
            migrationBuilder.AddColumn<bool>("IsCounterpartyRefund", table, type: "bit", nullable: false, defaultValue: false);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            IF EXISTS (SELECT 1 FROM [dbo].[CustomerCollections] WHERE [IsCounterpartyRefund] = 1)
                OR EXISTS (SELECT 1 FROM [dbo].[SupplierPayments] WHERE [IsCounterpartyRefund] = 1)
                THROW 50002, 'Counterparty refunds exist; preserve their accounting classification.', 1;
            """);
        foreach (var table in new[] { "CustomerCollections", "SupplierPayments" })
            migrationBuilder.DropColumn("IsCounterpartyRefund", table);
    }
}
