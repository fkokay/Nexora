using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

internal static class ProjectLinks
{
    /// <summary>A 400 result when the chosen project does not belong to the tenant, otherwise null.</summary>
    internal static async Task<IResult?> CheckAsync(TenantDbContext db, Guid tenantId, Guid? projectId, CancellationToken ct = default) =>
        projectId is { } id && !await db.OperationalProjects.AnyAsync(x => x.TenantId == tenantId && x.Id == id, ct)
            ? Results.ValidationProblem(new Dictionary<string, string[]> { ["projectId"] = ["Proje bu firmada bulunamadı."] })
            : null;
}
