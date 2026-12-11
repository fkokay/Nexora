using System.Data;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

/// <summary>Reversible removal of a company from the application, not permanent storage disposal.</summary>
internal static class TenantLifecycleEndpoints
{
    private const string Purpose = "Nexora.TenantLifecycle.Confirmation.v1";
    private const string Archive = "archive";
    private const string Restore = "restore";

    internal static void MapTenantLifecycleEndpoints(this RouteGroupBuilder tenants)
    {
        tenants.MapGet("/{tenantId:guid}/lifecycle-preview", PreviewAsync);
        tenants.MapPost("/{tenantId:guid}/archive", (
            Guid tenantId, Confirmation request, HttpContext http, PlatformDbContext db, [FromServices] IDataProtectionProvider protection,
            IConfiguration config, CancellationToken ct) => ChangeAsync(tenantId, Archive, request, http, db, protection, config, ct));
        tenants.MapPost("/{tenantId:guid}/restore", (
            Guid tenantId, Confirmation request, HttpContext http, PlatformDbContext db, [FromServices] IDataProtectionProvider protection,
            IConfiguration config, CancellationToken ct) => ChangeAsync(tenantId, Restore, request, http, db, protection, config, ct));
    }

    private static async Task<IResult> PreviewAsync(Guid tenantId, HttpContext http, PlatformDbContext db,
        [FromServices] IDataProtectionProvider protection, IConfiguration config, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        if (await VerifyOperatorAsync(http.User, db, ct) is not { } actor) return Results.Forbid();
        var target = await db.Tenants.AsNoTracking().SingleOrDefaultAsync(x => x.Id == tenantId, ct);
        if (target is null) return Results.NotFound();
        var state = await ReadStateAsync(db, target, config, ct);
        var action = target.ArchivedAt is null ? Archive : Restore;
        var confirmationToken = state.Blockers.Count == 0
            ? Protector(protection).Protect(Proof(actor, state, action), TimeSpan.FromMinutes(3))
            : null;
        return Results.Ok(new
        {
            target.Id, target.Name, target.Slug, target.IsTest, target.IsActive, target.ArchivedAt,
            action, confirmationToken, state.Blockers
        });
    }

