using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace AIERP.Platform.Infrastructure.Migrations.Platform
{
    /// <inheritdoc />
    public partial class AddManufacturingSetupFamilies : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ManufacturingSetupFamilies",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "varchar(48)", unicode: false, maxLength: 48, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(160)", maxLength: 160, nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ManufacturingSetupFamilies", x => x.Id);
                    table.UniqueConstraint("AK_ManufacturingSetupFamilies_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.ForeignKey(
                        name: "FK_ManufacturingSetupFamilies_Tenants_TenantId",
                        column: x => x.TenantId,
                        principalTable: "Tenants",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.Sql("""EXEC(N'INSERT INTO [dbo].[ManufacturingSetupFamilies] ([Id], [TenantId], [Code], [Name], [IsActive], [CreatedAt]) SELECT NEWID(), [codes].[TenantId], [codes].[Code], [codes].[Code], 1, SYSUTCDATETIME() FROM (SELECT DISTINCT [TenantId], UPPER(LTRIM(RTRIM([SetupFamilyCode]))) AS [Code] FROM [dbo].[BillOfMaterialOperations] WHERE NULLIF(LTRIM(RTRIM([SetupFamilyCode])), '''') IS NOT NULL UNION SELECT DISTINCT [TenantId], UPPER(LTRIM(RTRIM([FromSetupFamilyCode]))) AS [Code] FROM [dbo].[ManufacturingSetupTransitionRules] WHERE NULLIF(LTRIM(RTRIM([FromSetupFamilyCode])), '''') IS NOT NULL UNION SELECT DISTINCT [TenantId], UPPER(LTRIM(RTRIM([ToSetupFamilyCode]))) AS [Code] FROM [dbo].[ManufacturingSetupTransitionRules] WHERE NULLIF(LTRIM(RTRIM([ToSetupFamilyCode])), '''') IS NOT NULL) AS [codes] WHERE NOT EXISTS (SELECT 1 FROM [dbo].[ManufacturingSetupFamilies] AS [existing] WHERE [existing].[TenantId] = [codes].[TenantId] AND [existing].[Code] = [codes].[Code])')""");

            migrationBuilder.CreateIndex(
                name: "IX_ManufacturingSetupFamilies_TenantId_Code",
                table: "ManufacturingSetupFamilies",
                columns: new[] { "TenantId", "Code" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ManufacturingSetupFamilies");

        }
    }
}
