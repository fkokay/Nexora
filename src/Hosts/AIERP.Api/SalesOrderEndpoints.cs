using System.Security.Claims;
using AIERP.Api;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

public static class SalesOrderEndpoints
{
    public static void MapSalesOrderEndpoints(this WebApplication app)
    {
        var orders = app.MapGroup("/api/sales/orders").WithTags("Satış Siparişleri").RequireAuthorization();
        orders.MapDelete("/{id:guid}", async (Guid id, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Guid.TryParse(principal.FindFirstValue("tenant_id"), out var tenantId) || principal.FindFirstValue("role") != "TenantAdmin") return Results.Forbid();
            await using var transaction = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(ct) : null;
            // Lock the order like the transitions do, so a concurrent Onayla cannot pass between this check and the delete.
            await LockOrderAsync(db, tenantId, id, ct);
            var order = await db.SalesOrders.Include(x => x.Lines).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (order is null) return Results.NotFound();
            if (!SalesOrderLifecycle.CanEdit(order.Status) ||
                await db.SalesDeliveries.AnyAsync(x => x.TenantId == tenantId && x.OrderId == id, ct) ||
                await db.SalesInvoices.AnyAsync(x => x.TenantId == tenantId && x.OrderId == id, ct) ||
                await db.SalesOrderReservations.AnyAsync(x => x.TenantId == tenantId && x.OrderId == id, ct))
                return Results.Conflict(new { error = "Yalnızca taslak siparişler silinebilir; irsaliye, fatura veya rezervasyon kaydı bulunan sipariş silinemez." });

            var revisions = await db.SalesOrderCustomFieldValueRevisions.Where(x => x.TenantId == tenantId && x.OrderId == id).ToListAsync(ct);
            var values = await db.SalesOrderCustomFieldValues.Where(x => x.TenantId == tenantId && x.OrderId == id).ToListAsync(ct);
            db.SalesOrderCustomFieldValueRevisions.RemoveRange(revisions);
            db.SalesOrderCustomFieldValues.RemoveRange(values);
            db.SalesOrders.Remove(order);
            var userId = Guid.TryParse(principal.FindFirstValue("sub") ?? principal.FindFirstValue(ClaimTypes.NameIdentifier), out var parsedUserId) ? parsedUserId : (Guid?)null;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "sales-order.deleted", Resource = order.Code });
            try { await db.SaveChangesAsync(ct); if (transaction is not null) await transaction.CommitAsync(ct); }
            catch (DbUpdateException) { return Results.Conflict(new { error = "Sipariş ilişkili bir kayıt nedeniyle silinemedi. Sayfayı yenileyip ilişkili işlemleri kontrol edin." }); }
            return Results.NoContent();
        });
        orders.MapPost("/", async (SalesOrderWriteRequest request, ClaimsPrincipal principal, TenantDbContext db,
            ILogger<Program> logger, CancellationToken ct) =>
        {
            if (!Guid.TryParse(principal.FindFirstValue("tenant_id"), out var tenantId)) return Results.Forbid();
            var userId = Guid.TryParse(principal.FindFirstValue("sub") ?? principal.FindFirstValue(ClaimTypes.NameIdentifier), out var parsedUserId)
                ? parsedUserId : (Guid?)null;
            var code = request.Code?.Trim().ToUpperInvariant() ?? "";
            if (code.Length > 40 || (code.Length > 0 && !System.Text.RegularExpressions.Regex.IsMatch(code, "^[A-Z0-9][A-Z0-9._/-]{0,39}$")))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["code"] = ["Sipariş numarası en fazla 40 karakter olmalı; harf, sayı, nokta, kısa çizgi ve / içerebilir."] });
            if (request.Lines is null || request.Lines.Count is < 1 or > 200)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["lines"] = ["Sipariş 1–200 stok satırı içermelidir."] });
            if (request.RequestedDeliveryDate is { } deliveryDate && deliveryDate < request.OrderDate)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["requestedDeliveryDate"] = ["İstenen teslim tarihi sipariş tarihinden önce olamaz."] });
            if (!string.IsNullOrWhiteSpace(code) && await db.SalesOrders.AnyAsync(x => x.TenantId == tenantId && x.Code == code, ct))
                return Results.Conflict(new { error = "Bu satış siparişi numarası bu firmada zaten kullanılıyor." });
            var customer = await db.CustomerAccounts.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == request.CustomerId && x.IsActive, ct);
            if (customer is null || customer.Type is not (CounterpartyType.Customer or CounterpartyType.Both or CounterpartyType.Dealer))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["customerId"] = ["Aktif müşteri türünde bir cari seçilmelidir."] });
            var currencyCode = request.CurrencyCode?.Trim().ToUpperInvariant();
            if (currencyCode != customer.CurrencyCode)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["currencyCode"] = [$"Sipariş dövizi seçilen carinin döviziyle ({customer.CurrencyCode}) aynı olmalıdır."] });
            if (request.SalespersonEmployeeId is { } salespersonId && !await db.EmployeeRecords.AsNoTracking().AnyAsync(x => x.TenantId == tenantId && x.Id == salespersonId && x.Status == EmployeeEmploymentStatus.Active, ct))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["salespersonEmployeeId"] = ["Aktif bir plasiyer seçilmelidir."] });
            if (request.ProjectId is { } projectId && !await db.OperationalProjects.AsNoTracking().AnyAsync(x => x.TenantId == tenantId && x.Id == projectId, ct))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["projectId"] = ["Proje bu tenant içinde bulunamadı."] });

            var definitions = db.Database.IsRelational()
                ? await db.SalesOrderCustomFieldDefinitions.FromSqlInterpolated($"SELECT * FROM [dbo].[SalesOrderCustomFieldDefinitions] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [IsActive] = 1").ToListAsync(ct)
                : await db.SalesOrderCustomFieldDefinitions.Where(x => x.TenantId == tenantId && x.IsActive).ToListAsync(ct);
            var normalizedFields = new Dictionary<Guid, (SalesOrderCustomFieldDefinition Definition, string Value)>();
            var fieldErrors = new Dictionary<string, string[]>();
            if (request.CustomFields is { Count: > 40 }) fieldErrors["customFields"] = ["En fazla 40 özel alan gönderilebilir."];
            if (request.CustomFields is not null) foreach (var pair in request.CustomFields)
            {
                var definition = definitions.FirstOrDefault(x => string.Equals(x.Code, pair.Key, StringComparison.OrdinalIgnoreCase));
                if (definition is null) { fieldErrors[$"customFields.{pair.Key}"] = ["Alan kodu bu tenant içinde etkin değil."]; continue; }
                if (!StockCustomFieldValidation.TryNormalize(definition.DataType, definition.MaxLength, pair.Value, out var value, definition.OptionsJson)) { fieldErrors[$"customFields.{pair.Key}"] = [$"'{definition.Label}' alanı veri türü veya uzunluk sınırına uymuyor."]; continue; }
                if (value.Length > 0) normalizedFields[definition.Id] = (definition, value);
            }
            var missingField = definitions.FirstOrDefault(x => x.IsRequired && !normalizedFields.ContainsKey(x.Id));
            if (missingField is not null) fieldErrors[$"customFields.{missingField.Code}"] = [$"'{missingField.Label}' alanı zorunludur."];
            if (fieldErrors.Count > 0) return Results.ValidationProblem(fieldErrors);

            var itemIds = request.Lines.Select(x => x.StockItemId).Distinct().ToArray();
            var items = await db.StockItems.AsNoTracking().Where(x => x.TenantId == tenantId && x.IsActive && itemIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);
            if (items.Count != itemIds.Length) return Results.ValidationProblem(new Dictionary<string, string[]> { ["lines"] = ["Satırlardaki stok kartlarından biri bulunamadı veya pasif."] });
            // Shared with POST /api/sales/orders/preview (satis.siparis.hesapla).
            var (normalizedOrNull, lineErrors) = await SalesDocumentCalculator.NormalizeOrderLinesAsync(db, tenantId, request.Lines, currencyCode!, request.OrderDate, items, ct);
            if (lineErrors is not null) return Results.ValidationProblem(lineErrors);
            var normalizedLines = normalizedOrNull!;
            SalesQuoteTotals totals;
            try { totals = SalesDocumentCalculator.Totals(normalizedLines); }
            catch (OverflowException) { return Results.ValidationProblem(new Dictionary<string, string[]> { ["lines"] = ["Sipariş toplamı desteklenen decimal(18,2) sınırını aşıyor."] }); }

            if (string.IsNullOrWhiteSpace(code)) code = await TenantDocumentNumbering.NextAsync(db, tenantId, "SalesOrder", null, request.OrderDate, ct);
            if (await db.SalesOrders.AnyAsync(x => x.TenantId == tenantId && x.Code == code, ct))
                return Results.Conflict(new { error = "Bu satış siparişi numarası bu firmada zaten kullanılıyor." });

            var order = new SalesOrder { TenantId = tenantId, ProjectId = request.ProjectId, QuoteId = null, CustomerId = customer.Id, Code = code,
                SalespersonEmployeeId = request.SalespersonEmployeeId,
                OrderDate = request.OrderDate, RequestedDeliveryDate = request.RequestedDeliveryDate, CurrencyCode = currencyCode!,
                Status = SalesOrderStatus.Draft, Subtotal = totals.Subtotal, DiscountTotal = totals.DiscountTotal, TaxTotal = totals.TaxTotal, GrandTotal = totals.GrandTotal };
            for (var i = 0; i < normalizedLines.Count; i++)
            {
                var normalized = normalizedLines[i]; var source = normalized.Base; var input = normalized.Input;
                var item = items[source.StockItemId]; var amounts = SalesQuoteValidation.Calculate(source);
                order.Lines.Add(new SalesOrderLine { TenantId = tenantId, Order = order, LineNumber = i + 1, StockItemId = item.Id,
                    StockCode = item.Code, StockName = item.Name, UnitCode = item.UnitCode,
                    EnteredCurrencyCode = SalesQuoteCurrencyConversion.NormalizeCurrency(input.CurrencyCode, currencyCode!),
                    EnteredUnitPrice = input.UnitPrice, EnteredUnitCode = string.IsNullOrWhiteSpace(input.UnitCode) ? item.UnitCode : input.UnitCode.Trim().ToUpperInvariant(),
                    ExchangeRateToOrderCurrency = normalized.Rate, Quantity = source.Quantity, UnitPrice = source.UnitPrice,
                    DiscountPercent = source.DiscountPercent, VatPercent = source.VatPercent, IsVatIncluded = source.IsVatIncluded, LineSubtotal = amounts.LineSubtotal,
                    DiscountAmount = amounts.DiscountAmount, TaxAmount = amounts.TaxAmount, LineTotal = amounts.LineTotal });
            }
            db.SalesOrders.Add(order);
            if (userId is { } creatorId)
                await BusinessRuleEndpoints.ApplySalesOrderRulesAsync(db, order, creatorId, TenantBusinessRuleEngine.SalesOrderCreated, ct);
            foreach (var field in normalizedFields.Values)
            {
                db.SalesOrderCustomFieldValues.Add(new SalesOrderCustomFieldValue { TenantId = tenantId, OrderId = order.Id, DefinitionId = field.Definition.Id, Value = field.Value, DefinitionVersion = field.Definition.Version });
                db.SalesOrderCustomFieldValueRevisions.Add(new SalesOrderCustomFieldValueRevision { TenantId = tenantId, OrderId = order.Id, DefinitionId = field.Definition.Id, NewValue = field.Value, DefinitionVersion = field.Definition.Version, ChangedByUserId = userId });
            }
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "sales-order.created-direct", Resource = code });
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateException ex) when (IsUniqueViolation(ex))
            {
                logger.LogWarning(ex, "Sales order code conflict for tenant {TenantId} and order {OrderCode}.", tenantId, SanitizeForLog(code));
                return Results.Conflict(new { error = "Bu satış siparişi numarası bu firmada zaten kullanılıyor.", code = "sales_order.code_conflict" });
            }
            catch (DbUpdateException ex)
            {
                logger.LogError(ex, "Could not persist sales order for tenant {TenantId} and order {OrderCode}.", tenantId, SanitizeForLog(code));
                return Results.Json(new
                {
                    error = "Sipariş kaydedilemedi. Veritabanında bir kayıt kısıtı oluştu; sistem günlüğünde ayrıntı kaydedildi.",
                    code = "sales_order.persistence_failed"
                }, statusCode: StatusCodes.Status500InternalServerError);
            }
            var project = order.ProjectId is { } createdProjectId ? await db.OperationalProjects.AsNoTracking().Where(x => x.TenantId == tenantId && x.Id == createdProjectId).Select(x => new { x.Code, x.Name }).SingleAsync(ct) : null;
            return Results.Created($"/api/sales/orders/{order.Id}", new SalesOrderSummary(order.Id, order.Code, null, "Bağımsız", customer.Id,
                customer.Name, order.OrderDate, order.CurrencyCode, order.Status, order.GrandTotal, order.Lines.Count, order.CreatedAt, order.RequestedDeliveryDate, order.SalespersonEmployeeId,
                order.ProjectId, project?.Code, project?.Name));
        });
        orders.MapPut("/{id:guid}", async (Guid id, SalesOrderWriteRequest request, ClaimsPrincipal principal,
            TenantDbContext db, ILogger<Program> logger, CancellationToken ct) =>
        {
            if (!Guid.TryParse(principal.FindFirstValue("tenant_id"), out var tenantId)) return Results.Forbid();
            if (request.ProjectId is { } projectId && !await db.OperationalProjects.AsNoTracking().AnyAsync(x => x.TenantId == tenantId && x.Id == projectId, ct))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["projectId"] = ["Proje bu tenant içinde bulunamadı."] });
            var userId = Guid.TryParse(principal.FindFirstValue("sub") ?? principal.FindFirstValue(ClaimTypes.NameIdentifier), out var parsedUserId)
                ? parsedUserId : (Guid?)null;
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            // Lock the order like the transitions do, so a concurrent Onayla cannot approve content this edit is replacing.
            await LockOrderAsync(db, tenantId, id, ct);
            var order = await db.SalesOrders.Include(x => x.Quote).Include(x => x.Customer).Include(x => x.Lines)
                .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (order is null) return Results.NotFound();
            if (!SalesOrderLifecycle.CanEdit(order.Status) ||
                await db.SalesDeliveries.AnyAsync(x => x.TenantId == tenantId && x.OrderId == id, ct) ||
                await db.SalesInvoices.AnyAsync(x => x.TenantId == tenantId && x.OrderId == id, ct) ||
                await db.SalesOrderReservations.AnyAsync(x => x.TenantId == tenantId && x.OrderId == id, ct))
                return Results.Conflict(new { error = "Yalnızca taslak siparişler düzenlenebilir; sevkiyat, fatura veya rezervasyonu olan sipariş düzenlenemez." });

            var code = request.Code?.Trim().ToUpperInvariant() ?? "";
            if (code.Length is < 1 or > 40 || !System.Text.RegularExpressions.Regex.IsMatch(code, "^[A-Z0-9][A-Z0-9._/-]{0,39}$"))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["code"] = ["Sipariş numarası 1–40 karakter olmalı; harf, sayı, nokta, kısa çizgi ve / içerebilir."] });
            if (await db.SalesOrders.AnyAsync(x => x.TenantId == tenantId && x.Id != id && x.Code == code, ct))
                return Results.Conflict(new { error = "Bu satış siparişi numarası bu firmada zaten kullanılıyor." });
            if (request.Lines is null || request.Lines.Count is < 1 or > 200)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["lines"] = ["Sipariş 1–200 stok satırı içermelidir."] });
            if (request.RequestedDeliveryDate is { } deliveryDate && deliveryDate < request.OrderDate)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["requestedDeliveryDate"] = ["İstenen teslim tarihi sipariş tarihinden önce olamaz."] });

            // Tracked: the order's Customer is already tracked through Include, and assigning a second (untracked) instance with the
            // same key below threw "another instance with the same key value is already being tracked".
            var customer = await db.CustomerAccounts.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == request.CustomerId && x.IsActive, ct);
            if (customer is null || customer.Type is not (CounterpartyType.Customer or CounterpartyType.Both or CounterpartyType.Dealer))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["customerId"] = ["Aktif müşteri türünde bir cari seçilmelidir."] });
            var currencyCode = request.CurrencyCode?.Trim().ToUpperInvariant();
            if (currencyCode != customer.CurrencyCode)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["currencyCode"] = [$"Sipariş dövizi seçilen carinin döviziyle ({customer.CurrencyCode}) aynı olmalıdır."] });
            if (request.SalespersonEmployeeId is { } salespersonId && !await db.EmployeeRecords.AsNoTracking().AnyAsync(x => x.TenantId == tenantId && x.Id == salespersonId && x.Status == EmployeeEmploymentStatus.Active, ct))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["salespersonEmployeeId"] = ["Aktif bir plasiyer seçilmelidir."] });

            var definitions = await db.SalesOrderCustomFieldDefinitions.Where(x => x.TenantId == tenantId && x.IsActive).ToListAsync(ct);
            var normalizedFields = new Dictionary<Guid, (SalesOrderCustomFieldDefinition Definition, string Value)>();
            var fieldErrors = new Dictionary<string, string[]>();
            if (request.CustomFields is { Count: > 40 }) fieldErrors["customFields"] = ["En fazla 40 özel alan gönderilebilir."];
            if (request.CustomFields is not null) foreach (var pair in request.CustomFields)
            {
                var definition = definitions.FirstOrDefault(x => string.Equals(x.Code, pair.Key, StringComparison.OrdinalIgnoreCase));
                if (definition is null) { fieldErrors[$"customFields.{pair.Key}"] = ["Alan kodu bu tenant içinde etkin değil."]; continue; }
                if (!StockCustomFieldValidation.TryNormalize(definition.DataType, definition.MaxLength, pair.Value, out var value, definition.OptionsJson)) { fieldErrors[$"customFields.{pair.Key}"] = [$"'{definition.Label}' alanı veri türü veya uzunluk sınırına uymuyor."]; continue; }
                if (value.Length > 0) normalizedFields[definition.Id] = (definition, value);
            }
            var missingField = definitions.FirstOrDefault(x => x.IsRequired && !normalizedFields.ContainsKey(x.Id));
            if (missingField is not null) fieldErrors[$"customFields.{missingField.Code}"] = [$"'{missingField.Label}' alanı zorunludur."];
            if (fieldErrors.Count > 0) return Results.ValidationProblem(fieldErrors);

            var itemIds = request.Lines.Select(x => x.StockItemId).Distinct().ToArray();
            var items = await db.StockItems.AsNoTracking().Where(x => x.TenantId == tenantId && x.IsActive && itemIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);
            if (items.Count != itemIds.Length) return Results.ValidationProblem(new Dictionary<string, string[]> { ["lines"] = ["Satırlardaki stok kartlarından biri bulunamadı veya pasif."] });
            // Shared with POST /api/sales/orders/preview (satis.siparis.hesapla).
            var (normalizedOrNull, lineErrors) = await SalesDocumentCalculator.NormalizeOrderLinesAsync(db, tenantId, request.Lines, currencyCode!, request.OrderDate, items, ct);
            if (lineErrors is not null) return Results.ValidationProblem(lineErrors);
            var normalizedLines = normalizedOrNull!;
            SalesQuoteTotals totals;
            try { totals = SalesDocumentCalculator.Totals(normalizedLines); }
            catch (OverflowException) { return Results.ValidationProblem(new Dictionary<string, string[]> { ["lines"] = ["Sipariş toplamı desteklenen decimal(18,2) sınırını aşıyor."] }); }

            order.Code = code; order.ProjectId = request.ProjectId; order.CustomerId = customer.Id; order.Customer = customer; order.OrderDate = request.OrderDate;
            order.SalespersonEmployeeId = request.SalespersonEmployeeId;
            order.RequestedDeliveryDate = request.RequestedDeliveryDate; order.CurrencyCode = currencyCode!;
            order.Subtotal = totals.Subtotal; order.DiscountTotal = totals.DiscountTotal; order.TaxTotal = totals.TaxTotal; order.GrandTotal = totals.GrandTotal;
            db.SalesOrderLines.RemoveRange(order.Lines);
            order.Lines.Clear();
            for (var i = 0; i < normalizedLines.Count; i++)
            {
                var normalized = normalizedLines[i]; var source = normalized.Base; var input = normalized.Input; var item = items[source.StockItemId];
                var amounts = SalesQuoteValidation.Calculate(source);
                order.Lines.Add(new SalesOrderLine { TenantId = tenantId, Order = order, LineNumber = i + 1, StockItemId = item.Id,
                    StockCode = item.Code, StockName = item.Name, UnitCode = item.UnitCode,
                    EnteredCurrencyCode = SalesQuoteCurrencyConversion.NormalizeCurrency(input.CurrencyCode, currencyCode!), EnteredUnitPrice = input.UnitPrice,
                    EnteredUnitCode = string.IsNullOrWhiteSpace(input.UnitCode) ? item.UnitCode : input.UnitCode.Trim().ToUpperInvariant(), ExchangeRateToOrderCurrency = normalized.Rate,
                    Quantity = source.Quantity, UnitPrice = source.UnitPrice, DiscountPercent = source.DiscountPercent, VatPercent = source.VatPercent, IsVatIncluded = source.IsVatIncluded,
                    LineSubtotal = amounts.LineSubtotal, DiscountAmount = amounts.DiscountAmount, TaxAmount = amounts.TaxAmount, LineTotal = amounts.LineTotal });
            }
            var currentValues = await db.SalesOrderCustomFieldValues.Where(x => x.TenantId == tenantId && x.OrderId == id).ToListAsync(ct);
            foreach (var field in normalizedFields.Values)
            {
                var existing = currentValues.FirstOrDefault(x => x.DefinitionId == field.Definition.Id);
                var previous = existing?.Value;
                if (existing is null) db.SalesOrderCustomFieldValues.Add(new SalesOrderCustomFieldValue { TenantId = tenantId, OrderId = id, DefinitionId = field.Definition.Id, Value = field.Value, DefinitionVersion = field.Definition.Version });
                else { existing.Value = field.Value; existing.DefinitionVersion = field.Definition.Version; }
                if (!string.Equals(previous, field.Value, StringComparison.Ordinal)) db.SalesOrderCustomFieldValueRevisions.Add(new SalesOrderCustomFieldValueRevision { TenantId = tenantId, OrderId = id, DefinitionId = field.Definition.Id, PreviousValue = previous, NewValue = field.Value, DefinitionVersion = field.Definition.Version, ChangedByUserId = userId });
            }
            var removed = currentValues.Where(x => !normalizedFields.ContainsKey(x.DefinitionId)).ToList();
            foreach (var value in removed)
            {
                db.SalesOrderCustomFieldValues.Remove(value);
                db.SalesOrderCustomFieldValueRevisions.Add(new SalesOrderCustomFieldValueRevision { TenantId = tenantId, OrderId = id, DefinitionId = value.DefinitionId, PreviousValue = value.Value, NewValue = null, DefinitionVersion = value.DefinitionVersion, ChangedByUserId = userId });
            }
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "sales-order.updated", Resource = code });
            try { await db.SaveChangesAsync(ct); await transaction.CommitAsync(ct); }
            catch (DbUpdateException ex) when (IsUniqueViolation(ex))
            {
                logger.LogWarning(ex, "Sales order code conflict for tenant {TenantId} and order {OrderCode}.", tenantId, SanitizeForLog(code));
                return Results.Conflict(new { error = "Bu satış siparişi numarası bu firmada zaten kullanılıyor.", code = "sales_order.code_conflict" });
            }
            catch (DbUpdateException ex)
            {
                logger.LogError(ex, "Could not update sales order for tenant {TenantId} and order {OrderCode}.", tenantId, SanitizeForLog(code));
                return Results.Json(new { error = "Sipariş güncellenemedi. Veritabanı kısıtı oluştu.", code = "sales_order.update_failed" }, statusCode: StatusCodes.Status500InternalServerError);
            }
            var project = order.ProjectId is { } updatedProjectId ? await db.OperationalProjects.AsNoTracking().Where(x => x.TenantId == tenantId && x.Id == updatedProjectId).Select(x => new { x.Code, x.Name }).SingleAsync(ct) : null;
            return Results.Ok(new SalesOrderSummary(order.Id, order.Code, order.QuoteId, order.Quote?.Code ?? "Bağımsız", customer.Id,
                customer.Name, order.OrderDate, order.CurrencyCode, order.Status, order.GrandTotal, order.Lines.Count, order.CreatedAt, order.RequestedDeliveryDate, order.SalespersonEmployeeId,
                order.ProjectId, project?.Code, project?.Name));
        });
        orders.MapPut("/{id:guid}/delivery-date", async (Guid id, SalesOrderDeliveryDateWriteRequest request,
            ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Guid.TryParse(principal.FindFirstValue("tenant_id"), out var tenantId)) return Results.Forbid();
            var userId = Guid.TryParse(principal.FindFirstValue("sub") ?? principal.FindFirstValue(ClaimTypes.NameIdentifier), out var parsedUserId)
                ? parsedUserId : (Guid?)null;
            var order = await db.SalesOrders.Include(x => x.Project).Include(x => x.Quote).Include(x => x.Customer).Include(x => x.Lines)
                .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (order is null) return Results.NotFound();
            if (!SalesOrderLifecycle.CanEditDeliveryDateOrCustomFields(order.Status))
                return Results.Conflict(new { error = "Yalnızca taslak ya da onaylı satış siparişlerinin teslim tarihi düzenlenebilir." });
            if (request.RequestedDeliveryDate is { } date && date < order.OrderDate)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["requestedDeliveryDate"] = ["İstenen teslim tarihi sipariş tarihinden önce olamaz."] });

            var previous = order.RequestedDeliveryDate;
            order.RequestedDeliveryDate = request.RequestedDeliveryDate;
            db.AuditEvents.Add(new AuditEvent
            {
                TenantId = tenantId, UserId = userId, Action = "sales-order.delivery-date-updated",
                Resource = $"{order.Code}:{previous?.ToString("yyyy-MM-dd") ?? "unspecified"}->{request.RequestedDeliveryDate?.ToString("yyyy-MM-dd") ?? "unspecified"}"
            });
            await db.SaveChangesAsync(ct);
            return Results.Ok(new SalesOrderSummary(order.Id, order.Code, order.QuoteId, order.Quote?.Code ?? "Bağımsız", order.CustomerId,
                order.Customer.Name, order.OrderDate, order.CurrencyCode, order.Status, order.GrandTotal, order.Lines.Count,
                order.CreatedAt, order.RequestedDeliveryDate, order.SalespersonEmployeeId, order.ProjectId, order.Project?.Code, order.Project?.Name));
        });
    }

    /// <summary>UPDLOCK, HOLDLOCK on the order row for the rest of the caller's transaction (no-op on non-relational providers).</summary>
    private static async Task LockOrderAsync(TenantDbContext db, Guid tenantId, Guid id, CancellationToken ct)
    {
        if (db.Database.IsRelational())
            await db.SalesOrders.FromSqlInterpolated($"SELECT * FROM [dbo].[SalesOrders] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {id}")
                .AsNoTracking().Select(x => x.Id).ToListAsync(ct);
    }

    private static string SanitizeForLog(string? value)
    {
        if (string.IsNullOrEmpty(value)) return string.Empty;
        return value
            .Replace("\r", string.Empty)
            .Replace("\n", string.Empty);
    }

    private static bool IsUniqueViolation(DbUpdateException exception) =>
        exception.GetBaseException() is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 };
}
