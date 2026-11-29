using System.Security.Claims;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

internal static class RulesOverviewEndpoints
{
    private static readonly (string Name, string Resource)[] Sources =
    [
        ("documentRules", "erp.document-rules"),
        ("businessRules", "erp.business-rules"),
        ("workflows", "erp.workflows")
    ];

    public static void MapRulesOverviewEndpoints(this WebApplication app)
    {
        app.MapGet("/api/rules/overview", async (ClaimsPrincipal user, TenantDbContext db,
            IPlatformPermissionAuthorizer authorizer, CancellationToken ct) =>
        {
            if (!Guid.TryParse(user.FindFirstValue("tenant_id"), out var tenantId)
                || !Guid.TryParse(user.FindFirstValue("sub"), out var userId)
                || string.IsNullOrWhiteSpace(user.FindFirstValue("role"))) return Results.Forbid();

            var role = user.FindFirstValue("role")!;
            async Task<bool> Allows(string resource, string action)
            {
                var definition = PlatformPermissionCatalog.Definitions.Single(x =>
                    x.ResourceType == resource && x.Action == action);
                var permission = new ResolvedPlatformPermission(definition,
                    new Dictionary<string, string>(StringComparer.Ordinal)
                    {
                        ["subject.userId"] = userId.ToString("D"), ["subject.role"] = role,
                        ["resource.type"] = resource, ["resource.tenantId"] = tenantId.ToString("D"),
                        ["request.action"] = action
                    });
                return await authorizer.IsAllowedAsync(tenantId, userId, role, permission, ct);
            }

            var capabilities = new Dictionary<string, RuleSourceCapabilities>(StringComparer.Ordinal);
            foreach (var (name, resource) in Sources)
            {
                var read = await Allows(resource, "read");
                var create = await Allows(resource, "create");
                var update = await Allows(resource, "update");
                capabilities[name] = new RuleSourceCapabilities(read, create || update, await Allows(resource, "execute"));
            }

            var counts = new List<RuleDocumentCount>();
            if (capabilities["documentRules"].Read)
            {
                var currentDocumentSet = await db.TenantDocumentRuleSets.AsNoTracking()
                    .Where(x => x.TenantId == tenantId && x.Document == "satis.siparis" && x.Transition == "onayla"
                        && (x.Status == "Draft" || x.Status == "Published"))
                    .OrderByDescending(x => x.Status == "Draft").ThenByDescending(x => x.Version)
                    .Select(x => x.RulesJson).FirstOrDefaultAsync(ct);
                var documentRuleCount = 0;
                if (!string.IsNullOrWhiteSpace(currentDocumentSet))
                {
                    try { documentRuleCount = JsonDocument.Parse(currentDocumentSet).RootElement.GetArrayLength(); }
                    catch (JsonException) { documentRuleCount = 0; }
                }
                counts.Add(new RuleDocumentCount("satis.siparis", "Satış siparişi", documentRuleCount));
            }
            if (capabilities["businessRules"].Read)
            {
                var mappings = new Dictionary<string, (string Document, string Label)>(StringComparer.Ordinal)
                {
                    [TenantBusinessRuleEngine.SalesQuoteAccepted] = ("satis.teklif", "Satış teklifi"),
                    [TenantBusinessRuleEngine.PurchaseOrderCreated] = ("satinalma.siparis", "Satın alma siparişi"),
                    [TenantBusinessRuleEngine.PurchaseRequestSubmitted] = ("satinalma.talep", "Satın alma talebi")
                };
                var definitions = await db.TenantBusinessRuleDefinitions.AsNoTracking()
                    .Where(x => x.TenantId == tenantId && mappings.Keys.Contains(x.Trigger)
                        && (x.Status == "Draft" || x.Status == "Published"))
                    .ToListAsync(ct);
                var businessCounts = new Dictionary<string, int>(StringComparer.Ordinal);
                foreach (var definition in definitions.GroupBy(x => new { x.Code, x.Trigger })
                    .Select(group => group.OrderByDescending(x => x.Version).First()))
                {
                    var document = mappings[definition.Trigger].Document;
                    businessCounts[document] = businessCounts.GetValueOrDefault(document) + 1;
                }
                foreach (var (document, label) in new[]
                    { ("satis.teklif", "Satış teklifi"), ("satinalma.siparis", "Satın alma siparişi"), ("satinalma.talep", "Satın alma talebi") })
                    counts.Add(new RuleDocumentCount(document, label, businessCounts.GetValueOrDefault(document)));
            }

            return Results.Ok(new RulesOverview(counts, capabilities));
        }).RequireAuthorization(policy => policy.RequireAuthenticatedUser());
    }
}

internal sealed record RuleSourceCapabilities(bool Read, bool Write, bool Execute);
internal sealed record RuleDocumentCount(string Document, string Label, int RuleCount);
internal sealed record RulesOverview(IReadOnlyList<RuleDocumentCount> Documents,
    IReadOnlyDictionary<string, RuleSourceCapabilities> Capabilities);
