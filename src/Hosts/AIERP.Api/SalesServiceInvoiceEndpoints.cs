using System.Security.Claims;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

/// <summary>
/// Onaylı satış siparişinin hizmet satırlarını irsaliyesiz faturalar (hizmet sevk edilmez). Siparişin henüz faturalanmamış
/// bütün hizmet miktarı tek faturaya yazılır; stok hareketi oluşmaz. İzin: <c>erp.sales-invoices.create</c>.
/// </summary>
internal static class SalesServiceInvoiceEndpoints
{
    internal static void MapSalesServiceInvoiceEndpoints(this WebApplication app)
    {
        app.MapGroup("/api/sales/orders").WithTags("Satış Faturaları").RequireAuthorization()
            .MapPost("/{id:guid}/service-invoice", async (Guid id, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct,
                SalesServiceInvoiceWriteRequest? request = null) => await CreateAsync(id, request, principal, db, ct));
    }

    /// <summary>The order's service lines with the quantity no posted invoice covers yet.</summary>
    internal static async Task<List<(SalesOrderLine Line, decimal Quantity)>> OpenServiceLinesAsync(TenantDbContext db, Guid tenantId, Guid orderId, CancellationToken ct)
    {
        var orderLines = await db.SalesOrderLines.AsNoTracking()
            .Where(x => x.TenantId == tenantId && x.OrderId == orderId
                && db.StockItems.Any(item => item.TenantId == tenantId && item.Id == x.StockItemId && item.ItemKind == StockItemKind.Service))
            .OrderBy(x => x.LineNumber).ToListAsync(ct);
        if (orderLines.Count == 0) return [];
        var invoiced = await db.SalesInvoiceLines.AsNoTracking()
            .Where(x => x.TenantId == tenantId && x.Invoice.OrderId == orderId && x.Invoice.Status == SalesInvoiceStatus.Posted)
            .GroupBy(x => x.OrderLineNumber).Select(g => new { LineNumber = g.Key, Quantity = g.Sum(x => x.Quantity) })
            .ToDictionaryAsync(x => x.LineNumber, x => x.Quantity, ct);
        return orderLines.Select(x => (Line: x, Quantity: x.Quantity - invoiced.GetValueOrDefault(x.LineNumber))).Where(x => x.Quantity > 0m).ToList();
    }

