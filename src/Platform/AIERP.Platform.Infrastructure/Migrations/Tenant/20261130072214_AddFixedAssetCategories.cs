using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AIERP.Platform.Infrastructure.Migrations.Tenant
{
    /// <inheritdoc />
    public partial class AddFixedAssetCategories : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "CategoryId",
                table: "FixedAssets",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "FixedAssetCategories",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "varchar(40)", unicode: false, maxLength: 40, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    DefaultUsefulLifeMonths = table.Column<int>(type: "int", nullable: false),
                    DefaultResidualPercent = table.Column<decimal>(type: "decimal(5,2)", precision: 5, scale: 2, nullable: false),
                    DefaultVukUsefulLifeCode = table.Column<string>(type: "varchar(40)", unicode: false, maxLength: 40, nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FixedAssetCategories", x => x.Id);
                    table.UniqueConstraint("AK_FixedAssetCategories_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_FixedAssetCategories_Defaults", "[DefaultUsefulLifeMonths] BETWEEN 1 AND 1200 AND [DefaultResidualPercent] BETWEEN 0 AND 99.99");
                    table.ForeignKey(
                        name: "FK_FixedAssetCategories_Tenants_TenantId",
                        column: x => x.TenantId,
                        principalTable: "Tenants",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_FixedAssets_TenantId_CategoryId",
                table: "FixedAssets",
                columns: new[] { "TenantId", "CategoryId" });

            migrationBuilder.CreateIndex(
                name: "IX_FixedAssetCategories_TenantId_Code",
                table: "FixedAssetCategories",
                columns: new[] { "TenantId", "Code" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_FixedAssets_FixedAssetCategories_TenantId_CategoryId",
                table: "FixedAssets",
                columns: new[] { "TenantId", "CategoryId" },
                principalTable: "FixedAssetCategories",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.Sql(@"
WITH CategoryNames AS (
    SELECT TenantId, MIN(LTRIM(RTRIM(Category))) AS CategoryName,
           ROW_NUMBER() OVER (PARTITION BY TenantId ORDER BY MIN(LTRIM(RTRIM(Category))) COLLATE Turkish_100_CI_AS) AS Sequence
    FROM FixedAssets
    WHERE NULLIF(LTRIM(RTRIM(Category)), N'') IS NOT NULL
    GROUP BY TenantId, LTRIM(RTRIM(Category)) COLLATE Turkish_100_CI_AS
)
INSERT INTO FixedAssetCategories (Id, TenantId, Code, Name, DefaultUsefulLifeMonths, DefaultResidualPercent, DefaultVukUsefulLifeCode, IsActive, CreatedAt)
SELECT NEWID(), TenantId, CONCAT('LEG-', RIGHT(CONCAT('000000', Sequence), 6)), CategoryName, 60, 0, NULL, 1, SYSUTCDATETIME()
FROM CategoryNames;

UPDATE a SET CategoryId = c.Id
FROM FixedAssets a
JOIN FixedAssetCategories c ON c.TenantId = a.TenantId
 AND LTRIM(RTRIM(a.Category)) COLLATE Turkish_100_CI_AS = c.Name COLLATE Turkish_100_CI_AS
WHERE NULLIF(LTRIM(RTRIM(a.Category)), N'') IS NOT NULL;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_FixedAssets_FixedAssetCategories_TenantId_CategoryId",
                table: "FixedAssets");

            migrationBuilder.DropTable(
                name: "FixedAssetCategories");

            migrationBuilder.DropIndex(
                name: "IX_FixedAssets_TenantId_CategoryId",
                table: "FixedAssets");

            migrationBuilder.DropColumn(
                name: "CategoryId",
                table: "FixedAssets");
        }
    }
}
