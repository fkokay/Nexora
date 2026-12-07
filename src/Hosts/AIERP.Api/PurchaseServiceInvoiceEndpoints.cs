using System.Security.Claims;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

/// <summary>
/// Onaylı satınalma siparişinin hizmet satırlarını mal kabulsüz faturalar (hizmet teslim alınmaz). Siparişin henüz
/// faturalanmamış bütün hizmet miktarı tek faturaya sipariş fiyatlarıyla yazılır. İzin: <c>erp.purchase-invoices.create</c>.
/// </summary>
internal static class PurchaseServiceInvoiceEndpoints
{
    internal static void MapPurchaseServiceInvoiceEndpoints(this WebApplication app)
    {
        app.MapGroup("/api/purchasing/orders").WithTags("Alış faturaları").RequireAuthorization()
            .MapPost("/{id:guid}/service-invoice", async (Guid id, PurchaseServiceInvoiceWriteRequest request, ClaimsPrincipal principal,
                TenantDbContext db, CancellationToken ct) => await CreateAsync(id, request, principal, db, ct));
    }

    /// <summary>
    /// A service line counts as delivered by the quantity its posted receiptless invoices cover, so the order can complete.
    /// Adds that quantity per order line to <paramref name="received"/>.
    /// </summary>
    internal static async Task<Dictionary<int, decimal>> AddServiceInvoicedAsync(TenantDbContext db, Guid tenantId, Guid orderId,
        Dictionary<int, decimal> received, CancellationToken ct = default)
    {
        var invoiced = await db.PurchaseInvoiceLines.AsNoTracking()
            .Where(x => x.TenantId == tenantId && x.PurchaseReceiptLineId == null && x.PurchaseInvoice.PurchaseOrderId == orderId
                && x.PurchaseInvoice.Status == PurchaseInvoiceStatus.Posted)
            .GroupBy(x => x.OrderLineNumber).Select(g => new { LineNumber = g.Key, Quantity = g.Sum(x => x.Quantity) })
            .ToListAsync(ct);
        foreach (var line in invoiced) received[line.LineNumber] = received.GetValueOrDefault(line.LineNumber) + line.Quantity;
        return received;
    }

    /// <summary>The order's service lines with the quantity no posted invoice covers yet.</summary>
    internal static async Task<List<(PurchaseOrderLine Line, decimal Quantity)>> OpenServiceLinesAsync(TenantDbContext db, Guid tenantId,
        Guid orderId, CancellationToken ct)
    {
        var orderLines = await db.PurchaseOrderLines.AsNoTracking()
            .Where(x => x.TenantId == tenantId && x.PurchaseOrderId == orderId
                && db.StockItems.Any(item => item.TenantId == tenantId && item.Id == x.StockItemId && item.ItemKind == StockItemKind.Service))
            .OrderBy(x => x.LineNumber).ToListAsync(ct);
        if (orderLines.Count == 0) return [];
        var invoiced = await AddServiceInvoicedAsync(db, tenantId, orderId, [], ct);
        return orderLines.Select(x => (Line: x, Quantity: x.Quantity - invoiced.GetValueOrDefault(x.LineNumber))).Where(x => x.Quantity > 0m).ToList();
    }

    /// <summary>Re-derives the order status from posted receipts plus service invoices.</summary>
    internal static async Task RecomputeOrderStatusAsync(TenantDbContext db, PurchaseOrder order, CancellationToken ct)
    {
        var received = await db.PurchaseReceiptLines.AsNoTracking()
            .Where(x => x.TenantId == order.TenantId && x.PurchaseOrderId == order.Id && x.Receipt.Status == PurchaseReceiptStatus.Posted)
            .GroupBy(x => x.OrderLineNumber).Select(g => new { LineNumber = g.Key, Quantity = g.Sum(x => x.Quantity) })
            .ToDictionaryAsync(x => x.LineNumber, x => x.Quantity, ct);
        await AddServiceInvoicedAsync(db, order.TenantId, order.Id, received, ct);
        var lines = await db.PurchaseOrderLines.AsNoTracking().Where(x => x.TenantId == order.TenantId && x.PurchaseOrderId == order.Id).ToListAsync(ct);
        order.Status = PurchaseOrderWorkflow.GetStatus(lines.Select(x => (x.Quantity, received.GetValueOrDefault(x.LineNumber))));
    }

