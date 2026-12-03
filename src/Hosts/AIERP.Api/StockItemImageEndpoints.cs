using System.Security.Claims;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

public static class StockItemImageEndpoints
{
    private const long MaxBytes = 2 * 1024 * 1024;
    private const int MaxImages = 9;

    public static RouteGroupBuilder MapStockItemImageEndpoints(this RouteGroupBuilder group)
    {
        group.MapGet("/{itemId:guid}/images", async (Guid itemId, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Tenant(user, out var tenantId)) return Results.Forbid();
            if (!await db.StockItems.AnyAsync(x => x.TenantId == tenantId && x.Id == itemId, ct)) return Results.NotFound();
            var images = await db.StockItemImages.AsNoTracking().Where(x => x.TenantId == tenantId && x.StockItemId == itemId)
                .OrderByDescending(x => x.IsMain).ThenBy(x => x.CreatedAt)
                .Select(x => new StockItemImageView(x.Id, x.ContentType, x.Length, x.IsMain, x.CreatedAt)).ToListAsync(ct);
            return Results.Ok(images);
        });

        group.MapPost("/{itemId:guid}/images", async (Guid itemId, IFormFile file, ClaimsPrincipal user, TenantDbContext db, IConfiguration config, CancellationToken ct) =>
        {
            if (!Tenant(user, out var tenantId)) return Results.Forbid();
            var item = await db.StockItems.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == itemId, ct);
            if (item is null) return Results.NotFound();
            if (file.Length is <= 0 or > MaxBytes) return Results.BadRequest(new { error = "Görsel en fazla 2 MB olabilir." });
            var count = await db.StockItemImages.CountAsync(x => x.TenantId == tenantId && x.StockItemId == itemId, ct);
            if (count >= MaxImages) return Results.Conflict(new { error = "Bir stok kartına en fazla 9 görsel eklenebilir." });

            await using var input = file.OpenReadStream();
            var header = new byte[12];
            var read = await input.ReadAsync(header.AsMemory(0, header.Length), ct);
            var (mime, extension) = Detect(header.AsSpan(0, read));
            if (mime is null) return Results.BadRequest(new { error = "Yalnızca JPG, PNG veya WebP görseller yüklenebilir." });
            input.Position = 0;

            var id = Guid.NewGuid();
            var storedName = id.ToString("N") + extension;
            var path = GetFilePath(config, tenantId, storedName);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            await using (var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true))
                await input.CopyToAsync(output, ct);

            var entity = new StockItemImage { Id = id, TenantId = tenantId, StockItemId = itemId, StoredFileName = storedName,
                ContentType = mime, Length = file.Length, IsMain = count == 0 };
            db.StockItemImages.Add(entity);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = UserId(user), Action = "stock-item.image-uploaded", Resource = item.Code });
            try { await db.SaveChangesAsync(ct); }
            catch { System.IO.File.Delete(path); throw; }
            return Results.Created($"/api/stock/items/{itemId:D}/images", View(entity));
        }).DisableAntiforgery();

        group.MapPut("/{itemId:guid}/images/{imageId:guid}/main", async (Guid itemId, Guid imageId, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Tenant(user, out var tenantId)) return Results.Forbid();
            var images = await db.StockItemImages.Where(x => x.TenantId == tenantId && x.StockItemId == itemId).ToListAsync(ct);
            var selected = images.SingleOrDefault(x => x.Id == imageId);
            if (selected is null) return Results.NotFound();
            foreach (var image in images) image.IsMain = image.Id == imageId;
            var itemCode = await db.StockItems.Where(x => x.TenantId == tenantId && x.Id == itemId).Select(x => x.Code).SingleAsync(ct);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = UserId(user), Action = "stock-item.image-main-set", Resource = itemCode });
            await db.SaveChangesAsync(ct);
            return Results.Ok(View(selected));
        });

        group.MapDelete("/{itemId:guid}/images/{imageId:guid}", async (Guid itemId, Guid imageId, ClaimsPrincipal user, TenantDbContext db, IConfiguration config, CancellationToken ct) =>
        {
            if (!Tenant(user, out var tenantId)) return Results.Forbid();
            var image = await db.StockItemImages.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.StockItemId == itemId && x.Id == imageId, ct);
            if (image is null) return Results.NotFound();
            var path = GetFilePath(config, tenantId, image.StoredFileName);
            var itemCode = await db.StockItems.Where(x => x.TenantId == tenantId && x.Id == itemId).Select(x => x.Code).SingleAsync(ct);
            var promote = image.IsMain ? await db.StockItemImages.Where(x => x.TenantId == tenantId && x.StockItemId == itemId && x.Id != imageId)
                .OrderBy(x => x.CreatedAt).FirstOrDefaultAsync(ct) : null;
            db.StockItemImages.Remove(image);
            if (promote is not null) promote.IsMain = true;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = UserId(user), Action = "stock-item.image-deleted", Resource = itemCode });
            await db.SaveChangesAsync(ct);
            if (System.IO.File.Exists(path)) System.IO.File.Delete(path);
            return Results.NoContent();
        });

        group.MapGet("/{itemId:guid}/images/{imageId:guid}/content", async (Guid itemId, Guid imageId, ClaimsPrincipal user, TenantDbContext db, IConfiguration config, CancellationToken ct) =>
        {
            if (!Tenant(user, out var tenantId)) return Results.Forbid();
            var image = await db.StockItemImages.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.StockItemId == itemId && x.Id == imageId, ct);
            if (image is null) return Results.NotFound();
            var path = GetFilePath(config, tenantId, image.StoredFileName);
            if (!System.IO.File.Exists(path)) return Results.NotFound();
            return Results.File(path, image.ContentType, enableRangeProcessing: false);
        });
        return group;
    }

    private static (string? Mime, string Extension) Detect(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length >= 3 && bytes[0] == 0xff && bytes[1] == 0xd8 && bytes[2] == 0xff) return ("image/jpeg", ".jpg");
        if (bytes.Length >= 8 && bytes[..8].SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })) return ("image/png", ".png");
        if (bytes.Length >= 12 && bytes[..4].SequenceEqual("RIFF"u8) && bytes[8..12].SequenceEqual("WEBP"u8)) return ("image/webp", ".webp");
        return (null, "");
    }
    private static string Root(IConfiguration config) => Path.GetFullPath(config["StockImages:RootPath"] ?? Path.Combine(AppContext.BaseDirectory, "stock-images"));
    public static string GetFilePath(IConfiguration config, Guid tenantId, string storedName)
    {
        if (Path.GetFileName(storedName) != storedName) throw new InvalidOperationException("Invalid stored image name.");
        var root = Path.TrimEndingDirectorySeparator(Root(config));
        var path = Path.GetFullPath(Path.Combine(root, tenantId.ToString("D"), Path.GetFileName(storedName)));
        if (!path.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.Ordinal))
            throw new InvalidOperationException("Image path escapes the storage root.");
        return path;
    }
    private static bool Tenant(ClaimsPrincipal user, out Guid id) => Guid.TryParse(user.FindFirstValue("tenant_id"), out id);
    private static Guid UserId(ClaimsPrincipal user) => Guid.TryParse(user.FindFirstValue("sub"), out var id) ? id : Guid.Empty;
    private static StockItemImageView View(StockItemImage x) => new(x.Id, x.ContentType, x.Length, x.IsMain, x.CreatedAt);
}

public sealed record StockItemImageView(Guid Id, string ContentType, long Length, bool IsMain, DateTimeOffset CreatedAt);