    private static async Task<IResult> CreateAsync(Guid id, SalesServiceInvoiceWriteRequest? request, ClaimsPrincipal principal,
        TenantDbContext db, CancellationToken ct)
    {
        if (!Guid.TryParse(principal.FindFirstValue("tenant_id"), out var tenantId)) return Results.Forbid();
        Guid? userId = Guid.TryParse(principal.FindFirstValue("sub") ?? principal.FindFirstValue(ClaimTypes.NameIdentifier), out var parsed) ? parsed : null;
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        // Kiracı kilidi eşzamanlı iki isteğin aynı miktarı iki kez faturalamasını engeller.
        if (!await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, tenantId)) return Results.NotFound();
        var order = await db.SalesOrders.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
        if (order is null) return Results.NotFound();
        if (order.Status is not (SalesOrderStatus.Open or SalesOrderStatus.Fulfilled))
            return Results.Conflict(new { error = "Yalnızca onaylı satış siparişinin hizmet satırları faturalanabilir." });
        var invoiceDate = request?.InvoiceDate is { } supplied && supplied != default ? supplied : BusinessDate.Today;
        if (FiscalYearCloseEndpoints.CreateClosedPeriodConflict(
                await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenantId, invoiceDate), "satış faturası") is { } closed) return closed;
        var customer = await db.CustomerAccounts.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == order.CustomerId, ct);
        if (customer is null) return Results.NotFound();
        if (!customer.IsActive) return Results.ValidationProblem(new Dictionary<string, string[]> { ["customerId"] = ["Aktif bir müşteri seçilmelidir."] });
        if (customer.CurrencyCode != order.CurrencyCode) return Results.Conflict(new { error = "Müşteri dövizi sipariş dövizinden farklı; fatura oluşturulamadı." });

        var open = await OpenServiceLinesAsync(db, tenantId, id, ct);
        if (open.Count == 0) return Results.Conflict(new { error = "Siparişte faturalanacak hizmet satırı yok." });

        var (taxProfile, taxProfileError) = await AccountingRuleProfileEndpoints.ResolveDocumentProfileAsync(db, tenantId, invoiceDate, request?.AccountingProfileCode, ct);
        if (taxProfileError is not null) return Results.Conflict(new { error = taxProfileError });
        var rows = open.Select(x =>
        {
            var amounts = SalesQuoteValidation.Calculate(new SalesQuoteLineWriteRequest(x.Line.StockItemId, x.Quantity,
                x.Line.UnitPrice, x.Line.DiscountPercent, x.Line.VatPercent));
            var assessment = AccountingRuleTaxCalculator.Calculate(taxProfile, amounts.LineSubtotal - amounts.DiscountAmount, x.Line.VatPercent, invoiceDate, "Sales");
            return (x.Line, x.Quantity, Amounts: amounts with { TaxAmount = assessment.TaxTotal, LineTotal = assessment.GrandTotal }, assessment.TaxBreakdownJson);
        }).ToList();
        var totals = SalesQuoteValidation.Sum(rows.Select(x => x.Amounts));
        if (totals.GrandTotal <= 0) return Results.Conflict(new { error = "Cari borç kaydı oluşturulabilmesi için fatura toplamı sıfırdan büyük olmalıdır." });
        if (await CustomerRiskLimit.ProjectAsync(db, tenantId, customer, totals.GrandTotal, ct) is { Exceeded: true } risk)
            return Results.Conflict(new { error = "Fatura tutarı müşteri risk limitini aşacağı için kaydedilmedi.", currentBalance = risk.CurrentBalance, projectedBalance = risk.ProjectedBalance, riskLimit = risk.Limit });

        var series = TenantDocumentNumbering.InvoiceSeries(null);
        var code = await TenantDocumentNumbering.NextAsync(db, tenantId, series.Type, series.Scenario, invoiceDate, ct);
        var invoice = new SalesInvoice
        {
            TenantId = tenantId, ProjectId = order.ProjectId, OrderId = order.Id, CustomerId = customer.Id, Code = code, InvoiceDate = invoiceDate,
            CurrencyCode = customer.CurrencyCode, AccountingProfileCode = taxProfile?.ProfileCode,
            TaxBreakdownJson = AccountingRuleTaxCalculator.Aggregate(rows.Select(x => x.TaxBreakdownJson)),
            Subtotal = totals.Subtotal, DiscountTotal = totals.DiscountTotal, TaxTotal = totals.TaxTotal, GrandTotal = totals.GrandTotal
        };
        foreach (var row in rows)
            invoice.Lines.Add(new SalesInvoiceLine
            {
                TenantId = tenantId, Invoice = invoice, OrderLineNumber = row.Line.LineNumber, StockItemId = row.Line.StockItemId,
                StockCode = row.Line.StockCode, StockName = row.Line.StockName, UnitCode = row.Line.UnitCode, Quantity = row.Quantity,
                UnitPrice = row.Line.UnitPrice, DiscountPercent = row.Line.DiscountPercent, VatPercent = row.Line.VatPercent,
                LineSubtotal = row.Amounts.LineSubtotal, DiscountAmount = row.Amounts.DiscountAmount, TaxAmount = row.Amounts.TaxAmount,
                TaxBreakdownJson = row.TaxBreakdownJson, LineTotal = row.Amounts.LineTotal
            });
        db.SalesInvoices.Add(invoice);
        db.CustomerLedgerEntries.Add(new CustomerLedgerEntry { TenantId = tenantId, CustomerId = customer.Id, SalesInvoice = invoice,
            EntryDate = invoiceDate, Direction = CustomerLedgerDirection.Debit, Amount = totals.GrandTotal,
            CurrencyCode = invoice.CurrencyCode, Description = $"Satış faturası {code}" });
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "sales-invoice.posted", Resource = code });
        DocumentActivityLog.Add(db, tenantId, DocumentActivityLog.SalesInvoice, invoice.Id, "kes", "Fatura kesildi (siparişten, hizmet)", "core", "done", null, userId);
        await db.SaveChangesAsync(ct);
        await SalesOrderStatusDeriver.RecomputeAsync(db, order, userId, ct);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.Created($"/api/sales/invoices/{invoice.Id}", new SalesInvoiceSummary(invoice.Id, invoice.Code, null, null, order.Id, order.Code,
            customer.Id, customer.Name, invoice.InvoiceDate, invoice.CurrencyCode, invoice.Status, invoice.GrandTotal, invoice.Lines.Count, invoice.CreatedAt,
            InvoiceType: invoice.InvoiceType, ProjectId: invoice.ProjectId));
    }
}

public sealed record SalesServiceInvoiceWriteRequest(DateOnly? InvoiceDate = null, string? AccountingProfileCode = null);
