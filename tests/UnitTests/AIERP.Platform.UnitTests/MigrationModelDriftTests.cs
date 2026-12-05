using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AIERP.Platform.UnitTests;

/// <summary>Her bağlamın modeli kendi migration anlık görüntüsüyle aynı olmalı; unutulan migration ya da modele sızan varlık burada yakalanır.</summary>
public sealed class MigrationModelDriftTests
{
    // Karşılaştırma bağlantı açmaz; yalnız SQL Server sağlayıcısının model kurallarını kullanır.
    private static DbContextOptions<T> Options<T>() where T : DbContext =>
        new DbContextOptionsBuilder<T>().UseSqlServer("Server=unused;Database=unused;Integrated Security=true").Options;

    [Fact]
    public void Platform_model_has_no_pending_changes()
    {
        using var db = new PlatformDbContext(Options<PlatformDbContext>());
        Assert.False(db.Database.HasPendingModelChanges());
    }

    [Fact]
    public void Tenant_model_has_no_pending_changes()
    {
        using var db = new TenantDbContext(Options<TenantDbContext>());
        Assert.False(db.Database.HasPendingModelChanges());
    }

    [Fact]
    public void Studio_model_has_no_pending_changes()
    {
        using var db = new AIStudioDbContext(Options<AIStudioDbContext>());
        Assert.False(db.Database.HasPendingModelChanges());
    }
}
