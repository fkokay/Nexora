using System.Globalization;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

internal static class CustomFieldAdminEndpoints
{
    private sealed record EntityMap(string Key, string Label, IDefinitionStore Store);

    public static void MapCustomFieldAdminEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/custom-field-admin").WithTags("Custom Field Administration").RequireAuthorization();
        Func<TenantDbContext, EntityMap[]> maps = CreateMaps;

        group.MapGet("/entities", async (ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer auth, CancellationToken ct) =>
        {
            if (!await Allowed(user, auth, "read", ct, "/api/custom-field-admin/entities", "GET")) return Results.Forbid();
            var tenantId = TenantId(user);
            var result = new List<object>(10);
            foreach (var map in maps(db))
            {
                var counts = await map.Store.GetCountsAsync(tenantId, ct);
                result.Add(new { entity = map.Key, label = map.Label, activeCount = counts.Active, inactiveCount = counts.Inactive });
            }
            return Results.Ok(result);
        });

        group.MapGet("/{entity}/definitions", async (string entity, bool? includeInactive, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer auth, CancellationToken ct) =>
        {
            if (!await Allowed(user, auth, "read", ct, $"/api/custom-field-admin/{entity}/definitions", "GET")) return Results.Forbid();
            if (!TryMap(maps(db), entity, out var map)) return Results.NotFound();
            var rows = await map.Store.ListAsync(TenantId(user), includeInactive ?? false, ct);
            return Results.Ok(rows.Select(ToView).ToArray());
        });

        group.MapGet("/{entity}/definitions/{id:guid}", async (string entity, Guid id, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer auth, CancellationToken ct) =>
        {
            if (!await Allowed(user, auth, "read", ct, $"/api/custom-field-admin/{entity}/definitions/{{id:guid}}", "GET")) return Results.Forbid();
            if (!TryMap(maps(db), entity, out var map)) return Results.NotFound();
            var definition = await map.Store.FindAsync(TenantId(user), id, ct);
            return definition is null ? Results.NotFound() : Results.Ok(ToView(definition));
        });

        group.MapPost("/{entity}/definitions", async (string entity, DefinitionWrite body, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer auth, CancellationToken ct) =>
        {
            if (!await Allowed(user, auth, "create", ct, $"/api/custom-field-admin/{entity}/definitions", "POST")) return Results.Forbid();
            if (!TryMap(maps(db), entity, out var map)) return Results.NotFound();
            if (!Valid(body, out var error)) return Results.BadRequest(new { error });
            if (user.FindFirstValue("role") != "TenantAdmin" && body.IsRequired) return Results.Forbid();
            var tenantId = TenantId(user);
            var code = string.IsNullOrWhiteSpace(body.Code) ? Slug(body.Label) : body.Code.Trim();
            code = await UniqueCode(map.Store, tenantId, code, ct);
            var definition = map.Store.CreateDefinition(tenantId, code);
            Apply(definition, body);
            definition.SortOrder = body.SortOrder ?? await map.Store.CountAsync(tenantId, ct);
            map.Store.AddDefinition(definition);
            AddRevision(db, map.Store, definition, user, "Created");
            AddAudit(db, tenantId, user, "custom-field.created", code);
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/custom-field-admin/{entity}/definitions/{definition.Id}", ToView(definition));
        });

        group.MapPut("/{entity}/definitions/{id:guid}", async (string entity, Guid id, DefinitionWrite body, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer auth, CancellationToken ct) =>
        {
            if (!await Allowed(user, auth, "update", ct, $"/api/custom-field-admin/{entity}/definitions/{{id:guid}}", "PUT")) return Results.Forbid();
            if (!TryMap(maps(db), entity, out var map)) return Results.NotFound();
            if (!Valid(body, out var error)) return Results.BadRequest(new { error });
            var definition = await map.Store.FindAsync(TenantId(user), id, ct);
            if (definition is null) return Results.NotFound();
            if (user.FindFirstValue("role") != "TenantAdmin" && body.IsRequired != definition.IsRequired) return Results.Forbid();
            if (body.ExpectedVersion is not null && body.ExpectedVersion != definition.Version) return Results.Conflict(new { error = "Tanım başka bir işlemle güncellendi." });
            Apply(definition, body);
            definition.Version++;
            AddRevision(db, map.Store, definition, user, "Updated");
            AddAudit(db, TenantId(user), user, "custom-field.updated", definition.Code);
            await db.SaveChangesAsync(ct);
            return Results.Ok(ToView(definition));
        });

