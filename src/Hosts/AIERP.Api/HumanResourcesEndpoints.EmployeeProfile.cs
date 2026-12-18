using System.Security.Claims;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

public static partial class HumanResourcesEndpoints
{
    private const int EmployeeProfileSectionLimit = 25;
    private const int EmployeeProfilePayrollLimit = 12;
    private const int EmployeeProfilePayrollCandidateLimit = 24;

    private static async Task<IResult> GetEmployeeProfileOverviewAsync(Guid id, HttpContext http,
        IPlatformPermissionAuthorizer authorizer, TenantDbContext db, CancellationToken ct)
    {
        if (!TryIdentity(http.User, out var tenantId, out var userId)) return Results.Forbid();
        var role = http.User.FindFirstValue("role") ?? http.User.FindFirstValue(ClaimTypes.Role);
        if (string.IsNullOrWhiteSpace(role)) return Results.Forbid();
        http.Response.Headers.CacheControl = "no-store";

        Task<bool> Allowed(string path, string method = "GET", string? pattern = null, Guid? recordId = null)
        {
            var routeValues = new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase);
            if (recordId is Guid record) routeValues["id"] = record.ToString("D");
            return PlatformPermissionCatalog.TryResolve(path, method, pattern ?? path, routeValues,
                tenantId, userId, role, out var permission) && permission is not null
                ? authorizer.IsAllowedAsync(tenantId, userId, role, permission, ct)
                : Task.FromResult(false);
        }

        // The aggregate may not bypass record access or the canonical permissions of its sources.
        var employeePath = $"/api/hr/employees/{id:D}";
        if (!await Allowed(employeePath, pattern: "/api/hr/employees/{id:guid}", recordId: id)) return Results.Forbid();
        var admin = IsTenantAdmin(http.User);
        var employee = await db.EmployeeRecords.AsNoTracking().Where(row => row.TenantId == tenantId && row.Id == id && (admin || row.UserId == userId))
            .Select(row => new { row.Id, row.TerminationDate }).SingleOrDefaultAsync(ct);
        if (employee is null) return Results.NotFound();

        var attendance = await Allowed("/api/hr/attendance");
        var leaveHistory = await Allowed("/api/hr/leave-requests");
        var createLeaveDraft = (employee.TerminationDate is null || employee.TerminationDate >= BusinessDate.Today)
            && await Allowed("/api/hr/leave-requests", "POST");
        var editEmployee = admin && await Allowed(employeePath, "PUT", "/api/hr/employees/{id:guid}", id);
        var viewAssetAssignments = await Allowed("/api/fixed-assets/assignments");
        var viewWorkplaceAssignments = admin && await Allowed("/api/hr/payroll/workplace-assignments");
        var viewFinalizedPayroll = await Allowed("/api/hr/payroll/runs")
            && await HasCompensationPermissionAsync(authorizer, tenantId, userId, role, "view", ct);

