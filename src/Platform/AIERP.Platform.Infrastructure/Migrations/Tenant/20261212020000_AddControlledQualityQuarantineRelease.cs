using System;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AIERP.Platform.Infrastructure.Migrations.Tenant
{
    /// <inheritdoc />
    [DbContext(typeof(TenantDbContext))]
    [Migration("20261212020000_AddControlledQualityQuarantineRelease")]
    public sealed class AddControlledQualityQuarantineRelease : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ManufacturingQuarantineReleases",
                columns: table => new
                {
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    InspectionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ReinspectedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ReinspectedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    ReinspectionReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    ReleasedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ReleasedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    ReleaseReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ReleaseTransferId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ReleaseRequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "varbinary(8)", maxLength: 8, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ManufacturingQuarantineReleases", x => new { x.TenantId, x.InspectionId });
                    table.CheckConstraint("CK_ManufacturingQuarantineReleases_Posting", "([ReleaseTransferId] IS NULL AND [ReleaseRequestId] IS NULL AND [ReleasedAt] IS NULL AND [ReleasedByUserId] IS NULL AND [ReleaseReason] IS NULL) OR ([ReleaseTransferId] IS NOT NULL AND [ReleaseRequestId] IS NOT NULL AND [ReleasedAt] IS NOT NULL AND [ReleasedByUserId] IS NOT NULL AND [ReleasedByUserId] <> [ReinspectedByUserId] AND [ReleaseReason] IS NOT NULL)");
                    table.ForeignKey(
                        name: "FK_ManufacturingQuarantineReleases_InventoryTransfers_TenantId_ReleaseTransferId",
                        columns: x => new { x.TenantId, x.ReleaseTransferId },
                        principalTable: "InventoryTransfers",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ManufacturingQuarantineReleases_ManufacturingQualityInspections_TenantId_InspectionId",
                        columns: x => new { x.TenantId, x.InspectionId },
                        principalTable: "ManufacturingQualityInspections",
                        principalColumns: new[] { "TenantId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ManufacturingQuarantineReleases_TenantId_ReleaseRequestId",
                table: "ManufacturingQuarantineReleases",
                columns: new[] { "TenantId", "ReleaseRequestId" },
                unique: true,
                filter: "[ReleaseRequestId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_ManufacturingQuarantineReleases_TenantId_ReleaseTransferId",
                table: "ManufacturingQuarantineReleases",
                columns: new[] { "TenantId", "ReleaseTransferId" },
                unique: true,
                filter: "[ReleaseTransferId] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // A downgrade must not remove evidence for an existing approval or stock release.
            migrationBuilder.Sql("IF EXISTS (SELECT 1 FROM [dbo].[ManufacturingQuarantineReleases]) THROW 51006, 'Quarantine release history exists. Do not downgrade this schema.', 1;");
            migrationBuilder.DropTable(
                name: "ManufacturingQuarantineReleases");
        }
    }
}
