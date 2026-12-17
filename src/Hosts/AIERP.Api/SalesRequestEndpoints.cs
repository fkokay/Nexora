using System.Security.Claims;
using AIERP.Api;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Satış talebi: müşteriden gelen ürün talebi. Talepten teklif oluşturma, mevcut teklif oluşturma uç noktasına
/// `salesRequestId` gönderilerek yapılır. Teklif satırları karşılık geldikleri talep satırını taşır; talep, satırlarının bir kısmına
/// teklif verildiyse "PartiallyQuoted", tümüne verildiyse "Quoted" durumuna geçer (bkz. <see cref="SalesRequestQuoteCoverage"/>).
/// </summary>
public static class SalesRequestEndpoints
{
    private const int MaxLines = 100;
    private const decimal MaxQuantity = 99999999999999.9999m;

    public static void MapSalesRequestEndpoints(this WebApplication app)
    {
        var requests = app.MapGroup("/api/sales/requests").WithTags("Satış Talepleri").RequireAuthorization();

        requests.MapGet("/", async (ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct, string? q = null,
            Guid? customerId = null,
            SalesRequestStatus? status = null, DateOnly? dateFrom = null, DateOnly? dateTo = null,
            DateOnly? neededByFrom = null, DateOnly? neededByTo = null, int page = 1, int pageSize = 25, string? requestCode = null) =>
        {
            if (!TryGetTenantId(principal, out var tenantId)) return Results.Forbid();
            page = Math.Max(1, page); pageSize = Math.Clamp(pageSize, 1, 100);
            if (status is { } requestedStatus && !Enum.IsDefined(requestedStatus))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["status"] = ["Geçerli bir talep durumu seçin."] });
            if (dateFrom > dateTo || neededByFrom > neededByTo)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["dateFrom"] = ["Başlangıç tarihi bitiş tarihinden sonra olamaz."] });
            var query = db.SalesRequests.AsNoTracking().Where(x => x.TenantId == tenantId);
            if (customerId is { } selectedCustomerId) query = query.Where(x => x.CustomerId == selectedCustomerId);
            if (status is { } selectedStatus) query = query.Where(x => x.Status == selectedStatus);
            if (dateFrom is { } start) query = query.Where(x => x.RequestDate >= start);
            if (dateTo is { } end) query = query.Where(x => x.RequestDate <= end);
            if (neededByFrom is { } needStart) query = query.Where(x => x.NeededByDate >= needStart);
            if (neededByTo is { } needEnd) query = query.Where(x => x.NeededByDate <= needEnd);
            if (!string.IsNullOrWhiteSpace(requestCode))
            {
                var exactCode = requestCode.Trim().ToUpperInvariant();
                query = query.Where(x => x.Code == exactCode);
            }
            if (!string.IsNullOrWhiteSpace(q))
            {
                var term = q.Trim();
                query = query.Where(x => x.Code.Contains(term) || (x.Customer != null && (x.Customer.Name.Contains(term) || x.Customer.Code.Contains(term))));
            }
            var total = await query.CountAsync(ct);
            var rows = await query.OrderByDescending(x => x.RequestDate).ThenByDescending(x => x.CreatedAt).Skip((page - 1) * pageSize).Take(pageSize)
                .Select(x => new SalesRequestSummary(x.Id, x.Code, x.CustomerId, x.Customer == null ? "" : x.Customer.Name, x.RequestDate, x.NeededByDate, x.Description,
                    x.Status, x.Lines.Count, x.Quotes.Count, x.CreatedAt))
                .ToListAsync(ct);
            return Results.Ok(new SalesRequestPage(rows, page, pageSize, total));
        });

        requests.MapGet("/{id:guid}", async (Guid id, ClaimsPrincipal principal, TenantDbContext db, PlatformDbContext platform, CancellationToken ct) =>
        {
            if (!TryGetTenantId(principal, out var tenantId)) return Results.Forbid();
            var request = await db.SalesRequests.AsNoTracking().Include(x => x.Customer).Include(x => x.Lines).Include(x => x.Quotes).ThenInclude(x => x.Lines)
                .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (request is null) return Results.NotFound();
            string? creator = null;
            if (request.CreatedByUserId is { } creatorId && creatorId != Guid.Empty)
                creator = await platform.TenantMemberships.AsNoTracking()
                    .Where(x => x.TenantId == tenantId && x.UserId == creatorId)
                    .Join(platform.Users.AsNoTracking(), membership => membership.UserId, account => account.Id,
                        (_, account) => account.DisplayName)
                    .FirstOrDefaultAsync(ct);
            return Results.Ok(ToView(request) with { CreatedByDisplayName = creator });
        });

        requests.MapPost("/", async (SalesRequestWriteRequest input, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryGetTenantId(principal, out var tenantId)) return Results.Forbid();
            var policy = await RequestEntryPolicyEndpoints.GetPolicyAsync(db, tenantId, ct);
            var errors = Validate(input, policy, codeRequired: false);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            var code = input.Code?.Trim().ToUpperInvariant();
            if (!string.IsNullOrEmpty(code) && await db.SalesRequests.AnyAsync(x => x.TenantId == tenantId && x.Code == code, ct))
                return Results.Conflict(new { error = "Bu talep numarası bu firmada zaten kullanılıyor." });
            var customer = input.CustomerId is null ? null : await db.CustomerAccounts.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == input.CustomerId && x.IsActive, ct);
            if (input.CustomerId is not null && (customer is null || customer.Type is not (CounterpartyType.Customer or CounterpartyType.Both)))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["customerId"] = ["Aktif müşteri türünde bir cari seçilmelidir."] });

            var request = new SalesRequest
            {
                TenantId = tenantId, CustomerId = customer?.Id, Code = code ?? "", RequestDate = input.RequestDate, NeededByDate = input.NeededByDate,
                Description = string.IsNullOrWhiteSpace(input.Description) ? null : input.Description.Trim(), CreatedByUserId = GetUserId(principal)
            };
            var lineErrors = await BuildLinesAsync(db, tenantId, input.Lines!, request.Lines, ct);
            if (lineErrors is not null) return Results.ValidationProblem(lineErrors);
            var automatic = string.IsNullOrEmpty(code);
            await using var transaction = automatic && db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(ct) : null;
            if (automatic)
            {
                code = await TenantDocumentNumbering.NextSalesRequestAsync(db, tenantId, input.RequestDate, ct);
                if (code is null)
                    return Results.Conflict(new { error = "Satış talebi numarası üretilemedi. Bir talep numarası girin." });
                request.Code = code;
            }
            db.SalesRequests.Add(request);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = GetUserId(principal), Action = "sales-request.created", Resource = request.Code });
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateException)
            {
                // Aynı numarayla eşzamanlı kayıt: benzersiz dizin ihlali çakışma olarak döner, diğer hatalar yükseltilir.
                if (!await db.SalesRequests.AsNoTracking().AnyAsync(x => x.TenantId == tenantId && x.Code == request.Code && x.Id != request.Id, ct)) throw;
                return Results.Conflict(new { error = "Bu talep numarası bu firmada zaten kullanılıyor." });
            }
            if (transaction is not null) await transaction.CommitAsync(ct);
            return Results.Created($"/api/sales/requests/{request.Id}", new SalesRequestSummary(request.Id, request.Code, customer?.Id, customer?.Name ?? "",
                request.RequestDate, request.NeededByDate, request.Description, request.Status, request.Lines.Count, 0, request.CreatedAt));
        });

        requests.MapPost("/{id:guid}/cancel", async (Guid id, SalesRequestCancelRequest input, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryGetTenantId(principal, out var tenantId)) return Results.Forbid();
            var reason = input.Reason?.Trim();
            if (string.IsNullOrEmpty(reason) || reason.Length > 500)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["reason"] = ["İptal gerekçesi zorunludur ve en fazla 500 karakter olabilir."] });
            var request = await db.SalesRequests.Include(x => x.Customer).Include(x => x.Lines).Include(x => x.Quotes)
                .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (request is null) return Results.NotFound();
            if (request.Status != SalesRequestStatus.Open || request.Quotes.Count > 0)
                return Results.Conflict(new { error = request.Status == SalesRequestStatus.Cancelled ? "Talep zaten iptal edilmiş." : "Teklif verilmiş talep iptal edilemez." });
            request.Status = SalesRequestStatus.Cancelled;
            request.CancelReason = reason;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = GetUserId(principal), Action = "sales-request.cancelled", Resource = request.Code });
            await db.SaveChangesAsync(ct);
            return Results.Ok(ToView(request));
        });

        // Düzenleme ve silme yalnızca henüz teklif hazırlanmamış, açık talepler içindir: teklif satırları talep satırlarına bağlıdır.
        requests.MapPut("/{id:guid}", async (Guid id, SalesRequestWriteRequest input, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryGetTenantId(principal, out var tenantId)) return Results.Forbid();
            var policy = await RequestEntryPolicyEndpoints.GetPolicyAsync(db, tenantId, ct);
            var errors = Validate(input, policy);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            var request = await db.SalesRequests.Include(x => x.Lines).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (request is null) return Results.NotFound();
            if (request.Status != SalesRequestStatus.Open || await db.SalesQuotes.AnyAsync(x => x.TenantId == tenantId && x.SourceSalesRequestId == id, ct))
                return Results.Conflict(new { error = "Yalnızca henüz teklif hazırlanmamış açık talepler düzenlenebilir." });
            var code = input.Code!.Trim().ToUpperInvariant();
            if (await db.SalesRequests.AnyAsync(x => x.TenantId == tenantId && x.Code == code && x.Id != id, ct))
                return Results.Conflict(new { error = "Bu talep numarası bu firmada zaten kullanılıyor." });
            var customer = input.CustomerId is null ? null : await db.CustomerAccounts.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == input.CustomerId && x.IsActive, ct);
            if (input.CustomerId is not null && (customer is null || customer.Type is not (CounterpartyType.Customer or CounterpartyType.Both)))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["customerId"] = ["Aktif müşteri türünde bir cari seçilmelidir."] });
            var newLines = new List<SalesRequestLine>();
            var lineErrors = await BuildLinesAsync(db, tenantId, input.Lines!, newLines, ct);
            if (lineErrors is not null) return Results.ValidationProblem(lineErrors);

            // Satır anahtarı (talep, satır no) olduğundan aynı numaralı satır yerinde güncellenir, fazlası silinir, eksiği eklenir.
            var existing = request.Lines.ToDictionary(x => x.LineNumber);
            foreach (var line in newLines)
            {
                if (!existing.Remove(line.LineNumber, out var target)) { line.SalesRequestId = request.Id; db.SalesRequestLines.Add(line); continue; }
                target.StockItemId = line.StockItemId; target.StockCode = line.StockCode; target.StockName = line.StockName; target.UnitCode = line.UnitCode;
                target.Quantity = line.Quantity; target.EnteredQuantity = line.EnteredQuantity; target.EnteredUnitCode = line.EnteredUnitCode;
                target.EstimatedUnitPrice = line.EstimatedUnitPrice;
            }
            db.SalesRequestLines.RemoveRange(existing.Values);
            request.Code = code; request.CustomerId = customer?.Id; request.RequestDate = input.RequestDate; request.NeededByDate = input.NeededByDate;
            request.Description = string.IsNullOrWhiteSpace(input.Description) ? null : input.Description.Trim();
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = GetUserId(principal), Action = "sales-request.updated", Resource = code });
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateException)
            {
                if (!await db.SalesRequests.AsNoTracking().AnyAsync(x => x.TenantId == tenantId && x.Code == code && x.Id != id, ct)) throw;
                return Results.Conflict(new { error = "Bu talep numarası bu firmada zaten kullanılıyor." });
            }
            var saved = await db.SalesRequests.AsNoTracking().Include(x => x.Customer).Include(x => x.Lines).Include(x => x.Quotes).ThenInclude(x => x.Lines)
                .SingleAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            return Results.Ok(ToView(saved));
        });

        requests.MapDelete("/{id:guid}", async (Guid id, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryGetTenantId(principal, out var tenantId)) return Results.Forbid();
            var request = await db.SalesRequests.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (request is null) return Results.NotFound();
            if (await db.SalesQuotes.AnyAsync(x => x.TenantId == tenantId && x.SourceSalesRequestId == id, ct))
                return Results.Conflict(new { error = "Teklif hazırlanmış talep silinemez." });
            db.SalesRequests.Remove(request);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = GetUserId(principal), Action = "sales-request.deleted", Resource = request.Code });
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });

        // Toplu silme: teklif hazırlanmış talepler atlanır ve numaraları döner.
        requests.MapPost("/bulk-delete", async (SalesRequestBulkDeleteRequest input, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryGetTenantId(principal, out var tenantId)) return Results.Forbid();
            var ids = (input.Ids ?? []).Distinct().ToArray();
            if (ids.Length is 0 or > MaxLines)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["ids"] = [$"1 ile {MaxLines} arasında talep seçilmelidir."] });
            var found = await db.SalesRequests.Where(x => x.TenantId == tenantId && ids.Contains(x.Id))
                .Select(x => new { Request = x, HasQuotes = x.Quotes.Any() }).ToListAsync(ct);
            var deletable = found.Where(x => !x.HasQuotes).Select(x => x.Request).ToList();
            db.SalesRequests.RemoveRange(deletable);
            foreach (var request in deletable)
                db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = GetUserId(principal), Action = "sales-request.deleted", Resource = request.Code });
            await db.SaveChangesAsync(ct);
            return Results.Ok(new SalesRequestBulkDeleteResult(deletable.Count,
                found.Where(x => x.HasQuotes).Select(x => x.Request.Code).OrderBy(x => x).ToList()));
        });
    }

    private static async Task<Dictionary<string, string[]>?> BuildLinesAsync(TenantDbContext db, Guid tenantId,
        IReadOnlyList<SalesRequestLineWriteRequest> lines, ICollection<SalesRequestLine> target, CancellationToken ct)
    {
        var itemIds = lines.Select(x => x.StockItemId).Distinct().ToArray();
        var items = await db.StockItems.AsNoTracking().Where(x => x.TenantId == tenantId && x.IsActive && itemIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);
        if (items.Count != itemIds.Length)
            return new Dictionary<string, string[]> { ["lines"] = ["Satırlardaki stok kartlarından biri bulunamadı veya pasif."] };

        for (var i = 0; i < lines.Count; i++)
        {
            var line = lines[i]; var item = items[line.StockItemId];
            var unitCode = string.IsNullOrWhiteSpace(line.UnitCode) ? item.UnitCode : line.UnitCode.Trim().ToUpperInvariant();
            decimal? factor = 1m;
            if (!string.Equals(unitCode, item.UnitCode, StringComparison.OrdinalIgnoreCase))
                factor = await db.StockItemUnitConversions.AsNoTracking()
                    .Where(x => x.TenantId == tenantId && x.StockItemId == item.Id && x.IsActive && x.UnitCode == unitCode)
                    .Select(x => (decimal?)x.FactorToBase).SingleOrDefaultAsync(ct);
            if (factor is null) return new Dictionary<string, string[]> { [$"lines[{i}].unitCode"] = ["Stok kartı için bu birim etkin değil."] };
            decimal baseQuantity;
            try { baseQuantity = checked(line.Quantity * factor.Value); }
            catch (OverflowException) { return new Dictionary<string, string[]> { [$"lines[{i}]"] = ["Birim dönüşümü desteklenen miktar sınırını aşıyor."] }; }
            if (baseQuantity <= 0m || baseQuantity > MaxQuantity || baseQuantity != decimal.Round(baseQuantity, 4))
                return new Dictionary<string, string[]> { [$"lines[{i}]"] = ["Birim dönüşümü temel miktar için desteklenen hassasiyet sınırını aşıyor."] };
            var converted = factor.Value != 1m;
            target.Add(new SalesRequestLine
            {
                TenantId = tenantId, LineNumber = i + 1, StockItemId = item.Id, StockCode = item.Code, StockName = item.Name, UnitCode = item.UnitCode,
                Quantity = baseQuantity, EnteredQuantity = converted ? line.Quantity : null, EnteredUnitCode = converted ? unitCode : null,
                EstimatedUnitPrice = line.EstimatedUnitPrice
            });
        }
        return null;
    }

    private static Dictionary<string, string[]> Validate(SalesRequestWriteRequest input, RequestEntryPolicySettings policy, bool codeRequired = true)
    {
        var errors = new Dictionary<string, string[]>();
        var code = input.Code?.Trim();
        if ((codeRequired && string.IsNullOrEmpty(code)) || code is { Length: > 40 }) errors["code"] = ["Talep numarası zorunludur ve en fazla 40 karakter olabilir."];
        if (input.CustomerId == Guid.Empty || (policy.SalesCustomerRequired && input.CustomerId is null)) errors["customerId"] = ["Müşteri seçilmelidir."];
        if (input.RequestDate == default) errors["requestDate"] = ["Talep tarihi zorunludur."];
        if (input.NeededByDate is { } neededBy && neededBy < input.RequestDate) errors["neededByDate"] = ["İhtiyaç tarihi talep tarihinden önce olamaz."];
        if (input.Description is { Length: > 1000 }) errors["description"] = ["Açıklama en fazla 1000 karakter olabilir."];
        if (input.Lines is null || input.Lines.Count == 0) errors["lines"] = ["En az bir satır girilmelidir."];
        else if (input.Lines.Count > MaxLines) errors["lines"] = [$"En fazla {MaxLines} satır girilebilir."];
        else for (var i = 0; i < input.Lines.Count; i++)
        {
            var line = input.Lines[i];
            if (RequestEntryPolicyEndpoints.EstimatedPriceError(line.EstimatedUnitPrice, policy.SalesEstimatedUnitPriceRequired) is { } priceError)
                errors[$"lines[{i}].estimatedUnitPrice"] = [priceError];
            if (line.StockItemId == Guid.Empty) errors[$"lines[{i}].stockItemId"] = ["Stok kartı seçilmelidir."];
            if (line.Quantity <= 0m || line.Quantity > MaxQuantity || line.Quantity != decimal.Round(line.Quantity, 4))
                errors[$"lines[{i}].quantity"] = ["Miktar sıfırdan büyük olmalı ve en fazla 4 ondalık basamak içermelidir."];
            if (line.UnitCode is { Length: > 8 }) errors[$"lines[{i}].unitCode"] = ["Birim kodu en fazla 8 karakter olabilir."];
        }
        return errors;
    }

    private static SalesRequestView ToView(SalesRequest request) => new(request.Id, request.Code, request.CustomerId, request.Customer?.Name ?? "",
        request.Customer?.CurrencyCode ?? "", request.RequestDate, request.NeededByDate, request.Description, request.Status, request.CancelReason, request.CreatedAt,
        request.Lines.OrderBy(x => x.LineNumber).Select(x => new SalesRequestLineView(x.LineNumber, x.StockItemId, x.StockCode, x.StockName, x.UnitCode,
            x.Quantity, x.EnteredQuantity, x.EnteredUnitCode,
            request.Quotes.OrderBy(q => q.CreatedAt).Where(q => q.Lines.Any(l => l.SourceSalesRequestLineNumber == x.LineNumber)).Select(q => q.Code).ToList(), x.EstimatedUnitPrice)).ToList(),
        request.Quotes.OrderBy(x => x.CreatedAt).Select(x => new SalesRequestQuoteLink(x.Id, x.Code, x.Status, x.GrandTotal, x.CurrencyCode, x.QuoteDate)).ToList(),
        request.Customer?.Code, request.Customer?.Phone ?? request.Customer?.ContactPhone, request.Customer?.Email ?? request.Customer?.ContactEmail);

    private static bool TryGetTenantId(ClaimsPrincipal principal, out Guid tenantId) =>
        Guid.TryParse(principal.FindFirstValue("tenant_id"), out tenantId);

    private static Guid? GetUserId(ClaimsPrincipal principal) =>
        Guid.TryParse(principal.FindFirstValue("sub") ?? principal.FindFirstValue(ClaimTypes.NameIdentifier), out var userId) ? userId : null;
}