        var assetAssignments = viewAssetAssignments
            ? await (from assignment in db.FixedAssetAssignments.AsNoTracking()
                     join asset in db.FixedAssets.AsNoTracking() on new { assignment.TenantId, Id = assignment.AssetId } equals new { asset.TenantId, asset.Id }
                     where assignment.TenantId == tenantId && assignment.EmployeeId == id
                     orderby assignment.ReturnedDate == null descending, assignment.AssignedDate descending, assignment.Id
                     select new EmployeeProfileAssetAssignment(assignment.Id, asset.AssetCode, asset.Name,
                         assignment.AssignedDate, assignment.ReturnedDate == null ? "Assigned" : "Returned"))
                .Take(EmployeeProfileSectionLimit).ToListAsync(ct)
            : new List<EmployeeProfileAssetAssignment>();
        var workplaceAssignments = viewWorkplaceAssignments
            ? await db.PayrollEmployeeWorkplaceAssignments.AsNoTracking().Where(assignment => assignment.TenantId == tenantId && assignment.EmployeeId == id)
                .OrderByDescending(assignment => assignment.EffectiveFrom).ThenByDescending(assignment => assignment.Version).ThenBy(assignment => assignment.Id)
                .Select(assignment => new EmployeeProfileWorkplaceAssignment(assignment.Id, assignment.WorkplaceCode,
                    assignment.EffectiveFrom, assignment.Version, assignment.Status))
                .Take(EmployeeProfileSectionLimit).ToListAsync(ct)
            : new List<EmployeeProfileWorkplaceAssignment>();
        var finalizedPayroll = viewFinalizedPayroll
            ? await ReadEmployeeProfilePayrollAsync(db, tenantId, id, ct)
            : new List<EmployeeProfilePayroll>();
        // The existing payroll views audit sensitive reads. The single-employee view preserves that security trace,
        // without touching any attendance, assignment, payroll, leave or finance business records.
        if (viewFinalizedPayroll)
        {
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId,
                Action = "hr.employee-profile.finalized-payroll-viewed", Resource = $"{id:D}/rows:{finalizedPayroll.Count}" });
            await db.SaveChangesAsync(ct);
        }

        return Results.Ok(new
        {
            employeeId = employee.Id,
            access = new { attendance, leaveHistory, createLeaveDraft, editEmployee, assetAssignments = viewAssetAssignments,
                workplaceAssignments = viewWorkplaceAssignments, finalizedPayroll = viewFinalizedPayroll },
            annualLeave = new { available = false, remainingDays = (decimal?)null },
            employeeDebt = new { available = false, amount = (decimal?)null, currencyCode = (string?)null },
            assetAssignments, workplaceAssignments, finalizedPayroll,
            finalizedPayrollRecentOnly = true
        });
    }

    private static async Task<List<EmployeeProfilePayroll>> ReadEmployeeProfilePayrollAsync(TenantDbContext db,
        Guid tenantId, Guid employeeId, CancellationToken ct)
    {
        // Formula calculations are stored in immutable run-wide envelopes, not as employee result rows.
        // Scan only a bounded recent, finalized window in the tenant on the server. Never return an envelope.
        // This coarse SQL predicate is not an entitlement or row match: the canonical serializer writes
        // lower-case D-format IDs, and the projection below still requires the exact employee property.
        var employeeNeedle = employeeId.ToString("D");
        var candidates = (from calculation in db.PayrollRunCalculations.AsNoTracking()
                                join run in db.PayrollRunSnapshots.AsNoTracking()
                                    on new { calculation.TenantId, Id = calculation.RunId } equals new { run.TenantId, run.Id }
                                where calculation.TenantId == tenantId && calculation.Status == "Finalized"
                                    && calculation.FinalizedAt != null && calculation.FinalizedByUserId != null
                                    && calculation.ApprovedAt != null && calculation.ApprovedByUserId != null
                                    && calculation.ApprovedByUserId != calculation.CreatedByUserId
                                    && calculation.FinalizedByUserId != calculation.ApprovedByUserId
                                    && calculation.RunSnapshotSha256 == run.SnapshotSha256
                                    && calculation.ResultJson.Contains(employeeNeedle)
                                orderby run.PeriodEnd descending, calculation.FinalizedAt descending, calculation.Id
                                select new { run.Id, run.PeriodStart, run.PeriodEnd, run.SnapshotJson, run.SnapshotSha256,
                                    calculation.ResultJson, calculation.ResultSha256 })
            .Take(EmployeeProfilePayrollCandidateLimit);
        var result = new List<EmployeeProfilePayroll>();
        await foreach (var candidate in candidates.AsAsyncEnumerable().WithCancellation(ct))
        {
            if (!PayrollSnapshotHashMatches(candidate.SnapshotJson, candidate.SnapshotSha256)
                || !PayrollSnapshotHashMatches(candidate.ResultJson, candidate.ResultSha256)
                || !TryReadEmployeeNet(candidate.ResultJson, candidate.Id, candidate.SnapshotSha256, employeeId, out var netPay)) continue;
            result.Add(new EmployeeProfilePayroll(candidate.PeriodStart, candidate.PeriodEnd, netPay, "TRY"));
            if (result.Count == EmployeeProfilePayrollLimit) break;
        }
        return result;
    }

    private static bool TryReadEmployeeNet(string json, Guid runId, string snapshotSha256, Guid employeeId, out decimal netPay)
    {
        netPay = default;
        try
        {
            using var document = JsonDocument.Parse(json);
            var envelope = document.RootElement;
            if (envelope.ValueKind != JsonValueKind.Object
                || !TryGetJsonPropertyIgnoreCase(envelope, "RunId", out var inputRun) || inputRun.ValueKind != JsonValueKind.String
                || !inputRun.TryGetGuid(out var inputId) || inputId != runId
                || !TryGetJsonPropertyIgnoreCase(envelope, "RunSnapshotSha256", out var inputHash) || inputHash.ValueKind != JsonValueKind.String
                || !string.Equals(inputHash.GetString(), snapshotSha256, StringComparison.Ordinal)
                || !TryGetJsonPropertyIgnoreCase(envelope, "Stage", out var stage) || stage.ValueKind != JsonValueKind.String
                || stage.GetString() != "FormulaTargetPreviewOnly"
                || !TryGetJsonPropertyIgnoreCase(envelope, "IsOfficialPayrollResult", out var official) || official.ValueKind != JsonValueKind.False
                || !TryGetJsonPropertyIgnoreCase(envelope, "Employees", out var employees) || employees.ValueKind != JsonValueKind.Array)
                return false;

            var found = false;
            foreach (var row in employees.EnumerateArray())
            {
                if (row.ValueKind != JsonValueKind.Object || !TryGetJsonPropertyIgnoreCase(row, "EmployeeId", out var rowEmployee)
                    || rowEmployee.ValueKind != JsonValueKind.String || !rowEmployee.TryGetGuid(out var rowId) || rowId != employeeId)
                    continue;
                if (found || !TryGetJsonPropertyIgnoreCase(row, "NetPay", out var value) || value.ValueKind != JsonValueKind.Number
                    || !value.TryGetDecimal(out netPay)) return false;
                found = true;
            }
            return found;
        }
        catch (JsonException)
        {
            return false;
        }
    }

    private sealed record EmployeeProfileAssetAssignment(Guid Id, string AssetCode, string AssetName, DateOnly AssignedAt, string Status);
    private sealed record EmployeeProfileWorkplaceAssignment(Guid Id, string WorkplaceCode, DateOnly EffectiveFrom, int Version, string Status);
    private sealed record EmployeeProfilePayroll(DateOnly PeriodStart, DateOnly PeriodEnd, decimal NetPay, string CurrencyCode);
}