        group.MapPost("/{entity}/definitions/{id:guid}/deactivate", (string entity, Guid id, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer auth, CancellationToken ct) => ChangeActive(entity, id, false, user, db, auth, maps, ct));
        group.MapPost("/{entity}/definitions/{id:guid}/activate", (string entity, Guid id, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer auth, CancellationToken ct) => ChangeActive(entity, id, true, user, db, auth, maps, ct));

        group.MapPut("/{entity}/order", async (string entity, OrderWrite body, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer auth, CancellationToken ct) =>
        {
            if (!await Allowed(user, auth, "update", ct, $"/api/custom-field-admin/{entity}/order", "PUT")) return Results.Forbid();
            if (user.FindFirstValue("role") != "TenantAdmin") return Results.Forbid();
            if (!TryMap(maps(db), entity, out var map)) return Results.NotFound();
            if (body.Ids is null || body.Ids.Count != body.Ids.Distinct().Count()) return Results.BadRequest(new { error = "Kimlik listesi boş olamaz ve yinelenen kimlik içeremez." });
            if (body.ExpectedVersions is null || body.ExpectedVersions.Count != body.Ids.Count || body.Ids.Any(id => !body.ExpectedVersions.ContainsKey(id))) return Results.BadRequest(new { error = "Her tanım için güncel sürüm değeri gereklidir." });
            var tenantId = TenantId(user);
            var rows = await map.Store.ListTenantAsync(tenantId, ct);
            var byId = rows.ToDictionary(x => x.Id);
            if (body.Ids.Count != rows.Count || body.Ids.Any(id => !byId.ContainsKey(id))) return Results.Conflict(new { error = "Tanım sırası güncel değil." });
            foreach (var id in body.Ids)
                if (body.ExpectedVersions[id] != byId[id].Version) return Results.Conflict(new { error = "Tanım sırası başka bir işlemle güncellendi." });
            for (var i = 0; i < body.Ids.Count; i++)
            {
                var row = byId[body.Ids[i]];
                row.SortOrder = i;
                row.Version++;
                AddRevision(db, map.Store, row, user, "Reordered");
            }
            AddAudit(db, tenantId, user, "custom-field.reordered", entity);
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "Tanım sırası başka bir işlemle güncellendi." }); }
            return Results.Ok(body.Ids);
        });

        group.MapGet("/{entity}/usage", async (string entity, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer auth, CancellationToken ct) =>
        {
            if (!await Allowed(user, auth, "read", ct, $"/api/custom-field-admin/{entity}/usage", "GET")) return Results.Forbid();
            if (!TryMap(maps(db), entity, out _)) return Results.NotFound();
            var tenantId = TenantId(user);
            var pages = await db.TenantCustomPages.AsNoTracking().Where(x => x.TenantId == tenantId && !x.IsArchived).ToListAsync(ct);
            var result = pages.Where(page => ContainsCustomFieldBlock(page.DefinitionJson, entity)).Select(page => new { page.Name, page.Code, isDraft = !page.IsPublished }).ToArray();
            return Results.Ok(result);
        });

        group.MapGet("/{entity}/definitions/{id:guid}/history", async (string entity, Guid id, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer auth, CancellationToken ct) =>
        {
            if (!await Allowed(user, auth, "read", ct, $"/api/custom-field-admin/{entity}/definitions/{{id:guid}}/history", "GET")) return Results.Forbid();
            if (!TryMap(maps(db), entity, out var map)) return Results.NotFound();
            var tenantId = TenantId(user);
            if (await map.Store.FindAsync(tenantId, id, ct) is null) return Results.NotFound();
            var history = await map.Store.HistoryAsync(tenantId, id, ct);
            return Results.Ok(history.Select(ToView).ToArray());
        });

        group.MapPost("/{entity}/definitions/{id:guid}/restore", async (string entity, Guid id, RestoreWrite body, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer auth, CancellationToken ct) =>
        {
            if (user.FindFirstValue("role") != "TenantAdmin") return Results.Forbid();
            if (!await Allowed(user, auth, "update", ct, $"/api/custom-field-admin/{entity}/definitions/{{id:guid}}/restore", "POST")) return Results.Forbid();
            if (!TryMap(maps(db), entity, out var map)) return Results.NotFound();
            var tenantId = TenantId(user);
            var definition = await map.Store.FindAsync(tenantId, id, ct);
            if (definition is null) return Results.NotFound();
            var revision = await map.Store.FindRevisionAsync(tenantId, id, body.Version, ct);
            if (revision is null) return Results.NotFound();
            Restore(definition, revision);
            definition.Version++;
            AddRevision(db, map.Store, definition, user, "Restored");
            AddAudit(db, tenantId, user, "custom-field.restored", definition.Code);
            await db.SaveChangesAsync(ct);
            return Results.Ok(ToView(definition));
        });
    }

    private static EntityMap[] CreateMaps(TenantDbContext db) =>
    [
        new("customers", "Müşteriler", new DefinitionStore<CustomerCustomFieldDefinition, CustomerCustomFieldDefinitionRevision>(db)),
        new("stockItems", "Stok kartları", new DefinitionStore<StockItemCustomFieldDefinition, StockItemCustomFieldDefinitionRevision>(db)),
        new("warehouses", "Depolar", new DefinitionStore<WarehouseCustomFieldDefinition, WarehouseCustomFieldDefinitionRevision>(db)),
        new("purchaseRequests", "Satın alma talepleri", new DefinitionStore<PurchaseRequestCustomFieldDefinition, PurchaseRequestCustomFieldDefinitionRevision>(db)),
        new("purchaseSupplierQuotes", "Tedarikçi teklifleri", new DefinitionStore<PurchaseSupplierQuoteCustomFieldDefinition, PurchaseSupplierQuoteCustomFieldDefinitionRevision>(db)),
        new("purchaseOrders", "Satın alma siparişleri", new DefinitionStore<PurchaseOrderCustomFieldDefinition, PurchaseOrderCustomFieldDefinitionRevision>(db)),
        new("purchaseReceipts", "Mal kabulleri", new DefinitionStore<PurchaseReceiptCustomFieldDefinition, PurchaseReceiptCustomFieldDefinitionRevision>(db)),
        new("salesQuotes", "Satış teklifleri", new DefinitionStore<SalesQuoteCustomFieldDefinition, SalesQuoteCustomFieldDefinitionRevision>(db)),
        new("salesOrders", "Satış siparişleri", new DefinitionStore<SalesOrderCustomFieldDefinition, SalesOrderCustomFieldDefinitionRevision>(db)),
        new("salesInvoices", "Satış faturaları", new DefinitionStore<SalesInvoiceCustomFieldDefinition, SalesInvoiceCustomFieldDefinitionRevision>(db))
    ];

    private static bool TryMap(IEnumerable<EntityMap> maps, string? key, out EntityMap map)
    {
        map = maps.FirstOrDefault(x => x.Key.Equals(key, StringComparison.OrdinalIgnoreCase))!;
        return map is not null;
    }

    private static async Task<IResult> ChangeActive(string entity, Guid id, bool active, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer auth, Func<TenantDbContext, EntityMap[]> maps, CancellationToken ct)
    {
        if (!await Allowed(user, auth, "update", ct, $"/api/custom-field-admin/{entity}/definitions/{{id:guid}}/{(active ? "activate" : "deactivate")}", "POST")) return Results.Forbid();
        if (user.FindFirstValue("role") != "TenantAdmin") return Results.Forbid();
        if (!TryMap(maps(db), entity, out var map)) return Results.NotFound();
        var row = await map.Store.FindAsync(TenantId(user), id, ct);
        if (row is null) return Results.NotFound();
        row.IsActive = active;
        row.Version++;
        AddRevision(db, map.Store, row, user, active ? "Activated" : "Deactivated");
        AddAudit(db, TenantId(user), user, active ? "custom-field.activated" : "custom-field.deactivated", row.Code);
        await db.SaveChangesAsync(ct);
        return Results.Ok(ToView(row));
    }

    private static Guid TenantId(ClaimsPrincipal user) => Guid.TryParse(user.FindFirstValue("tenant_id"), out var id) ? id : Guid.Empty;
    private static bool TryUser(ClaimsPrincipal user, out Guid tenantId, out Guid userId, out string role)
    {
        tenantId = TenantId(user);
        userId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub"), out var id) ? id : Guid.Empty;
        role = user.FindFirstValue("role") ?? "";
        return tenantId != Guid.Empty && userId != Guid.Empty;
    }

    private static async Task<bool> Allowed(ClaimsPrincipal user, IPlatformPermissionAuthorizer auth, string action, CancellationToken ct, string path, string method)
    {
        if (!TryUser(user, out var tenantId, out var userId, out var role)) return false;
        if (action != "read" && role != "TenantAdmin" && role != "TenantDeveloper") return false;
        var permission = PlatformPermissionCatalog.Definitions.First(x => x.ResourceType == "custom-field-admin" && x.Action == action);
        var resolved = new ResolvedPlatformPermission(permission, new Dictionary<string, string> { ["subject.userId"] = userId.ToString("D"), ["subject.role"] = role, ["resource.type"] = permission.ResourceType, ["resource.tenantId"] = tenantId.ToString("D"), ["request.method"] = method, ["request.action"] = action });
        return await auth.IsAllowedAsync(tenantId, userId, role, resolved, ct);
    }

    private static object ToView(ICustomFieldShape x) => new { id = x.Id, code = x.Code, label = x.Label, dataType = x.DataType, maxLength = x.MaxLength, version = x.Version, isRequired = x.IsRequired, isActive = x.IsActive, sortOrder = x.SortOrder, defaultValue = x.DefaultValue, helpText = x.HelpText, options = JsonArray(x.OptionsJson), unmatched = false };
    private static object? JsonArray(string? json) { try { return json is null ? null : JsonSerializer.Deserialize<JsonElement>(json); } catch { return null; } }

    private static void Apply(ICustomFieldDefinition definition, DefinitionWrite body)
    {
        definition.Label = body.Label.Trim();
        definition.DataType = body.DataType;
        definition.MaxLength = body.DataType == CustomFieldDataType.Text ? body.MaxLength : 0;
        definition.IsRequired = body.IsRequired;
        definition.DefaultValue = body.DefaultValue;
        definition.HelpText = body.HelpText;
        definition.OptionsJson = body.DataType == CustomFieldDataType.Choice ? JsonSerializer.Serialize(body.Options) : null;
        if (body.SortOrder is not null) definition.SortOrder = body.SortOrder.Value;
    }

    private static void Restore(ICustomFieldDefinition definition, ICustomFieldRevision revision)
    {
        definition.Label = revision.Label;
        definition.DataType = revision.DataType;
        definition.MaxLength = revision.MaxLength;
        definition.IsRequired = revision.IsRequired;
        definition.IsActive = revision.IsActive;
        definition.SortOrder = revision.SortOrder;
        definition.DefaultValue = revision.DefaultValue;
        definition.HelpText = revision.HelpText;
        definition.OptionsJson = revision.OptionsJson;
    }

    private static bool Valid(DefinitionWrite body, out string error)
    {
        error = "";
        if (string.IsNullOrWhiteSpace(body.Label) || body.Label.Trim().Length > 200 || !Enum.IsDefined(body.DataType)) { error = "Etiket veya veri türü geçersiz."; return false; }
        if (!string.IsNullOrWhiteSpace(body.Code) && (body.Code.Length > 40 || !body.Code.All(ch => char.IsAsciiLetterOrDigit(ch) || ch is '-' or '_'))) { error = "Kod en fazla 40 ASCII harf, rakam, kısa çizgi veya alt çizgi içerebilir."; return false; }
        if (body.DataType == CustomFieldDataType.Text && body.MaxLength is < 1 or > 500) { error = "Metin uzunluğu 1–500 arasında olmalıdır."; return false; }
        if ((body.HelpText?.Length ?? 0) > 500 || (body.DefaultValue?.Length ?? 0) > 500) { error = "Yardım ve varsayılan değer en fazla 500 karakter olabilir."; return false; }
        if (body.DataType == CustomFieldDataType.Choice)
        {
            if (body.Options is null || body.Options.Count is < 1 or > 100 || body.Options.Any(x => string.IsNullOrWhiteSpace(x) || x.Length > 200) || body.Options.Distinct(StringComparer.OrdinalIgnoreCase).Count() != body.Options.Count) { error = "Seçenekler 1–100 adet, benzersiz ve en fazla 200 karakter olmalıdır."; return false; }
            if (body.DefaultValue is not null && !body.Options.Contains(body.DefaultValue, StringComparer.Ordinal)) { error = "Varsayılan değer seçeneklerden biri olmalıdır."; return false; }
        }
        else if (body.Options is { Count: > 0 }) { error = "Seçenekler yalnız Choice türünde kullanılabilir."; return false; }
        if (body.DefaultValue is not null && !StockCustomFieldValidation.TryNormalize(body.DataType, body.DataType == CustomFieldDataType.Text ? body.MaxLength : 0,
                body.DefaultValue, out _, body.DataType == CustomFieldDataType.Choice ? JsonSerializer.Serialize(body.Options) : null))
        { error = "Varsayılan değer veri türüyle uyumlu değil."; return false; }
        return true;
    }

    private static async Task<string> UniqueCode(IDefinitionStore store, Guid tenantId, string basis, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(basis)) basis = "alan";
        var used = (await store.GetCodesAsync(tenantId, ct)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var candidate = basis;
        var i = 2;
        while (used.Contains(candidate)) candidate = $"{basis}_{i++}";
        return candidate;
    }

    private static string Slug(string label)
    {
        var normalized = label.Trim().ToLower(CultureInfo.GetCultureInfo("tr-TR")).Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder();
        var underscore = false;
        foreach (var ch in normalized)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) == UnicodeCategory.NonSpacingMark) continue;
            var c = ch switch { 'ı' => 'i', 'ğ' => 'g', 'ü' => 'u', 'ş' => 's', 'ö' => 'o', 'ç' => 'c', _ => ch };
            if (char.IsAsciiLetterOrDigit(c)) { if (underscore && sb.Length > 0) sb.Append('_'); sb.Append(c); underscore = false; }
            else underscore = true;
        }
        var result = sb.ToString().Trim('_');
        return result[..Math.Min(result.Length, 40)];
    }

    private static void AddRevision(TenantDbContext db, IDefinitionStore store, ICustomFieldDefinition definition, ClaimsPrincipal user, string kind)
    {
        var userId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub"), out var id) ? id : (Guid?)null;
        store.AddRevision(store.CreateRevision(definition, userId, kind));
    }

    private static void AddAudit(TenantDbContext db, Guid tenantId, ClaimsPrincipal user, string action, string resource) => db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub"), out var id) ? id : Guid.Empty, Action = action, Resource = AuditResourceSanitizer.Sanitize(resource) });

    private static bool ContainsCustomFieldBlock(string json, string entity)
    {
        var operations = new Dictionary<string, string>(StringComparer.Ordinal);
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.TryGetProperty("queries", out var queries) && queries.ValueKind == JsonValueKind.Array)
                foreach (var query in queries.EnumerateArray())
                    if (query.TryGetProperty("id", out var id) && id.ValueKind == JsonValueKind.String
                        && query.TryGetProperty("operation", out var operation) && operation.ValueKind == JsonValueKind.String)
                        operations[id.GetString()!] = operation.GetString()!;
            return Walk(doc.RootElement);
        }
        catch (JsonException) { return false; }
        bool Walk(JsonElement el)
        {
            if (el.ValueKind == JsonValueKind.Object)
            {
                if (el.TryGetProperty("type", out var type) && type.GetString() == "customFieldsBlock" && el.TryGetProperty("props", out var props))
                {
                    foreach (var key in new[] { "entity", "entityType", "recordType", "target" }) if (props.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String && value.GetString() == entity) return true;
                    if (props.TryGetProperty("valuesQuery", out var queryId) && queryId.ValueKind == JsonValueKind.String
                        && operations.TryGetValue(queryId.GetString()!, out var operation) && OperationMatches(entity, operation)) return true;
                }
                return el.EnumerateObject().Any(x => Walk(x.Value));
            }
            return el.ValueKind == JsonValueKind.Array && el.EnumerateArray().Any(Walk);
        }
    }

    private static bool OperationMatches(string entity, string operation)
    {
        var prefix = entity switch
        {
            "customers" => "cari.", "stockItems" => "stok.", "warehouses" => "depo.",
            "salesQuotes" => "satis.teklif", "salesOrders" => "satis.siparis", "salesInvoices" => "satis.fatura",
            "purchaseRequests" => "satinalma.talep", "purchaseSupplierQuotes" => "satinalma.tedarikciTeklif",
            "purchaseOrders" => "satinalma.siparis", "purchaseReceipts" => "satinalma.malKabul", _ => "\0"
        };
        return operation.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) && operation.Contains("ozelAlanDegerleri", StringComparison.OrdinalIgnoreCase);
    }

    public sealed record DefinitionWrite(string Label, CustomFieldDataType DataType, int MaxLength = 0, bool IsRequired = false, string? DefaultValue = null, string? HelpText = null, IReadOnlyList<string>? Options = null, int? SortOrder = null, string? Code = null, int? ExpectedVersion = null);
    public sealed record OrderWrite(IReadOnlyList<Guid>? Ids, IReadOnlyDictionary<Guid, int>? ExpectedVersions = null);
    public sealed record RestoreWrite(int Version);
}
