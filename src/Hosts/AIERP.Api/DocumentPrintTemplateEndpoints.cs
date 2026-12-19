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
    private const string SalesOrderKind = "sales-order";
    private static readonly HashSet<string> SalesOrderBlocks = new(StringComparer.Ordinal)
        { "company", "subtitle", "after-lines", "notes", "footer" };
    private static readonly HashSet<string> SalesOrderDesignFields = new(StringComparer.Ordinal)
    {
        "documentNo", "documentDate", "customerName", "deliveryDate", "project", "currency",
        "subtotal", "discountTotal", "taxTotal", "grandTotal", "companyName"
    };
    private static readonly HashSet<string> SalesOrderPageDesignFields = new(SalesOrderDesignFields, StringComparer.Ordinal)
        { "documentTitle", "copyStatus", "subtitle", "notes", "footer", "linkedOrder", "currencyLabel" };
    private static readonly HashSet<string> RemovablePrintFields = new(StringComparer.Ordinal)
        { "companyName", "subtitle", "deliveryDate", "project", "linkedOrder", "notes", "footer", "currencyLabel" };
    private static readonly HashSet<string> RequiredSalesOrderDesignColumns = new(StringComparer.Ordinal)
        { "item", "quantity", "price", "total" };
    private static readonly HashSet<string> SalesOrderDesignColumns = new(StringComparer.Ordinal)
    {
        "item", "quantity", "price", "total", "stockCode", "stockName", "unit",
        "discountPercent", "vatPercent", "discountAmount", "taxAmount"
    };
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
                // Older clients may omit either control. Only an explicit null resets it.
                var updated = template with
                {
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
    private static TemplateView ForClient(string kind, TemplateView template) =>
        template.SalesOrderDesign is { } design && (kind != SalesOrderKind || !ValidSalesOrderDesign(design))
            ? template with { SalesOrderDesign = null } : template;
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
        JsonElement? rowsLayout = null;
        Dictionary<string, SalesOrderFieldPosition>? positions = null, pagePositions = null;
        SalesOrderPaper? paper = null;
        string? companyTitle = null;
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
                case "valueOnlyFields" when valueOnlyFields is null && TryReadKeys(field, SalesOrderPageDesignFields, out valueOnlyFields):
                case "hiddenFields" when hiddenFields is null && TryReadKeys(field, RemovablePrintFields, out hiddenFields):
                case "positions" when positions is null && TryReadPositions(field, SalesOrderDesignFields, out positions):
                case "paper" when paper is null && TryReadPaper(field, out paper):
                case "pagePositions" when pagePositions is null && TryReadPositions(field, SalesOrderPageDesignFields, out pagePositions):
                    break;
                case "rowsLayout" when rowsLayout is null && field.ValueKind == JsonValueKind.Object:
                    rowsLayout = field.Clone();
                    break;
                case "companyTitle" when companyTitle is null && TryReadCompanyTitle(field, out companyTitle):
                    break;
                default:
                    return false;
            }
        }
        if (header is null || footer is null || columns is null) return false;
        var candidate = new SalesOrderDesign(version, header, footer, columns, positions, paper, companyTitle, pagePositions, hiddenFields, valueOnlyFields, textBoxes, rowsLayout);
        if (!ValidSalesOrderDesign(candidate)) return false;
        design = candidate;
        return true;
    }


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

    private static bool Bounded(JsonElement value, int min, int max) =>
        value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number) && number >= min && number <= max;

    private static bool Choice(JsonElement value, params string[] choices) =>
        value.ValueKind == JsonValueKind.String && choices.Contains(value.GetString(), StringComparer.Ordinal);

    private static bool PrintColor(JsonElement value) =>
        value.ValueKind == JsonValueKind.String && value.GetString() is { Length: 7 } color
        && color[0] == '#' && color.Skip(1).All(Uri.IsHexDigit);

    private static bool ValidRowStyle(JsonElement style, string? part = null, string? key = null)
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
                "fontPt" => Bounded(value, 6, 32),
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

    private static bool TryReadTextBoxes(JsonElement input, out SalesOrderPrintTextBox[]? boxes)
    {
        boxes = null;
        if (input.ValueKind != JsonValueKind.Array || input.GetArrayLength() > MaxPrintTextBoxes) return false;
        var parsed = new List<SalesOrderPrintTextBox>();
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var item in input.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) return false;
            string? id = null, text = null;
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
                    case "position" when position is null && TryReadExactIntegers(property.Value, PositionKeys, out var rect):
                        position = new(rect["x"], rect["y"], rect["width"], rect["height"]);
                        break;
                    default:
                        return false;
                }
            }
            if (id is null || !id.StartsWith("text-", StringComparison.Ordinal)
                || !int.TryParse(id.AsSpan(5), out var number) || number is < 1 or > MaxPrintTextBoxes
                || id != $"text-{number}" || !ids.Add(id) || text is null || text.Length > MaxPrintTextLength
                || text.Any(c => char.IsControl(c) || c is '\u2028' or '\u2029') || position is null) return false;
            parsed.Add(new(id, text, position));
        }
        boxes = parsed.ToArray();
        return true;
    }

    private static bool TryReadPositions(JsonElement input, HashSet<string> allowed, out Dictionary<string, SalesOrderFieldPosition>? positions)
    {
        positions = null;
        if (input.ValueKind != JsonValueKind.Object) return false;
        var parsed = new Dictionary<string, SalesOrderFieldPosition>(StringComparer.Ordinal);
        foreach (var property in input.EnumerateObject())
        {
            if (!allowed.Contains(property.Name) || parsed.ContainsKey(property.Name)
                || !TryReadExactIntegers(property.Value, PositionKeys, out var dimensions))
                return false;
            parsed.Add(property.Name, new(dimensions["x"], dimensions["y"], dimensions["width"], dimensions["height"]));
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
        if (design.Positions is { } positions && positions.Any(entry => !fields.Contains(entry.Key) || !ValidPosition(entry.Value)))
            return false;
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
        var minPageHeight = Math.Max(3, (int)Math.Ceiling(720d / printableHeight));
        if (design.PagePositions is { } pagePositions && pagePositions.Any(entry => !SalesOrderPageDesignFields.Contains(entry.Key)
            || fields.Contains(entry.Key) || !ValidPosition(entry.Value, minWidth: 6, minHeight: minPageHeight))) return false;
        if (design.HiddenFields is { } hidden
            && (new HashSet<string>(hidden, StringComparer.Ordinal).Count != hidden.Length
                || hidden.Any(id => !RemovablePrintFields.Contains(id) || fields.Contains(id)
                    || design.PagePositions?.ContainsKey(id) == true))) return false;
        if (design.ValueOnlyFields is { } only && (new HashSet<string>(only, StringComparer.Ordinal).Count != only.Length
            || only.Any(id => design.PagePositions?.ContainsKey(id) != true))) return false;
        if (design.TextBoxes is { } boxes && boxes.Any(box => !ValidPosition(box.Position, minWidth: 6, minHeight: minPageHeight))) return false;
        if (design.RowsLayout is { } rows && !ValidRowsLayout(rows, columns)) return false;
        return design.CompanyTitle is null || (design.CompanyTitle.Length <= MaxCompanyTitleLength
            && !string.IsNullOrWhiteSpace(design.CompanyTitle) && design.CompanyTitle == design.CompanyTitle.Trim());
    }

    private static bool ValidPosition(SalesOrderFieldPosition? position, int minWidth = 12, int minHeight = 10) =>
        position is { X: >= 0 and <= 100, Y: >= 0 and <= 100 }
        && position.Width >= minWidth && position.Height >= minHeight
        && position.Width <= 100 - position.X && position.Height <= 100 - position.Y;

    internal sealed record SalesOrderFieldPosition(int X, int Y, int Width, int Height);
    internal sealed record SalesOrderPrintTextBox(string Id, string Text, SalesOrderFieldPosition Position);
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
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] JsonElement? RowsLayout = null);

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
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] JsonElement SalesOrderDesign = default);
    internal sealed record SetDefaultInput([property: JsonRequired] Guid? TemplateId);
    internal sealed record TemplateView(Guid Id, string Name, string Title, string Subtitle, string Footer, bool ShowLogo,
        bool ShowNotes, string AccentColor, string Layout,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string[]? BlockOrder = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull), JsonConverter(typeof(StoredSalesOrderDesignConverter))]
        SalesOrderDesign? SalesOrderDesign = null);
    internal sealed record TemplateCollection(string Kind, Guid? DefaultTemplateId, IReadOnlyList<TemplateView> Templates);
    private sealed record TemplateSettings(Guid? DefaultTemplateId, IReadOnlyList<TemplateView> Templates);
    private sealed record Change(TemplateSettings? Next, IResult Result);
    private readonly record struct Admin(Guid TenantId, Guid UserId);
}
