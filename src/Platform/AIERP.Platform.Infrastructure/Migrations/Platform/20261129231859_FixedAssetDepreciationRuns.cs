using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace AIERP.Platform.Infrastructure.Migrations.Platform
{
    /// <inheritdoc />
    public partial class FixedAssetDepreciationRuns : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "RunId",
                table: "FixedAssetDepreciationPostings",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "FixedAssetDepreciationRuns",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Through = table.Column<DateOnly>(type: "date", nullable: false),
                    CatchUp = table.Column<bool>(type: "bit", nullable: false),
                    Category = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: true),
                    AssetCount = table.Column<int>(type: "int", nullable: false),
                    PeriodLineCount = table.Column<int>(type: "int", nullable: false),
                    AmountBase = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    IdempotencyKey = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PostedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PostedByDisplayName = table.Column<string>(type: "nvarchar(160)", maxLength: 160, nullable: false),
                    PostedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FixedAssetDepreciationRuns", x => x.Id);
                    table.UniqueConstraint("AK_FixedAssetDepreciationRuns_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.ForeignKey(
                        name: "FK_FixedAssetDepreciationRuns_Tenants_TenantId",
                        column: x => x.TenantId,
                        principalTable: "Tenants",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.InsertData(
                table: "PermissionDefinitions",
                columns: new[] { "Code", "Action", "Description", "ResourceType" },
                values: new object[,]
                {
                    { "erp.document-number-templates.create", "create", "create · Company document numbering templates", "erp.document-number-templates" },
                    { "erp.document-number-templates.delete", "delete", "delete · Company document numbering templates", "erp.document-number-templates" },
                    { "erp.document-number-templates.execute", "execute", "execute · Company document numbering templates", "erp.document-number-templates" },
                    { "erp.document-number-templates.read", "read", "read · Company document numbering templates", "erp.document-number-templates" },
                    { "erp.document-number-templates.update", "update", "update · Company document numbering templates", "erp.document-number-templates" }
                });

            migrationBuilder.CreateIndex(
                name: "IX_FixedAssetDepreciationPostings_TenantId_RunId",
                table: "FixedAssetDepreciationPostings",
                columns: new[] { "TenantId", "RunId" });

            migrationBuilder.CreateIndex(
                name: "IX_FixedAssetDepreciationRuns_TenantId_IdempotencyKey",
                table: "FixedAssetDepreciationRuns",
                columns: new[] { "TenantId", "IdempotencyKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FixedAssetDepreciationRuns_TenantId_PostedAt",
                table: "FixedAssetDepreciationRuns",
                columns: new[] { "TenantId", "PostedAt" });

            migrationBuilder.AddForeignKey(
                name: "FK_FixedAssetDepreciationPostings_FixedAssetDepreciationRuns_TenantId_RunId",
                table: "FixedAssetDepreciationPostings",
                columns: new[] { "TenantId", "RunId" },
                principalTable: "FixedAssetDepreciationRuns",
                principalColumns: new[] { "TenantId", "Id" },
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_FixedAssetDepreciationPostings_FixedAssetDepreciationRuns_TenantId_RunId",
                table: "FixedAssetDepreciationPostings");

            migrationBuilder.DropTable(
                name: "FixedAssetDepreciationRuns");

            migrationBuilder.DropIndex(
                name: "IX_FixedAssetDepreciationPostings_TenantId_RunId",
                table: "FixedAssetDepreciationPostings");

            migrationBuilder.DeleteData(
                table: "PermissionDefinitions",
                keyColumn: "Code",
                keyValue: "erp.document-number-templates.create");

            migrationBuilder.DeleteData(
                table: "PermissionDefinitions",
                keyColumn: "Code",
                keyValue: "erp.document-number-templates.delete");

            migrationBuilder.DeleteData(
                table: "PermissionDefinitions",
                keyColumn: "Code",
                keyValue: "erp.document-number-templates.execute");

            migrationBuilder.DeleteData(
                table: "PermissionDefinitions",
                keyColumn: "Code",
                keyValue: "erp.document-number-templates.read");

            migrationBuilder.DeleteData(
                table: "PermissionDefinitions",
                keyColumn: "Code",
                keyValue: "erp.document-number-templates.update");

            migrationBuilder.DropColumn(
                name: "RunId",
                table: "FixedAssetDepreciationPostings");
        }
    }
}
