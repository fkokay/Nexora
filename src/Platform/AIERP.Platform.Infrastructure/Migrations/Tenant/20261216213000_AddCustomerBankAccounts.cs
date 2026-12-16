using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AIERP.Platform.Infrastructure.Migrations.Tenant;

[DbContext(typeof(TenantDbContext))]
[Migration("20261216213000_AddCustomerBankAccounts")]
public sealed class AddCustomerBankAccounts : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "CustomerBankAccounts",
            columns: table => new
            {
                TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                CustomerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                BankName = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: true),
                BankBranchCode = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: true),
                Iban = table.Column<string>(type: "varchar(34)", unicode: false, maxLength: 34, nullable: true),
                IsPrimary = table.Column<bool>(type: "bit", nullable: false),
                IsActive = table.Column<bool>(type: "bit", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_CustomerBankAccounts", x => new { x.TenantId, x.CustomerId, x.Id });
                table.ForeignKey("FK_CustomerBankAccounts_CustomerAccounts_TenantId_CustomerId",
                    x => new { x.TenantId, x.CustomerId }, "CustomerAccounts", principalColumns: ["TenantId", "Id"], onDelete: ReferentialAction.Cascade);
                table.CheckConstraint("CK_CustomerBankAccounts_ActivePrimary", "[IsPrimary] = 0 OR [IsActive] = 1");
            });
        migrationBuilder.CreateIndex("IX_CustomerBankAccounts_TenantId_CustomerId", "CustomerBankAccounts",
            new[] { "TenantId", "CustomerId" }, unique: true, filter: "[IsPrimary] = 1");

        // Copy even incomplete/historical data exactly. The old fields remain the legacy projection.
        migrationBuilder.Sql("""
            INSERT INTO [dbo].[CustomerBankAccounts] ([TenantId], [CustomerId], [Id], [BankName], [BankBranchCode], [Iban], [IsPrimary], [IsActive])
            SELECT [TenantId], [Id], [Id], [BankName], [BankBranchCode], [Iban], 1, 1
            FROM [dbo].[CustomerAccounts]
            WHERE [BankName] IS NOT NULL OR [BankBranchCode] IS NOT NULL OR [Iban] IS NOT NULL;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // An app rollback can still read the mirror. A schema rollback must not discard
        // records that the old schema cannot hold (including deactivated account history).
        migrationBuilder.Sql("""
            IF EXISTS (SELECT 1 FROM [dbo].[CustomerBankAccounts] WHERE [IsPrimary] = 0)
                THROW 51001, 'Customer bank account history cannot be stored in the legacy schema.', 1;
            """);
        migrationBuilder.DropTable("CustomerBankAccounts");
    }
}
