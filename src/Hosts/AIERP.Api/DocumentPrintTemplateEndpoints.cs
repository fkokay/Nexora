using System.Globalization;
using System.Security.Claims;
using System.Text.Json;
using System.Text.Json.Serialization;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

/// <summary>Company copies of the built-in print views. Values are literals for rendering as text, never markup.</summary>
internal static class DocumentPrintTemplateEndpoints
{
    internal const string Route = "/api/settings/document-print-templates";
    internal const string Permission = "erp.document-print-templates.manage";
    internal sealed class CompanyAccess;
    private const int MaxTemplates = 20;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly HashSet<string> Kinds = new(StringComparer.Ordinal)
    {
        "sales-request", "sales-order", "sales-delivery", "sales-invoice",
        "purchase-request", "purchase-order", "purchase-delivery", "purchase-invoice"
    };
    private static readonly TemplateSettings Standard = new(null, []);
    private static readonly HashSet<string> SalesOrderBlocks = new(StringComparer.Ordinal)
        { "company", "subtitle", "after-lines", "notes", "footer" };

    internal static void MapDocumentPrintTemplateEndpoints(this WebApplication app)
    {
        var routes = app.MapGroup(Route).WithMetadata(new CompanyAccess()).WithTags("Belge Yazdırma Şablonları").RequireAuthorization();
        routes.MapGet("/{kind}", async (string kind, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Guid.TryParse(principal.FindFirstValue("tenant_id"), out var tenantId)) return Results.Forbid();
            if (!Kinds.Contains(kind)) return Results.NotFound();
            var row = await db.Set<TenantDocumentPrintTemplateSettings>().AsNoTracking()
                .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.DocumentKind == kind, ct);
            return Results.Ok(View(kind, Decode(row)));
        });

        routes.MapPost("/{kind}", async (string kind, TemplateInput input, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct) =>
        {
            if (GetAdmin(principal) is not { } actor) return Results.Forbid();
            if (!Kinds.Contains(kind)) return Results.NotFound();
            if (TryBuild(input, Guid.NewGuid(), kind, out var template) is { } errors) return Results.ValidationProblem(errors);
            return await ChangeAsync(db, actor, kind, "created", settings =>
            {
                if (settings.Templates.Count >= MaxTemplates)
                    return new(null, Results.Conflict(new { error = $"Bir belge türü için en fazla {MaxTemplates} özel şablon saklanabilir." }));
                if (settings.Templates.Any(x => string.Equals(x.Name, template.Name, StringComparison.OrdinalIgnoreCase)))
                    return new(null, DuplicateName());
                return new(settings with { Templates = [.. settings.Templates, template] },
                    Results.Created($"{Route}/{kind}/{template.Id}", template));
            }, ct);
        });

        routes.MapPut("/{kind}/{id:guid}", async (string kind, Guid id, TemplateInput input, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct) =>
        {
            if (GetAdmin(principal) is not { } actor) return Results.Forbid();
            if (!Kinds.Contains(kind)) return Results.NotFound();
            if (TryBuild(input, id, kind, out var template) is { } errors) return Results.ValidationProblem(errors);
            return await ChangeAsync(db, actor, kind, "updated", settings =>
            {
                var existing = settings.Templates.SingleOrDefault(x => x.Id == id);
                if (existing is null) return new(null, Results.NotFound());
                if (settings.Templates.Any(x => x.Id != id && string.Equals(x.Name, template.Name, StringComparison.OrdinalIgnoreCase)))
                    return new(null, DuplicateName());
                // A legacy update that omitted the field must not erase an existing ordered design.
                var updated = input.BlockOrder.ValueKind == JsonValueKind.Undefined
                    ? template with { BlockOrder = existing.BlockOrder } : template;
                return new(settings with { Templates = settings.Templates.Select(x => x.Id == id ? updated : x).ToArray() }, Results.Ok(updated));
            }, ct);
        });

        routes.MapPut("/{kind}/default", async (string kind, SetDefaultInput input, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct) =>
        {
            if (GetAdmin(principal) is not { } actor) return Results.Forbid();
            if (!Kinds.Contains(kind)) return Results.NotFound();
            return await ChangeAsync(db, actor, kind, "default-changed", settings =>
            {
                if (input.TemplateId is Guid id && !settings.Templates.Any(x => x.Id == id)) return new(null, Results.NotFound());
                if (input.TemplateId == settings.DefaultTemplateId) return new(null, Results.Ok(View(kind, settings)));
                var updated = settings with { DefaultTemplateId = input.TemplateId };
                return new(updated, Results.Ok(View(kind, updated)));
            }, ct);
        });
    }

    private static async Task<IResult> ChangeAsync(TenantDbContext db, Admin actor, string kind, string action,
        Func<TemplateSettings, Change> update, CancellationToken ct)
    {
        // One locked tenant/kind row protects both creates (including first use) and changes to distinct copies.
        await using var transaction = db.Database.IsSqlServer() ? await db.Database.BeginTransactionAsync(ct) : null;
        var rows = db.Set<TenantDocumentPrintTemplateSettings>();
        var row = db.Database.IsSqlServer()
            ? await rows.FromSqlInterpolated($"SELECT * FROM [dbo].[TenantDocumentPrintTemplateSettings] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {actor.TenantId} AND [DocumentKind] = CAST({kind} AS varchar(32))")
                .SingleOrDefaultAsync(ct)
            : await rows.SingleOrDefaultAsync(x => x.TenantId == actor.TenantId && x.DocumentKind == kind, ct);
        var change = update(Decode(row));
        if (change.Next is null) return change.Result;
        if (row is null)
        {
            row = new TenantDocumentPrintTemplateSettings { TenantId = actor.TenantId, DocumentKind = kind };
            rows.Add(row);
        }

        row.SettingsJson = JsonSerializer.Serialize(change.Next, Json);
        row.UpdatedAt = DateTimeOffset.UtcNow;
        row.UpdatedByUserId = actor.UserId;
        db.AuditEvents.Add(new AuditEvent { TenantId = actor.TenantId, UserId = actor.UserId, Action = $"document-print-template.{action}", Resource = kind });
        await db.SaveChangesAsync(ct);
        if (transaction is not null) await transaction.CommitAsync(ct);
        return change.Result;
    }

    private static TemplateSettings Decode(TenantDocumentPrintTemplateSettings? row) => row is null
        ? Standard
        : JsonSerializer.Deserialize<TemplateSettings>(row.SettingsJson, Json) ?? throw new InvalidDataException("Missing company print template configuration.");

    private static TemplateCollection View(string kind, TemplateSettings value) => new(kind, value.DefaultTemplateId, value.Templates);
    private static IResult DuplicateName() =>
        Results.Conflict(new { error = "Bu belge türünde aynı adlı bir şablon zaten var." });

    private static Admin? GetAdmin(ClaimsPrincipal principal) =>
        principal.FindFirstValue("role") == "TenantAdmin"
        && Guid.TryParse(principal.FindFirstValue("tenant_id"), out var tenantId)
        && Guid.TryParse(principal.FindFirstValue("sub"), out var userId)
            ? new(tenantId, userId)
            : null;

    private static Dictionary<string, string[]>? TryBuild(TemplateInput input, Guid id, string kind, out TemplateView template)
    {
        var errors = new Dictionary<string, string[]>();
        string Text(string? value, string field, int maximum, bool required = false, bool multiline = false)
        {
            var result = value?.Replace("\r\n", "\n", StringComparison.Ordinal).Replace('\r', '\n').Trim() ?? "";
            if (required && result.Length == 0)
                errors[field] = ["Bu alan zorunludur."];
            else if (result.Length > maximum || result.Any(ch => ch is '<' or '>' ||
                (ch != '\n' || !multiline) && (char.IsControl(ch) || char.GetUnicodeCategory(ch) is UnicodeCategory.LineSeparator or UnicodeCategory.ParagraphSeparator)))
                errors[field] = [$"En fazla {maximum} karakterden oluşan düz metin girin."];
            return result;
        }
        var name = Text(input.Name, "name", 80, required: true);
        var title = Text(input.Title, "title", 120, required: true);
        var subtitle = Text(input.Subtitle, "subtitle", 180);
        var footer = Text(input.Footer, "footer", 500, multiline: true);
        var accentColor = input.AccentColor ?? "#0A192F";
        if (accentColor.Length != 7 || accentColor[0] != '#' || !accentColor.AsSpan(1).ToArray().All(Uri.IsHexDigit))
            errors["accentColor"] = ["Renk #RRGGBB biçiminde olmalıdır."];
        var layout = input.Layout ?? "classic";
        if (layout is not ("classic" or "modern" or "compact"))
            errors["layout"] = ["Geçerli bir tasarım seçin."];
        string[]? blockOrder = null;
        if (input.BlockOrder.ValueKind is not (JsonValueKind.Undefined or JsonValueKind.Null))
        {
            if (kind != "sales-order" || input.BlockOrder.ValueKind != JsonValueKind.Array || input.BlockOrder.GetArrayLength() != SalesOrderBlocks.Count)
                errors["blockOrder"] = ["Bileşen sırası yalnız Satış Siparişi için kullanılabilir ve tanımlı tüm konumları içermelidir."];
            else
            {
                var blocks = new List<string>();
                var remaining = new HashSet<string>(SalesOrderBlocks, StringComparer.Ordinal);
                foreach (var element in input.BlockOrder.EnumerateArray())
                {
                    if (element.ValueKind != JsonValueKind.String || element.GetString() is not { } value || !remaining.Remove(value))
                    {
                        errors["blockOrder"] = ["Tanımlı her bileşen ve alt alan ayırıcısı bir kez kullanılmalıdır."];
                        break;
                    }
                    blocks.Add(value);
                }
                if (remaining.Count == 0) blockOrder = blocks.ToArray();
            }
        }
        template = new(id, name, title, subtitle, footer, input.ShowLogo ?? true, input.ShowNotes ?? true, accentColor.ToUpperInvariant(), layout, blockOrder);
        return errors.Count > 0 ? errors : null;
    }

    internal sealed record TemplateInput(string? Name, string? Title, string? Subtitle = null, string? Footer = null,
        bool? ShowLogo = null, bool? ShowNotes = null, string? AccentColor = null, string? Layout = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] JsonElement BlockOrder = default);
    internal sealed record SetDefaultInput([property: JsonRequired] Guid? TemplateId);
    internal sealed record TemplateView(Guid Id, string Name, string Title, string Subtitle, string Footer, bool ShowLogo,
        bool ShowNotes, string AccentColor, string Layout,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string[]? BlockOrder = null);
    internal sealed record TemplateCollection(string Kind, Guid? DefaultTemplateId, IReadOnlyList<TemplateView> Templates);
    private sealed record TemplateSettings(Guid? DefaultTemplateId, IReadOnlyList<TemplateView> Templates);
    private sealed record Change(TemplateSettings? Next, IResult Result);
    private readonly record struct Admin(Guid TenantId, Guid UserId);
}