    private static async Task<IResult> CreateAsync(Guid id, PurchaseServiceInvoiceWriteRequest request, ClaimsPrincipal principal,
        TenantDbContext db, CancellationToken ct)
    {
        if (!Guid.TryParse(principal.FindFirstValue("tenant_id"), out var tenantId)) return Results.Forbid();
        Guid? userId = Guid.TryParse(principal.FindFirstValue("sub") ?? principal.FindFirstValue(ClaimTypes.NameIdentifier), out var parsed) ? parsed : null;
        var code = request.Code?.Trim() ?? "";
        if (code.Length is 0 or > 64)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["code"] = ["Alış fatura numarası zorunludur ve en fazla 64 karakter olabilir."] });
        var invoiceDate = request.InvoiceDate is { } supplied && supplied != default ? supplied : BusinessDate.Today;
        var profileCode = string.IsNullOrWhiteSpace(request.AccountingProfileCode) ? null : request.AccountingProfileCode.Trim().ToUpperInvariant();
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        // Kiracı kilidi eşzamanlı iki isteğin aynı miktarı iki kez faturalamasını engeller.
        if (!await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, tenantId)) return Results.NotFound();
        var order = await db.PurchaseOrders.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
        if (order is null) return Results.NotFound();
        // Same number on the same order again: a retry, not a second invoice.
        var prior = await db.PurchaseInvoices.AsNoTracking().Include(x => x.Supplier).Include(x => x.Lines)
            .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Code == code, ct);
        if (prior is not null)
        {
            if (prior.PurchaseOrderId != order.Id || prior.PurchaseReceiptId is not null || prior.Status != PurchaseInvoiceStatus.Posted
                || request.InvoiceDate is { } replayDate && replayDate != default && replayDate != prior.InvoiceDate)
                return Results.Conflict(new { error = "Bu alış fatura numarası zaten kullanılıyor." });
            return Results.Ok(Summary(prior, order, prior.Supplier.Name));
        }
        if (order.Status is not (PurchaseOrderStatus.Open or PurchaseOrderStatus.PartiallyReceived))
            return Results.Conflict(new { error = "Yalnızca onaylı satınalma siparişinin hizmet satırları faturalanabilir." });
        if (FiscalYearCloseEndpoints.CreateClosedPeriodConflict(
                await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenantId, invoiceDate), "alış faturası") is { } closed) return closed;
        var supplier = await db.CustomerAccounts.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == order.SupplierId, ct);
        if (supplier is null || supplier.Type is not (CounterpartyType.Supplier or CounterpartyType.Both))
            return Results.Conflict(new { error = "Sipariş tedarikçi hesabı kullanılamıyor." });
        if (supplier.CurrencyCode != order.CurrencyCode) return Results.Conflict(new { error = "Tedarikçinin döviz kodu sipariş para birimiyle eşleşmiyor." });
        if (invoiceDate.DayNumber > DateOnly.MaxValue.DayNumber - supplier.PaymentTermDays)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["invoiceDate"] = ["Tedarikçi vadesiyle hesaplanan son ödeme tarihi desteklenen tarih aralığını aşıyor."] });
        var open = await OpenServiceLinesAsync(db, tenantId, id, ct);
        if (open.Count == 0) return Results.Conflict(new { error = "Siparişte faturalanacak hizmet satırı yok." });
        var (taxProfile, taxProfileError) = await AccountingRuleProfileEndpoints.ResolveDocumentProfileAsync(db, tenantId, invoiceDate, profileCode, ct);
        if (taxProfileError is not null) return Results.Conflict(new { error = taxProfileError });

        var previous = (await db.PurchaseInvoiceLines.AsNoTracking()
                .Where(x => x.TenantId == tenantId && x.PurchaseReceiptLineId == null && x.PurchaseInvoice.PurchaseOrderId == id
                    && x.PurchaseInvoice.Status == PurchaseInvoiceStatus.Posted)
                .ToListAsync(ct))
            .GroupBy(x => x.OrderLineNumber)
            .ToDictionary(g => g.Key, g => (Quantity: g.Sum(x => x.Quantity), Amounts: new SalesQuoteLineAmounts(
                g.Sum(x => x.LineSubtotal), g.Sum(x => x.DiscountAmount), g.Sum(x => x.TaxAmount), g.Sum(x => x.LineTotal))));
        var invoice = new PurchaseInvoice
        {
            TenantId = tenantId, ProjectId = order.ProjectId, PurchaseOrderId = order.Id, SupplierId = supplier.Id, Code = code,
            InvoiceDate = invoiceDate, DueDate = invoiceDate.AddDays(supplier.PaymentTermDays), CurrencyCode = order.CurrencyCode,
            AccountingProfileCode = taxProfile?.ProfileCode
        };
        var amountsList = new List<SalesQuoteLineAmounts>();
        foreach (var (line, quantity) in open)
        {
            var before = previous.GetValueOrDefault(line.LineNumber);
            var amounts = PurchaseInvoiceWorkflow.CalculateIncrementalAmounts(line.StockItemId, line.UnitPrice, line.DiscountPercent, line.VatPercent,
                before.Quantity, before.Amounts ?? new SalesQuoteLineAmounts(0, 0, 0, 0), quantity);
            var assessment = AccountingRuleTaxCalculator.Calculate(taxProfile, amounts.LineSubtotal - amounts.DiscountAmount, line.VatPercent, invoiceDate, "Purchase");
            amounts = amounts with { TaxAmount = assessment.TaxTotal, LineTotal = assessment.GrandTotal };
            amountsList.Add(amounts);
            invoice.Lines.Add(new PurchaseInvoiceLine
            {
                TenantId = tenantId, PurchaseInvoice = invoice, OrderLineNumber = line.LineNumber, StockItemId = line.StockItemId,
                StockCode = line.StockCode, StockName = line.StockName, UnitCode = line.UnitCode, Quantity = quantity,
                UnitPrice = line.UnitPrice, DiscountPercent = line.DiscountPercent, VatPercent = line.VatPercent,
                LineSubtotal = amounts.LineSubtotal, DiscountAmount = amounts.DiscountAmount, TaxAmount = amounts.TaxAmount,
                TaxBreakdownJson = assessment.TaxBreakdownJson, LineTotal = amounts.LineTotal
            });
        }
        var totals = SalesQuoteValidation.Sum(amountsList);
        if (totals.GrandTotal <= 0) return Results.Conflict(new { error = "Toplamı sıfır veya negatif olan alış faturası oluşturulamaz." });
        invoice.TaxBreakdownJson = AccountingRuleTaxCalculator.Aggregate(invoice.Lines.Select(x => x.TaxBreakdownJson));
        invoice.Subtotal = totals.Subtotal; invoice.DiscountTotal = totals.DiscountTotal; invoice.TaxTotal = totals.TaxTotal; invoice.GrandTotal = totals.GrandTotal;
        db.PurchaseInvoices.Add(invoice);
        db.CustomerLedgerEntries.Add(new CustomerLedgerEntry { TenantId = tenantId, CustomerId = supplier.Id, PurchaseInvoice = invoice,
            EntryDate = invoiceDate, Direction = CustomerLedgerDirection.Credit, Amount = invoice.GrandTotal,
            CurrencyCode = invoice.CurrencyCode, Description = $"Alış faturası {invoice.Code}" });
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "purchase-invoice.posted", Resource = invoice.Code });
        await db.SaveChangesAsync(ct);
        await RecomputeOrderStatusAsync(db, order, ct);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.Created($"/api/purchasing/invoices/{invoice.Id}", Summary(invoice, order, supplier.Name));
    }

    private static PurchaseInvoiceSummary Summary(PurchaseInvoice invoice, PurchaseOrder order, string supplierName) =>
        new(invoice.Id, invoice.Code, null, null, order.Id, order.Code, invoice.SupplierId, supplierName, invoice.InvoiceDate, invoice.DueDate,
            invoice.CurrencyCode, invoice.Status, invoice.GrandTotal, 0m, invoice.GrandTotal, invoice.Lines.Count, invoice.CreatedAt, invoice.ProjectId);
}

public sealed record PurchaseServiceInvoiceWriteRequest(string? Code, DateOnly? InvoiceDate = null, string? AccountingProfileCode = null);
