using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AIERP.Platform.Infrastructure.Migrations.Tenant
{
    /// <inheritdoc />
    public partial class DropTenantMigrationBatchColumn : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Contract (docs/release-migrations.md): kod sütunu bir sürümdür kullanmıyor; indeks ve sütun düşer.
            migrationBuilder.DropIndex(
                name: "IX_TenantCustomPageRevisions_TenantId_MigrationBatch",
                table: "TenantCustomPageRevisions");

            migrationBuilder.DropColumn(
                name: "MigrationBatch",
                table: "TenantCustomPageRevisions");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "MigrationBatch",
                table: "TenantCustomPageRevisions",
                type: "varchar(64)",
                unicode: false,
                maxLength: 64,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_TenantCustomPageRevisions_TenantId_MigrationBatch",
                table: "TenantCustomPageRevisions",
                columns: new[] { "TenantId", "MigrationBatch" });
        }
    }
}