    private static async Task<IResult> ChangeAsync(Guid tenantId, string action, Confirmation request, HttpContext http,
        PlatformDbContext db, [FromServices] IDataProtectionProvider protection, IConfiguration config, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        if (request.ConfirmationToken is not { Length: > 0 and <= 4096 } || request.TypedSlug is not { Length: > 0 and <= 200 })
            return Results.BadRequest(new { error = "company_confirmation_required" });

        string proof;
        try { proof = Protector(protection).Unprotect(request.ConfirmationToken, out _); }
        catch (CryptographicException) { return Conflict("company_preview_stale"); }
        catch (FormatException) { return Conflict("company_preview_stale"); }

        try
        {
            await using var tx = db.Database.IsRelational()
                ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct)
                : null;
            if (await VerifyOperatorAsync(http.User, db, ct) is not { } actor) return Results.Forbid();
            var target = await ReadTenantForChangeAsync(db, tenantId, ct);
            if (target is null) return Results.NotFound();

            var state = await ReadStateAsync(db, target, config, ct);
            if (state.Blockers.Count != 0)
                return Results.Conflict(new { error = "company_lifecycle_blocked", state.Blockers });
            if ((target.ArchivedAt is null ? Archive : Restore) != action
                || !string.Equals(Proof(actor, state, action), proof, StringComparison.Ordinal))
                return Conflict("company_preview_stale");
            if (!string.Equals(request.TypedSlug, target.Slug, StringComparison.Ordinal))
                return Results.BadRequest(new { error = "company_slug_confirmation_mismatch" });

            var now = DateTimeOffset.UtcNow;
            if (action == Archive)
            {
                target.ArchivedAt = now;
                target.ArchivedWasActive = target.IsActive;
                target.ArchivedErpState = state.Erp?.State;
                target.ArchivedStudioState = state.Studio?.State;
                target.IsActive = false;
                if (state.Erp is { } erp) { erp.State = TenantDatabaseProvisioningState.Archived; erp.UpdatedAt = now; }
                if (state.Studio is { } studio) { studio.State = TenantDatabaseProvisioningState.Archived; studio.UpdatedAt = now; }
                var sessions = await db.PlatformRefreshSessions.Where(x => x.TenantId == tenantId && x.RevokedAt == null)
                    .ToListAsync(ct);
                foreach (var s in sessions) s.RevokedAt = now;
            }
            else
            {
                target.IsActive = target.ArchivedWasActive == true;
                if (state.Erp is { } erp) { erp.State = target.ArchivedErpState!.Value; erp.UpdatedAt = now; }
                if (state.Studio is { } studio) { studio.State = target.ArchivedStudioState!.Value; studio.UpdatedAt = now; }
                target.ArchivedAt = null;
                target.ArchivedWasActive = null;
                target.ArchivedErpState = null;
                target.ArchivedStudioState = null;
            }
            target.ArchiveRevision = Guid.NewGuid();
            db.AuditEvents.Add(new AuditEvent
            {
                TenantId = tenantId, UserId = actor, OccurredAt = now, Resource = target.Slug,
                Action = action == Archive ? "tenant.company.archived" : "tenant.company.restored"
            });
            await db.SaveChangesAsync(ct);
            if (tx is not null) await tx.CommitAsync(ct);
            return Results.Ok(new { target.Id, target.IsActive, target.ArchivedAt });
        }
        catch (DbUpdateConcurrencyException) { return Conflict("company_preview_stale"); }
        catch (SqlException ex) when (ex.Number is 1205 or 1222) { return Conflict("company_preview_stale"); }
    }

    // Provisioning retry uses the same target-first lock order. Archive cannot race a queued/running provisioning job.
    internal static Task<Tenant?> ReadTenantForChangeAsync(PlatformDbContext db, Guid tenantId, CancellationToken ct) =>
        db.Database.IsSqlServer()
            ? db.Tenants.FromSqlInterpolated($"SELECT * FROM [dbo].[Tenants] WITH (UPDLOCK, HOLDLOCK) WHERE [Id] = {tenantId}").SingleOrDefaultAsync(ct)
            : db.Tenants.SingleOrDefaultAsync(x => x.Id == tenantId, ct);

    private static async Task<Guid?> VerifyOperatorAsync(ClaimsPrincipal principal, PlatformDbContext db, CancellationToken ct)
    {
        // Tenantless management remains available even when the last selectable company is archived.
        if (principal.FindFirstValue("session") != "platform-admin" || principal.HasClaim(c => c.Type == "tenant_id")
            || !Guid.TryParse(principal.FindFirstValue(JwtRegisteredClaimNames.Sub), out var actor)
            || !Guid.TryParse(principal.FindFirstValue("platform_session_id"), out var sessionId))
            return null;

        var now = DateTimeOffset.UtcNow;
        var authorized = await db.PlatformAdminRefreshSessions.AsNoTracking().AnyAsync(
            s => s.Id == sessionId && s.UserId == actor && s.RevokedAt == null && s.ExpiresAt > now, ct)
            && await db.Users.AsNoTracking().AnyAsync(u => u.Id == actor && u.IsActive, ct)
            && await db.PlatformUserRoles.AsNoTracking().AnyAsync(r => r.UserId == actor && r.Role == "PlatformSuperAdmin", ct);
        return authorized ? actor : null;
    }

    private static async Task<Snapshot> ReadStateAsync(PlatformDbContext db, Tenant target, IConfiguration config, CancellationToken ct)
    {
        var id = target.Id;
        var erp = await db.TenantDatabaseCatalog.SingleOrDefaultAsync(x => x.TenantId == id, ct);
        var component = TenantDatabaseRouting.StudioComponentKey(id);
        var studio = await db.DatabaseSeparationComponentStates.SingleOrDefaultAsync(x => x.Component == component, ct);
        var blockers = new List<string>();
        if (config.GetValue<bool>("StagingBootstrap:Enabled")
            && Guid.TryParse(config["StagingBootstrap:TenantId"], out var bootstrap) && bootstrap == id)
            blockers.Add("company_managed_staging_fixture");
        if ((erp is not null && erp.DatabaseName != TenantSqlCredentialPath.DatabaseName(id, TenantSqlDatabaseComponent.Erp))
            || (studio is not null && studio.DatabaseName != TenantSqlCredentialPath.DatabaseName(id, TenantSqlDatabaseComponent.AiStudio)))
            blockers.Add("company_catalog_identity_unknown");
        if (await db.TenantProvisioningJobs.AsNoTracking().AnyAsync(x => x.TenantId == id
            && (x.Status == TenantProvisioningJobStatus.Queued || x.Status == TenantProvisioningJobStatus.Running), ct))
            blockers.Add("provisioning_in_progress");
        if (await db.IntegrationOperations.AsNoTracking().AnyAsync(x => x.TenantId == id
            && x.Status != "Succeeded" && x.Status != "Failed" && x.Status != "Cancelled", ct))
            blockers.Add("company_integration_in_progress");

        if (target.ArchivedAt is null)
        {
            // A missing tenant-specific catalog already prevents routing on that side; preserve that absence.
            if (!Stable(erp?.State) || !Stable(studio?.State)) blockers.Add("company_catalog_not_stable");
        }
        else if (target.IsActive || target.ArchivedWasActive is null || target.ArchiveRevision is null
            || !RestoreCatalogMatches(erp?.State, target.ArchivedErpState)
            || !RestoreCatalogMatches(studio?.State, target.ArchivedStudioState))
            blockers.Add("company_archive_inconsistent");

        return new Snapshot(target, erp, studio, blockers);
    }

    private static bool Stable(TenantDatabaseProvisioningState? state) =>
        state is null or TenantDatabaseProvisioningState.Ready or TenantDatabaseProvisioningState.Failed;

    private static bool RestoreCatalogMatches(TenantDatabaseProvisioningState? current, TenantDatabaseProvisioningState? saved) =>
        saved is null ? current is null : Stable(saved) && current == TenantDatabaseProvisioningState.Archived;

    private static ITimeLimitedDataProtector Protector(IDataProtectionProvider provider) =>
        provider.CreateProtector(Purpose).ToTimeLimitedDataProtector();

    private static string Proof(Guid actor, Snapshot state, string action) => Convert.ToHexString(SHA256.HashData(
        JsonSerializer.SerializeToUtf8Bytes(new
        {
            actor, action, state.Target.Id, state.Target.Name, state.Target.Slug, state.Target.IsActive, state.Target.IsTest,
            state.Target.ArchivedAt, state.Target.ArchiveRevision, state.Target.ArchivedWasActive,
            state.Target.ArchivedErpState, state.Target.ArchivedStudioState,
            erp = state.Erp is null ? null : new { state.Erp.DatabaseName, state.Erp.State, state.Erp.UpdatedAt, state.Erp.ReadyAt },
            studio = state.Studio is null ? null : new { state.Studio.DatabaseName, state.Studio.State, state.Studio.UpdatedAt, state.Studio.ReadyAt }
        })));

    private static IResult Conflict(string error) => Results.Conflict(new { error });

    internal sealed record Confirmation(string? ConfirmationToken, string? TypedSlug);
    private sealed record Snapshot(Tenant Target, TenantDatabaseCatalogEntry? Erp,
        DatabaseSeparationComponentState? Studio, List<string> Blockers);
}
