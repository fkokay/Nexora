using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

/// <summary>Posting retry identity is private technical state, immutable at commit, and independent of later catalog edits.</summary>
internal static class StandaloneSalesInvoiceReplay
{
    private const string Version = "v1:";
    private static readonly SalesInvoiceEDocumentFields EmptyDocument = new();

    internal static string Fingerprint(StandaloneSalesInvoiceWriteRequest request)
    {
        var body = new
        {
            request.CustomerId, request.WarehouseId, request.InvoiceDate, request.InvoiceType, request.ProjectId,
            Notes = SalesInvoiceNotesValidation.Normalize(request.Notes),
            AccountingProfile = Upper(request.AccountingProfileCode),
            Document = NormalizeDocument(request.EDocument),
            CustomFields = (request.CustomFields ?? new Dictionary<string, string?>())
                .Select(x => new { Key = x.Key.ToUpperInvariant(), Value = Clean(x.Value) })
                .OrderBy(x => x.Key, StringComparer.Ordinal).ThenBy(x => x.Value, StringComparer.Ordinal).ToArray(),
            Lines = request.Lines.Select(x => new
            {
                x.StockItemId, Quantity = Number(x.Quantity), UnitPrice = Number(x.UnitPrice),
                Discount = Number(x.DiscountPercent), Vat = Number(x.VatPercent),
                Unit = Upper(x.UnitCode), Warehouse = x.WarehouseId ?? request.WarehouseId,
                Currency = Upper(x.CurrencyCode),
                Rate = x.ExchangeRateToQuoteCurrency is { } rate ? Number(rate) : null,
                x.IsVatIncluded, x.SalesRequestLineNumber
            }).ToArray()
        };
        return Version + Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(body)));
    }

    /// <summary>Pre-fingerprint invoices may be replayed only if their durable posting data proves equivalence.</summary>
    internal static async Task<bool> MatchesLegacyAsync(TenantDbContext db, Guid tenantId, SalesInvoice prior,
        SalesDelivery? delivery, StandaloneSalesInvoiceWriteRequest request, CancellationToken ct)
    {
        if (prior.CustomerId != request.CustomerId || prior.InvoiceDate != request.InvoiceDate || prior.InvoiceType != request.InvoiceType
            || prior.ProjectId != request.ProjectId || !string.Equals(prior.Notes, SalesInvoiceNotesValidation.Normalize(request.Notes), StringComparison.Ordinal)
            || !string.Equals(Upper(prior.AccountingProfileCode), Upper(request.AccountingProfileCode), StringComparison.Ordinal)
            || NormalizeDocument(ReadDocument(prior)) != NormalizeDocument(request.EDocument)
            || (delivery?.WarehouseId ?? Guid.Empty) != request.WarehouseId
            || (delivery is not null && delivery.DeliveryDate != request.InvoiceDate))
            return false;

        // Current custom field values are editable. A legacy activity cannot attest original field values/options.
        if (request.CustomFields?.Values.Any(x => !string.IsNullOrWhiteSpace(x)) == true
            || await db.SalesInvoiceCustomFieldValues.AnyAsync(x => x.TenantId == tenantId && x.InvoiceId == prior.Id, ct)
            || await db.SalesInvoiceCustomFieldValueRevisions.AnyAsync(x => x.TenantId == tenantId && x.InvoiceId == prior.Id, ct))
            return false;

        var priorLines = prior.Lines.OrderBy(x => x.OrderLineNumber).ToArray();
        if (priorLines.Length != request.Lines.Count) return false;
        for (var index = 0; index < priorLines.Length; index++)
        {
            var stored = priorLines[index];
            var input = request.Lines[index];
            if (stored.StockItemId != input.StockItemId || stored.Quantity != input.Quantity || stored.UnitPrice != input.UnitPrice
                || stored.DiscountPercent != input.DiscountPercent || stored.VatPercent != input.VatPercent
                || (Upper(input.UnitCode) is { } unit && !string.Equals(Upper(stored.UnitCode), unit, StringComparison.Ordinal))
                || (Upper(input.CurrencyCode) is { } currency && !string.Equals(Upper(prior.CurrencyCode), currency, StringComparison.Ordinal))
                || input.ExchangeRateToQuoteCurrency is not null || input.SalesRequestLineNumber is not null
                || (input.IsVatIncluded && request.InvoiceType != SalesInvoiceType.Retail))
                return false;
            var impliedWarehouse = input.WarehouseId ?? request.WarehouseId;
            if (stored.DeliveryLineId is not null)
            {
                var issues = stored.DeliveryLine?.InventoryTransactions
                    .Where(x => x.Direction == InventoryDirection.Issue && x.ReversalOfId is null).ToArray();
                if (issues is not { Length: 1 } || issues[0].WarehouseId != impliedWarehouse) return false;
            }
            else if (input.WarehouseId is not null && input.WarehouseId != request.WarehouseId) return false;
        }
        return true;
    }

    private static SalesInvoiceEDocumentFields ReadDocument(SalesInvoice invoice) => new(
        invoice.EDocumentScenario, invoice.EDocumentTypeCode, invoice.EDocumentRecipientAlias,
        invoice.ECommercePurchaseUrl, invoice.ECommercePaymentTaxId, invoice.ECommercePaymentTitle, invoice.ECommercePaymentAlias,
        invoice.ECommercePaymentAgentName, invoice.ECommercePaymentType, invoice.ECommercePaymentDate, invoice.ECommercePaymentDueDate,
        invoice.ECommercePaymentMeans, invoice.ECommercePaymentInstructionNote, invoice.ECommerceIntermediaryCountry,
        invoice.ECommerceIntermediaryCountryCode, invoice.ECommerceIntermediaryCity, invoice.ECommerceIntermediaryDistrict,
        invoice.DeliveryCarrierTaxId, invoice.DeliveryCarrierName, invoice.DeliveryCarrierSurname, invoice.DeliverySentAt);

    private static SalesInvoiceEDocumentFields NormalizeDocument(SalesInvoiceEDocumentFields? document)
    {
        var value = SalesInvoiceEDocumentFieldsValidation.Normalize(document) ?? EmptyDocument;
        return value with { PaymentDate = value.PaymentDate?.ToUniversalTime(), PaymentDueDate = value.PaymentDueDate?.ToUniversalTime() };
    }

    private static string? Upper(string? value) => Clean(value)?.ToUpperInvariant();
    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    private static string Number(decimal value) => value.ToString("G29", CultureInfo.InvariantCulture);
}
