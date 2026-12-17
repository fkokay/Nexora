using System.Security.Claims;
using System.Text.RegularExpressions;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

public static class TenantDocumentNumbering
{
    public const string PurchaseOrder = "PurchaseOrder";
    private const int TransactionalCodeLength = 40;
    private const int TransactionalCandidateLimit = 100;
    private static readonly string[] Types = ["SalesQuote", "PurchaseRequest", PurchaseOrder, "SalesOrder", "SalesDelivery", "SalesInvoice", "EInvoice", "EDelivery", "EArchive"];
    private static readonly Regex Tokens = new(@"\{(YYYY|YY|SEQ:[1-9][0-9]?)\}", RegexOptions.Compiled | RegexOptions.CultureInvariant);

    public static void MapTenantDocumentNumbering(this WebApplication app)
    {
        var group = app.MapGroup("/api/document-number-templates").RequireAuthorization().WithTags("Belge numara şablonları");
        group.MapGet("/", async (ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!GetTenant(user, out var tenantId)) return Results.Json(new { error = "tenant_context_required", message = "An active company session is required." }, statusCode: StatusCodes.Status403Forbidden);
            var rows = await db.TenantDocumentNumberTemplates.AsNoTracking().Where(x => x.TenantId == tenantId).ToListAsync(ct);
            return Results.Ok(Types.SelectMany(type => Scenarios(type).Select(scenario =>
            {
                var row = rows.SingleOrDefault(x => x.DocumentType == type && x.ScenarioCode == scenario);
                return new { documentType = type, scenarioCode = scenario, pattern = row?.Pattern ?? DefaultPattern(type), resetsYearly = row?.ResetsYearly ?? true };
            })));
        });
        group.MapPut("/", async (TemplateWrite request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!GetTenant(user, out var tenantId)) return Results.Json(new { error = "tenant_context_required", message = "An active company session is required." }, statusCode: StatusCodes.Status403Forbidden);
            var type = request.DocumentType?.Trim();
            var scenario = string.IsNullOrWhiteSpace(request.ScenarioCode) ? null : request.ScenarioCode.Trim().ToUpperInvariant();
            if (type is null || !Types.Contains(type) || !Scenarios(type).Contains(scenario, StringComparer.OrdinalIgnoreCase))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["documentType"] = ["Belge türü veya senaryo geçersiz."] });
            if (type == PurchaseOrder && user.FindFirstValue("role") != "TenantAdmin") return Results.Forbid();
            if (!ValidPattern(type!, request.Pattern)) return Results.ValidationProblem(new Dictionary<string, string[]> { ["pattern"] = [IsElectronic(type!) ? "E-belge şablonu 3 harf/rakam + {YYYY} + {SEQ:9} biçiminde olmalı ve tam 16 karakter üretmelidir." : "Şablon {YYYY}, {YY}, sabit metin ve tek bir {SEQ:n} belirteci içerebilir."] });
            var row = await db.TenantDocumentNumberTemplates.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.DocumentType == type && x.ScenarioCode == scenario, ct);
            if (row is null) db.TenantDocumentNumberTemplates.Add(new TenantDocumentNumberTemplate { TenantId = tenantId, DocumentType = type, ScenarioCode = scenario, Pattern = request.Pattern.Trim(), ResetsYearly = request.ResetsYearly });
            else { row.Pattern = request.Pattern.Trim(); row.ResetsYearly = request.ResetsYearly; row.UpdatedAt = DateTimeOffset.UtcNow; }
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { documentType = type, scenarioCode = scenario, pattern = request.Pattern.Trim(), resetsYearly = request.ResetsYearly });
        });
        group.MapPost("/preview", (TemplatePreview request) => !ValidPattern(request.DocumentType, request.Pattern)
            ? Results.ValidationProblem(new Dictionary<string, string[]> { ["pattern"] = ["Geçerli bir {SEQ:n} sıra belirteci ekleyin."] })
            : Results.Ok(new { code = Render(request.Pattern, DateTime.UtcNow, Math.Max(1, request.Sequence ?? 1)), length = Render(request.Pattern, DateTime.UtcNow, Math.Max(1, request.Sequence ?? 1)).Length }));
        group.MapPost("/{documentType}/next", async (string documentType, string? scenarioCode, DateOnly? date, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!GetTenant(user, out var tenantId)) return Results.Json(new { error = "tenant_context_required", message = "An active company session is required." }, statusCode: StatusCodes.Status403Forbidden);
            var type = documentType.Trim();
            var scenario = string.IsNullOrWhiteSpace(scenarioCode) ? null : scenarioCode.Trim().ToUpperInvariant();
            // A purchase order gets its number only when the document itself is saved.
            if (type == PurchaseOrder || !Types.Contains(type) || !Scenarios(type).Contains(scenario, StringComparer.OrdinalIgnoreCase)) return Results.NotFound();
            var documentDate = date ?? BusinessDate.Today;
            var code = await NextAsync(db, tenantId, type, scenario, documentDate, ct);
            return Results.Ok(new { documentType = type, scenarioCode = scenario, code, length = code.Length });
        });
    }

    /// <summary>
    /// Internal document series. They are not tenant-editable (not in <see cref="Types"/>), so they always use their
    /// default pattern; each has its own yearly counter per tenant.
    /// </summary>
    public static class Internal
    {
        public const string SalesRequest = "SalesRequest";
        public const string PurchaseReceipt = "PurchaseReceipt";
        public const string SalesReturn = "SalesReturn";
        public const string SupplierReturn = "SupplierReturn";
        public const string JournalEntry = "JournalEntry";
        public const string CustomerCollection = "CustomerCollection";
        public const string SupplierPayment = "SupplierPayment";
        public const string InventoryTransfer = "InventoryTransfer";
        public const string FinancialTransfer = "FinancialTransfer";
        public const string InventoryRevaluation = "InventoryRevaluation";
        public const string InventoryRevaluationReversal = "InventoryRevaluationReversal";
        public const string LandedCost = "LandedCost";
        public const string LandedCostReversal = "LandedCostReversal";
        public const string ForeignTradeCostDistribution = "ForeignTradeCostDistribution";
        public const string ForeignTradeCostDistributionReversal = "ForeignTradeCostReversal"; // Counter key is stored as varchar(32).
        public const string InvoiceCostDifference = "InvoiceCostDifference";
        public const string BankStatement = "BankStatement";
        public const string CrmOpportunity = "CrmOpportunity";
    }

    /// <summary>
    /// Reserves the next number of a tenant series. On SQL Server the counter row is locked (UPDLOCK, HOLDLOCK) and the
    /// increment joins the caller's transaction when one is active, so a rolled-back caller does not consume a number.
    /// It calls <c>SaveChangesAsync</c>: callers must invoke it before adding or modifying the document's own entities.
    /// </summary>
    public static async Task<string> NextAsync(TenantDbContext db, Guid tenantId, string type, string? scenario, DateOnly date, CancellationToken ct)
    {
        if (type is PurchaseOrder or Internal.SalesRequest) throw new ArgumentException("This number must be reserved with its document.", nameof(type));
        return (await ReserveAsync(db, tenantId, type, scenario, date, ct))!;
    }

    internal static Task<string?> NextPurchaseOrderAsync(TenantDbContext db, Guid tenantId, DateOnly date, CancellationToken ct)
    {
        if (db.Database.CurrentTransaction is null) throw new InvalidOperationException("Purchase order numbering requires the document transaction.");
        return ReserveAsync(db, tenantId, PurchaseOrder, null, date, ct);
    }

    internal static Task<string?> NextSalesRequestAsync(TenantDbContext db, Guid tenantId, DateOnly date, CancellationToken ct)
    {
        if (db.Database.IsRelational() && db.Database.CurrentTransaction is null)
            throw new InvalidOperationException("Sales request numbering requires the document transaction.");
        return ReserveAsync(db, tenantId, Internal.SalesRequest, null, date, ct);
    }

    private static async Task<string?> ReserveAsync(TenantDbContext db, Guid tenantId, string type, string? scenario, DateOnly date, CancellationToken ct)
    {
        await using var ownTransaction = db.Database.IsRelational() && db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(ct) : null;
        var template = await db.TenantDocumentNumberTemplates.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.DocumentType == type && x.ScenarioCode == scenario, ct);
        var pattern = template?.Pattern ?? DefaultPattern(type);
        if (type == PurchaseOrder && !ValidPattern(type, pattern)) return null;
        var period = template?.ResetsYearly ?? true ? date.Year.ToString("0000") : "GLOBAL";
        var scenarioKey = type == "EInvoice" ? "" : scenario ?? "";
        var counter = db.Database.IsSqlServer()
            ? await db.TenantDocumentNumberCounters.FromSqlInterpolated($"SELECT * FROM [dbo].[TenantDocumentNumberCounters] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [DocumentType] = {type} AND [ScenarioKey] = {scenarioKey} AND [PeriodKey] = {period}").SingleOrDefaultAsync(ct)
            : await db.TenantDocumentNumberCounters.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.DocumentType == type && x.ScenarioKey == scenarioKey && x.PeriodKey == period, ct);
        var value = counter?.LastValue ?? 0L;
        var documentDate = date.ToDateTime(TimeOnly.MinValue);
        string result;
        if (type is PurchaseOrder or Internal.SalesRequest)
        {
            // Under the tenant/series lock, skip codes already used by older or manual documents.
            // Persist only the selected counter; a bad series or failed document consumes nothing.
            var found = false;
            result = "";
            for (var attempt = 0; attempt < TransactionalCandidateLimit && value < long.MaxValue; attempt++)
            {
                var candidate = Render(pattern.Trim(), documentDate, ++value);
                if (candidate.Length > TransactionalCodeLength) return null;
                // Lock the order-code key too: a simultaneous manual write (including from another
                // purchase flow) cannot claim a free candidate between this read and insertion.
                var occupied = type == Internal.SalesRequest
                    ? db.Database.IsSqlServer()
                        ? await db.SalesRequests.FromSqlInterpolated($"SELECT * FROM [dbo].[SalesRequests] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Code] = {candidate}").AnyAsync(ct)
                        : await db.SalesRequests.AnyAsync(x => x.TenantId == tenantId && x.Code == candidate, ct)
                    : db.Database.IsSqlServer()
                    ? await db.PurchaseOrders.FromSqlInterpolated($"SELECT * FROM [dbo].[PurchaseOrders] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Code] = {candidate}").AnyAsync(ct)
                    : await db.PurchaseOrders.AnyAsync(x => x.TenantId == tenantId && x.Code == candidate, ct);
                if (occupied) continue;
                result = candidate;
                found = true;
                break;
            }
            if (!found) return null;
        }
        else
        {
            value = checked(value + 1);
            if (IsElectronic(type) && value > 999_999_999) throw new InvalidOperationException("Bu e-belge serisinde 9 haneli sıra numarası tükendi; yeni bir seri tanımlayın.");
            result = Render(pattern, documentDate, value);
            if (IsElectronic(type) && result.Length != 16) throw new InvalidOperationException("E-belge numarası 16 karakter olmalıdır.");
        }
        if (counter is null)
            db.TenantDocumentNumberCounters.Add(new TenantDocumentNumberCounter { TenantId = tenantId, DocumentType = type, ScenarioKey = scenarioKey, PeriodKey = period, LastValue = value });
        else counter.LastValue = value;
        await db.SaveChangesAsync(ct);
        if (ownTransaction is not null) await ownTransaction.CommitAsync(ct);
        return result;
    }

    public static (string Type, string? Scenario) InvoiceSeries(string? scenario)
    {
        var normalized = scenario?.Trim().ToUpperInvariant();
        return normalized switch
        {
            "EARSIVFATURA" => ("EArchive", "EARSIVFATURA"),
            "TEMELFATURA" or "TICARIFATURA" or "IHRACAT" or "YOLCUBERABERFATURA" or "KAMU" or "HKS" or "ENERJI" or "ILAC_TIBBICIHAZ" => ("EInvoice", normalized),
            _ => ("SalesInvoice", null)
        };
    }

    private static IEnumerable<string?> Scenarios(string type) => type switch
    {
        "EInvoice" => ["TEMELFATURA", "TICARIFATURA", "IHRACAT", "YOLCUBERABERFATURA", "KAMU", "HKS", "ENERJI", "ILAC_TIBBICIHAZ"],
        "EDelivery" => ["EIRSALIYE"], "EArchive" => ["EARSIVFATURA"], _ => [null]
    };
    private static string DefaultPattern(string type) => type switch
    {
        "EArchive" => "NXA{YYYY}{SEQ:9}", "EDelivery" => "NXD{YYYY}{SEQ:9}",
        "EInvoice" => "NXR{YYYY}{SEQ:9}",
        PurchaseOrder => "SA-{YYYY}-{SEQ:4}",
        Internal.SalesRequest => "ST-{YYYY}-{SEQ:4}",
        Internal.PurchaseReceipt => "GR-{YYYY}-{SEQ:6}", Internal.SalesReturn => "RET-{YYYY}-{SEQ:6}",
        Internal.SupplierReturn => "SRT-{YYYY}-{SEQ:6}", Internal.JournalEntry => "YV-{YYYY}-{SEQ:6}",
        Internal.CustomerCollection => "RCPT-{YYYY}-{SEQ:6}", Internal.SupplierPayment => "PAY-{YYYY}-{SEQ:6}",
        Internal.InventoryTransfer => "TR-{YYYY}-{SEQ:6}", Internal.FinancialTransfer => "TR-{YYYY}-{SEQ:6}",
        Internal.InventoryRevaluation => "RV-{YYYY}-{SEQ:6}", Internal.InventoryRevaluationReversal => "RVX-{YYYY}-{SEQ:6}",
        Internal.LandedCost => "LC-{YYYY}-{SEQ:6}", Internal.LandedCostReversal => "LCV-{YYYY}-{SEQ:6}",
        Internal.ForeignTradeCostDistribution => "FTC-{YYYY}-{SEQ:6}", Internal.ForeignTradeCostDistributionReversal => "FTCV-{YYYY}-{SEQ:6}",
        Internal.InvoiceCostDifference => "IC-{YYYY}-{SEQ:6}",
        Internal.BankStatement => "BS-{YYYY}-{SEQ:6}",
        Internal.CrmOpportunity => "FRS-{YYYY}-{SEQ:6}",
        _ => "NXR{YYYY}{SEQ:6}"
    };
    private static bool IsElectronic(string type) => type is "EInvoice" or "EDelivery" or "EArchive";
    private static bool ValidPattern(string type, string? pattern)
    {
        if (string.IsNullOrWhiteSpace(pattern) || pattern.Length > 80) return false;
        if (IsElectronic(type)) return Regex.IsMatch(pattern, @"^[A-Za-z0-9]{3}\{YYYY\}\{SEQ:9\}$", RegexOptions.CultureInvariant);
        if (type == PurchaseOrder && Render(pattern.Trim(), new DateTime(2000, 1, 1), 1).Length > TransactionalCodeLength) return false;
        return Tokens.Matches(pattern).Count(m => m.Groups[1].Value.StartsWith("SEQ:", StringComparison.Ordinal)) == 1 && Regex.Replace(pattern, @"\{(YYYY|YY|SEQ:[1-9][0-9]?)\}", "", RegexOptions.CultureInvariant).IndexOfAny(['{', '}']) < 0;
    }
    private static string Render(string pattern, DateTime date, long value) => Tokens.Replace(pattern, m => m.Groups[1].Value switch
    {
        "YYYY" => date.ToString("yyyy"), "YY" => date.ToString("yy"), _ => value.ToString(new string('0', int.Parse(m.Groups[1].Value.AsSpan(4))))
    });
    private static bool GetTenant(ClaimsPrincipal user, out Guid tenantId) => Guid.TryParse(user.FindFirstValue("tenant_id"), out tenantId);
    public sealed record TemplateWrite(string? DocumentType, string? ScenarioCode, string Pattern, bool ResetsYearly = true);
    public sealed record TemplatePreview(string DocumentType, string Pattern, long? Sequence);
}
