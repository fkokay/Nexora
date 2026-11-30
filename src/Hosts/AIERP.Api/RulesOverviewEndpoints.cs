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
                var supportedDocuments = AIERP.Api.DocumentRules.DocumentRuleDefinition.All.Select(x => x.Document).Distinct().ToArray();
                var currentSets = await db.TenantDocumentRuleSets.AsNoTracking()
                    .Where(x => x.TenantId == tenantId && supportedDocuments.Contains(x.Document)
                        && (x.Status == "Draft" || x.Status == "Published"))
                    .OrderByDescending(x => x.Status == "Draft").ThenByDescending(x => x.Version).ToListAsync(ct);
                foreach (var group in currentSets.GroupBy(x => new { x.Document, x.Transition }))
                {
                    var selectedSet = group.First();
                    var count = 0;
                    try { count = JsonDocument.Parse(selectedSet.RulesJson).RootElement.GetArrayLength(); }
                    catch (JsonException) { }
                    var documentCount = counts.SingleOrDefault(x => x.Document == selectedSet.Document);
                    if (documentCount is not null)
                        counts[counts.IndexOf(documentCount)] = documentCount with { RuleCount = documentCount.RuleCount + count };
                    else
                    {
                        var definition = AIERP.Api.DocumentRules.DocumentRuleDefinition.Find(selectedSet.Document, selectedSet.Transition);
                        var label = selectedSet.Document switch { "satis.siparis" => "Satış siparişi", "satis.teklif" => "Satış teklifi",
                            "satinalma.siparis" => "Satın alma siparişi", _ => "Satın alma talebi" };
                        counts.Add(new RuleDocumentCount(selectedSet.Document, label, count,
                            definition is null ? [] : [new RuleApprovalTransition(definition.Transition, definition.Label)]));
                    }
                }
                foreach (var definition in AIERP.Api.DocumentRules.DocumentRuleDefinition.All)
                    if (counts.All(x => x.Document != definition.Document))
                    {
                        var label = definition.Document switch { "satis.siparis" => "Satış siparişi", "satis.teklif" => "Satış teklifi",
                            "satinalma.siparis" => "Satın alma siparişi", _ => "Satın alma talebi" };
                        counts.Add(new RuleDocumentCount(definition.Document, label, 0,
                            [new RuleApprovalTransition(definition.Transition, definition.Label)]));
                    }
            }
            if (capabilities["businessRules"].Read)
            {
                var mappings = new Dictionary<string, (string Document, string Label)>(StringComparer.Ordinal)
                {
                    [TenantBusinessRuleEngine.SalesOrderCreated] = ("satis.siparis", "Satış siparişi"),
                    [TenantBusinessRuleEngine.SalesOrderApproved] = ("satis.siparis", "Satış siparişi"),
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
                foreach (var (document, label, transition, transitionLabel) in new[]
                    { ("satis.siparis", "Satış siparişi", "onayla", "Onayla"), ("satis.teklif", "Satış teklifi", "kabul", "Kabul"),
                      ("satinalma.siparis", "Satın alma siparişi", "onayla", "Onayla"), ("satinalma.talep", "Satın alma talebi", "onayla", "Onayla") })
                {
                    var count = counts.SingleOrDefault(x => x.Document == document);
                    if (count is null) counts.Add(new RuleDocumentCount(document, label, businessCounts.GetValueOrDefault(document),
                        document == "satis.siparis" ? [new(transition, transitionLabel)] : [new(transition, transitionLabel)]));
                    else counts[counts.IndexOf(count)] = count with { RuleCount = count.RuleCount + businessCounts.GetValueOrDefault(document) };
                }
            }

            return Results.Ok(new RulesOverview(counts, capabilities));
        }).RequireAuthorization(policy => policy.RequireAuthenticatedUser());
    }
}

internal sealed record RuleSourceCapabilities(bool Read, bool Write, bool Execute);
internal sealed record RuleApprovalTransition(string Transition, string Label);
internal sealed record RuleDocumentCount(string Document, string Label, int RuleCount, IReadOnlyList<RuleApprovalTransition>? ApprovalTransitions = null);
internal sealed record RulesOverview(IReadOnlyList<RuleDocumentCount> Documents,
    IReadOnlyDictionary<string, RuleSourceCapabilities> Capabilities);
