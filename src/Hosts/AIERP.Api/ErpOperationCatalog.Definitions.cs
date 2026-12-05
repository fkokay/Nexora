namespace AIERP.Api;

/// <summary>Tanım listeleri (ölçü birimi, ödeme vadesi, KDV oranı): liste, ekle, güncelle, pasifleştir/etkinleştir, sil.</summary>
internal static partial class ErpOperationCatalog
{
    // A method, not a static field: field initialization order across partial files is undefined and the catalog is built in one.
    private static string? DefinitionLabel(string code) => code switch
    {
        "eInvoiceCode" => "e-Fatura kodu", "decimalPlaces" => "Ondalık basamak", "usageCount" => "Kullanım", "days" => "Gün",
        "percent" => "Oran (%)", "isDefaultSales" => "Varsayılan satış", "isDefaultPurchase" => "Varsayılan alış", "defaultText" => "Varsayılan",
        _ => null
    };

    private static List<ErpOperation> BuildDefinitions(ErpOperationParameter id) =>
        InModule(DefinitionLabel, () => Definition<MeasureUnitWriteRequest>(StockModule, "tanim.birim", "Ölçü birimi",
                "/api/stock/units", Columns<MeasureUnitView>(), id)
            .Concat(Definition<PaymentTermWriteRequest>(CustomerModule, "tanim.vade", "Ödeme vadesi", "/api/customers/payment-terms", Columns<PaymentTermView>(), id))
            .Concat(Definition<VatRateWriteRequest>(StockModule, "tanim.kdv", "KDV oranı", "/api/stock/vat-rates",
                Columns<VatRateView>().Append(new ErpOperationColumn("defaultText", Label("defaultText"), "text")).ToArray(), id)));

    // PUT replaces the row; "pasifleştir" and "etkinleştir" fix the state and take the rest from the selected row.
    private static IEnumerable<ErpOperation> Definition<TRequest>(string module, string prefix, string label, string route,
        IReadOnlyList<ErpOperationColumn> columns, ErpOperationParameter id)
    {
        Dictionary<string, object?> State(bool isActive) => new(StringComparer.Ordinal) { ["isActive"] = isActive };
        var item = route + "/{id}";
        yield return Read(module, prefix + ".listele", label + " listesi", route, [], List(columns, null));
        yield return Write(module, prefix + ".ekle", label + " ekle", "insert", "POST", route,
            BodyParameters<TRequest>(sourceBacked: false), Record(columns), null, null, requiresTenantAdmin: true);
        yield return Write(module, prefix + ".guncelle", label + " güncelle", "update", "PUT", item,
            [id, .. BodyParameters<TRequest>(sourceBacked: false)], Record(columns), null, null, requiresTenantAdmin: true);
        yield return Write(module, prefix + ".pasifeAl", label + " pasifleştir", "update", "PUT", item,
            [id, .. BodyParameters<TRequest>(sourceBacked: false, exclude: "isActive")], Record(columns), null, State(false), requiresTenantAdmin: true);
        yield return Write(module, prefix + ".etkinlestir", label + " etkinleştir", "update", "PUT", item,
            [id, .. BodyParameters<TRequest>(sourceBacked: false, exclude: "isActive")], Record(columns), null, State(true), requiresTenantAdmin: true);
        yield return Write(module, prefix + ".sil", label + " sil", "delete", "DELETE", item, [id], None, null, null, requiresTenantAdmin: true);
    }
}
