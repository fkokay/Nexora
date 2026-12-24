using System.Buffers.Binary;
using System.Globalization;
using System.Security.Claims;
using System.Text;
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
    private const string SalesOrderKind = "sales-order";
    private static readonly HashSet<string> SalesOrderBlocks = new(StringComparer.Ordinal)
        { "company", "subtitle", "after-lines", "notes", "footer" };
    private static readonly HashSet<string> SalesOrderDesignFields = new(StringComparer.Ordinal)
    {
        "documentNo", "documentDate", "customerName", "deliveryDate", "project", "currency",
        "subtotal", "discountTotal", "taxTotal", "grandTotal", "companyName"
    };
    private static readonly HashSet<string> SalesOrderPageDesignFields = new(SalesOrderDesignFields, StringComparer.Ordinal)
        { "documentTitle", "copyStatus", "subtitle", "notes", "footer", "linkedOrder", "currencyLabel", "customerLabel", "subtotalLabel", "discountTotalLabel", "taxTotalLabel", "grandTotalLabel" };
    private static readonly HashSet<string> RemovablePrintFields = new(StringComparer.Ordinal)
        { "documentTitle", "copyStatus", "companyName", "subtitle", "deliveryDate", "project", "linkedOrder", "notes", "footer", "currencyLabel", "customerLabel", "subtotalLabel", "discountTotalLabel", "taxTotalLabel", "grandTotalLabel" };
    private static readonly HashSet<string> RequiredSalesOrderDesignColumns = new(StringComparer.Ordinal)
        { "item", "quantity", "price", "total" };
    private static readonly HashSet<string> SalesOrderDesignColumns = new(StringComparer.Ordinal)
    {
        "item", "quantity", "price", "total", "stockCode", "stockName", "unit",
        "discountPercent", "vatPercent", "discountAmount", "taxAmount"
    };
    private static readonly HashSet<string> PrintDataFields = new(StringComparer.Ordinal)
    { "documentNo", "documentDate", "deliveryDate", "project", "linkedOrder", "notes", "companyName", "customerName",
      "currency", "subtotal", "discountTotal", "taxTotal", "grandTotal" };
    private static readonly HashSet<string> PositionKeys = new(StringComparer.Ordinal) { "x", "y", "width", "height" };
    private static readonly HashSet<string> PaperMarginKeys = new(StringComparer.Ordinal) { "topMm", "rightMm", "bottomMm", "leftMm" };
    private const int DefaultPrintMarginMm = 12;
    private const int MinimumPrintableMm = 50;
    private const int MaximumPrintMarginMm = 100;
    private const int MaxPrintTextBoxes = 20;
    private const int MaxPrintTextLength = 200;
    private const int MaxCompanyTitleLength = 200;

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
                if (ValidateTemplateAppendixReference(template, settings) is { } appendixError) return new(null, appendixError);
                if (kind == SalesOrderKind) template = template with { Revision = Guid.NewGuid() };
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
                if (kind == SalesOrderKind && input.ExpectedRevision is { } revision && revision != (existing.Revision ?? Guid.Empty))
                    return new(null, Results.Conflict(new { code = "print_template_stale", error = "Şablon başka bir sekmede veya oturumda güncellendi. Taslağınız korunuyor." }));
                if (settings.Templates.Any(x => x.Id != id && string.Equals(x.Name, template.Name, StringComparison.OrdinalIgnoreCase)))
                    return new(null, DuplicateName());
                // A metadata-only PUT has no candidate design to revalidate. Keep old references
                // even when the source changed since the original choice.
                if (ValidateTemplateAppendixReference(template, settings) is { } appendixError) return new(null, appendixError);
                // Older clients may omit either control. Only an explicit null resets it.
                var updated = template with
                {
                    Revision = kind == SalesOrderKind ? Guid.NewGuid() : null,
                    BlockOrder = input.BlockOrder.ValueKind == JsonValueKind.Undefined ? existing.BlockOrder : template.BlockOrder,
                    SalesOrderDesign = input.SalesOrderDesign.ValueKind == JsonValueKind.Undefined ? existing.SalesOrderDesign : template.SalesOrderDesign
                };
                return new(settings with { Templates = settings.Templates.Select(x => x.Id == id ? updated : x).ToArray() },
                    Results.Ok(ForClient(kind, updated)));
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

    private static TemplateCollection View(string kind, TemplateSettings value) =>
        new(kind, value.DefaultTemplateId, value.Templates.Select(template => ForClient(kind, template)).ToArray());

    // Invalid/future stored layouts are not sent to a v1 renderer. Keep the
    // company copy and its legacy block/style settings; only suppress the layout.
    private static TemplateView ForClient(string kind, TemplateView template)
    {
        if (kind == SalesOrderKind && template.Revision is null) template = template with { Revision = Guid.Empty };
        return template.SalesOrderDesign is { } design && (kind != SalesOrderKind || !ValidSalesOrderDesign(design))
            ? template with { SalesOrderDesign = null } : template;
    }
    private static IResult DuplicateName() =>
        Results.Conflict(new { error = "Bu belge türünde aynı adlı bir şablon zaten var." });

    private static IResult? ValidateTemplateAppendixReference(TemplateView candidate, TemplateSettings settings)
    {
        if (candidate.SalesOrderDesign?.TemplateAppendix is not { } appendix) return null;
        // ChangeAsync already holds the one row for this tenant and document kind; do not resolve
        // references across rows or follow a source template's own appendix.
        if (appendix.TemplateId != candidate.Id
            && settings.Templates.SingleOrDefault(template => template.Id == appendix.TemplateId) is { } source
            && ForClient(SalesOrderKind, source).SalesOrderDesign?.ReportBands is { } bands
            && (!appendix.IncludeHeader || bands.TryGetProperty("header", out _))
            && (!appendix.IncludeFooter || bands.TryGetProperty("footer", out _))) return null;
        return Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["salesOrderDesign.templateAppendix"] = ["Seçilen kaynak şablon veya rapor bandı kullanılamıyor."]
        });
    }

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
            if (kind != SalesOrderKind || input.BlockOrder.ValueKind != JsonValueKind.Array || input.BlockOrder.GetArrayLength() != SalesOrderBlocks.Count)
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
        SalesOrderDesign? salesOrderDesign = null;
        if (input.SalesOrderDesign.ValueKind != JsonValueKind.Undefined)
        {
            if (kind != SalesOrderKind)
                errors["salesOrderDesign"] = ["Yerleşim tasarımı yalnız Satış Siparişi için kullanılabilir."];
            else if (input.SalesOrderDesign.ValueKind != JsonValueKind.Null && !TryReadSalesOrderDesign(input.SalesOrderDesign, out salesOrderDesign))
                errors["salesOrderDesign"] = ["Alanlar, satır sütunları, yerleşim, kâğıt ölçüsü veya firma başlığı geçersiz."];
        }
        template = new(id, name, title, subtitle, footer, input.ShowLogo ?? true, input.ShowNotes ?? true,
            accentColor.ToUpperInvariant(), layout, blockOrder, salesOrderDesign);
        return errors.Count > 0 ? errors : null;
    }

    private static bool TryReadSalesOrderDesign(JsonElement input, out SalesOrderDesign? design)
    {
        design = null;
        if (input.ValueKind != JsonValueKind.Object) return false;
        var version = 0;
        string[]? header = null, footer = null, columns = null, hiddenFields = null, valueOnlyFields = null;
        SalesOrderPrintTextBox[]? textBoxes = null;
        SalesOrderSharedPrintFormula[]? sharedFormulas = null;
        SalesOrderToolboxItem[]? toolbox = null;
        SalesOrderCrossBand[]? crossBands = null;
        SalesOrderContentsPage? contentsPage = null;
        SalesOrderTemplateAppendix? templateAppendix = null;
        Dictionary<string, string[]>? approvedSources = null;
        JsonElement? approvedSourceRules = null;
        SalesOrderFulfillmentDetail? fulfillmentDetail = null, reservationDetail = null;
        string[]? layerOrder = null, lockedComponents = null, invisibleComponents = null;
        string[][]? componentGroups = null;
        Dictionary<string, string>? visibilityRules = null;
        string? pageNumbering = null, rowGrouping = null, innerRowGrouping = null, runningFooter = null;
        PrintContinuationHeader? continuationHeader = null;
        SalesOrderPrintSummary? groupSummary = null;
        bool? repeatDocumentNumber = null, repeatGroupHeader = null, startGroupsOnNewPage = null, keepGroupsTogether = null, repeatGroupFooter = null, groupFooterHidden = null, allowSubtitleParameter = null;
        string[]? pageBreaks = null;
        Dictionary<string, int>? sectionHeightsMm = null;
        JsonElement? rowsLayout = null, fieldStyles = null, shapes = null, namedStyles = null, styleLinks = null, pageBands = null, reportBands = null, vatDetail = null, verticalRows = null;
        bool? hideDefaultTotalRules = null;
        Dictionary<string, SalesOrderFieldPosition>? positions = null, pagePositions = null;
        SalesOrderPaper? paper = null;
        string? companyTitle = null, measureUnit = null;
        foreach (var property in input.EnumerateObject())
        {
            var field = property.Value;
            switch (property.Name)
            {
                case "version" when version == 0 && field.ValueKind == JsonValueKind.Number
                    && field.TryGetInt32(out var number) && number == 1:
                    version = number;
                    break;
                case "headerFields" when header is null && TryReadKeys(field, SalesOrderDesignFields, out header):
                case "footerFields" when footer is null && TryReadKeys(field, SalesOrderDesignFields, out footer):
                case "lineColumns" when columns is null && TryReadKeys(field, SalesOrderDesignColumns, out columns):
                case "textBoxes" when textBoxes is null && TryReadTextBoxes(field, out textBoxes):
                case "sharedFormulas" when sharedFormulas is null && TryReadSharedPrintFormulas(field, out sharedFormulas):
                case "toolbox" when toolbox is null && TryReadToolbox(field, out toolbox):
                case "valueOnlyFields" when valueOnlyFields is null && TryReadKeys(field, SalesOrderPageDesignFields, out valueOnlyFields):
                case "hiddenFields" when hiddenFields is null && TryReadKeys(field, RemovablePrintFields, out hiddenFields):
                case "positions" when positions is null && TryReadPositions(field, SalesOrderDesignFields, out positions):
                case "paper" when paper is null && TryReadPaper(field, out paper):
                case "pagePositions" when pagePositions is null && TryReadPositions(field, SalesOrderPageDesignFields, out pagePositions, precise: true):
                    break;
                case "groupFooterHidden" when groupFooterHidden is null && field.ValueKind == JsonValueKind.True:
                    groupFooterHidden = true;
                    break;
                case "repeatGroupFooter" when repeatGroupFooter is null && field.ValueKind == JsonValueKind.True:
                    repeatGroupFooter = true;
                    break;
                case "keepGroupsTogether" when keepGroupsTogether is null && field.ValueKind == JsonValueKind.True:
                    keepGroupsTogether = true;
                    break;
                case "startGroupsOnNewPage" when startGroupsOnNewPage is null && field.ValueKind == JsonValueKind.True:
                    startGroupsOnNewPage = true;
                    break;
                case "repeatGroupHeader" when repeatGroupHeader is null && field.ValueKind == JsonValueKind.True:
                    repeatGroupHeader = true;
                    break;
                case "groupSummary" when groupSummary is null && TryReadPrintSummary(field, out groupSummary):
                    break;
                case "rowGrouping" when rowGrouping is null && field.ValueKind == JsonValueKind.String
                    && field.GetString() is "stockCode" or "unit":
                    rowGrouping = field.GetString();
                    break;
                case "innerRowGrouping" when innerRowGrouping is null && field.ValueKind == JsonValueKind.String
                    && field.GetString() is "stockCode" or "unit":
                    innerRowGrouping = field.GetString();
                    break;
                case "visibilityRules" when visibilityRules is null && TryReadVisibilityRules(field, out visibilityRules):
                    break;
                case "verticalRows" when verticalRows is null && field.ValueKind == JsonValueKind.Object:
                    verticalRows = field.Clone();
                    break;
                case "vatDetail" when vatDetail is null && field.ValueKind == JsonValueKind.Object:
                    vatDetail = field.Clone();
                    break;
                case "fulfillmentDetail" when fulfillmentDetail is null && TryReadFulfillmentDetail(field, out fulfillmentDetail):
                    break;
                case "reservationDetail" when reservationDetail is null && TryReadFulfillmentDetail(field, out reservationDetail, reservation: true):
                    break;
                case "pageBands" when pageBands is null && field.ValueKind == JsonValueKind.Object:
                    pageBands = field.Clone();
                    break;
                case "reportBands" when reportBands is null && field.ValueKind == JsonValueKind.Object:
                    reportBands = field.Clone();
                    break;
                case "namedStyles" when namedStyles is null && field.ValueKind == JsonValueKind.Array:
                    namedStyles = field.Clone();
                    break;
                case "styleLinks" when styleLinks is null && field.ValueKind == JsonValueKind.Object:
                    styleLinks = field.Clone();
                    break;
                case "fieldStyles" when fieldStyles is null && field.ValueKind == JsonValueKind.Object:
                    fieldStyles = field.Clone();
                    break;
                case "pageBreaks" when pageBreaks is null && TryReadKeys(field, ReportPageBreakSections, out pageBreaks):
                    break;
                case "allowSubtitleParameter" when allowSubtitleParameter is null && field.ValueKind == JsonValueKind.True:
                    allowSubtitleParameter = true;
                    break;
                case "continuationHeader" when continuationHeader is null && TryReadContinuationHeader(field, out continuationHeader):
                    break;
                case "runningFooter" when runningFooter is null && field.ValueKind == JsonValueKind.String
                    && field.GetString() is { } footerText && ValidRunningFooter(footerText):
                    runningFooter = footerText;
                    break;
                case "repeatDocumentNumber" when repeatDocumentNumber is null && field.ValueKind == JsonValueKind.True:
                    repeatDocumentNumber = true;
                    break;
                case "pageNumbering" when pageNumbering is null && field.ValueKind == JsonValueKind.String
                    && field.GetString() is "left" or "center" or "right":
                    pageNumbering = field.GetString();
                    break;
                case "componentGroups" when componentGroups is null && field.ValueKind == JsonValueKind.Array
                    && field.GetArrayLength() is >= 1 and <= 40
                    && field.EnumerateArray().All(group => group.ValueKind == JsonValueKind.Array && group.GetArrayLength() is >= 2 and <= 80
                        && group.EnumerateArray().All(item => item.ValueKind == JsonValueKind.String && item.GetString() is { Length: >= 1 and <= 40 })):
                    componentGroups = field.EnumerateArray().Select(group => group.EnumerateArray().Select(item => item.GetString()!).ToArray()).ToArray();
                    break;
                case "invisibleComponents" when invisibleComponents is null && field.ValueKind == JsonValueKind.Array
                    && field.GetArrayLength() is > 0 and <= 96 && field.EnumerateArray().All(item => item.ValueKind == JsonValueKind.String):
                    invisibleComponents = field.EnumerateArray().Select(item => item.GetString()!).ToArray();
                    break;
                case "lockedComponents" when lockedComponents is null && field.ValueKind == JsonValueKind.Array
                    && field.GetArrayLength() is >= 1 and <= 80
                    && field.EnumerateArray().All(item => item.ValueKind == JsonValueKind.String && item.GetString() is { Length: >= 1 and <= 40 }):
                    lockedComponents = field.EnumerateArray().Select(item => item.GetString()!).ToArray();
                    break;
                case "layerOrder" when layerOrder is null && field.ValueKind == JsonValueKind.Array
                    && field.GetArrayLength() is >= 2 and <= 80
                    && field.EnumerateArray().All(item => item.ValueKind == JsonValueKind.String && item.GetString() is { Length: >= 1 and <= 40 }):
                    layerOrder = field.EnumerateArray().Select(item => item.GetString()!).ToArray();
                    break;
                case "shapes" when shapes is null && field.ValueKind == JsonValueKind.Array:
                    shapes = field.Clone();
                    break;
                case "crossBands" when crossBands is null && TryReadCrossBands(field, out crossBands):
                    break;
                case "contentsPage" when contentsPage is null && TryReadContentsPage(field, out contentsPage):
                    break;
                case "approvedSourceRules" when approvedSourceRules is null && field.ValueKind == JsonValueKind.Object:
                    approvedSourceRules = field.Clone();
                    break;
                case "approvedSources" when approvedSources is null && ApprovedPrintSources.TryRead(field, out approvedSources):
                    break;
                case "templateAppendix" when templateAppendix is null && TryReadTemplateAppendix(field, out templateAppendix):
                    break;
                case "hideDefaultTotalRules" when hideDefaultTotalRules is null && field.ValueKind == JsonValueKind.True:
                    hideDefaultTotalRules = true;
                    break;
                case "rowsLayout" when rowsLayout is null && field.ValueKind == JsonValueKind.Object:
                    rowsLayout = field.Clone();
                    break;
                case "sectionHeightsMm" when sectionHeightsMm is null && PrintSectionHeightValidation.TryRead(field, out sectionHeightsMm):
                    break;
                case "measureUnit" when measureUnit is null && field.ValueKind == JsonValueKind.String
                    && field.GetString() is "mm" or "px":
                    measureUnit = field.GetString();
                    break;
                case "companyTitle" when companyTitle is null && TryReadCompanyTitle(field, out companyTitle):
                    break;
                default:
                    return false;
            }
        }
        if (header is null || footer is null || columns is null) return false;
        var candidate = new SalesOrderDesign(version, header, footer, columns, positions, paper, companyTitle, pagePositions, hiddenFields, valueOnlyFields, textBoxes, rowsLayout, fieldStyles) { SectionHeightsMm = sectionHeightsMm, NamedStyles = namedStyles, StyleLinks = styleLinks, PageBands = pageBands, ReportBands = reportBands, VatDetail = vatDetail, FulfillmentDetail = fulfillmentDetail, ReservationDetail = reservationDetail, VerticalRows = verticalRows, MeasureUnit = measureUnit };
        candidate = candidate with { ApprovedSources = approvedSources, ApprovedSourceRules = approvedSourceRules, SharedFormulas = sharedFormulas, Toolbox = toolbox, Shapes = shapes, CrossBands = crossBands, ContentsPage = contentsPage, TemplateAppendix = templateAppendix, HideDefaultTotalRules = hideDefaultTotalRules, LayerOrder = layerOrder, LockedComponents = lockedComponents, InvisibleComponents = invisibleComponents, ComponentGroups = componentGroups, PageNumbering = pageNumbering, RepeatDocumentNumber = repeatDocumentNumber, PageBreaks = pageBreaks, VisibilityRules = visibilityRules, RowGrouping = rowGrouping, InnerRowGrouping = innerRowGrouping, GroupSummary = groupSummary, RepeatGroupHeader = repeatGroupHeader, StartGroupsOnNewPage = startGroupsOnNewPage, KeepGroupsTogether = keepGroupsTogether, RepeatGroupFooter = repeatGroupFooter, GroupFooterHidden = groupFooterHidden, RunningFooter = runningFooter, ContinuationHeader = continuationHeader, AllowSubtitleParameter = allowSubtitleParameter };
        if (!ValidSalesOrderDesign(candidate)) return false;
        design = candidate;
        return true;
    }


    private static bool TryReadVisibilityRules(JsonElement value, out Dictionary<string, string>? rules)
    {
        rules = null;
        if (value.ValueKind != JsonValueKind.Object) return false;
        var parsed = new Dictionary<string, string>(22, StringComparer.Ordinal);
        foreach (var entry in value.EnumerateObject())
        {
            if (parsed.Count == 22 || entry.Name.Length > 12 || entry.Value.ValueKind != JsonValueKind.String
                || entry.Value.GetString() is not { } rule || (!ValidLegacyVisibilityRule(rule) && !TryReadFormulaVisibilityRule(rule, out _))
                || !parsed.TryAdd(entry.Name, rule)) return false;
        }
        if (parsed.Count == 0) return false;
        rules = parsed;
        return true;
    }

    private static bool ValidLegacyVisibilityRule(string rule) => rule is
        "project:present" or "project:absent" or "sourceQuote:present" or "sourceQuote:absent" or "due:present" or "due:absent"
        or "cancelled:present" or "cancelled:absent" or "lines:present" or "lines:absent" or "draft:present" or "draft:absent";

    private static bool TryReadFormulaVisibilityRule(string rule, out string formulaId)
    {
        formulaId = "";
        if (rule.Length is < 11 or > 33) return false;
        var split = rule.IndexOf(':');
        if (split is < 6 or > 11) return false;
        var id = rule[..split];
        if (!IsSharedPrintFormulaId(id)) return false;
        var condition = rule.AsSpan(split + 1);
        var threshold = condition.IndexOf(':');
        if (threshold == -1)
        {
            if (condition is not ("positive" or "zero" or "negative" or "available" or "unavailable")) return false;
        }
        else if (condition[..threshold] is not ("gt" or "gte" or "eq" or "lte" or "lt")
            || !ValidFormulaVisibilityThreshold(condition[(threshold + 1)..])) return false;

        formulaId = id;
        return true;
    }

    // Validate the canonical wire spelling (not a culture/number parse), and retain it verbatim.
    private static bool ValidFormulaVisibilityThreshold(ReadOnlySpan<char> value)
    {
        var negative = !value.IsEmpty && value[0] == '-';
        if (negative) value = value[1..];
        var dot = value.IndexOf('.');
        var integer = dot < 0 ? value : value[..dot];
        if (integer.Length is < 1 or > 11 || integer.IndexOfAnyExceptInRange('0', '9') >= 0
            || (integer.Length > 1 && integer[0] == '0')) return false;
        if (dot < 0) return !negative || integer is not "0";
        var fraction = value[(dot + 1)..];
        return fraction.Length is >= 1 and <= 4 && fraction[^1] != '0' && fraction.IndexOfAnyExceptInRange('0', '9') == -1;
    }

    private static bool ValidVisibilityRuleTarget(string target, string rule, SalesOrderDesign design)
    {
        var textBoxExists = design.TextBoxes?.Any(box => box.Id == target) == true;
        if (TryReadFormulaVisibilityRule(rule, out var formulaId))
            return textBoxExists && design.SharedFormulas?.Any(formula => formula.Id == formulaId) == true;
        return ValidLegacyVisibilityRule(rule) && (textBoxExists
            || (target is "project" or "deliveryDate" && design.PagePositions?.ContainsKey(target) == true));
    }

    private static bool ValidDocumentFieldStyles(JsonElement styles, SalesOrderPrintTextBox[]? boxes)
    {
        if (styles.ValueKind != JsonValueKind.Object) return false;
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var entry in styles.EnumerateObject())
        {
            if (!ids.Add(entry.Name) || entry.Name == "copyStatus"
                || (!SalesOrderPageDesignFields.Contains(entry.Name) && boxes?.Any(box => box.Id == entry.Name) != true)
                || !ValidRowStyle(entry.Value, document: true)) return false;
        }
        return true;
    }

    private static bool ValidVerticalRows(JsonElement value, SalesOrderDesign design)
    {
        if (value.ValueKind != JsonValueKind.Object) return false;
        var hasTotalWidth = value.TryGetProperty("totalMm", out var totalWidth);
        if (value.EnumerateObject().Count() != (hasTotalWidth ? 7 : 6)
            || (hasTotalWidth && !Bounded(totalWidth, 18, 80))
            || !value.TryGetProperty("enabled", out var enabled) || enabled.ValueKind is not (JsonValueKind.True or JsonValueKind.False)
            || !value.TryGetProperty("flow", out var flow) || !Choice(flow, "acrossOnly", "acrossThenDown")
            || !value.TryGetProperty("headerMm", out var header) || !Bounded(header, 20, 80)
            || !value.TryGetProperty("detailMm", out var detail) || !Bounded(detail, 24, 120)
            || !value.TryGetProperty("total", out var total) || !Choice(total, "none", "count", "distinct", "grandTotal", "taxTotal", "discountTotal")
            || !value.TryGetProperty("fields", out var fields) || fields.ValueKind != JsonValueKind.Array
            || fields.GetArrayLength() is < 1 or > 8) return false;
        var unique = new HashSet<string>(StringComparer.Ordinal);
        foreach (var field in fields.EnumerateArray())
        {
            if (!Choice(field, "item", "quantity", "price", "total", "stockCode", "stockName", "unit",
                "discountPercent", "vatPercent", "taxAmount", "discountAmount") || !unique.Add(field.GetString()!)) return false;
        }
        var width = (design.Paper?.WidthMm ?? 210) - (design.Paper?.Margins?.LeftMm ?? DefaultPrintMarginMm)
            - (design.Paper?.Margins?.RightMm ?? DefaultPrintMarginMm);
        var totalMm = total.GetString() == "none" ? 0 : (hasTotalWidth ? totalWidth.GetInt32() : 24);
        return unique.Contains("item") && (!enabled.GetBoolean() || header.GetInt32() + detail.GetInt32() + totalMm <= width);
    }

    private static bool ValidPrintSubreportText(JsonElement value) =>
        value.ValueKind == JsonValueKind.String && value.GetString() is { Length: >= 1 and <= 100 } text &&
        text == text.Trim() && !text.EnumerateRunes().Any(r => Rune.GetUnicodeCategory(r) is
            System.Globalization.UnicodeCategory.Control or System.Globalization.UnicodeCategory.Format or
            System.Globalization.UnicodeCategory.LineSeparator or System.Globalization.UnicodeCategory.ParagraphSeparator);

    private static bool TryReadFulfillmentDetail(JsonElement input, out SalesOrderFulfillmentDetail? detail, bool reservation = false)
    {
        detail = null;
        if (input.ValueKind != JsonValueKind.Object) return false;
        string? title = null, scope = null;
        bool? newPage = null;
        foreach (var property in input.EnumerateObject())
        {
            var value = property.Value;
            switch (property.Name)
            {
                case "title" when title is null && ValidPrintSubreportText(value):
                    title = value.GetString();
                    break;
                case "newPage" when newPage is null && value.ValueKind is JsonValueKind.True or JsonValueKind.False:
                    newPage = value.GetBoolean();
                    break;
                case "scope" when scope is null && Choice(value, "all", reservation ? "reserved" : "outstanding"):
                    scope = value.GetString();
                    break;
                default:
                    return false;
            }
        }
        if (title is null || !newPage.HasValue || scope is null) return false;
        detail = new(title, newPage.Value, scope);
        return true;
    }

    private static bool ValidVatDetail(JsonElement detail)
    {
        if (detail.ValueKind != JsonValueKind.Object || !detail.TryGetProperty("title", out var title) || !ValidPrintSubreportText(title)
            || !detail.TryGetProperty("newPage", out var newPage) || newPage.ValueKind is not (JsonValueKind.True or JsonValueKind.False)) return false;
        if (!detail.TryGetProperty("subBand", out var sub)) return detail.EnumerateObject().Count() == 2;
        return detail.EnumerateObject().Count() == 3 && sub.ValueKind == JsonValueKind.Object && sub.EnumerateObject().Count() == 3
            && sub.TryGetProperty("text", out var text) && ValidPrintSubreportText(text)
            && sub.TryGetProperty("when", out var when) && Choice(when, "always", "hasTax", "zeroTax")
            && sub.TryGetProperty("newPage", out var boundary) && boundary.ValueKind is JsonValueKind.True or JsonValueKind.False;
    }

    private static bool ValidPageBands(JsonElement bands, SalesOrderDesign design)
    {
        if (bands.ValueKind != JsonValueKind.Object) return false;
        var keys = new HashSet<string>(StringComparer.Ordinal);
        var topAvailable = Math.Max(0, (design.Paper?.Margins?.TopMm ?? DefaultPrintMarginMm) - 8);
        var bottomAvailable = Math.Max(0, (design.Paper?.Margins?.BottomMm ?? DefaultPrintMarginMm) - 8);
        var topUsed = 0;
        var bottomUsed = 0;
        foreach (var entry in bands.EnumerateObject())
        {
            if (entry.Name is not ("header" or "footer" or "topMargin" or "bottomMargin") || !keys.Add(entry.Name)) return false;
            var isTop = entry.Name is "header" or "topMargin";
            var available = isTop ? topAvailable : bottomAvailable;
            var band = entry.Value;
            if (band.ValueKind != JsonValueKind.Object || !band.TryGetProperty("heightMm", out var height)
                || !Bounded(height, 4, Math.Min(16, available))
                || !band.TryGetProperty("cells", out var cells) || !ValidPrintBandCells(cells)) return false;
            var hasSub = band.TryGetProperty("subBand", out var subBand);
            var hasPrintOn = band.TryGetProperty("printOn", out var printOn);
            if (band.EnumerateObject().Count() != 2 + (hasSub ? 1 : 0) + (hasPrintOn ? 1 : 0)
                || (hasPrintOn && (entry.Name is not ("header" or "footer") || !Choice(printOn, "withoutReportHeader", "withoutReportFooter", "withoutReportBands")))
                || (hasSub && (entry.Name is not ("header" or "footer") || !ValidPrintSubBand(subBand, 16)))) return false;
            var heightUsed = height.GetInt32() + (hasSub ? subBand.GetProperty("heightMm").GetInt32() : 0);
            if (isTop)
            {
                topUsed += heightUsed;
                if (topUsed > topAvailable) return false;
            }
            else
            {
                bottomUsed += heightUsed;
                if (bottomUsed > bottomAvailable) return false;
            }
        }
        return keys.Count > 0;
    }

    private static bool ValidReportBands(JsonElement bands)
    {
        if (bands.ValueKind != JsonValueKind.Object) return false;
        var keys = new HashSet<string>(StringComparer.Ordinal);
        foreach (var entry in bands.EnumerateObject())
        {
            var band = entry.Value;
            if (entry.Name is not ("header" or "footer") || !keys.Add(entry.Name) || band.ValueKind != JsonValueKind.Object
                || !band.TryGetProperty("heightMm", out var height) || !Bounded(height, 4, 28)
                || !band.TryGetProperty("cells", out var cells) || !ValidPrintBandCells(cells)) return false;
            var hasPageBreak = band.TryGetProperty("newPage", out var newPage);
            var hasSubBand = band.TryGetProperty("subBand", out var subBand);
            var hasBottom = band.TryGetProperty("printAtBottom", out var printAtBottom);
            if (band.EnumerateObject().Count() != 2 + (hasPageBreak ? 1 : 0) + (hasSubBand ? 1 : 0) + (hasBottom ? 1 : 0)
                || (hasBottom && (entry.Name != "footer" || printAtBottom.ValueKind != JsonValueKind.True))
                || (hasPageBreak && (entry.Name != "footer" || newPage.ValueKind != JsonValueKind.True))
                || (hasSubBand && !ValidPrintSubBand(subBand, 28))) return false;
        }
        return keys.Count > 0;
    }

    private static bool ValidPrintSubBand(JsonElement subBand, int maximumHeight) =>
        subBand.ValueKind == JsonValueKind.Object && subBand.EnumerateObject().Count() == 3
        && subBand.TryGetProperty("heightMm", out var height) && Bounded(height, 4, maximumHeight)
        && subBand.TryGetProperty("cells", out var cells) && ValidPrintBandCells(cells)
        && subBand.TryGetProperty("when", out var condition) && Choice(condition, "always", "outstanding", "fulfilled");

    private static bool ValidPrintBandCells(JsonElement cells)
    {
        if (cells.ValueKind != JsonValueKind.Object) return false;
        var slots = new HashSet<string>(StringComparer.Ordinal);
        foreach (var prop in cells.EnumerateObject())
        {
            var cell = prop.Value;
            if (prop.Name is not ("left" or "center" or "right") || !slots.Add(prop.Name)
                || cell.ValueKind != JsonValueKind.Object || !cell.TryGetProperty("source", out var source)) return false;
            if (Choice(source, "text"))
            {
                if (cell.EnumerateObject().Count() != 2 || !cell.TryGetProperty("text", out var label)
                    || label.ValueKind != JsonValueKind.String || label.GetString() is not { Length: <= 64 } text || !ValidRunningFooter(text)) return false;
            }
            else if (cell.EnumerateObject().Count() != 1 || !Choice(source, "documentNo", "documentDate", "customer", "company")) return false;
        }
        return slots.Count > 0;
    }

    private static bool ValidNamedPrintStyles(SalesOrderDesign design)
    {
        var ids = new HashSet<string>(StringComparer.Ordinal);
        var names = new HashSet<string>(StringComparer.Ordinal);
        if (design.NamedStyles is { } styles)
        {
            if (styles.ValueKind != JsonValueKind.Array || styles.GetArrayLength() is < 1 or > 16) return false;
            foreach (var item in styles.EnumerateArray())
            {
                if (item.ValueKind != JsonValueKind.Object) return false;
                var keys = new HashSet<string>(StringComparer.Ordinal);
                foreach (var entry in item.EnumerateObject())
                    if (!keys.Add(entry.Name) || entry.Name is not ("id" or "name" or "style")) return false;
                if (keys.Count != 3 || item.GetProperty("id").ValueKind != JsonValueKind.String
                    || item.GetProperty("id").GetString() is not { } id
                    || !Enumerable.Range(1, 16).Any(n => id == "style-" + n.ToString(System.Globalization.CultureInfo.InvariantCulture))
                    || !ids.Add(id) || item.GetProperty("name").ValueKind != JsonValueKind.String
                    || item.GetProperty("name").GetString() is not { Length: >= 1 and <= 48 } name
                    || name != name.Trim() || name.Any(c => char.IsControl(c) || c is '\u2028' or '\u2029')
                    || !names.Add(name) || !ValidRowStyle(item.GetProperty("style"), document: true)) return false;
            }
        }
        if (design.StyleLinks is not { } links) return true;
        if (links.ValueKind != JsonValueKind.Object) return false;
        var fields = new HashSet<string>(StringComparer.Ordinal);
        foreach (var entry in links.EnumerateObject())
        {
            if (!fields.Add(entry.Name) || entry.Name == "copyStatus"
                || (!SalesOrderPageDesignFields.Contains(entry.Name) && design.TextBoxes?.Any(box => box.Id == entry.Name) != true)
                || entry.Value.ValueKind != JsonValueKind.String
                || entry.Value.GetString() is not { } styleId || !ids.Contains(styleId)) return false;
        }
        return fields.Count != 0;
    }

    private static bool QuarterUnit(JsonElement value, int min, int max) =>
        value.ValueKind == JsonValueKind.Number && value.TryGetDecimal(out var number) &&
        number >= min && number <= max && number * 4 == decimal.Truncate(number * 4);

    private static bool ValidRowsLayout(JsonElement layout, string[] columns)
    {
        if (layout.ValueKind != JsonValueKind.Object) return false;
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var x = 0;
        var width = 0;
        foreach (var property in layout.EnumerateObject())
        {
            var value = property.Value;
            if (!seen.Add(property.Name)) return false;
            switch (property.Name)
            {
                case "x" when Bounded(value, 0, 70): x = value.GetInt32(); break;
                case "width" when Bounded(value, 30, 100): width = value.GetInt32(); break;
                case "offsetMm" when Bounded(value, 0, 40): break;
                case "headerMm" or "bodyMm" when Bounded(value, 4, 25): break;
                case "repeatHeader" when value.ValueKind is JsonValueKind.True or JsonValueKind.False: break;
                case "table" or "header" or "body" when ValidRowStyle(value): break;
                case "freeBand" when ValidFreeRowBand(value, layout.TryGetProperty("headerMm", out var headerMm) && Bounded(headerMm, 4, 25) ? headerMm.GetInt32() : 0): break;
                case "weights" or "headers" or "cells":
                    if (value.ValueKind != JsonValueKind.Object) return false;
                    var keys = new HashSet<string>(StringComparer.Ordinal);
                    foreach (var entry in value.EnumerateObject())
                    {
                        if (!keys.Add(entry.Name) || !columns.Contains(entry.Name, StringComparer.Ordinal)) return false;
                        if (property.Name == "weights" ? !Bounded(entry.Value, 1, 100)
                            : !ValidRowStyle(entry.Value, property.Name, entry.Name)) return false;
                    }
                    break;
                default: return false;
            }
        }
        return x + width <= 100 && new[] { "x", "width", "offsetMm", "headerMm", "bodyMm", "repeatHeader" }.All(seen.Contains);
    }


    internal static bool ValidFreeRowBand(JsonElement band, int headerHeightMm = 0)
    {
        if (band.ValueKind != JsonValueKind.Object) return false;
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var heightMm = 0;
        var fields = default(JsonElement);
        var headers = default(JsonElement);
        foreach (var property in band.EnumerateObject())
        {
            if (!seen.Add(property.Name)) return false;
            switch (property.Name)
            {
                case "heightMm" when Bounded(property.Value, 4, 80):
                    heightMm = property.Value.GetInt32();
                    break;
                case "returnToStandard" when property.Value.ValueKind == JsonValueKind.True:
                    break;
                case "fields" when property.Value.ValueKind == JsonValueKind.Object:
                    fields = property.Value;
                    break;
                case "headerFields" when property.Value.ValueKind == JsonValueKind.Object:
                    headers = property.Value;
                    break;
                default:
                    return false;
            }
        }
        if (heightMm == 0 || fields.ValueKind != JsonValueKind.Object) return false;
        var keys = new HashSet<string>(StringComparer.Ordinal);
        foreach (var field in fields.EnumerateObject())
        {
            // The free band has its own palette. In particular, the description can be
            // placed independently without enabling another column in the legacy table.
            if (!keys.Add(field.Name) ||
                (field.Name != "description" && !SalesOrderDesignColumns.Contains(field.Name)) ||
                !ValidFreeRowField(field.Value, heightMm)) return false;
        }
        if (headers.ValueKind != JsonValueKind.Undefined)
        {
            if (headerHeightMm is < 4 or > 25) return false;
            var headerKeys = new HashSet<string>(StringComparer.Ordinal);
            foreach (var header in headers.EnumerateObject())
                if (!keys.Contains(header.Name) || !headerKeys.Add(header.Name) ||
                    !ValidFreeRowField(header.Value, headerHeightMm)) return false;
        }
        return true;
    }

    private static bool ValidFreeRowField(JsonElement field, int heightMm)
    {
        if (field.ValueKind != JsonValueKind.Object) return false;
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var x = 0;
        var y = 0;
        var width = 0;
        var height = 0;
        foreach (var property in field.EnumerateObject())
        {
            var value = property.Value;
            if (!seen.Add(property.Name)) return false;
            switch (property.Name)
            {
                case "x" when Bounded(value, 0, 100): x = value.GetInt32(); break;
                case "width" when Bounded(value, 1, 100): width = value.GetInt32(); break;
                case "y" when Bounded(value, 0, 79): y = value.GetInt32(); break;
                case "height" when Bounded(value, 1, 80): height = value.GetInt32(); break;
                case "style" when ValidRowStyle(value): break;
                default: return false;
            }
        }
        return width > 0 && height > 0 && seen.Contains("x") && seen.Contains("y")
            && x + width <= 100 && y + height <= heightMm;
    }

    private static bool Bounded(JsonElement value, int min, int max) =>
        value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number) && number >= min && number <= max;

    private static bool Choice(JsonElement value, params string[] choices) =>
        value.ValueKind == JsonValueKind.String && choices.Contains(value.GetString(), StringComparer.Ordinal);

    private static bool PrintColor(JsonElement value) =>
        value.ValueKind == JsonValueKind.String && value.GetString() is { Length: 7 } color
        && color[0] == '#' && color.Skip(1).All(Uri.IsHexDigit);

    private static bool ValidRowStyle(JsonElement style, string? part = null, string? key = null, bool document = false)
    {
        if (style.ValueKind != JsonValueKind.Object) return false;
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var entry in style.EnumerateObject())
        {
            var value = entry.Value;
            if (!seen.Add(entry.Name)) return false;
            var valid = entry.Name switch
            {
                "font" => Choice(value, "Arial", "Segoe UI", "Calibri", "Georgia", "Times New Roman", "Courier New"),
                "fontPt" => document ? QuarterUnit(value, 6, 32) : Bounded(value, 6, 32),
                "paddingTopMm" or "paddingRightMm" or "paddingBottomMm" or "paddingLeftMm" => document && QuarterUnit(value, 0, 12),
                "color" or "background" or "borderColor" => PrintColor(value),
                "align" => Choice(value, "left", "center", "right"),
                "vertical" => Choice(value, "top", "middle", "bottom"),
                "paddingMm" => Bounded(value, 0, 12),
                "edges" => value.ValueKind == JsonValueKind.Array && value.GetArrayLength() <= 4
                    && value.EnumerateArray().All(edge => Choice(edge, "top", "right", "bottom", "left"))
                    && value.EnumerateArray().Select(edge => edge.GetString()).Distinct(StringComparer.Ordinal).Count() == value.GetArrayLength(),
                "borderPt" => Bounded(value, 1, 6),
                "borderStyle" => Choice(value, "solid", "dashed", "dotted"),
                "wrap" => value.ValueKind is JsonValueKind.True or JsonValueKind.False,
                "caption" => part == "headers" && value.ValueKind == JsonValueKind.String
                    && value.GetString() is { Length: <= 64 } caption && caption == caption.Trim(),
                "format" => part == "cells" && (Choice(value, "auto")
                    || (key is not ("item" or "stockCode" or "stockName" or "unit") && Choice(value, "number", "currency"))),
                "source" => part == "cells" && key is not null && !RequiredSalesOrderDesignColumns.Contains(key)
                    && value.ValueKind == JsonValueKind.String && value.GetString() is { } source
                    && SalesOrderDesignColumns.Contains(source) && !RequiredSalesOrderDesignColumns.Contains(source),
                _ => false
            };
            if (!valid) return false;
        }
        return true;
    }

    private static readonly HashSet<string> ReportPageBreakSections = new(StringComparer.Ordinal) { "rows", "totals", "footer" };

    private static bool TryReadKeys(JsonElement input, HashSet<string> allowed, out string[]? keys)
    {
        keys = null;
        if (input.ValueKind != JsonValueKind.Array || input.GetArrayLength() > allowed.Count) return false;
        var values = new List<string>();
        foreach (var entry in input.EnumerateArray())
        {
            if (entry.ValueKind != JsonValueKind.String || entry.GetString() is not { } value || !allowed.Contains(value))
                return false;
            values.Add(value);
        }
        keys = values.ToArray();
        return true;
    }

    private const int MaxToolboxComponents = 12;
    private const int MaxToolboxImageLength = 100_000;
    private const int MaxToolboxImageTotalLength = 200_000;
    private const int MaxToolboxImageDimension = 2048;

    private static bool TryReadToolbox(JsonElement input, out SalesOrderToolboxItem[]? toolbox)
    {
        toolbox = null;
        if (input.ValueKind != JsonValueKind.Array || input.GetArrayLength() > MaxToolboxComponents) return false;
        var result = new List<SalesOrderToolboxItem>();
        var ids = new HashSet<string>(StringComparer.Ordinal);
        var imageTotalLength = 0;
        foreach (var item in input.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) return false;
            var names = new HashSet<string>(StringComparer.Ordinal);
            string? id = null, type = null, source = null, dataUrl = null;
            string? text = null;
            int? columns = null, rows = null, gapXmm = null, gapYmm = null, fontPt = null;
            SalesOrderFieldPosition? position = null;
            string[][]? cells = null, bindings = null;
            int[][]? cellWidths = null;
            JsonElement[][]? cellStyles = null;
            SalesOrderRichTextRun[]? runs = null;
            string[]? members = null;
            bool? border = null;
            string? fill = null, groupBy = null, measure = null, color = null, target = null, currency = null;
            int? maxCategories = null, pointLimit = null, rowLimit = null, columnLimit = null;
            bool? highlights = null, showTotals = null;
            string? rowBy = null;
            foreach (var property in item.EnumerateObject())
            {
                if (!names.Add(property.Name)) return false;
                var value = property.Value;
                switch (property.Name)
                {
                    case "id" when value.ValueKind == JsonValueKind.String:
                        id = value.GetString();
                        break;
                    case "type" when value.ValueKind == JsonValueKind.String:
                        type = value.GetString();
                        break;
                    case "source" when value.ValueKind == JsonValueKind.String:
                        source = value.GetString();
                        break;
                    case "dataUrl" when value.ValueKind == JsonValueKind.String:
                        dataUrl = value.GetString();
                        break;
                    case "position" when TryReadPrecisePosition(value, out var rect):
                        position = rect;
                        break;
                    case "bindings" when TryReadToolboxCells(value, out bindings):
                        break;
                    case "cellStyles" when TryReadToolboxCellStyles(value, out cellStyles):
                        break;
                    case "cellWidths" when TryReadToolboxCellWidths(value, out cellWidths):
                        break;
                    case "cells" when TryReadToolboxCells(value, out cells):
                        break;
                    case "runs" when TryReadRichTextRuns(value, out runs):
                        break;
                    case "members" when TryReadPrintPanelMembers(value, out members):
                        break;
                    case "border" when value.ValueKind is JsonValueKind.True or JsonValueKind.False:
                        border = value.GetBoolean();
                        break;
                    case "fill" when PrintColor(value):
                        fill = value.GetString();
                        break;
                    case "groupBy" when Choice(value, "stockCode", "unit"):
                        groupBy = value.GetString();
                        break;
                    case "measure" when Choice(value, "gross", "lineCount", "grandTotal", "subtotal", "tax"):
                        measure = value.GetString();
                        break;
                    case "maxCategories" when value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var categoryCount) && categoryCount is >= 3 and <= 8:
                        maxCategories = categoryCount;
                        break;
                    case "color" when PrintColor(value):
                        color = value.GetString();
                        break;
                    case "pointLimit" when value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var points) && points is >= 5 and <= 60:
                        pointLimit = points;
                        break;
                    case "highlights" when value.ValueKind is JsonValueKind.True or JsonValueKind.False:
                        highlights = value.GetBoolean();
                        break;
                    case "rowBy" when Choice(value, "stockCode", "unit"):
                        rowBy = value.GetString();
                        break;
                    case "rowLimit" when value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var rowCount) && rowCount is >= 3 and <= 10:
                        rowLimit = rowCount;
                        break;
                    case "columnLimit" when value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var columnCount) && columnCount is >= 2 and <= 6:
                        columnLimit = columnCount;
                        break;
                    case "showTotals" when value.ValueKind is JsonValueKind.True or JsonValueKind.False:
                        showTotals = value.GetBoolean();
                        break;
                    case "target" when value.ValueKind == JsonValueKind.String && value.GetString() is { Length: >= 1 and <= 16 } threshold
                        && threshold[0] != '-' && threshold != "0" && ValidFormulaVisibilityThreshold(threshold):
                        target = threshold;
                        break;
                    case "currency" when value.ValueKind == JsonValueKind.String && value.GetString() is { Length: 3 } currencyCode
                        && currencyCode.AsSpan().IndexOfAnyExceptInRange('A', 'Z') == -1:
                        currency = currencyCode;
                        break;
                    case "columns" when value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var columnsValue) && columnsValue is >= 4 and <= 32:
                        columns = columnsValue;
                        break;
                    case "rows" when value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var rowsValue) && rowsValue is >= 1 and <= 4:
                        rows = rowsValue;
                        break;
                    case "gapXmm" when value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var gapXValue) && gapXValue is >= 0 and <= 4:
                        gapXmm = gapXValue;
                        break;
                    case "gapYmm" when value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var gapYValue) && gapYValue is >= 0 and <= 4:
                        gapYmm = gapYValue;
                        break;
                    case "fontPt" when value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var fontValue) && fontValue is >= 6 and <= 20:
                        fontPt = fontValue;
                        break;
                    case "text" when value.ValueKind == JsonValueKind.String && value.GetString() is { Length: <= 128 } combText
                        && !combText.Any(c => char.IsControl(c) || c is '\u2028' or '\u2029'):
                        text = combText;
                        break;
                    default:
                        return false;
                }
            }
            if (id is null || !id.StartsWith("tool-", StringComparison.Ordinal)
                || !int.TryParse(id.AsSpan(5), out var number) || number is < 1 or > MaxToolboxComponents
                || id != $"tool-{number}" || !ids.Add(id) || type is null || position is null) return false;
            var valid = type switch
            {
                "table" => cells is not null && source is null && dataUrl is null,
                "picture" => cells is null && (source switch
                {
                    "logo" or "image" => dataUrl is null ? source == "logo"
                        : dataUrl.Length <= MaxToolboxImageTotalLength - imageTotalLength && ValidToolboxImage(dataUrl),
                    _ => false,
                }),
                "check" => source is "project" or "hasLines" or "delivered" && cells is null && dataUrl is null,
                "barcode" => source is "documentNo" or "firstStockCode" && cells is null && dataUrl is null,
                "pageInfo" => source is "page" or "pageTotal" or "total" && cells is null && dataUrl is null,
                "characterComb" => cells is null && dataUrl is null && columns.HasValue && rows.HasValue
                    && gapXmm.HasValue && gapYmm.HasValue && fontPt.HasValue
                    && (source == "text" ? text is not null : source is "documentNo" or "firstStockCode" && text is null),
                "richText" => source is null && cells is null && dataUrl is null && runs is not null,
                "panel" => source is null && cells is null && dataUrl is null && members is not null && border.HasValue,
                "chart" => source is null && cells is null && dataUrl is null && groupBy is not null
                    && measure is "gross" or "lineCount" && maxCategories.HasValue,
                "gauge" => source is null && cells is null && dataUrl is null && measure is "grandTotal" or "subtotal"
                    && target is not null && currency is not null,
                "sparkline" => source is null && cells is null && dataUrl is null && measure is "gross" or "tax"
                    && pointLimit.HasValue && highlights.HasValue,
                "crossTab" => source is null && cells is null && dataUrl is null && rowBy is not null && measure is "gross" or "lineCount"
                    && rowLimit.HasValue && columnLimit.HasValue && showTotals.HasValue,
                _ => false,
            };
            if (type != "characterComb" && (text is not null || columns.HasValue || rows.HasValue || gapXmm.HasValue || gapYmm.HasValue || fontPt.HasValue)) return false;
            if (type != "richText" && runs is not null) return false;
            if (type != "panel" && (members is not null || border.HasValue || fill is not null)) return false;
            if (type != "chart" && (groupBy is not null || maxCategories.HasValue)) return false;
            if (type != "gauge" && (target is not null || currency is not null)) return false;
            if (type != "sparkline" && (pointLimit.HasValue || highlights.HasValue)) return false;
            if (type != "crossTab" && (rowBy is not null || rowLimit.HasValue || columnLimit.HasValue || showTotals.HasValue)) return false;
            if (type is not ("chart" or "gauge" or "sparkline") && color is not null) return false;
            if (type is not ("chart" or "gauge" or "sparkline" or "crossTab") && measure is not null) return false;
            if (!valid || bindings is not null && (type != "table" || cells is null || cells.Length != bindings.Length
                || bindings.Where((row, index) => row.Length != cells[index].Length
                    || row.Any(field => field.Length > 0 && !PrintDataFields.Contains(field))).Any())) return false;
            if (cellWidths is not null && (type != "table" || cells is null || cells.Length != cellWidths.Length
                || cellWidths.Where((row, index) => row.Length != cells[index].Length).Any())) return false;
            if (cellWidths is null && cells is not null && cells.Any(row => row.Length != cells[0].Length)) return false;
            if (cellStyles is not null && (type != "table" || cells is null || cells.Length != cellStyles.Length
                || cellStyles.Where((row, index) => row.Length != cells[index].Length).Any())) return false;
            imageTotalLength += dataUrl?.Length ?? 0;
            result.Add(new(id, type, position, source, cells, dataUrl, bindings, cellWidths, cellStyles,
                columns, rows, gapXmm, gapYmm, fontPt, text, runs, members, border, fill, groupBy, measure, maxCategories, color, target, currency,
                pointLimit, highlights, rowBy, rowLimit, columnLimit, showTotals));
        }
        toolbox = result.ToArray();
        return true;
    }

    private static bool TryReadPrintPanelMembers(JsonElement input, out string[]? members)
    {
        members = null;
        if (input.ValueKind != JsonValueKind.Array || input.GetArrayLength() > 12) return false;
        var values = new List<string>(input.GetArrayLength());
        foreach (var member in input.EnumerateArray())
        {
            if (member.ValueKind != JsonValueKind.String || member.GetString() is not { } id
                || !(ValidMemberId(id, "text-", MaxPrintTextBoxes) || ValidMemberId(id, "tool-", MaxToolboxComponents))) return false;
            values.Add(id);
        }
        members = values.ToArray();
        return true;

        static bool ValidMemberId(string id, string prefix, int max) => id.Length is 6 or 7
            && id.StartsWith(prefix, StringComparison.Ordinal) && int.TryParse(id.AsSpan(prefix.Length), out var number)
            && number >= 1 && number <= max && id == prefix + number.ToString(System.Globalization.CultureInfo.InvariantCulture);
    }

    private static bool ValidPrintPanelMembership(SalesOrderToolboxItem[] tools, SalesOrderPrintTextBox[]? textBoxes)
    {
        if (!tools.Any(tool => tool.Type == "panel")) return true;
        var eligible = new Dictionary<string, SalesOrderFieldPosition>(StringComparer.Ordinal);
        foreach (var tool in tools)
            if (tool.Type is not ("panel" or "pageInfo" or "crossTab")) eligible.Add(tool.Id, tool.Position);
        foreach (var box in textBoxes ?? []) eligible.Add(box.Id, box.Position);
        var used = new HashSet<string>(StringComparer.Ordinal);
        const decimal tolerance = 0.00001m;
        foreach (var panel in tools.Where(tool => tool.Type == "panel"))
        {
            if (panel.Members is null) return false;
            foreach (var id in panel.Members)
            {
                if (!eligible.TryGetValue(id, out var member) || !used.Add(id)) return false;
                var boundary = panel.Position;
                if (member.X < boundary.X - tolerance || member.Y < boundary.Y - tolerance
                    || member.X + member.Width > boundary.X + boundary.Width + tolerance
                    || member.Y + member.Height > boundary.Y + boundary.Height + tolerance) return false;
            }
        }
        return true;
    }

    private static bool TryReadRichTextRuns(JsonElement input, out SalesOrderRichTextRun[]? runs)
    {
        runs = null;
        if (input.ValueKind != JsonValueKind.Array || input.GetArrayLength() is < 1 or > 24) return false;
        var parsed = new List<SalesOrderRichTextRun>(input.GetArrayLength());
        var length = 0;
        foreach (var item in input.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) return false;
            string? text = null, color = null;
            bool? bold = null, italic = null, underline = null;
            foreach (var property in item.EnumerateObject())
            {
                var value = property.Value;
                switch (property.Name)
                {
                    case "text" when text is null && value.ValueKind == JsonValueKind.String && value.GetString() is { Length: <= 240 } content
                        && !content.Any(c => (char.IsControl(c) && c != '\n') || c is '\u2028' or '\u2029'):
                        text = content;
                        break;
                    case "bold" when bold is null && value.ValueKind == JsonValueKind.True:
                        bold = true;
                        break;
                    case "italic" when italic is null && value.ValueKind == JsonValueKind.True:
                        italic = true;
                        break;
                    case "underline" when underline is null && value.ValueKind == JsonValueKind.True:
                        underline = true;
                        break;
                    case "color" when color is null && PrintColor(value):
                        color = value.GetString();
                        break;
                    default:
                        return false;
                }
            }
            if (text is null || (length += text.Length) > 2000) return false;
            parsed.Add(new(text, bold, italic, underline, color));
        }
        runs = parsed.ToArray();
        return true;
    }

    private static bool TryReadToolboxCells(JsonElement input, out string[][]? cells)
    {
        cells = null;
        if (input.ValueKind != JsonValueKind.Array || input.GetArrayLength() is < 1 or > 4) return false;
        var rows = new List<string[]>();
        foreach (var row in input.EnumerateArray())
        {
            if (row.ValueKind != JsonValueKind.Array || row.GetArrayLength() is < 1 or > 4) return false;
            var values = new List<string>(row.GetArrayLength());
            foreach (var cell in row.EnumerateArray())
            {
                if (cell.ValueKind != JsonValueKind.String || cell.GetString() is not { Length: <= 60 } text
                    || text.Any(ch => char.IsControl(ch) || ch is '\u2028' or '\u2029')) return false;
                values.Add(text);
            }
            rows.Add(values.ToArray());
        }
        cells = rows.ToArray();
        return true;
    }

    private static bool TryReadToolboxCellStyles(JsonElement input, out JsonElement[][]? cellStyles)
    {
        cellStyles = null;
        if (input.ValueKind != JsonValueKind.Array || input.GetArrayLength() is < 1 or > 4) return false;
        var rows = new List<JsonElement[]>();
        foreach (var row in input.EnumerateArray())
        {
            if (row.ValueKind != JsonValueKind.Array || row.GetArrayLength() is < 1 or > 4) return false;
            var values = new List<JsonElement>(row.GetArrayLength());
            foreach (var cell in row.EnumerateArray())
            {
                if (cell.ValueKind != JsonValueKind.Null && !ValidRowStyle(cell, document: true)) return false;
                values.Add(cell.Clone());
            }
            rows.Add(values.ToArray());
        }
        cellStyles = rows.ToArray();
        return true;
    }

    private const int PrintTableWidthUnits = 1000;
    private const int MinimumPrintCellUnits = 50;

    private static bool TryReadToolboxCellWidths(JsonElement input, out int[][]? cellWidths)
    {
        cellWidths = null;
        if (input.ValueKind != JsonValueKind.Array || input.GetArrayLength() is < 1 or > 4) return false;
        var rows = new List<int[]>();
        foreach (var row in input.EnumerateArray())
        {
            if (row.ValueKind != JsonValueKind.Array || row.GetArrayLength() is < 1 or > 4) return false;
            var values = new List<int>(row.GetArrayLength());
            foreach (var cell in row.EnumerateArray())
            {
                if (cell.ValueKind != JsonValueKind.Number || !cell.TryGetInt32(out var width)
                    || width is < MinimumPrintCellUnits or > PrintTableWidthUnits) return false;
                values.Add(width);
            }
            if (values.Sum() != PrintTableWidthUnits) return false;
            rows.Add(values.ToArray());
        }
        cellWidths = rows.ToArray();
        return true;
    }

    private static bool ValidToolboxImage(string dataUrl)
    {
        const string pngPrefix = "data:image/png;base64,";
        const string jpegPrefix = "data:image/jpeg;base64,";
        if (dataUrl.Length > MaxToolboxImageLength) return false;
        var png = dataUrl.StartsWith(pngPrefix, StringComparison.Ordinal);
        var jpeg = dataUrl.StartsWith(jpegPrefix, StringComparison.Ordinal);
        if (!png && !jpeg) return false;
        var encoded = dataUrl.AsSpan(png ? pngPrefix.Length : jpegPrefix.Length);
        if (encoded.IsEmpty || encoded.Length % 4 != 0) return false;
        var buffer = new byte[encoded.Length / 4 * 3];
        if (!Convert.TryFromBase64Chars(encoded, buffer, out var count)
            || !encoded.SequenceEqual(Convert.ToBase64String(buffer, 0, count))) return false;
        var data = buffer.AsSpan(0, count);
        return png ? ValidToolboxPng(data) : ValidToolboxJpeg(data);
    }

    private static bool ValidToolboxPng(ReadOnlySpan<byte> data)
    {
        if (data.Length < 57 || !data[..8].SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })
            || BinaryPrimitives.ReadUInt32BigEndian(data[8..]) != 13 || !data[12..16].SequenceEqual("IHDR"u8)
            || BinaryPrimitives.ReadUInt32BigEndian(data[16..]) is < 1 or > MaxToolboxImageDimension
            || BinaryPrimitives.ReadUInt32BigEndian(data[20..]) is < 1 or > MaxToolboxImageDimension) return false;
        var hasData = false;
        for (var offset = 33; offset <= data.Length - 12;)
        {
            var length = BinaryPrimitives.ReadUInt32BigEndian(data[offset..]);
            if (length > data.Length - offset - 12) return false;
            var chunk = data.Slice(offset + 4, 4);
            offset += (int)length + 12; // Include the length, name and CRC.
            if (chunk.SequenceEqual("IDAT"u8) && length > 0) hasData = true;
            else if (chunk.SequenceEqual("IEND"u8)) return hasData && length == 0 && offset == data.Length;
        }
        return false;
    }

    private static bool ValidToolboxJpeg(ReadOnlySpan<byte> data)
    {
        if (data.Length < 20 || data[0] != 0xff || data[1] != 0xd8 || data[^2] != 0xff || data[^1] != 0xd9) return false;
        var hasFrame = false;
        for (var offset = 2; offset < data.Length - 2;)
        {
            if (data[offset++] != 0xff) return false;
            while (offset < data.Length && data[offset] == 0xff) offset++;
            if (offset >= data.Length - 4) return false;
            var marker = data[offset++];
            var length = BinaryPrimitives.ReadUInt16BigEndian(data[offset..]);
            if (length < 2 || length > data.Length - offset - 2) return false;
            if (marker is 0xc0 or 0xc1 or 0xc2 or 0xc3 or 0xc5 or 0xc6 or 0xc7 or 0xc9 or 0xca or 0xcb or 0xcd or 0xce or 0xcf)
            {
                if (hasFrame || length < 11
                    || BinaryPrimitives.ReadUInt16BigEndian(data[(offset + 3)..]) is < 1 or > MaxToolboxImageDimension
                    || BinaryPrimitives.ReadUInt16BigEndian(data[(offset + 5)..]) is < 1 or > MaxToolboxImageDimension)
                    return false;
                hasFrame = true;
            }
            if (marker == 0xda) return hasFrame && length >= 6 && offset + length < data.Length - 2;
            offset += length;
        }
        return false;
    }

    private static bool TryReadTextBoxes(JsonElement input, out SalesOrderPrintTextBox[]? boxes)
    {
        boxes = null;
        if (input.ValueKind != JsonValueKind.Array || input.GetArrayLength() > MaxPrintTextBoxes) return false;
        var parsed = new List<SalesOrderPrintTextBox>();
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var item in input.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) return false;
            string? id = null, text = null, calculation = null, binding = null, formulaId = null;
            SalesOrderPrintFormula? formula = null;
            bool? fitText = null;
            string? autoHeight = null;
            SalesOrderFieldPosition? position = null;
            foreach (var property in item.EnumerateObject())
            {
                switch (property.Name)
                {
                    case "id" when id is null && property.Value.ValueKind == JsonValueKind.String:
                        id = property.Value.GetString();
                        break;
                    case "text" when text is null && property.Value.ValueKind == JsonValueKind.String:
                        text = property.Value.GetString();
                        break;
                    case "autoHeight" when autoHeight is null && Choice(property.Value, "grow", "shrink", "both"):
                        autoHeight = property.Value.GetString();
                        break;
                    case "fitText" when fitText is null && property.Value.ValueKind == JsonValueKind.True:
                        fitText = true;
                        break;
                    case "binding" when binding is null && property.Value.ValueKind == JsonValueKind.String
                        && property.Value.GetString() is { } field && PrintDataFields.Contains(field):
                        binding = field;
                        break;
                    case "calculation" when calculation is null && property.Value.ValueKind == JsonValueKind.String
                        && property.Value.GetString() is "lineCount" or "uniqueStockCount" or "grossLineSum" or "grossLineAverage":
                        calculation = property.Value.GetString();
                        break;
                    case "formula" when formula is null && TryReadPrintFormula(property.Value, out var parsedFormula):
                        formula = parsedFormula;
                        break;
                    case "formulaId" when formulaId is null && property.Value.ValueKind == JsonValueKind.String
                        && property.Value.GetString() is { } reference && IsSharedPrintFormulaId(reference):
                        formulaId = reference;
                        break;
                    case "position" when position is null && TryReadPrecisePosition(property.Value, out var rect):
                        position = rect;
                        break;
                    default:
                        return false;
                }
            }
            if (id is null || !id.StartsWith("text-", StringComparison.Ordinal)
                || !int.TryParse(id.AsSpan(5), out var number) || number is < 1 or > MaxPrintTextBoxes
                || id != $"text-{number}" || !ids.Add(id) || text is null || text.Length > MaxPrintTextLength
                || text.Any(c => char.IsControl(c) || c is '\u2028' or '\u2029') || position is null
                || (calculation is not null && binding is not null)
                || (formula is not null && (calculation is not null || binding is not null))
                || (formulaId is not null && (calculation is not null || binding is not null || formula is not null))) return false;
            if (fitText is true && autoHeight is not null) return false;
            parsed.Add(new(id, text, position, calculation, binding, formula, formulaId, fitText, autoHeight));
        }
        boxes = parsed.ToArray();
        return true;
    }

    private static bool IsSharedPrintFormulaId(string id) =>
        id.Length is >= 6 and <= 11 && id.StartsWith("calc-", StringComparison.Ordinal)
        && id[5] is >= '1' and <= '9' && id.AsSpan(6).IndexOfAnyExceptInRange('0', '9') == -1;

    private static bool TryReadSharedPrintFormulas(JsonElement input, out SalesOrderSharedPrintFormula[]? formulas)
    {
        formulas = null;
        if (input.ValueKind != JsonValueKind.Array || input.GetArrayLength() > 24) return false;
        var items = new List<SalesOrderSharedPrintFormula>(input.GetArrayLength());
        var ids = new HashSet<string>(StringComparer.Ordinal);
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var item in input.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) return false;
            string? id = null, name = null;
            SalesOrderPrintFormula? formula = null;
            foreach (var entry in item.EnumerateObject())
            {
                switch (entry.Name)
                {
                    case "id" when id is null && entry.Value.ValueKind == JsonValueKind.String
                        && entry.Value.GetString() is { } key && IsSharedPrintFormulaId(key) && ids.Add(key):
                        id = key;
                        break;
                    case "name" when name is null && entry.Value.ValueKind == JsonValueKind.String
                        && entry.Value.GetString() is { Length: >= 1 and <= 80 } label && label == label.Trim()
                        && label[0] != '\uFEFF' && label[^1] != '\uFEFF'
                        && !label.Any(c => char.IsControl(c) || c is '\u2028' or '\u2029') && names.Add(label):
                        name = label;
                        break;
                    case "formula" when formula is null && TryReadPrintFormula(entry.Value, out formula):
                        break;
                    default:
                        return false;
                }
            }
            if (id is null || name is null || formula is null) return false;
            items.Add(new(id, name, formula));
        }
        formulas = items.ToArray();
        return true;
    }

    private static bool TryReadPrintFormula(JsonElement input, out SalesOrderPrintFormula? formula)
    {
        formula = null;
        if (input.ValueKind != JsonValueKind.Object) return false;
        string? left = null, operation = null, right = null;
        foreach (var entry in input.EnumerateObject())
        {
            if (entry.Value.ValueKind != JsonValueKind.String) return false;
            var value = entry.Value.GetString();
            switch (entry.Name)
            {
                case "left" when left is null && IsPrintFormulaOperand(value): left = value; break;
                case "operation" when operation is null && value is "add" or "subtract" or "percent": operation = value; break;
                case "right" when right is null && IsPrintFormulaOperand(value): right = value; break;
                default: return false;
            }
        }
        if (left is null || operation is null || right is null) return false;
        formula = new(left, operation, right);
        return true;
    }

    private static bool IsPrintFormulaOperand(string? value) => value is "subtotal" or "discountTotal" or "taxTotal" or "grandTotal";

    private static bool TryReadPrecisePosition(JsonElement input, out SalesOrderFieldPosition position)
    {
        position = default!;
        if (input.ValueKind != JsonValueKind.Object) return false;
        var dimensions = new Dictionary<string, decimal>(StringComparer.Ordinal);
        foreach (var entry in input.EnumerateObject())
        {
            if (!PositionKeys.Contains(entry.Name) || entry.Value.ValueKind != JsonValueKind.Number
                || !entry.Value.TryGetDecimal(out var value) || value is < 0 or > 100
                || decimal.Round(value, 4) != value || !dimensions.TryAdd(entry.Name, value)) return false;
        }
        if (dimensions.Count != 4) return false;
        position = new(dimensions["x"], dimensions["y"], dimensions["width"], dimensions["height"]);
        return true;
    }

    private static bool TryReadPositions(JsonElement input, HashSet<string> allowed, out Dictionary<string, SalesOrderFieldPosition>? positions,
        bool precise = false)
    {
        positions = null;
        if (input.ValueKind != JsonValueKind.Object) return false;
        var parsed = new Dictionary<string, SalesOrderFieldPosition>();
        foreach (var property in input.EnumerateObject())
        {
            if (!allowed.Contains(property.Name) || parsed.ContainsKey(property.Name)) return false;
            if (precise)
            {
                if (!TryReadPrecisePosition(property.Value, out var box)) return false;
                parsed.Add(property.Name, box);
            }
            else
            {
                if (!TryReadExactIntegers(property.Value, PositionKeys, out var dimensions)) return false;
                parsed.Add(property.Name, new(dimensions["x"], dimensions["y"], dimensions["width"], dimensions["height"]));
            }
        }
        positions = parsed;
        return true;
    }

    private static bool TryReadPaper(JsonElement input, out SalesOrderPaper? paper)
    {
        paper = null;
        if (input.ValueKind != JsonValueKind.Object) return false;
        int? width = null, height = null;
        SalesOrderPaperMargins? margins = null;
        foreach (var property in input.EnumerateObject())
        {
            switch (property.Name)
            {
                case "widthMm" when width is null && property.Value.ValueKind == JsonValueKind.Number && property.Value.TryGetInt32(out var w):
                    width = w;
                    break;
                case "heightMm" when height is null && property.Value.ValueKind == JsonValueKind.Number && property.Value.TryGetInt32(out var h):
                    height = h;
                    break;
                case "margins" when margins is null && TryReadExactIntegers(property.Value, PaperMarginKeys, out var sides):
                    margins = new(sides["topMm"], sides["rightMm"], sides["bottomMm"], sides["leftMm"]);
                    break;
                default:
                    return false;
            }
        }
        if (width is not { } widthMm || height is not { } heightMm) return false;
        paper = new(widthMm, heightMm, margins);
        return true;
    }

    private static bool TryReadExactIntegers(JsonElement input, HashSet<string> allowed, out Dictionary<string, int> values)
    {
        values = new(StringComparer.Ordinal);
        if (input.ValueKind != JsonValueKind.Object) return false;
        foreach (var property in input.EnumerateObject())
        {
            if (!allowed.Contains(property.Name) || property.Value.ValueKind != JsonValueKind.Number
                || !property.Value.TryGetInt32(out var number) || !values.TryAdd(property.Name, number))
                return false;
        }
        return values.Count == allowed.Count;
    }

    public sealed record PrintContinuationHeader(string Text, string Align);

    private static bool ValidContinuationHeader(PrintContinuationHeader header) =>
        header.Align is "left" or "center" or "right" && header.Text is { } text && ValidRunningFooter(text);

    private static bool TryReadContinuationHeader(JsonElement input, out PrintContinuationHeader? header)
    {
        header = null;
        if (input.ValueKind != JsonValueKind.Object) return false;
        string? text = null, align = null;
        foreach (var property in input.EnumerateObject())
        {
            if (property.Value.ValueKind != JsonValueKind.String) return false;
            if (property.Name == "text" && text is null) text = property.Value.GetString();
            else if (property.Name == "align" && align is null) align = property.Value.GetString();
            else return false;
        }
        if (text is null || align is null) return false;
        var candidate = new PrintContinuationHeader(text, align);
        if (!ValidContinuationHeader(candidate)) return false;
        header = candidate;
        return true;
    }

    private static bool ValidRunningFooter(string text) =>
        text.Length is > 0 and <= 80 && text == text.Trim() && !text.Any(c => char.IsControl(c) || c is '\u2028' or '\u2029')
        && !System.Text.RegularExpressions.Regex.IsMatch(text, @"\p{Cf}");

    private static bool TryReadCompanyTitle(JsonElement input, out string? title)
    {
        title = null;
        if (input.ValueKind != JsonValueKind.String || input.GetString()?.Trim() is not { } text
            || text.Length is 0 or > MaxCompanyTitleLength || text.Any(c => char.IsControl(c) || c is '\u2028' or '\u2029'))
            return false;
        // A literal title, not markup. The print renderer still escapes it.
        title = text;
        return true;
    }

    public sealed record SalesOrderPrintSummary(string Field, string Operation);

    private static bool ValidPrintSummary(SalesOrderPrintSummary summary) => summary switch
    {
        { Field: "gross", Operation: "sum" or "average" } => true,
        { Field: "rows", Operation: "count" } => true,
        { Field: "stockCode", Operation: "distinctCount" } => true,
        _ => false,
    };

    private static bool TryReadPrintSummary(JsonElement input, out SalesOrderPrintSummary? summary)
    {
        summary = null;
        if (input.ValueKind != JsonValueKind.Object) return false;
        string? field = null, operation = null;
        foreach (var property in input.EnumerateObject())
        {
            if (property.Value.ValueKind != JsonValueKind.String) return false;
            if (property.Name == "field" && field is null) field = property.Value.GetString();
            else if (property.Name == "operation" && operation is null) operation = property.Value.GetString();
            else return false;
        }
        if (field is null || operation is null) return false;
        var candidate = new SalesOrderPrintSummary(field, operation);
        if (!ValidPrintSummary(candidate)) return false;
        summary = candidate;
        return true;
    }

    private static bool ValidSalesOrderDesign(SalesOrderDesign design)
    {
        if (design.Version != 1 || design.HeaderFields is not { } header || design.FooterFields is not { } footer
            || design.LineColumns is not { } columns || header.Length > SalesOrderDesignFields.Count
            || footer.Length > SalesOrderDesignFields.Count || header.Length + footer.Length > SalesOrderDesignFields.Count
            || columns.Length < RequiredSalesOrderDesignColumns.Count || columns.Length > SalesOrderDesignColumns.Count)
            return false;
        var fields = new HashSet<string>(StringComparer.Ordinal);
        var uniqueColumns = new HashSet<string>(columns, StringComparer.Ordinal);
        if (!header.Concat(footer).All(field => SalesOrderDesignFields.Contains(field) && fields.Add(field))
            || uniqueColumns.Count != columns.Length || !RequiredSalesOrderDesignColumns.IsSubsetOf(uniqueColumns)
            || !uniqueColumns.IsSubsetOf(SalesOrderDesignColumns))
            return false;
        if (design.ApprovedSources is { } approvedSources && !ApprovedPrintSources.Valid(approvedSources)) return false;
        if (design.ApprovedSourceRules is { } rules && !ApprovedPrintSources.ValidRules(rules, design.ApprovedSources)) return false;
        if (design.Positions is { } positions && positions.Any(entry => !fields.Contains(entry.Key) || !ValidPosition(entry.Value)))
            return false;
        if (design.SectionHeightsMm is { } heights && !PrintSectionHeightValidation.Valid(heights)) return false;
        var printableHeight = 297 - 2 * DefaultPrintMarginMm;
        if (design.Paper is { } paper)
        {
            if (paper is not { WidthMm: >= 100 and <= 594, HeightMm: >= 100 and <= 594 }) return false;
            var margins = paper.Margins ?? new(DefaultPrintMarginMm, DefaultPrintMarginMm, DefaultPrintMarginMm, DefaultPrintMarginMm);
            if (margins is not { TopMm: >= 0 and <= MaximumPrintMarginMm, RightMm: >= 0 and <= MaximumPrintMarginMm,
                BottomMm: >= 0 and <= MaximumPrintMarginMm, LeftMm: >= 0 and <= MaximumPrintMarginMm }) return false;
            printableHeight = paper.HeightMm - margins.TopMm - margins.BottomMm;
            if (paper.WidthMm - margins.LeftMm - margins.RightMm < MinimumPrintableMm || printableHeight < MinimumPrintableMm) return false;
        }
        if (design.RowGrouping is not null and not ("stockCode" or "unit")) return false;
        if (design.InnerRowGrouping is { } inner && (inner is not ("stockCode" or "unit") || design.RowGrouping is null || design.RowGrouping == inner))
            return false;
        if (design.GroupSummary is { } summary && (design.RowGrouping is null || !ValidPrintSummary(summary))) return false;
        if (design.GroupFooterHidden is false || design.GroupFooterHidden is true && design.RowGrouping is null) return false;
        if (design.RepeatGroupFooter is false || design.RepeatGroupFooter is true && (design.RowGrouping is null || design.GroupFooterHidden is true)) return false;
        if (design.KeepGroupsTogether is false || design.KeepGroupsTogether is true && design.RowGrouping is null) return false;
        if (design.StartGroupsOnNewPage is false || design.StartGroupsOnNewPage is true && design.RowGrouping is null) return false;
        if (design.RepeatGroupHeader is false || design.RepeatGroupHeader is true && design.RowGrouping is null) return false;
        if (design.PageBreaks is { } pageBreaks && (pageBreaks.Length == 0 || pageBreaks.Length > ReportPageBreakSections.Count
            || !pageBreaks.All(ReportPageBreakSections.Contains) || pageBreaks.Distinct(StringComparer.Ordinal).Count() != pageBreaks.Length)) return false;
        if (design.RunningFooter is { } runningFooter && (!ValidRunningFooter(runningFooter)
            || (design.Paper?.Margins?.BottomMm ?? DefaultPrintMarginMm) < 7)) return false;
        if (design.ContinuationHeader is { } continuationHeader && (!ValidContinuationHeader(continuationHeader)
            || (design.Paper?.Margins?.TopMm ?? DefaultPrintMarginMm) < 7)) return false;
        if (design.RepeatDocumentNumber is false || design.RepeatDocumentNumber is true
            && (design.Paper?.Margins?.TopMm ?? DefaultPrintMarginMm) < 7) return false;
        if (design.PageNumbering is not null && (design.PageNumbering is not ("left" or "center" or "right")
            || (design.Paper?.Margins?.BottomMm ?? DefaultPrintMarginMm) < 7)) return false;
        var minPageHeight = Math.Max(3, (int)Math.Ceiling(720d / printableHeight));
        if (design.PagePositions is { } pagePositions && pagePositions.Any(entry => !SalesOrderPageDesignFields.Contains(entry.Key)
            || fields.Contains(entry.Key) || !ValidPosition(entry.Value, minWidth: entry.Key == "copyStatus" ? 6 : 1,
                minHeight: entry.Key == "copyStatus" ? minPageHeight : 1))) return false;
        if (design.HiddenFields is { } hidden
            && (new HashSet<string>(hidden, StringComparer.Ordinal).Count != hidden.Length
                || hidden.Any(id => !RemovablePrintFields.Contains(id) || fields.Contains(id)
                    || design.PagePositions?.ContainsKey(id) == true))) return false;
        if (design.ValueOnlyFields is { } only && (new HashSet<string>(only, StringComparer.Ordinal).Count != only.Length
            || only.Any(id => design.PagePositions?.ContainsKey(id) != true))) return false;
        if (design.Shapes is { } shapes && !ValidPrintShapes(shapes, minPageHeight, design.HideDefaultTotalRules == true) || design.HideDefaultTotalRules is false) return false;
        if (design.TextBoxes is { } boxes && boxes.Any(box => !ValidPosition(box.Position, minWidth: 1, minHeight: 1)
            || (box.FormulaId is { } id && design.SharedFormulas?.Any(formula => formula.Id == id) != true))) return false;
        if (design.Toolbox is { } tools && (tools.Any(tool => !ValidPosition(tool.Position, minWidth: 6, minHeight: minPageHeight))
            || !ValidPrintPanelMembership(tools, design.TextBoxes))) return false;
        if (design.VisibilityRules is { } visibility &&
            (visibility.Count is < 1 or > 22 || visibility.Any(entry => !ValidVisibilityRuleTarget(entry.Key, entry.Value, design)))) return false;
        if (design.LayerOrder is not null || design.LockedComponents is not null || design.ComponentGroups is not null || design.InvisibleComponents is not null)
        {
            var allowed = new HashSet<string>(StringComparer.Ordinal);
            if (design.PagePositions is { } placed)
                allowed.UnionWith(placed.Keys.Where(id => id != "copyStatus"));
            if (design.Shapes is { } placedShapes)
                allowed.UnionWith(placedShapes.EnumerateArray().Where(shape => !shape.TryGetProperty("totalAnchor", out _))
                    .Select(shape => shape.GetProperty("id").GetString()!));
            if (design.TextBoxes is { } placedBoxes) allowed.UnionWith(placedBoxes.Select(box => box.Id));
            if (design.Toolbox is { } placedTools) allowed.UnionWith(placedTools.Select(tool => tool.Id));
            bool ValidReferences(string[] ids, int minimum) => ids.Length >= minimum && ids.Length <= allowed.Count
                && ids.Distinct(StringComparer.Ordinal).Count() == ids.Length && ids.All(allowed.Contains);
            if (design.InvisibleComponents is { } invisible && (invisible.Length == 0 || invisible.Distinct(StringComparer.Ordinal).Count() != invisible.Length
                || invisible.Any(id => id == "copyStatus" || (!SalesOrderPageDesignFields.Contains(id) && !allowed.Contains(id))))) return false;
            if (design.LayerOrder is { } layers && !ValidReferences(layers, 2)
                || design.LockedComponents is { } locks && !ValidReferences(locks, 1)) return false;
            if (design.ComponentGroups is { } groups)
            {
                var used = new HashSet<string>(StringComparer.Ordinal);
                if (groups.Length is < 1 or > 40
                    || groups.Any(group => !ValidReferences(group, 2) || !group.All(used.Add))) return false;
            }
        }
        if (design.RowsLayout is { } rows && !ValidRowsLayout(rows, columns)) return false;
        if (!ValidNamedPrintStyles(design) || design.PageBands is { } pageBands && !ValidPageBands(pageBands, design)
            || design.ReportBands is { } reportBands && !ValidReportBands(reportBands)
            || design.VatDetail is { } vatDetail && !ValidVatDetail(vatDetail)
            || design.VerticalRows is { } verticalRows && !ValidVerticalRows(verticalRows, design)) return false;
        if (design.FieldStyles is { } fieldStyles && !ValidDocumentFieldStyles(fieldStyles, design.TextBoxes)) return false;
        return design.CompanyTitle is null || (design.CompanyTitle.Length <= MaxCompanyTitleLength
            && !string.IsNullOrWhiteSpace(design.CompanyTitle) && design.CompanyTitle == design.CompanyTitle.Trim());
    }

    private static int PrintContentBandIndex(string name) =>
        name switch { "header" => 0, "rows" => 1, "totals" => 2, "footer" => 3, _ => -1 };

    private static bool TryReadTemplateAppendix(JsonElement input, out SalesOrderTemplateAppendix? appendix)
    {
        appendix = null;
        if (input.ValueKind != JsonValueKind.Object || input.EnumerateObject().Count() != 4
            || !input.TryGetProperty("templateId", out var reference) || reference.ValueKind != JsonValueKind.String
            || reference.GetString() is not { Length: 36 } text || !Guid.TryParseExact(text, "D", out var id)
            || id == Guid.Empty || text != id.ToString("D")
            || !input.TryGetProperty("includeHeader", out var header) || header.ValueKind is not (JsonValueKind.True or JsonValueKind.False)
            || !input.TryGetProperty("includeFooter", out var footer) || footer.ValueKind is not (JsonValueKind.True or JsonValueKind.False)
            || !input.TryGetProperty("newPage", out var newPage) || newPage.ValueKind is not (JsonValueKind.True or JsonValueKind.False)
            || (!header.GetBoolean() && !footer.GetBoolean())) return false;

        appendix = new(id, header.GetBoolean(), footer.GetBoolean(), newPage.GetBoolean());
        return true;
    }

    private static bool TryReadContentsPage(JsonElement input, out SalesOrderContentsPage? contentsPage)
    {
        contentsPage = null;
        if (input.ValueKind != JsonValueKind.Object) return false;
        string? title = null;
        string[]? sections = null;
        SalesOrderContentsBookmark[]? bookmarks = null;
        foreach (var property in input.EnumerateObject())
        {
            var value = property.Value;
            switch (property.Name)
            {
                case "title" when title is null && TryReadPrintContentsTitle(value, out title):
                    break;
                case "bookmarks" when bookmarks is null && TryReadPrintContentsBookmarks(value, out bookmarks):
                    break;
                case "sections" when sections is null && value.ValueKind == JsonValueKind.Array && value.GetArrayLength() is >= 1 and <= 4:
                    var ordered = new List<string>(value.GetArrayLength());
                    var previous = -1;
                    foreach (var section in value.EnumerateArray())
                    {
                        if (section.ValueKind != JsonValueKind.String || section.GetString() is not { } key) return false;
                        var index = PrintContentBandIndex(key);
                        if (index <= previous) return false;
                        previous = index;
                        ordered.Add(key);
                    }
                    sections = ordered.ToArray();
                    break;
                default:
                    return false;
            }
        }
        if (title is null || sections is null) return false;
        contentsPage = new(title, sections, bookmarks);
        return true;
    }

    private static bool TryReadPrintContentsTitle(JsonElement value, out string? title)
    {
        title = null;
        if (value.ValueKind != JsonValueKind.String || value.GetString() is not { Length: >= 1 and <= 60 } text
            || text.Any(c => c <= '\u001F' || c == '\u007F') || IsTrimSpace(text[0]) || IsTrimSpace(text[^1])) return false;
        title = text;
        return true;

        // Browser trim() also recognizes a leading/trailing BOM, but not every Unicode control.
        static bool IsTrimSpace(char value) => value is '\u2028' or '\u2029' or '\uFEFF'
            || char.GetUnicodeCategory(value) == System.Globalization.UnicodeCategory.SpaceSeparator;
    }

    private static bool TryReadPrintContentsBookmarks(JsonElement value, out SalesOrderContentsBookmark[]? bookmarks)
    {
        bookmarks = null;
        if (value.ValueKind != JsonValueKind.Array || value.GetArrayLength() is < 1 or > 8) return false;
        var targets = new HashSet<string>(StringComparer.Ordinal);
        var items = new List<SalesOrderContentsBookmark>(value.GetArrayLength());
        foreach (var item in value.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object || item.EnumerateObject().Count() != 2
                || !item.TryGetProperty("target", out var targetValue) || targetValue.ValueKind != JsonValueKind.String
                || targetValue.GetString() is not { } target || !ValidContentsBookmarkTarget(target) || !targets.Add(target)
                || !item.TryGetProperty("title", out var titleValue) || !TryReadPrintContentsTitle(titleValue, out var title)
                || title is null) return false;
            items.Add(new(target, title));
        }
        bookmarks = items.ToArray();
        return true;
    }

    private static bool ValidContentsBookmarkTarget(string target) => target is "reportHeader" or "reportFooter" or "vatDetail" or "fulfillmentDetail" or "appendixHeader" or "appendixFooter"
        || (target.Length is 6 or 7 && target.StartsWith("text-", StringComparison.Ordinal)
            && int.TryParse(target.AsSpan(5), out var number) && number is >= 1 and <= MaxPrintTextBoxes
            && target == "text-" + number.ToString(System.Globalization.CultureInfo.InvariantCulture));

    private static bool TryReadCrossBands(JsonElement input, out SalesOrderCrossBand[]? crossBands)
    {
        crossBands = null;
        if (input.ValueKind != JsonValueKind.Array || input.GetArrayLength() is < 1 or > 8) return false;
        var ids = new HashSet<string>(StringComparer.Ordinal);
        var items = new List<SalesOrderCrossBand>(input.GetArrayLength());
        foreach (var band in input.EnumerateArray())
        {
            if (band.ValueKind != JsonValueKind.Object) return false;
            var names = new HashSet<string>(StringComparer.Ordinal);
            foreach (var property in band.EnumerateObject())
                if (!names.Add(property.Name) || property.Name is not ("id" or "kind" or "startBand" or "endBand"
                    or "startOffsetMm" or "endOffsetMm" or "xMm" or "widthMm" or "stroke" or "strokePt")) return false;
            if (names.Count != 10
                || band.GetProperty("id") is not { ValueKind: JsonValueKind.String } idValue
                || idValue.GetString() is not { Length: >= 7 and <= 22 } id || !id.StartsWith("cross-", StringComparison.Ordinal)
                || !id.Skip(6).All(c => char.IsAsciiDigit(c) || char.IsAsciiLetterLower(c)) || !ids.Add(id)
                || band.GetProperty("kind") is not { ValueKind: JsonValueKind.String } kindValue
                || kindValue.GetString() is not { } kind || kind is not ("line" or "box")
                || band.GetProperty("startBand") is not { ValueKind: JsonValueKind.String } startValue || startValue.GetString() is not { } start
                || band.GetProperty("endBand") is not { ValueKind: JsonValueKind.String } endValue || endValue.GetString() is not { } end
                || PrintContentBandIndex(start) < 0 || PrintContentBandIndex(end) <= PrintContentBandIndex(start)
                || !ReadDecimal(band.GetProperty("startOffsetMm"), 0, 100, out var startOffset)
                || !ReadDecimal(band.GetProperty("endOffsetMm"), 0, 100, out var endOffset)
                || !ReadDecimal(band.GetProperty("xMm"), 1, 500, out var x)
                || !ReadDecimal(band.GetProperty("widthMm"), kind == "line" ? 0 : 2, kind == "line" ? 0 : 500, out var width)
                || x + width > 500
                || !PrintColor(band.GetProperty("stroke")) || band.GetProperty("stroke").GetString() is not { } stroke
                || !ReadDecimal(band.GetProperty("strokePt"), 0.25m, 6, out var strokePt)) return false;
            items.Add(new(id, kind, start, end, startOffset, endOffset, x, width, stroke, strokePt));
        }
        crossBands = items.ToArray();
        return true;

        static bool ReadDecimal(JsonElement value, decimal min, decimal max, out decimal number)
        {
            number = 0;
            return value.ValueKind == JsonValueKind.Number && value.TryGetDecimal(out number) && number >= min && number <= max;
        }
    }

    private static bool ValidPrintShapes(JsonElement shapes, int minPageHeight, bool hideDefaultRules)
    {
        if (shapes.ValueKind != JsonValueKind.Array || shapes.GetArrayLength() > 20) return false;
        var ids = new HashSet<string>(StringComparer.Ordinal);
        var anchors = new HashSet<string>(StringComparer.Ordinal);
        foreach (var shape in shapes.EnumerateArray())
        {
            if (shape.ValueKind != JsonValueKind.Object) return false;
            var names = new HashSet<string>(StringComparer.Ordinal);
            string? id = null, kind = null, anchor = null;
            SalesOrderFieldPosition? position = null;
            foreach (var property in shape.EnumerateObject())
            {
                var value = property.Value;
                if (!names.Add(property.Name)) return false;
                switch (property.Name)
                {
                    case "id" when value.ValueKind == JsonValueKind.String: id = value.GetString(); break;
                    case "kind" when value.ValueKind == JsonValueKind.String: kind = value.GetString(); break;
                    case "totalAnchor" when value.ValueKind == JsonValueKind.String: anchor = value.GetString(); break;
                    case "stroke" or "fill" when value.ValueKind == JsonValueKind.String && value.GetString() is { Length: 7 } color
                        && color[0] == '#' && color.Skip(1).All(Uri.IsHexDigit): break;
                    case "strokePt" when value.ValueKind == JsonValueKind.Number && value.TryGetDecimal(out var pt)
                        && pt is >= 0.25m and <= 6m && pt * 4 % 1m == 0: break;
                    case "position" when TryReadPrecisePosition(value, out var rect):
                        position = rect; break;
                    default: return false;
                }
            }
            if (id is null || !id.StartsWith("shape-", StringComparison.Ordinal) || !int.TryParse(id.AsSpan(6), out var number)
                || number is < 1 or > 20 || id != $"shape-{number}" || !ids.Add(id)
                || kind is not ("line" or "rectangle" or "ellipse" or "triangle" or "diamond") || kind == "line" && names.Contains("fill")
                || names.Contains("totalAnchor") && (!hideDefaultRules || kind != "line" ||
                    anchor is not ("subtotal" or "discountTotal" or "taxTotal" or "grandTotal") || !anchors.Add(anchor))
                || !ValidPosition(position, minWidth: 6, minHeight: minPageHeight)) return false;
        }
        return true;
    }

    private static bool ValidPosition(SalesOrderFieldPosition? position, int minWidth = 12, int minHeight = 10) =>
        position is { X: >= 0 and <= 100, Y: >= 0 and <= 100 }
        && position.Width >= minWidth && position.Height >= minHeight
        && position.Width <= 100 - position.X && position.Height <= 100 - position.Y;

    internal sealed record SalesOrderToolboxItem(string Id, string Type, SalesOrderFieldPosition Position,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Source = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string[][]? Cells = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? DataUrl = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string[][]? Bindings = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int[][]? CellWidths = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] JsonElement[][]? CellStyles = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Columns = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Rows = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull), JsonPropertyName("gapXmm")] int? GapXmm = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull), JsonPropertyName("gapYmm")] int? GapYmm = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull), JsonPropertyName("fontPt")] int? FontPt = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Text = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] SalesOrderRichTextRun[]? Runs = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string[]? Members = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Border = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Fill = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? GroupBy = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Measure = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? MaxCategories = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Color = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Target = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Currency = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? PointLimit = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Highlights = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? RowBy = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? RowLimit = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? ColumnLimit = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? ShowTotals = null);
    internal sealed record SalesOrderRichTextRun(string Text,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Bold = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Italic = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Underline = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Color = null);
    internal sealed record SalesOrderFieldPosition(decimal X, decimal Y, decimal Width, decimal Height);
    internal sealed record SalesOrderContentsPage(string Title, string[] Sections,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] SalesOrderContentsBookmark[]? Bookmarks = null);
    internal sealed record SalesOrderContentsBookmark(string Target, string Title);
    internal sealed record SalesOrderTemplateAppendix(Guid TemplateId, bool IncludeHeader, bool IncludeFooter, bool NewPage);
    internal sealed record SalesOrderFulfillmentDetail(string Title, bool NewPage, string Scope);
    internal sealed record SalesOrderCrossBand(string Id, string Kind, string StartBand, string EndBand,
        decimal StartOffsetMm, decimal EndOffsetMm, [property: JsonPropertyName("xMm")] decimal XMm, decimal WidthMm, string Stroke, decimal StrokePt);
    internal sealed record SalesOrderPrintTextBox(string Id, string Text, SalesOrderFieldPosition Position,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Calculation = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Binding = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] SalesOrderPrintFormula? Formula = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? FormulaId = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? FitText = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? AutoHeight = null);
    internal sealed record SalesOrderPrintFormula(string Left, string Operation, string Right);
    internal sealed record SalesOrderSharedPrintFormula(string Id, string Name, SalesOrderPrintFormula Formula);
    internal sealed record SalesOrderPaperMargins(int TopMm, int RightMm, int BottomMm, int LeftMm);
    internal sealed record SalesOrderPaper(int WidthMm, int HeightMm,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] SalesOrderPaperMargins? Margins = null);
    internal sealed record SalesOrderDesign(int Version, string[] HeaderFields, string[] FooterFields, string[] LineColumns,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyDictionary<string, SalesOrderFieldPosition>? Positions = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] SalesOrderPaper? Paper = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? CompanyTitle = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyDictionary<string, SalesOrderFieldPosition>? PagePositions = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string[]? HiddenFields = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string[]? ValueOnlyFields = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] SalesOrderPrintTextBox[]? TextBoxes = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] JsonElement? RowsLayout = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] JsonElement? FieldStyles = null)
    {
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public IReadOnlyDictionary<string, int>? SectionHeightsMm { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public JsonElement? NamedStyles { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public SalesOrderSharedPrintFormula[]? SharedFormulas { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public JsonElement? StyleLinks { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public JsonElement? PageBands { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public JsonElement? ReportBands { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public JsonElement? VatDetail { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public SalesOrderFulfillmentDetail? FulfillmentDetail { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public SalesOrderFulfillmentDetail? ReservationDetail { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public JsonElement? VerticalRows { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string? MeasureUnit { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public JsonElement? Shapes { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public SalesOrderCrossBand[]? CrossBands { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public SalesOrderContentsPage? ContentsPage { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public SalesOrderTemplateAppendix? TemplateAppendix { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public IReadOnlyDictionary<string, string[]>? ApprovedSources { get; init; }
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public JsonElement? ApprovedSourceRules { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public SalesOrderToolboxItem[]? Toolbox { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public bool? HideDefaultTotalRules { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string[]? LayerOrder { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string[]? LockedComponents { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string[][]? ComponentGroups { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string? PageNumbering { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public bool? RepeatDocumentNumber { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string[]? PageBreaks { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public Dictionary<string, string>? VisibilityRules { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string? RowGrouping { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string? InnerRowGrouping { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public SalesOrderPrintSummary? GroupSummary { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public bool? RepeatGroupHeader { get; init; }
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public bool? StartGroupsOnNewPage { get; init; }
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public bool? KeepGroupsTogether { get; init; }
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public bool? RepeatGroupFooter { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public bool? GroupFooterHidden { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string[]? InvisibleComponents { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string? RunningFooter { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public PrintContinuationHeader? ContinuationHeader { get; init; }

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public bool? AllowSubtitleParameter { get; init; }
    }

    // Tolerate an incompatible optional layout in stored company JSON without
    // hiding its existing template or exposing invalid identifiers to print.
    internal sealed class StoredSalesOrderDesignConverter : JsonConverter<SalesOrderDesign>
    {
        public StoredSalesOrderDesignConverter() { }

        public override SalesOrderDesign? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        {
            using var value = JsonDocument.ParseValue(ref reader);
            return TryReadSalesOrderDesign(value.RootElement, out var design) ? design : null;
        }

        public override void Write(Utf8JsonWriter writer, SalesOrderDesign value, JsonSerializerOptions options)
            => JsonSerializer.Serialize(writer, value, options);
    }


    internal sealed record TemplateInput(string? Name, string? Title, string? Subtitle = null, string? Footer = null,
        bool? ShowLogo = null, bool? ShowNotes = null, string? AccentColor = null, string? Layout = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] JsonElement BlockOrder = default,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] JsonElement SalesOrderDesign = default,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Guid? ExpectedRevision = null);
    internal sealed record SetDefaultInput([property: JsonRequired] Guid? TemplateId);
    internal sealed record TemplateView(Guid Id, string Name, string Title, string Subtitle, string Footer, bool ShowLogo,
        bool ShowNotes, string AccentColor, string Layout,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string[]? BlockOrder = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull), JsonConverter(typeof(StoredSalesOrderDesignConverter))]
        SalesOrderDesign? SalesOrderDesign = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Guid? Revision = null);
    internal sealed record TemplateCollection(string Kind, Guid? DefaultTemplateId, IReadOnlyList<TemplateView> Templates);
    private sealed record TemplateSettings(Guid? DefaultTemplateId, IReadOnlyList<TemplateView> Templates);
    private sealed record Change(TemplateSettings? Next, IResult Result);
    private readonly record struct Admin(Guid TenantId, Guid UserId);
}
