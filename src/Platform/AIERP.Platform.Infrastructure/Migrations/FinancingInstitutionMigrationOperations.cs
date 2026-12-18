using Microsoft.EntityFrameworkCore.Migrations;

namespace AIERP.Platform.Infrastructure.Migrations;

internal static class FinancingInstitutionMigrationOperations
{
    public static void Up(MigrationBuilder migration)
    {
        migration.CreateTable(
            name: "FinancingInstitutions",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                Code = table.Column<string>(type: "varchar(40)", unicode: false, maxLength: 40, nullable: false),
                Name = table.Column<string>(type: "nvarchar(160)", maxLength: 160, nullable: false),
                Kind = table.Column<string>(type: "varchar(5)", unicode: false, maxLength: 5, nullable: false),
                IsActive = table.Column<bool>(type: "bit", nullable: false),
                RowVersion = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_FinancingInstitutions", x => x.Id);
                table.UniqueConstraint("AK_FinancingInstitutions_TenantId_Id", x => new { x.TenantId, x.Id });
                table.CheckConstraint("CK_FinancingInstitutions_Kind", "[Kind] IN ('Bank','Other')");
                table.ForeignKey("FK_FinancingInstitutions_Tenants_TenantId", x => x.TenantId, "Tenants", "Id", onDelete: ReferentialAction.Restrict);
            });
        migration.CreateIndex("IX_FinancingInstitutions_TenantId_Code", "FinancingInstitutions", ["TenantId", "Code"], unique: true);
        // Existing LenderName data stays intact; no institution is inferred or inserted for legacy contracts.
        migration.AddColumn<Guid>(name: "FinancingInstitutionId", table: "CreditFacilities", type: "uniqueidentifier", nullable: true);
        migration.CreateIndex("IX_CreditFacilities_TenantId_FinancingInstitutionId", "CreditFacilities", ["TenantId", "FinancingInstitutionId"]);
        migration.AddForeignKey("FK_CreditFacilities_FinancingInstitutions_TenantId_FinancingInstitutionId", "CreditFacilities", ["TenantId", "FinancingInstitutionId"],
            "FinancingInstitutions", principalColumns: ["TenantId", "Id"], onDelete: ReferentialAction.Restrict);
    }

    public static void Down(MigrationBuilder migration)
    {
        // Roll back application binaries on the additive schema instead of discarding a populated catalog.
        migration.Sql("""
            IF EXISTS (SELECT 1 FROM [dbo].[FinancingInstitutions])
                THROW 51001, 'Financing institutions are in use. Roll back the application without dropping the catalog.', 1;
            """);
        migration.DropForeignKey("FK_CreditFacilities_FinancingInstitutions_TenantId_FinancingInstitutionId", "CreditFacilities");
        migration.DropIndex("IX_CreditFacilities_TenantId_FinancingInstitutionId", "CreditFacilities");
        migration.DropColumn("FinancingInstitutionId", "CreditFacilities");
        migration.DropTable("FinancingInstitutions");
    }
}
