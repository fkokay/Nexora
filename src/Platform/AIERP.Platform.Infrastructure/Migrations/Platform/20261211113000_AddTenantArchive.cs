using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AIERP.Platform.Infrastructure.Migrations.Platform;

[DbContext(typeof(PlatformDbContext))]
[Migration("20261211113000_AddTenantArchive")]
public sealed class AddTenantArchive : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.AddColumn<DateTimeOffset>("ArchivedAt", "Tenants", "datetimeoffset", nullable: true);
        m.AddColumn<Guid>("ArchiveRevision", "Tenants", "uniqueidentifier", nullable: true);
        m.AddColumn<bool>("ArchivedWasActive", "Tenants", "bit", nullable: true);
        m.AddColumn<int>("ArchivedErpState", "Tenants", "int", nullable: true);
        m.AddColumn<int>("ArchivedStudioState", "Tenants", "int", nullable: true);
    }

    protected override void Down(MigrationBuilder m)
    {
        // Do not discard restore metadata for a still-archived company during downgrade.
        m.Sql("""
            IF EXISTS (SELECT 1 FROM [dbo].[Tenants] WHERE [ArchivedAt] IS NOT NULL)
                THROW 51000, 'Restore archived companies before removing the archive schema.', 1;
            """);
        foreach (var column in new[] { "ArchivedAt", "ArchiveRevision", "ArchivedWasActive", "ArchivedErpState", "ArchivedStudioState" })
            m.DropColumn(column, "Tenants");
    }
}
