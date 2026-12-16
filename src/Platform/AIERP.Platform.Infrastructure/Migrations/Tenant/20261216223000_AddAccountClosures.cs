using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AIERP.Platform.Infrastructure.Migrations.Tenant;

[DbContext(typeof(TenantDbContext))]
[Migration("20261216223000_AddAccountClosures")]
public sealed class AddAccountClosures : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>("IsStandalone", "CustomerCollections", type: "bit", nullable: false, defaultValue: false);
        migrationBuilder.CreateTable("AccountClosures", table => new
        {
            TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
            Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
            RequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
            CustomerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
            CurrencyCode = table.Column<string>(type: "varchar(3)", unicode: false, maxLength: 3, nullable: false),
            ClosingDate = table.Column<DateOnly>(type: "date", nullable: false),
            SourceKind = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
            SourceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
            Fingerprint = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
            CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
            CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
            VoidedDate = table.Column<DateOnly>(type: "date", nullable: true),
            VoidedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
        }, constraints: table =>
        {
            table.PrimaryKey("PK_AccountClosures", x => new { x.TenantId, x.Id });
            table.ForeignKey("FK_AccountClosures_CustomerAccounts_TenantId_CustomerId",
                x => new { x.TenantId, x.CustomerId }, "CustomerAccounts", principalColumns: ["TenantId", "Id"], onDelete: ReferentialAction.Restrict);
            table.CheckConstraint("CK_AccountClosures_SourceKind", "[SourceKind] IN ('CustomerCollection', 'SupplierPayment', 'SupplierRefund', 'CustomerRefund')");
        });
        migrationBuilder.CreateTable("AccountClosureLines", table => new
        {
            TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
            ClosureId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
            DocumentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
            DocumentKind = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
            Amount = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false)
        }, constraints: table =>
        {
            table.PrimaryKey("PK_AccountClosureLines", x => new { x.TenantId, x.ClosureId, x.DocumentId });
            table.ForeignKey("FK_AccountClosureLines_AccountClosures_TenantId_ClosureId",
                x => new { x.TenantId, x.ClosureId }, "AccountClosures", principalColumns: ["TenantId", "Id"], onDelete: ReferentialAction.Restrict);
            table.CheckConstraint("CK_AccountClosureLines_DocumentKind", "[DocumentKind] IN ('SalesInvoice', 'PurchaseInvoice', 'SupplierReturn', 'SalesReturn')");
            table.CheckConstraint("CK_AccountClosureLines_Amount", "[Amount] > 0");
        });
        migrationBuilder.CreateIndex("IX_AccountClosures_TenantId_CustomerId", "AccountClosures", ["TenantId", "CustomerId"]);
        migrationBuilder.CreateIndex("IX_AccountClosures_TenantId_RequestId", "AccountClosures", ["TenantId", "RequestId"], unique: true);
        migrationBuilder.CreateIndex("IX_AccountClosures_TenantId_SourceKind_SourceId", "AccountClosures", ["TenantId", "SourceKind", "SourceId"]);
        migrationBuilder.CreateIndex("IX_AccountClosureLines_TenantId_DocumentKind_DocumentId", "AccountClosureLines", ["TenantId", "DocumentKind", "DocumentId"]);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            IF EXISTS (SELECT 1 FROM [dbo].[AccountClosures]) OR EXISTS (SELECT 1 FROM [dbo].[CustomerCollections] WHERE [IsStandalone] = 1)
                THROW 51003, 'Account closures or standalone receipt provenance cannot be discarded during rollback.', 1;
            """);
        migrationBuilder.DropTable("AccountClosureLines");
        migrationBuilder.DropTable("AccountClosures");
        migrationBuilder.DropColumn("IsStandalone", "CustomerCollections");
    }
}
