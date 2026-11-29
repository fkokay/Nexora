using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api.DocumentRules;

internal static class DocumentRuleApprovalWorkflow
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    internal static async Task StartAsync(TenantDbContext db, Guid tenantId, string document, string subjectType, string title, Guid subjectId,
        IReadOnlyList<DocumentRule> approvals, Guid startedBy, CancellationToken ct)
    {
        var code = $"sys.document-rule-{document.Replace('.', '-')}-approval";
        var definition = await db.TenantWorkflowDefinitions.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Code == code && x.Status == "Published", ct);
        if (definition is null)
        {
            definition = new TenantWorkflowDefinition { TenantId = tenantId, Code = code, Name = "Belge kuralı onayı · " + title,
                Description = "Belge kurallarının Onay iste adımları sistem tarafından yönetilir.", Version = 1, Status = "Published", StepsJson = "[]" };
            db.TenantWorkflowDefinitions.Add(definition);
        }
        var steps = approvals.Select(rule => new TenantWorkflowStep("Onay: " + rule.Code, "TenantUser", rule.ApproverUserIds)).ToList();
        db.TenantWorkflowInstances.Add(new TenantWorkflowInstance { TenantId = tenantId, DefinitionId = definition.Id, DefinitionCode = code,
            DefinitionName = definition.Name, DefinitionVersion = definition.Version, StepsJsonSnapshot = JsonSerializer.Serialize(steps, JsonOptions),
            SubjectType = subjectType, SubjectTitle = title, SubjectId = subjectId, ContextJson = "{}", StartedByUserId = startedBy });
    }
}
