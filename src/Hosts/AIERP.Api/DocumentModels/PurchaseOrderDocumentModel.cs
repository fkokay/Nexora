using System.Security.Claims;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api.DocumentModels;

internal static class PurchaseOrderDocumentModel
{
    internal const string Code = DocumentActivityLog.PurchaseOrder;
    /// <summary>"Belgeden belge": the uninvoiced service lines become one purchase invoice, without a goods receipt.</summary>
    internal const string CreateServiceInvoice = "hizmetFaturasi";
    internal static readonly DocumentModelView Model = new(Code, "Satınalma siparişi",
        [new("code", "Sipariş no", "text", false, null, true), new("supplierId", "Tedarikçi", "lookup", true, "satinalma.faturaTaslagi.tedarikciler", LinkPage: "customer-create", LinkIdField: "supplierId"),
         new("orderDate", "Sipariş tarihi", "date", true, null), new("expectedReceiptDate", "Beklenen teslim", "date", false, null),
         new("targetWarehouseId", "Hedef depo", "lookup", false, "depo.listele"),
         new("currencyCode", "Para birimi", "text", true, null), new("notes", "Notlar", "text", false, null),
         new("projectId", "Proje", "lookup", false, "proje.listele")],
        [new("stockItemId", "Stok", "lookup", true, false, "stok.kart.listele"), new("quantity", "Miktar", "number", true, false, null),
         new("unitCode", "Birim", "text", true, false, null), new("unitPrice", "Birim fiyat", "number", true, false, null),
         new("discountPercent", "İskonto %", "number", false, false, null), new("vatPercent", "KDV %", "number", false, false, null),
         new("lineTotal", "Satır toplamı", "number", false, true, null)],
        [new("Draft", "Taslak", false), new("Open", "Açık", false), new("PartiallyReceived", "Kısmen teslim alındı", false),
         new("Received", "Teslim alındı", true), new("Cancelled", "İptal", true), new("PendingApproval", "Onay bekliyor", false), new("Rejected", "Reddedildi", true)],
        [new("onayla", "Onayla", ["Draft"], "Open", "satinalma.siparis.onayla", false),
         new("iptal", "İptal et", ["Draft", "PendingApproval", "Open"], "Cancelled", "satinalma.siparis.iptal", true)],
        "satinalma.siparis.belge", "satinalma.siparis.hesapla", "satinalma.siparis.doldur", new Dictionary<string, IReadOnlyList<string>> { ["stockItemId"] = ["unitCode", "vatPercent"] },
        "satinalma.siparis.olustur", "",
        // No target: the posted purchase invoice is not a document-template record (that binding is for standalone drafts).
        [new(CreateServiceInvoice, "Hizmet faturası kes", ["Open", "PartiallyReceived"], "satinalma.siparis.hizmetFaturasiKes", "")]);

    /// <summary>
    /// <c>POST /api/document-models/satinalma.siparis/fill</c>: choosing a stock card fills the line's unit and purchase VAT.
    /// The price is not filled: the card's price currency may differ from the order's. Read-only.
    /// </summary>
    internal static async Task<IResult> FillAsync(DocumentFillRequest request, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct)
    {
        if (!Guid.TryParse(principal.FindFirstValue("tenant_id"), out var tenantId)) return Results.Forbid();
        if (request.Field != "stockItemId") return Results.Ok(new DocumentFillResult(new Dictionary<string, object?>()));
        if (!Guid.TryParse(request.Value, out var stockItemId)) return Results.ValidationProblem(new Dictionary<string, string[]> { ["value"] = ["Stok kartı seçin."] });
        var item = await db.StockItems.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == stockItemId && x.IsActive, ct);
        if (item is null) return Results.NotFound();
        return Results.Ok(new DocumentFillResult(new Dictionary<string, object?> { ["unitCode"] = item.UnitCode, ["vatPercent"] = item.PurchaseVatPercent }));
    }
}
