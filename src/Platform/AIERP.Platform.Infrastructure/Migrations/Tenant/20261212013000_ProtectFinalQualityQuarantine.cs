using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AIERP.Platform.Infrastructure.Migrations.Tenant
{
    /// <inheritdoc />
    public partial class ProtectFinalQualityQuarantine : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "IsQualityQuarantine",
                table: "Warehouses",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<Guid>(
                name: "QuarantineSourceReceiptId",
                table: "ManufacturingQualityInspections",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "QuarantineTransferId",
                table: "ManufacturingQualityInspections",
                type: "uniqueidentifier",
                nullable: true);

            // SQL Server compiles the contents of an exported batch up front. The columns above
            // must already exist when these statements bind, including in scripted upgrades.
            migrationBuilder.Sql("""
                EXEC(N'
                    CREATE UNIQUE INDEX [IX_Warehouses_QualityQuarantine] ON [Warehouses] ([TenantId])
                        WHERE [IsQualityQuarantine] = 1;
                    ALTER TABLE [Warehouses] ADD CONSTRAINT [CK_Warehouses_QualityQuarantineInactive]
                        CHECK ([IsQualityQuarantine] = 0 OR [IsActive] = 0);
                    CREATE INDEX [IX_ManufacturingQualityInspections_TenantId_QuarantineSourceReceiptId]
                        ON [ManufacturingQualityInspections] ([TenantId], [QuarantineSourceReceiptId]);
                    CREATE UNIQUE INDEX [IX_ManufacturingQualityInspections_TenantId_QuarantineTransferId]
                        ON [ManufacturingQualityInspections] ([TenantId], [QuarantineTransferId])
                        WHERE [QuarantineTransferId] IS NOT NULL;
                    ALTER TABLE [ManufacturingQualityInspections] ADD CONSTRAINT [CK_ManufacturingQualityInspections_QuarantinePair]
                        CHECK (([QuarantineSourceReceiptId] IS NULL AND [QuarantineTransferId] IS NULL)
                            OR ([QuarantineSourceReceiptId] IS NOT NULL AND [QuarantineTransferId] IS NOT NULL));
                    ALTER TABLE [ManufacturingQualityInspections]
                        ADD CONSTRAINT [FK_ManufacturingQualityInspections_InventoryTransactions_TenantId_QuarantineSourceReceiptId]
                        FOREIGN KEY ([TenantId], [QuarantineSourceReceiptId]) REFERENCES [InventoryTransactions] ([TenantId], [Id]) ON DELETE NO ACTION;
                    ALTER TABLE [ManufacturingQualityInspections]
                        ADD CONSTRAINT [FK_ManufacturingQualityInspections_InventoryTransfers_TenantId_QuarantineTransferId]
                        FOREIGN KEY ([TenantId], [QuarantineTransferId]) REFERENCES [InventoryTransfers] ([TenantId], [Id]) ON DELETE NO ACTION;
                ');
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ManufacturingQualityInspections_InventoryTransactions_TenantId_QuarantineSourceReceiptId",
                table: "ManufacturingQualityInspections");

            migrationBuilder.DropForeignKey(
                name: "FK_ManufacturingQualityInspections_InventoryTransfers_TenantId_QuarantineTransferId",
                table: "ManufacturingQualityInspections");

            migrationBuilder.DropIndex(
                name: "IX_Warehouses_QualityQuarantine",
                table: "Warehouses");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Warehouses_QualityQuarantineInactive",
                table: "Warehouses");

            migrationBuilder.DropIndex(
                name: "IX_ManufacturingQualityInspections_TenantId_QuarantineSourceReceiptId",
                table: "ManufacturingQualityInspections");

            migrationBuilder.DropIndex(
                name: "IX_ManufacturingQualityInspections_TenantId_QuarantineTransferId",
                table: "ManufacturingQualityInspections");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ManufacturingQualityInspections_QuarantinePair",
                table: "ManufacturingQualityInspections");

            migrationBuilder.DropColumn(
                name: "IsQualityQuarantine",
                table: "Warehouses");

            migrationBuilder.DropColumn(
                name: "QuarantineSourceReceiptId",
                table: "ManufacturingQualityInspections");

            migrationBuilder.DropColumn(
                name: "QuarantineTransferId",
                table: "ManufacturingQualityInspections");
        }
    }
}
