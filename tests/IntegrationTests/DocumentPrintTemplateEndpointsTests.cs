using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class DocumentPrintTemplateEndpointsTests
{
    private const string Sales = "/api/settings/document-print-templates/sales-invoice";
    private const string Purchase = "/api/settings/document-print-templates/purchase-invoice";
    private const string SalesOrder = "/api/settings/document-print-templates/sales-order";
    private static readonly Guid Tenant = Guid.NewGuid();
    private static readonly Guid OtherTenant = Guid.NewGuid();

    private const string ToolboxPng = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAAQSURBVBhXY/jPwPCfARkAAB7zAf+x9MCaAAAAAElFTkSuQmCC";
    private const string ToolboxJpeg = "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQgKBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8rZ55LmaSaaRpZZGLvI7EszE5JJPUmiiis6fwL0OvF/7xU/xP8z//2Q==";

    [Fact]
    public async Task Approved_sources_roundtrip_only_identifiers_and_remain_tenant_scoped()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        using var foreign = Client(app, OtherTenant, "TenantAdmin");
        var input = ApprovedSourceInput("""{"salesOrders":["grandTotal"],"salesOrderFulfillment":["stockCode"],"salesDeliveries":["warehouseName","code"],"customers":["name"],"salesQuotes":["code","validUntil","grandTotal"],"salesInvoices":["code","grandTotal"]}""");
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(new[] { "warehouseName", "code" }, saved.SalesOrderDesign!.ApprovedSources!["salesDeliveries"]);
        Assert.Equal(new[] { "name" }, saved.SalesOrderDesign.ApprovedSources["customers"]);
        Assert.Equal(new[] { "code", "validUntil", "grandTotal" }, saved.SalesOrderDesign.ApprovedSources["salesQuotes"]);
        Assert.Equal(new[] { "code", "grandTotal" }, saved.SalesOrderDesign.ApprovedSources["salesInvoices"]);
        Assert.Equal(6, saved.SalesOrderDesign.ApprovedSources.Count);
        Assert.Empty((await CollectionAsync(foreign, SalesOrder)).Templates);
        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        foreach (var invalid in new[] { """{"customSql":["query"]}""", """{"customers":["password"]}""", """{"customers":["name","name"]}""", """{"customers":["name"],"customers":["type"]}""", """{"customers":{"name":"actual value"}}""", """{"salesQuotes":["customerCode"]}""", """{"salesQuotes":["Q-A"]}""" })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync(SalesOrder, ApprovedSourceInput(invalid))).StatusCode);
        Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
    }

    [Fact]
    public async Task Approved_source_rules_roundtrip_and_remain_tenant_scoped()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        using var foreign = Client(app, OtherTenant, "TenantAdmin");
        const string rules = """{"salesInvoices":{"filter":{"field":"grandTotal","operator":"greaterThan","value":25},"sort":{"field":"code","direction":"desc"}}}""";
        var input = ApprovedSourceInput("""{"salesInvoices":["code","grandTotal"]}""", rules);
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(rules, saved.SalesOrderDesign!.ApprovedSourceRules!.Value.GetRawText());
        Assert.Empty((await CollectionAsync(foreign, SalesOrder)).Templates);
        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PostAsJsonAsync(SalesOrder, input)).StatusCode);
    }

    [Theory]
    [InlineData("""{"salesInvoices":{"filter":{"field":"customerCode","operator":"equals","value":"X"}}}""")]
    [InlineData("""{"salesInvoices":{"filter":{"field":"grandTotal","operator":"equals","value":"25"}}}""")]
    [InlineData("""{"salesInvoices":{"filter":{"field":"code","operator":"greaterThan","value":"X"}}}""")]
    [InlineData("""{"salesInvoices":{"sort":{"field":"customerCode","direction":"asc"}}}""")]
    [InlineData("""{"customers":{"sort":{"field":"name","direction":"asc"}}}""")]
    [InlineData("""{"salesInvoices":{"sort":{"field":"code","direction":"desc","direction":"asc"}}}""")]
    [InlineData("""{"salesInvoices":{"sort":{"field":"code","direction":"asc"},"query":"SELECT *"}}""")]
    public async Task Approved_source_rules_reject_unselected_or_untyped_fields(string rules)
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        var input = ApprovedSourceInput("""{"salesInvoices":["code","grandTotal"]}""", rules);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        Assert.Empty((await CollectionAsync(admin, SalesOrder)).Templates);
    }

    private static DocumentPrintTemplateEndpoints.TemplateInput ApprovedSourceInput(string selection, string? rules = null)
    {
        var json = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],"approvedSources":""" + selection + (rules is null ? "" : ",\"approvedSourceRules\":" + rules) + "}";
        return new("Source binding QA", "Siparis", SalesOrderDesign: JsonSerializer.Deserialize<JsonElement>(json));
    }

    [Fact]
    public async Task Free_column_header_roundtrips_independent_of_line_values_and_respects_header_height()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string exact = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "rowsLayout":{"x":0,"width":100,"offsetMm":0,"headerMm":8,"bodyMm":7,"repeatHeader":true,
               "freeBand":{"heightMm":9,"fields":{"item":{"x":0,"y":1,"width":45,"height":8}},
                 "headerFields":{"item":{"x":14,"y":2,"width":27,"height":5}}}}}
            """;
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Free header QA", "Siparis",
            SalesOrderDesign: JsonSerializer.Deserialize<JsonElement>(exact));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var made = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var band = made.SalesOrderDesign!.RowsLayout!.Value.GetProperty("freeBand");
        Assert.Equal(9, band.GetProperty("heightMm").GetInt32());
        Assert.Equal(0, band.GetProperty("fields").GetProperty("item").GetProperty("x").GetInt32());
        Assert.Equal(14, band.GetProperty("headerFields").GetProperty("item").GetProperty("x").GetInt32());
        foreach (var bad in new[] { exact.Replace("\"height\":5", "\"height\":8"),
            exact.Replace("\"heightMm\":9", "\"heightMm\":8"), exact.Replace("\"heightMm\":9", "\"heightMm\":3"),
            exact.Replace("\"headerFields\":{\"item\"", "\"headerFields\":{\"price\"") })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(SalesOrder + "/" + made.Id,
                input with { SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(bad) })).StatusCode);
    }

    [Fact]
    public async Task Vertical_print_can_be_disabled_without_losing_its_settings_or_horizontal_layout()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "paper":{"widthMm":130,"heightMm":200},
             "rowsLayout":{"x":0,"width":100,"offsetMm":0,"headerMm":7,"bodyMm":8,"repeatHeader":true},
             "verticalRows":{"enabled":true,"flow":"acrossOnly","headerMm":30,"detailMm":35,
             "fields":["item","total"],"total":"distinct"}}
            """;
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Vertical QA", "Siparis",
            SalesOrderDesign: JsonSerializer.Deserialize<JsonElement>(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var created = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var url = SalesOrder + "/" + created.Id;
        foreach (var invalid in new[] { payload.Replace("detailMm\":35", "detailMm\":99"),
            payload.Replace("\"item\",\"total\"", "\"item\",\"item\""), payload.Replace("acrossOnly", "unknown") })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url,
                input with { SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(invalid) })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync(url,
            input with { SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(payload.Replace("enabled\":true", "enabled\":false")) })).StatusCode);
        var stored = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.False(stored.VerticalRows!.Value.GetProperty("enabled").GetBoolean());
        Assert.Equal("acrossOnly", stored.VerticalRows!.Value.GetProperty("flow").GetString());
        Assert.Equal(8, stored.RowsLayout!.Value.GetProperty("bodyMm").GetInt32());
    }

    [Fact]
    public async Task Vertical_totals_allow_monetary_types_and_optional_width_with_active_geometry_checks()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "paper":{"widthMm":130,"heightMm":200},
             "verticalRows":{"enabled":true,"flow":"acrossOnly","headerMm":30,"detailMm":35,
             "fields":["item","total"],"total":"grandTotal","totalMm":41}}
            """;
        static JsonElement Design(string json) => JsonSerializer.Deserialize<JsonElement>(json);
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Vertical total width QA", "Order", SalesOrderDesign: Design(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var layout = saved.SalesOrderDesign!.VerticalRows!.Value;
        Assert.Equal("grandTotal", layout.GetProperty("total").GetString());
        Assert.Equal(41, layout.GetProperty("totalMm").GetInt32());
        var raw = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        Assert.Equal(41, raw.GetProperty("templates")[0].GetProperty("salesOrderDesign").GetProperty("verticalRows").GetProperty("totalMm").GetInt32());

        const string width = "\"totalMm\":41";
        const string total = "\"total\":\"grandTotal\"";
        var url = SalesOrder + "/" + saved.Id;
        foreach (var invalid in new[] {
            payload.Replace(width, "\"totalMm\":42"), payload.Replace(width, "\"totalMm\":17"), payload.Replace(width, "\"totalMm\":81"),
            payload.Replace(width, "\"totalMm\":18.25"), payload.Replace(width, "\"totalMm\":null"), payload.Replace(width, "\"totalMm\":\"41\""),
            payload.Replace(width, width + ",\"totalMm\":41"), payload.Replace(width, width + ",\"extra\":true"),
            payload.Replace(width, "\"TotalMm\":41"), payload.Replace("\"widthMm\":130", "\"widthMm\":129"),
            payload.Replace(total, "\"total\":null"), payload.Replace(total, "\"total\":\"GrandTotal\""),
            payload.Replace(total, "\"total\":\"price\""), payload.Replace(total, total + ",\"total\":\"taxTotal\""),
            payload.Replace(total + ",", ""), payload.Replace("," + width, "").Replace("\"widthMm\":130", "\"widthMm\":112"),
            payload.Replace(width, "\"totalMm\":81").Replace("\"enabled\":true", "\"enabled\":false"),
            payload.Replace(width, "\"totalMm\":null").Replace(total, "\"total\":\"none\""),
        })
        {
            Assert.NotEqual(payload, invalid);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url,
                input with { Title = "Rejected", SalesOrderDesign = Design(invalid) })).StatusCode);
        }
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(layout.GetRawText(), unchanged.SalesOrderDesign!.VerticalRows!.Value.GetRawText());

        foreach (var kind in new[] { "taxTotal", "discountTotal", "count", "distinct" })
        {
            var changed = payload.Replace(total, $"\"total\":\"{kind}\"").Replace(width, "\"totalMm\":18");
            Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(changed) })).IsSuccessStatusCode);
            var updated = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.VerticalRows!.Value;
            Assert.Equal(kind, updated.GetProperty("total").GetString());
            Assert.Equal(18, updated.GetProperty("totalMm").GetInt32());
        }
        var none = payload.Replace(total, "\"total\":\"none\"").Replace(width, "\"totalMm\":80");
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(none) })).IsSuccessStatusCode);
        var disabled = payload.Replace("\"enabled\":true", "\"enabled\":false").Replace(width, "\"totalMm\":80");
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(disabled) })).IsSuccessStatusCode);
        var retained = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.VerticalRows!.Value;
        Assert.False(retained.GetProperty("enabled").GetBoolean());
        Assert.Equal(80, retained.GetProperty("totalMm").GetInt32());
        Assert.Equal("grandTotal", retained.GetProperty("total").GetString());

        var legacy = payload.Replace("," + width, "").Replace(total, "\"total\":\"distinct\"").Replace("\"widthMm\":130", "\"widthMm\":113");
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(legacy) })).IsSuccessStatusCode);
        var oldLayout = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.VerticalRows!.Value;
        Assert.False(oldLayout.TryGetProperty("totalMm", out _));
        Assert.Equal("distinct", oldLayout.GetProperty("total").GetString());
    }

    [Fact]
    public async Task Reservation_detail_persists_only_its_bounded_configuration()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string basis = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "fulfillmentDetail":{"title":"Sevk","scope":"outstanding","newPage":false}
            """;
        const string config = """{"title":"Rezervasyonlar","newPage":true,"scope":"reserved"}""";
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(basis + suffix + "}");
        static string Reservation(string config) => ",\"reservationDetail\":" + config;
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Reservations QA", "Order",
            SalesOrderDesign: Design(Reservation(config)));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderFulfillmentDetail("Rezervasyonlar", true, "reserved"),
            saved.SalesOrderDesign!.ReservationDetail);
        Assert.Equal("outstanding", saved.SalesOrderDesign.FulfillmentDetail!.Scope);

        var url = SalesOrder + "/" + saved.Id;
        foreach (var invalid in new[] { "null", "[]", "{}", config.Replace("reserved", "outstanding"),
            config.Replace("\"newPage\":true", "\"newPage\":null"), config.Replace("\"newPage\":true,", ""),
            config.Replace("\"newPage\":true", "\"newPage\":true,\"newPage\":false"),
            config.Replace("\"scope\":\"reserved\"", "\"scope\":\"reserved\",\"rows\":[]"),
            config.Replace("Rezervasyonlar", "  Rezervasyonlar"), config.Replace("Rezervasyonlar", "Not\\n"),
        })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with {
                Title = "Rejected", SalesOrderDesign = Design(Reservation(invalid))
            })).StatusCode);
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(saved.SalesOrderDesign.ReservationDetail, unchanged.SalesOrderDesign!.ReservationDetail);
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(Reservation(config.Replace("reserved", "all"))) })).IsSuccessStatusCode);
        var edited = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Equal("all", edited.ReservationDetail!.Scope);
        Assert.Equal("outstanding", edited.FulfillmentDetail!.Scope);
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design("") })).IsSuccessStatusCode);
        Assert.Null(Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.ReservationDetail);
    }

    [Fact]
    public async Task Fulfillment_detail_roundtrips_opt_in_settings_alongside_vat_without_persisting_data()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string basis = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "vatDetail":{"title":"KDV","newPage":false,"subBand":{"text":"Not","when":"hasTax","newPage":true}}
            """;
        const string title = "Teslimat <Durumu> 😀";
        const string original = """{"title":"Teslimat <Durumu> 😀","newPage":false,"scope":"outstanding"}""";
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(basis + suffix + "}");
        static string Detail(string value) => ",\"fulfillmentDetail\":" + value;
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Fulfillment detail QA", "Order", SalesOrderDesign: Design(Detail(original)));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderFulfillmentDetail(title, false, "outstanding"), saved.SalesOrderDesign!.FulfillmentDetail);
        var vat = saved.SalesOrderDesign.VatDetail!.Value;
        Assert.Equal("hasTax", vat.GetProperty("subBand").GetProperty("when").GetString());
        var wire = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var rawDetail = wire.GetProperty("templates")[0].GetProperty("salesOrderDesign").GetProperty("fulfillmentDetail");
        Assert.Equal(new[] { "newPage", "scope", "title" }, rawDetail.EnumerateObject().Select(property => property.Name).OrderBy(name => name, StringComparer.Ordinal));
        Assert.False(rawDetail.GetProperty("newPage").GetBoolean());

        var url = SalesOrder + "/" + saved.Id;
        var invalidTitles = new[] { "", " ", "Özet ", " Özet", "Özet\u00a0", "\uFEFFÖzet", "Özet\u2028metin", "Özet\u2029metin",
            "Özet\u0085metin", "Özet\0metin", "Özet\tmetin", "Özet\u200bmetin", new string('a', 101), string.Concat(Enumerable.Repeat("😀", 51)) };
        var invalid = invalidTitles.Select(invalidTitle => Detail(JsonSerializer.Serialize(new { title = invalidTitle, newPage = false, scope = "all" })))
            .Concat(new[] {
                Detail("null"), Detail("[]"), Detail("{}"),
                Detail(original.Replace("\"title\":\"" + title + "\",", "")),
                Detail(original.Replace("\"newPage\":false,", "")),
                Detail(original.Replace(",\"scope\":\"outstanding\"", "")),
                Detail(original.Replace("\"scope\":\"outstanding\"", "\"scope\":\"All\"")),
                Detail(original.Replace("\"scope\":\"outstanding\"", "\"scope\":\"delivered\"")),
                Detail(original.Replace("\"scope\":\"outstanding\"", "\"scope\":null")),
                Detail(original.Replace("\"newPage\":false", "\"newPage\":null")),
                Detail(original.Replace("\"newPage\":false", "\"newPage\":0")),
                Detail(original.Replace("\"newPage\":false", "\"newPage\":false,\"newPage\":true")),
                Detail(original.Replace("\"scope\":\"outstanding\"", "\"scope\":\"outstanding\",\"scope\":\"all\"")),
                Detail(original.Replace("\"newPage\":false", "\"newPage\":false,\"title\":\"Başka\"")),
                Detail(original.Replace("\"newPage\":false", "\"newPage\":false,\"rows\":[{\"quantity\":10}]")),
                Detail(original.Replace("\"scope\":\"outstanding\"", "\"scope\":\"outstanding\",\"subBand\":{}")),
                Detail(original) + Detail(original),
            });
        foreach (var extra in invalid)
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with {
                Title = "Rejected", SalesOrderDesign = Design(extra)
            })).StatusCode);
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(saved.SalesOrderDesign.FulfillmentDetail, unchanged.SalesOrderDesign!.FulfillmentDetail);
        Assert.Equal(vat.GetRawText(), unchanged.SalesOrderDesign.VatDetail!.Value.GetRawText());

        var longTitle = string.Concat(Enumerable.Repeat("😀", 50));
        var updated = JsonSerializer.Serialize(new { title = longTitle, newPage = true, scope = "all" });
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(Detail(updated)) })).IsSuccessStatusCode);
        var edited = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderFulfillmentDetail(longTitle, true, "all"), edited.FulfillmentDetail);

        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design("") })).IsSuccessStatusCode);
        var legacy = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var legacyDesign = legacy.GetProperty("templates")[0].GetProperty("salesOrderDesign");
        Assert.False(legacyDesign.TryGetProperty("fulfillmentDetail", out _));
        Assert.Equal("KDV", legacyDesign.GetProperty("vatDetail").GetProperty("title").GetString());
    }

    [Fact]
    public async Task Vat_detail_roundtrips_its_sub_band_and_rejects_nonstandard_conditions()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "vatDetail":{"title":"KDV","newPage":false,"subBand":{"text":"Note","when":"zeroTax","newPage":true}}}
            """;
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Vat detail QA", "Siparis",
            SalesOrderDesign: JsonSerializer.Deserialize<JsonElement>(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var created = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var sub = created.SalesOrderDesign!.VatDetail!.Value.GetProperty("subBand");
        Assert.Equal("zeroTax", sub.GetProperty("when").GetString());
        Assert.True(sub.GetProperty("newPage").GetBoolean());
        var url = SalesOrder + "/" + created.Id;
        foreach (var bad in new[] { payload.Replace("zeroTax", "checkScript"), payload.Replace("KDV", new string('X', 101)),
            payload.Replace("\"newPage\":true", "\"newPage\":\"yes\"") })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url,
                input with { SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(bad) })).StatusCode);
    }

    [Fact]
    public async Task Physical_page_bands_roundtrip_and_require_space_and_known_document_fields()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "pageNumbering":"right","pageBands":{"header":{"heightMm":4,"cells":{"left":{"source":"documentNo"}}},
             "footer":{"heightMm":4,"cells":{"center":{"source":"text","text":"Internal"}}}}}
            """;
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Physical bands QA", "Siparis",
            SalesOrderDesign: JsonSerializer.Deserialize<JsonElement>(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var item = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var bands = item.SalesOrderDesign!.PageBands!.Value;
        Assert.Equal("documentNo", bands.GetProperty("header").GetProperty("cells").GetProperty("left").GetProperty("source").GetString());
        Assert.Equal("Internal", bands.GetProperty("footer").GetProperty("cells").GetProperty("center").GetProperty("text").GetString());
        foreach (var bad in new[] { payload.Replace("heightMm\":4", "heightMm\":5"),
            payload.Replace("documentNo", "externalUrl"), payload.Replace("center", "unknown") })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(SalesOrder + "/" + item.Id,
                input with { SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(bad) })).StatusCode);
    }

    [Fact]
    public async Task Physical_margin_bands_use_independent_shared_edge_space_and_preserve_legacy_defaults()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string basis = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]""";
        const string paper = ""","paper":{"widthMm":210,"heightMm":297,"margins":{"topMm":20,"rightMm":12,"bottomMm":18,"leftMm":12}}""";
        const string header = """{"heightMm":4,"cells":{"left":{"source":"documentNo"}}}""";
        const string footer = """{"heightMm":6,"cells":{"center":{"source":"customer"}}}""";
        const string top = """{"heightMm":8,"cells":{"center":{"source":"text","text":"Üst not"},"right":{"source":"company"}}}""";
        const string bottom = """{"heightMm":4,"cells":{"left":{"source":"documentDate"}}}""";
        static string Bands(string parts) => ",\"pageBands\":{" + parts + "}";
        static string PageBands(string topMargin, string bottomMargin) =>
            Bands("\"header\":" + header + ",\"footer\":" + footer + ",\"topMargin\":" + topMargin + ",\"bottomMargin\":" + bottomMargin);
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(basis + suffix + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Physical margin bands QA", "Order",
            SalesOrderDesign: Design(paper + PageBands(top, bottom)));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var stored = saved.SalesOrderDesign!.PageBands!.Value;
        Assert.Equal(4, stored.GetProperty("header").GetProperty("heightMm").GetInt32());
        Assert.Equal(6, stored.GetProperty("footer").GetProperty("heightMm").GetInt32());
        Assert.Equal(8, stored.GetProperty("topMargin").GetProperty("heightMm").GetInt32());
        Assert.Equal("Üst not", stored.GetProperty("topMargin").GetProperty("cells").GetProperty("center").GetProperty("text").GetString());
        Assert.Equal("documentDate", stored.GetProperty("bottomMargin").GetProperty("cells").GetProperty("left").GetProperty("source").GetString());
        var raw = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var rawBands = raw.GetProperty("templates")[0].GetProperty("salesOrderDesign").GetProperty("pageBands");
        Assert.Equal(new[] { "bottomMargin", "footer", "header", "topMargin" },
            rawBands.EnumerateObject().Select(entry => entry.Name).OrderBy(name => name, StringComparer.Ordinal));

        var url = SalesOrder + "/" + saved.Id;
        foreach (var invalid in new[] {
            paper + PageBands(top.Replace("\"heightMm\":8", "\"heightMm\":9"), bottom),
            paper + PageBands(top, bottom.Replace("\"heightMm\":4", "\"heightMm\":5")),
            paper.Replace("\"topMm\":20", "\"topMm\":19") + PageBands(top, bottom),
            paper.Replace("\"bottomMm\":18", "\"bottomMm\":17") + PageBands(top, bottom),
            paper + PageBands(top.Replace("\"heightMm\":8", "\"heightMm\":3"), bottom),
            paper + PageBands(top.Replace("\"heightMm\":8", "\"heightMm\":8.5"), bottom),
            paper + PageBands(top.Replace("\"heightMm\":8", "\"heightMm\":\"8\""), bottom),
            paper.Replace("\"topMm\":20", "\"topMm\":30") + PageBands(top.Replace("\"heightMm\":8", "\"heightMm\":17"), bottom),
            paper + PageBands("null", bottom), paper + PageBands(top, "{}"), paper + PageBands(top, "[]"),
            paper + PageBands(top.Replace("\"heightMm\":8,", ""), bottom),
            paper + PageBands(top.Replace("\"heightMm\":8,", "\"heightMm\":8,\"heightMm\":8,"), bottom),
            paper + PageBands(top.Replace("company","externalUrl"), bottom),
            paper + PageBands(top.Replace("\"center\"", "\"middle\""), bottom),
            paper + PageBands(top.Replace("Üst not", "Üst\\nnot"), bottom),
            paper + PageBands(top.Replace("\"right\"", "\"center\""), bottom),
            paper + PageBands(top, """{"heightMm":4,"cells":{}}"""),
            paper + Bands("\"topMargin\":" + top + ",\"topMargin\":" + top),
            paper + Bands("\"bottomMargin\":" + bottom + ",\"bottomMargin\":" + bottom),
            paper + Bands("\"TopMargin\":" + top),
            paper + PageBands(top, bottom) + Bands("\"bottomMargin\":" + bottom),
            paper + ",\"pageBands\":null", paper + Bands(""),
            Bands("\"topMargin\":" + top),
            Bands("\"header\":" + header + ",\"topMargin\":" + bottom),
        })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with {
                Title = "Rejected", SalesOrderDesign = Design(invalid)
            })).StatusCode);
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(stored.GetRawText(), unchanged.SalesOrderDesign!.PageBands!.Value.GetRawText());

        var updated = Design(paper + Bands("\"bottomMargin\":" + footer.Replace("\"heightMm\":6", "\"heightMm\":10") + ",\"topMargin\":" + header));
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = updated })).IsSuccessStatusCode);
        var edited = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.PageBands!.Value;
        Assert.Equal(10, edited.GetProperty("bottomMargin").GetProperty("heightMm").GetInt32());
        Assert.False(edited.TryGetProperty("header", out _));

        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(Bands("\"header\":" + header + ",\"bottomMargin\":" + bottom)) })).IsSuccessStatusCode);
        Assert.True((await admin.PutAsJsonAsync(url, input with {
            SalesOrderDesign = Design(paper.Replace("\"topMm\":20", "\"topMm\":2") + Bands("\"footer\":" + footer))
        })).IsSuccessStatusCode);
        var legacy = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.PageBands!.Value;
        Assert.True(legacy.TryGetProperty("footer", out _));
        Assert.False(legacy.TryGetProperty("bottomMargin", out _));
    }

    [Fact]
    public async Task Report_flow_bands_roundtrip_without_using_margin_capacity_and_only_footer_can_break_page()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string basis = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "paper":{"widthMm":210,"heightMm":297,"margins":{"topMm":12,"rightMm":12,"bottomMm":12,"leftMm":12}},
             "pageBands":{"topMargin":{"heightMm":4,"cells":{"left":{"source":"documentNo"}}}}
            """;
        const string header = """{"heightMm":28,"cells":{"left":{"source":"company"},"center":{"source":"text","text":"Ön not"}}}""";
        const string footer = """{"heightMm":4,"cells":{"right":{"source":"documentDate"}},"newPage":true}""";
        static string Bands(string parts) => ",\"reportBands\":{" + parts + "}";
        static string Both(string first, string last) => Bands("\"header\":" + first + ",\"footer\":" + last);
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(basis + suffix + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Report bands QA", "Order", SalesOrderDesign: Design(Both(header, footer)));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var reportBands = saved.SalesOrderDesign!.ReportBands!.Value;
        var pageBands = saved.SalesOrderDesign.PageBands!.Value;
        Assert.Equal(28, reportBands.GetProperty("header").GetProperty("heightMm").GetInt32());
        Assert.Equal("Ön not", reportBands.GetProperty("header").GetProperty("cells").GetProperty("center").GetProperty("text").GetString());
        Assert.True(reportBands.GetProperty("footer").GetProperty("newPage").GetBoolean());
        Assert.Equal(4, pageBands.GetProperty("topMargin").GetProperty("heightMm").GetInt32());
        var raw = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var rawDesign = raw.GetProperty("templates")[0].GetProperty("salesOrderDesign");
        Assert.Equal(new[] { "footer", "header" }, rawDesign.GetProperty("reportBands").EnumerateObject()
            .Select(entry => entry.Name).OrderBy(name => name, StringComparer.Ordinal));
        Assert.True(rawDesign.TryGetProperty("pageBands", out _));

        var url = SalesOrder + "/" + saved.Id;
        foreach (var invalid in new[] {
            ",\"reportBands\":null", ",\"reportBands\":[]", Bands(""),
            Bands("\"topMargin\":" + header), Bands("\"Header\":" + header),
            Bands("\"header\":" + header + ",\"header\":" + header),
            Bands("\"footer\":" + footer + ",\"footer\":" + footer),
            Both(header, footer) + Bands("\"header\":" + header),
            Both("null", footer), Both(header, "[]"),
            Both(header.Replace("\"heightMm\":28", "\"heightMm\":29"), footer),
            Both(header.Replace("\"heightMm\":28", "\"heightMm\":27.5"), footer),
            Both(header, footer.Replace("\"heightMm\":4", "\"heightMm\":3")),
            Both(header, footer.Replace("\"heightMm\":4", "\"heightMm\":\"4\"")),
            Both(header.Replace("\"heightMm\":28,", ""), footer),
            Both(header.Replace("\"heightMm\":28", "\"heightMm\":28,\"heightMm\":28"), footer),
            Both(header, """{"heightMm":4,"newPage":true}"""),
            Both(header, """{"heightMm":4,"cells":{},"newPage":true}"""),
            Both(header, """{"heightMm":4,"cells":null,"newPage":true}"""),
            Both(header, footer.Replace("\"right\"", "\"middle\"")),
            Both(header.Replace("\"center\"", "\"left\""), footer),
            Both(header.Replace("\"company\"", "\"externalUrl\""), footer),
            Both(header.Replace("Ön not", "Ön\\nnot"), footer),
            Both(header.Replace("Ön not", new string('a', 65)), footer),
            Both(header.Replace(",\"text\":\"Ön not\"", ""), footer),
            Both(header.Replace("\"company\"", "\"company\",\"text\":\"other\""), footer),
            Both(header.Replace("\"company\"", "\"company\",\"source\":\"company\""), footer),
            Both(header.Replace("\"heightMm\":28", "\"heightMm\":28,\"newPage\":true"), footer),
            Both(header, footer.Replace("\"newPage\":true", "\"newPage\":false")),
            Both(header, footer.Replace("\"newPage\":true", "\"newPage\":null")),
            Both(header, footer.Replace("\"newPage\":true", "\"newPage\":\"true\"")),
            Both(header, footer.Replace("\"newPage\":true", "\"newPage\":true,\"newPage\":true")),
            Both(header, footer.Replace("\"newPage\":true", "\"unknown\":true")),
            Both(header, footer.Replace("\"newPage\":true", "\"newPage\":true,\"unknown\":true")),
        })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with {
                Title = "Rejected", SalesOrderDesign = Design(invalid)
            })).StatusCode);
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(reportBands.GetRawText(), unchanged.SalesOrderDesign!.ReportBands!.Value.GetRawText());
        Assert.Equal(pageBands.GetRawText(), unchanged.SalesOrderDesign.PageBands!.Value.GetRawText());

        var footerOnly = Bands("\"footer\":" + footer.Replace(",\"newPage\":true", "").Replace("\"heightMm\":4", "\"heightMm\":28"));
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(footerOnly) })).IsSuccessStatusCode);
        var updated = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.ReportBands!.Value;
        Assert.False(updated.TryGetProperty("header", out _));
        Assert.Equal(28, updated.GetProperty("footer").GetProperty("heightMm").GetInt32());
        Assert.False(updated.GetProperty("footer").TryGetProperty("newPage", out _));

        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design("") })).IsSuccessStatusCode);
        var legacy = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var legacyDesign = legacy.GetProperty("templates")[0].GetProperty("salesOrderDesign");
        Assert.False(legacyDesign.TryGetProperty("reportBands", out _));
        Assert.True(legacyDesign.TryGetProperty("pageBands", out _));
    }

    [Fact]
    public async Task Report_sub_bands_roundtrip_one_level_and_use_only_known_fulfillment_conditions()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string basis = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "pageBands":{"topMargin":{"heightMm":4,"cells":{"left":{"source":"documentNo"}}}}
            """;
        const string sub = """{"heightMm":28,"cells":{"center":{"source":"text","text":"Teslimat notu"}},"when":"outstanding"}""";
        const string last = """{"heightMm":4,"cells":{"left":{"source":"customer"},"right":{"source":"documentDate"}},"when":"fulfilled"}""";
        const string headerParent = """{"heightMm":4,"cells":{"left":{"source":"company"}}""";
        const string footerParent = """{"heightMm":8,"cells":{"right":{"source":"documentNo"}},"newPage":true,"printAtBottom":true""";
        static string Band(string parent, string suffix) => parent + suffix + "}";
        static string Child(string value) => ",\"subBand\":" + value;
        static string Bands(string header, string footer) =>
            ",\"reportBands\":{\"header\":" + header + ",\"footer\":" + footer + "}";
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(basis + suffix + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Conditional report bands QA", "Order",
            SalesOrderDesign: Design(Bands(Band(headerParent, Child(sub)), Band(footerParent, Child(last)))));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var reportBands = saved.SalesOrderDesign!.ReportBands!.Value;
        Assert.Equal("outstanding", reportBands.GetProperty("header").GetProperty("subBand").GetProperty("when").GetString());
        Assert.Equal("fulfilled", reportBands.GetProperty("footer").GetProperty("subBand").GetProperty("when").GetString());
        Assert.True(reportBands.GetProperty("footer").GetProperty("newPage").GetBoolean());
        Assert.True(reportBands.GetProperty("footer").GetProperty("printAtBottom").GetBoolean());
        Assert.Equal(28, reportBands.GetProperty("header").GetProperty("subBand").GetProperty("heightMm").GetInt32());
        Assert.Equal(4, saved.SalesOrderDesign.PageBands!.Value.GetProperty("topMargin").GetProperty("heightMm").GetInt32());
        var raw = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var rawChild = raw.GetProperty("templates")[0].GetProperty("salesOrderDesign").GetProperty("reportBands").GetProperty("header").GetProperty("subBand");
        Assert.Equal(new[] { "cells", "heightMm", "when" },
            rawChild.EnumerateObject().Select(entry => entry.Name).OrderBy(name => name, StringComparer.Ordinal));

        var url = SalesOrder + "/" + saved.Id;
        const string rule = "\"when\":\"outstanding\"";
        var invalidChildren = new[] {
            "null", "[]", "{}", """{"heightMm":4,"cells":{"left":{"source":"company"}}}""",
            sub.Replace("\"heightMm\":28,", ""), sub.Replace("\"heightMm\":28", "\"heightMm\":29"),
            sub.Replace("\"heightMm\":28", "\"heightMm\":3"), sub.Replace("\"heightMm\":28", "\"heightMm\":4.5"),
            sub.Replace("\"heightMm\":28", "\"heightMm\":\"28\""), sub.Replace("\"heightMm\":28", "\"heightMm\":null"),
            sub.Replace(rule, "\"when\":\"Fulfilled\""), sub.Replace(rule, "\"when\":\"hasTax\""), sub.Replace(rule, "\"when\":null"),
            sub.Replace(rule, "\"when\":false"), sub.Replace(rule, "\"when\":\"always\",\"when\":\"fulfilled\""),
            sub.Replace(rule, rule + ",\"newPage\":true"), sub.Replace(rule, rule + ",\"newPage\":false"),
            sub.Replace(rule, rule + ",\"subBand\":" + last), sub.Replace(rule, rule + ",\"unknown\":true"),
            sub.Replace("\"center\"", "\"middle\""), sub.Replace("\"text\",\"text\"", "\"externalUrl\",\"text\""),
            sub.Replace("Teslimat notu", "Teslimat\\nnotu"), sub.Replace("\"text\":\"Teslimat notu\"", "\"text\":null"),
            sub.Replace("\"cells\"", "\"Cells\""), """{"heightMm":4,"cells":{},"when":"always"}""",
        };
        foreach (var invalid in invalidChildren.Select(child => Bands(Band(headerParent, Child(child)), Band(footerParent, Child(last))))
            .Concat(new[] {
                Bands(Band(headerParent, Child(sub) + Child(sub)), Band(footerParent, Child(last))),
                Bands(Band(headerParent, Child(sub) + ",\"newPage\":true"), Band(footerParent, Child(last))),
                Bands(Band(headerParent, Child(sub)), Band(footerParent.Replace("\"newPage\":true", "\"newPage\":false"), Child(last))),
                Bands(Band(headerParent, Child(sub)), Band(footerParent, Child("null"))),
            }))
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with {
                Title = "Rejected", SalesOrderDesign = Design(invalid)
            })).StatusCode);
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(reportBands.GetRawText(), unchanged.SalesOrderDesign!.ReportBands!.Value.GetRawText());

        var always = Band(headerParent, Child(sub.Replace("\"outstanding\"", "\"always\"")));
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(Bands(always, Band(footerParent, ""))) })).IsSuccessStatusCode);
        var updated = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.ReportBands!.Value;
        Assert.Equal("always", updated.GetProperty("header").GetProperty("subBand").GetProperty("when").GetString());
        Assert.False(updated.GetProperty("footer").TryGetProperty("subBand", out _));
        Assert.True(updated.GetProperty("footer").GetProperty("newPage").GetBoolean());
    }

    [Fact]
    public async Task Repeating_page_sub_bands_roundtrip_conditions_and_share_their_parent_edge_capacity()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "paper":{"widthMm":210,"heightMm":297,"margins":{"topMm":22,"rightMm":12,"bottomMm":20,"leftMm":12}},
             "pageBands":{"header":{"heightMm":4,"cells":{"left":{"source":"documentNo"}},"printOn":"withoutReportBands","subBand":{"heightMm":6,"cells":{"center":{"source":"text","text":"Bekleyen"}},"when":"outstanding"}},
               "topMargin":{"heightMm":4,"cells":{"right":{"source":"company"}}},
               "footer":{"heightMm":8,"cells":{"center":{"source":"customer"}},"subBand":{"heightMm":4,"cells":{"right":{"source":"documentDate"}},"when":"fulfilled"}}}}
            """;
        static JsonElement Design(string json) => JsonSerializer.Deserialize<JsonElement>(json);
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Repeated sub-band QA", "Order", SalesOrderDesign: Design(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var bands = saved.SalesOrderDesign!.PageBands!.Value;
        Assert.Equal("outstanding", bands.GetProperty("header").GetProperty("subBand").GetProperty("when").GetString());
        Assert.Equal("withoutReportBands", bands.GetProperty("header").GetProperty("printOn").GetString());
        Assert.Equal(6, bands.GetProperty("header").GetProperty("subBand").GetProperty("heightMm").GetInt32());
        Assert.Equal("fulfilled", bands.GetProperty("footer").GetProperty("subBand").GetProperty("when").GetString());

        var url = SalesOrder + "/" + saved.Id;
        foreach (var invalid in new[] {
            payload.Replace("\"printOn\":\"withoutReportBands\"", "\"printOn\":\"all\""),
            payload.Replace("\"topMargin\":{\"heightMm\":4", "\"topMargin\":{\"printOn\":\"withoutReportFooter\",\"heightMm\":4"),
            payload.Replace("\"topMm\":22", "\"topMm\":21"),
            payload.Replace("\"bottomMm\":20", "\"bottomMm\":19"),
            payload.Replace("\"heightMm\":6", "\"heightMm\":7"),
            payload.Replace("\"heightMm\":6", "\"heightMm\":3"),
            payload.Replace("\"heightMm\":6", "\"heightMm\":6.5"),
            payload.Replace("\"topMm\":22", "\"topMm\":45").Replace("\"heightMm\":6", "\"heightMm\":17"),
            payload.Replace("\"header\"", "\"bottomMargin\""),
            payload.Replace("\"when\":\"outstanding\"", "\"when\":\"present\""),
            payload.Replace("\"when\":\"outstanding\"", "\"when\":\"Outstanding\""),
            payload.Replace("\"when\":\"outstanding\"", "\"when\":null"),
            payload.Replace("\"when\":\"outstanding\"", "\"when\":\"outstanding\",\"newPage\":true"),
            payload.Replace("\"when\":\"outstanding\"", "\"when\":\"outstanding\",\"subBand\":{}"),
            payload.Replace("\"when\":\"outstanding\"", "\"when\":\"outstanding\",\"when\":\"always\""),
            payload.Replace(",\"when\":\"outstanding\"", ""),
            payload.Replace("\"subBand\":{\"heightMm\":6,\"cells\":{\"center\":{\"source\":\"text\",\"text\":\"Bekleyen\"}},\"when\":\"outstanding\"}", "\"subBand\":null"),
            payload.Replace("\"source\":\"text\",\"text\":\"Bekleyen\"", "\"source\":\"text\",\"text\":\"Satır\\nnotu\""),
        })
        {
            Assert.NotEqual(payload, invalid);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url,
                input with { Title = "Rejected", SalesOrderDesign = Design(invalid) })).StatusCode);
        }
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(bands.GetRawText(), unchanged.SalesOrderDesign!.PageBands!.Value.GetRawText());
        const string headerSub = ",\"subBand\":{\"heightMm\":6,\"cells\":{\"center\":{\"source\":\"text\",\"text\":\"Bekleyen\"}},\"when\":\"outstanding\"}";
        var changed = payload.Replace(headerSub, "").Replace("\"when\":\"fulfilled\"", "\"when\":\"always\"");
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(changed) })).IsSuccessStatusCode);
        var stored = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.PageBands!.Value;
        Assert.False(stored.GetProperty("header").TryGetProperty("subBand", out _));
        Assert.Equal("always", stored.GetProperty("footer").GetProperty("subBand").GetProperty("when").GetString());
        Assert.Equal(4, stored.GetProperty("topMargin").GetProperty("heightMm").GetInt32());
    }

    [Fact]
    public async Task Sales_order_named_styles_roundtrip_and_reject_protected_or_dangling_links()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "namedStyles":[{"id":"style-1","name":"Ortak","style":{"fontPt":9.75,"paddingLeftMm":1.25,"paddingRightMm":3.5,"color":"#194760"}}],
             "styleLinks":{"customerName":"style-1","documentDate":"style-1"},
             "fieldStyles":{"documentDate":{"color":"#880000"}}}
            """;
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Styles QA", "Siparis", SalesOrderDesign: JsonSerializer.Deserialize<JsonElement>(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var stored = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(9.75m, stored.SalesOrderDesign!.NamedStyles!.Value[0].GetProperty("style").GetProperty("fontPt").GetDecimal());
        Assert.Equal("style-1", stored.SalesOrderDesign.StyleLinks!.Value.GetProperty("documentDate").GetString());
        var url = SalesOrder + "/" + stored.Id;
        foreach (var invalid in new[] { payload.Replace("9.75", "9.7"), payload.Replace("3.5", "12.25"),
            payload.Replace("customerName", "copyStatus"), payload.Replace("style-1\"}", "style-2\"}") })
        {
            var bad = input with { SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(invalid) };
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, bad)).StatusCode);
        }
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync(url, input with
        { SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(payload.Replace("Ortak", "Yeni ortak")) })).StatusCode);
        var reread = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Equal("Yeni ortak", reread.NamedStyles!.Value[0].GetProperty("name").GetString());
        Assert.Equal("#880000", reread.FieldStyles!.Value.GetProperty("documentDate").GetProperty("color").GetString());
    }

    [Fact]
    public async Task Sales_order_toolbox_roundtrips_components_and_preserves_legacy_layout_options()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        var position = new { x = 4, y = 5, width = 20, height = 10 };
        var png = "data:image/png;base64," + ToolboxPng;
        var jpeg = "data:image/jpeg;base64," + ToolboxJpeg;
        var items = new object[]
        {
            new { id = "tool-1", type = "table", position, cells = new[] { new[] { "Stok", "Müşteri" }, new[] { "", "<örnek>" } } },
            new { id = "tool-2", type = "picture", position, source = "image", dataUrl = png },
            new { id = "tool-3", type = "picture", position, source = "logo", dataUrl = jpeg },
            new { id = "tool-4", type = "picture", position, source = "logo" },
            new { id = "tool-5", type = "check", position, source = "hasLines" },
            new { id = "tool-6", type = "barcode", position, source = "firstStockCode" },
        };
        var design = JsonSerializer.SerializeToElement(new
        {
            version = 1, headerFields = Array.Empty<string>(), footerFields = Array.Empty<string>(),
            lineColumns = new[] { "item", "quantity", "price", "total" }, toolbox = items,
            lockedComponents = new[] { "tool-2" }, layerOrder = new[] { "tool-2", "tool-1" },
        });
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Toolbox QA", "Sipariş", SalesOrderDesign: design);
        var response = await admin.PostAsJsonAsync(SalesOrder, input);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var stored = Assert.IsType<DocumentPrintTemplateEndpoints.SalesOrderDesign>(created.SalesOrderDesign);
        var toolbox = Assert.IsType<DocumentPrintTemplateEndpoints.SalesOrderToolboxItem[]>(stored.Toolbox);
        Assert.Equal(6, toolbox.Length);
        Assert.Equal("<örnek>", toolbox[0].Cells![1][1]);
        Assert.Equal(png, toolbox[1].DataUrl);
        Assert.Equal(jpeg, toolbox[2].DataUrl);
        Assert.Null(toolbox[3].DataUrl);
        Assert.Equal("hasLines", toolbox[4].Source);
        Assert.Equal("firstStockCode", toolbox[5].Source);
        Assert.Equal(20, toolbox[4].Position.Width);
        Assert.Equal(new[] { "tool-2" }, stored.LockedComponents);
        var url = SalesOrder + "/" + created.Id;
        var legacyInput = new DocumentPrintTemplateEndpoints.TemplateInput("Toolbox QA", "Legacy caller");
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync(url, legacyInput)).StatusCode);
        Assert.Equal(6, Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.Toolbox!.Length);
        var noToolbox = JsonSerializer.Deserialize<JsonElement>("""{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]}""");
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = noToolbox })).StatusCode);
        var json = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        Assert.False(json.GetProperty("templates")[0].GetProperty("salesOrderDesign").TryGetProperty("toolbox", out _));
    }

    [Fact]
    public async Task Sales_order_roundtrips_pixel_units_and_precise_page_geometry()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string payload = """
            {"version":1,"measureUnit":"px","headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "pagePositions":{"documentDate":{"x":52.1245,"y":8.02,"width":19.1234,"height":2.2}},
             "textBoxes":[{"id":"text-1","text":"QA","position":{"x":14.2,"y":0.3,"width":10.1,"height":1.003}}],
             "toolbox":[{"id":"tool-1","type":"picture","source":"logo","position":{"x":3.2,"y":5.6,"width":23.1,"height":10.04}}]}
            """;
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Pixel units QA", "Order",
            SalesOrderDesign: JsonSerializer.Deserialize<JsonElement>(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.Equal("px", saved.SalesOrderDesign!.MeasureUnit);
        Assert.Equal(19.1234m, saved.SalesOrderDesign.PagePositions!["documentDate"].Width);
        Assert.Equal(1.003m, saved.SalesOrderDesign.TextBoxes![0].Position.Height);
        Assert.Equal(5.6m, saved.SalesOrderDesign.Toolbox![0].Position.Y);
        foreach (var invalid in new[] { payload.Replace("52.1245", "99.9"),
            payload.Replace("19.1234", "19.12345"), payload.Replace("\"px\"", "\"pt\"") })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(SalesOrder + "/" + saved.Id,
                input with { SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(invalid) })).StatusCode);
    }

    [Fact]
    public async Task Sales_order_roundtrips_minimum_labels_but_protects_the_copy_notice()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "pagePositions":{"documentDate":{"x":99,"y":99,"width":1,"height":1}}}
            """;
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Compact date QA", "Order",
            SalesOrderDesign: JsonSerializer.Deserialize<JsonElement>(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.Equal(1, saved.SalesOrderDesign!.PagePositions!["documentDate"].Height);
        Assert.Equal(1, saved.SalesOrderDesign.PagePositions["documentDate"].Width);
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync(SalesOrder + "/" + saved.Id,
            input with { SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(payload.Replace("documentDate", "documentTitle")) })).StatusCode);
        foreach (var invalid in new[] { payload.Replace("documentDate", "copyStatus"),
            payload.Replace("\"width\":1", "\"width\":0") })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(SalesOrder + "/" + saved.Id,
                input with { SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(invalid) })).StatusCode);
    }

    [Fact]
    public async Task Sales_order_roundtrips_compact_labels_and_scoped_data_bindings()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "textBoxes":[{"id":"text-1","text":"","binding":"documentNo","fitText":true,"position":{"x":99,"y":99,"width":1,"height":1}}],
             "toolbox":[{"id":"tool-1","type":"table","position":{"x":4,"y":5,"width":20,"height":10},
                         "cells":[["","Sabit"]],"bindings":[["customerName",""]]}]}
            """;
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Field binding QA", "Order",
            SalesOrderDesign: JsonSerializer.Deserialize<JsonElement>(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal("documentNo", saved.SalesOrderDesign!.TextBoxes![0].Binding);
        Assert.True(saved.SalesOrderDesign.TextBoxes[0].FitText);
        Assert.Equal(1, saved.SalesOrderDesign.TextBoxes[0].Position.Height);
        Assert.Equal("customerName", saved.SalesOrderDesign.Toolbox![0].Bindings![0][0]);
        foreach (var invalid in new[] {
            payload.Replace("documentNo", "copyStatus"),
            payload.Replace("\"fitText\":true", "\"fitText\":false"),
            payload.Replace("\"fitText\":true", "\"fitText\":true,\"autoHeight\":\"grow\""),
            payload.Replace("\"fitText\":true", "\"autoHeight\":\"unknown\""),
            payload.Replace("\"fitText\":true", "\"autoHeight\":true"),
            payload.Replace("\"fitText\":true", "\"autoHeight\":\"grow\",\"autoHeight\":\"grow\""),
            payload.Replace("\"fitText\":true", "\"fitText\":true,\"fitText\":true"),
            payload.Replace("\"fitText\":true", "\"fitText\":\"true\""),
            payload.Replace("customerName", "unknown"),
            payload.Replace("[[\"customerName\",\"\"]]", "[[\"customerName\"]]"),
            payload.Replace("\"binding\":\"documentNo\"", "\"binding\":\"documentNo\",\"calculation\":\"lineCount\""),
            payload.Replace("\"width\":1,", "\"width\":0,")
        })
        {
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(SalesOrder + "/" + saved.Id,
                input with { SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(invalid) })).StatusCode);
        }
    }

    [Fact]
    public async Task Sales_order_label_height_policy_roundtrips_without_changing_the_box()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "textBoxes":[{"id":"text-1","text":"Uzun not","autoHeight":"grow","position":{"x":5,"y":8,"width":20,"height":4}}]}
            """;
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Auto height label QA", "Order",
            SalesOrderDesign: JsonSerializer.Deserialize<JsonElement>(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        var box = Assert.Single(saved.SalesOrderDesign!.TextBoxes!);
        Assert.Equal("grow", box.AutoHeight);
        Assert.Null(box.FitText);
        foreach (var mode in new[] { "shrink", "both" })
        {
            var next = payload.Replace("grow", mode);
            Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync(SalesOrder + "/" + saved.Id,
                input with { SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(next) })).StatusCode);
            var readBack = Assert.Single(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.TextBoxes!);
            Assert.Equal(mode, readBack.AutoHeight);
            Assert.Equal(box.Position, readBack.Position);
            Assert.Null(readBack.FitText);
        }
    }

    [Fact]
    public async Task Sales_order_table_roundtrips_row_local_cells_and_widths()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "toolbox":[{"id":"tool-1","type":"table","position":{"x":4,"y":5,"width":20,"height":10},
                         "cells":[["","A","B"],["C","D"]],"bindings":[["","documentNo",""],["","customerName"]],
                         "cellWidths":[[250,160,590],[500,500]]}]}
            """;
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Standalone tracks QA", "Order",
            SalesOrderDesign: JsonSerializer.Deserialize<JsonElement>(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var table = Assert.Single(saved.SalesOrderDesign!.Toolbox!);
        Assert.Equal(new[] {250, 160, 590}, table.CellWidths![0]);
        Assert.Equal(new[] {500, 500}, table.CellWidths[1]);
        Assert.Equal("documentNo", table.Bindings![0][1]);
        Assert.Equal("C", table.Cells![1][0]);
        foreach (var invalid in new[] {
            payload.Replace("[250,160,590]", "[250,160,591]"),
            payload.Replace("[250,160,590]", "[10,160,830]"),
            payload.Replace("[250,160,590]", "[250,750]"),
        })
        {
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(SalesOrder + "/" + saved.Id,
                input with { SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(invalid) })).StatusCode);
        }
        var roundtrip = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(new[] {250, 160, 590}, Assert.Single(roundtrip.SalesOrderDesign!.Toolbox!).CellWidths![0]);
    }

    [Fact]
    public async Task Sales_order_merged_and_split_cells_preserve_other_rows_and_bindings()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string merged = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "toolbox":[{"id":"tool-1","type":"table","position":{"x":4,"y":5,"width":20,"height":10},
                "cells":[["Keep"],["Other 1","Other 2"]],"bindings":[["documentNo"],["",""]],
                "cellStyles":[[{"font":"Georgia","align":"right"}],[null,null]],
                "cellWidths":[[1000],[300,700]]}]}
            """;
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Merged cell QA", "Order",
            SalesOrderDesign: JsonSerializer.Deserialize<JsonElement>(merged));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var before = Assert.Single(saved.SalesOrderDesign!.Toolbox!);
        Assert.Equal(new[] { 1000 }, before.CellWidths![0]);
        Assert.Equal("documentNo", Assert.Single(before.Bindings![0]));
        Assert.Equal("Georgia", Assert.Single(before.CellStyles![0]).GetProperty("font").GetString());

        var split = merged.Replace("[\"Keep\"]", "[\"Keep\",\"\"]")
            .Replace("[\"documentNo\"]", "[\"documentNo\",\"\"]")
            .Replace("\"right\"}]", "\"right\"},null]").Replace("[1000]", "[500,500]");
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync(SalesOrder + "/" + saved.Id,
            input with { SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(split) })).StatusCode);
        var after = Assert.Single(Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.Toolbox!);
        Assert.Equal(new[] { 500, 500 }, after.CellWidths![0]);
        Assert.Equal(new[] { "Keep", "" }, after.Cells![0]);
        Assert.Equal(new[] { "documentNo", "" }, after.Bindings![0]);
        Assert.Equal("right", after.CellStyles![0][0].GetProperty("align").GetString());
        Assert.Equal(JsonValueKind.Null, after.CellStyles[0][1].ValueKind);
        Assert.Equal(before.Cells![1], after.Cells[1]);
        Assert.Equal(before.CellWidths[1], after.CellWidths[1]);
    }

    [Fact]
    public async Task Sales_order_table_cell_styles_roundtrip_and_reject_invalid_payloads()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "toolbox":[{"id":"tool-1","type":"table","position":{"x":4,"y":5,"width":20,"height":10},
                "cells":[["","A","B"],["C","D"]],"cellWidths":[[250,160,590],[500,500]],
                "cellStyles":[[null,{"font":"Georgia","fontPt":12.5,"paddingTopMm":1.25,"color":"#a01020","background":"#eeeeee",
                 "align":"right","vertical":"bottom","edges":["top","right"],"borderPt":2,"borderStyle":"dashed","borderColor":"#aa0000","wrap":false},null],
                 [null,{"color":"#001177"}]]}]}
            """;
        var design = JsonSerializer.Deserialize<JsonElement>(payload);
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Standalone cell style QA", "Order", SalesOrderDesign: design);
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var styles = Assert.Single(saved.SalesOrderDesign!.Toolbox!).CellStyles!;
        var expected = design.GetProperty("toolbox")[0].GetProperty("cellStyles");
        Assert.Equal(JsonSerializer.Serialize(expected), JsonSerializer.Serialize(styles));
        foreach (var invalid in new[] {
            payload.Replace("12.5", "12.3"),
            payload.Replace("1.25", "12.25"),
            payload.Replace("#a01020", "#a01020;display:none"),
            payload.Replace("\"top\",\"right\"", "\"top\",\"top\""),
            payload.Replace("\"font\":\"Georgia\"", "\"font\":\"Georgia\",\"font\":\"Calibri\""),
            payload.Replace("\"wrap\":false", "\"caption\":\"other content\""),
            payload.Replace("[null,{\"color\":\"#001177\"}]", "[{\"color\":\"#001177\"}]"),
            payload.Replace("\"cellStyles\":[[null", "\"cellStyles\":[[false"),
        })
        {
            Assert.NotEqual(payload, invalid);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(SalesOrder + "/" + saved.Id,
                input with { SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(invalid) })).StatusCode);
        }
        var reread = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(JsonSerializer.Serialize(expected), JsonSerializer.Serialize(Assert.Single(reread.SalesOrderDesign!.Toolbox!).CellStyles));
    }

    [Fact]
    public async Task Sales_order_page_info_toolbox_roundtrips_each_source_and_preserves_legacy_components()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "toolbox":[{"id":"tool-1","type":"table","position":{"x":4,"y":5,"width":20,"height":10},"cells":[["Sabit"]]},
                        {"id":"tool-2","type":"barcode","position":{"x":4,"y":5,"width":30,"height":10},"source":"documentNo"},
                        {"id":"tool-3","type":"pageInfo","position":{"x":2.5,"y":75,"width":10,"height":5},"source":"page"},
                        {"id":"tool-4","type":"pageInfo","position":{"x":20,"y":75,"width":10,"height":5},"source":"pageTotal"},
                        {"id":"tool-5","type":"pageInfo","position":{"x":40,"y":75,"width":10,"height":5},"source":"total"}]}
            """;
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Standalone page info QA", "Order",
            SalesOrderDesign: JsonSerializer.Deserialize<JsonElement>(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var toolbox = saved.SalesOrderDesign!.Toolbox!;
        Assert.Equal(new[] { "table", "barcode", "pageInfo", "pageInfo", "pageInfo" }, toolbox.Select(item => item.Type));
        Assert.Equal("Sabit", toolbox[0].Cells![0][0]);
        Assert.Equal("documentNo", toolbox[1].Source);
        Assert.Equal(new[] { "page", "pageTotal", "total" }, toolbox.Skip(2).Select(item => item.Source));
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderFieldPosition(2.5m, 75, 10, 5), toolbox[2].Position);
        Assert.All(toolbox.Skip(2), item =>
        {
            Assert.Null(item.Cells);
            Assert.Null(item.Bindings);
            Assert.Null(item.DataUrl);
            Assert.Null(item.CellStyles);
            Assert.Null(item.CellWidths);
        });
        const string marker = ",\"source\":\"pageTotal\"";
        foreach (var invalid in new[] {
            payload.Replace(marker, ""),
            payload.Replace(marker, ",\"source\":null"),
            payload.Replace(marker, ",\"source\":\"PageTotal\""),
            payload.Replace(marker, ",\"source\":\"documentNo\""),
            payload.Replace(marker, marker + ",\"source\":\"page\""),
            payload.Replace(marker, marker + ",\"cells\":[[\"not allowed\"]]"),
            payload.Replace(marker, marker + ",\"bindings\":[[\"documentNo\"]]"),
            payload.Replace(marker, marker + ",\"cellWidths\":[[1000]]"),
            payload.Replace(marker, marker + ",\"cellStyles\":[[null]]"),
            payload.Replace(marker, marker + ",\"dataUrl\":\"data:image/png;base64," + ToolboxPng + "\""),
            payload.Replace("\"x\":20,\"y\":75", "\"x\":95,\"y\":75"),
            payload.Replace("\"id\":\"tool-4\"", "\"id\":\"tool-2\""),
        })
        {
            Assert.NotEqual(payload, invalid);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(SalesOrder + "/" + saved.Id,
                input with { Title = "Rejected", SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(invalid) })).StatusCode);
        }
        var reread = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Revision, reread.Revision);
        Assert.Equal(saved.Title, reread.Title);
        Assert.Equal(JsonSerializer.Serialize(toolbox), JsonSerializer.Serialize(reread.SalesOrderDesign!.Toolbox));
    }

    [Fact]
    public async Task Character_comb_toolbox_roundtrips_bounded_properties_and_rejects_unrelated_metadata()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "toolbox":[{"id":"tool-1","type":"barcode","position":{"x":4,"y":5,"width":30,"height":10},"source":"documentNo"},
               {"id":"tool-2","type":"characterComb","position":{"x":2.5,"y":75,"width":40,"height":10},
                "source":"documentNo","columns":4,"rows":1,"gapXmm":0,"gapYmm":4,"fontPt":6},
               {"id":"tool-3","type":"characterComb","position":{"x":2.5,"y":80,"width":80,"height":15},
                "source":"text","columns":32,"rows":4,"gapXmm":4,"gapYmm":0,"fontPt":20,"text":"Örnek 😀"}]}
            """;
        static JsonElement Design(string value) => JsonSerializer.Deserialize<JsonElement>(value);
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Character comb QA", "Order", SalesOrderDesign: Design(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var toolbox = saved.SalesOrderDesign!.Toolbox!;
        Assert.Equal("barcode", toolbox[0].Type);
        Assert.Null(toolbox[0].Columns);
        Assert.Equal("characterComb", toolbox[1].Type);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderFieldPosition(2.5m, 75, 40, 10), toolbox[1].Position);
        Assert.Equal(("documentNo", 4, 1, 0, 4, 6), (toolbox[1].Source, toolbox[1].Columns, toolbox[1].Rows, toolbox[1].GapXmm, toolbox[1].GapYmm, toolbox[1].FontPt));
        Assert.Null(toolbox[1].Text);
        Assert.Equal(("text", 32, 4, 4, 0, 20), (toolbox[2].Source, toolbox[2].Columns, toolbox[2].Rows, toolbox[2].GapXmm, toolbox[2].GapYmm, toolbox[2].FontPt));
        Assert.Equal("Örnek 😀", toolbox[2].Text);
        var response = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var components = response.GetProperty("templates")[0].GetProperty("salesOrderDesign").GetProperty("toolbox");
        Assert.False(components[0].TryGetProperty("gapXmm", out _));
        Assert.False(components[1].TryGetProperty("text", out _));
        Assert.Equal(0, components[1].GetProperty("gapXmm").GetInt32());
        Assert.Equal(4, components[1].GetProperty("gapYmm").GetInt32());
        Assert.Equal(6, components[1].GetProperty("fontPt").GetInt32());

        var url = SalesOrder + "/" + saved.Id;
        const string textField = "\"text\":\"Örnek 😀\"";
        const string combFields = "\"source\":\"documentNo\",\"columns\":4";
        foreach (var invalid in new[] {
            payload.Replace("\"columns\":4,", ""), payload.Replace("\"rows\":1,", ""), payload.Replace("\"gapXmm\":0,", ""),
            payload.Replace("\"gapYmm\":4,", ""), payload.Replace("\"fontPt\":6}", "}"),
            payload.Replace("\"columns\":4", "\"columns\":3"), payload.Replace("\"columns\":32", "\"columns\":33"),
            payload.Replace("\"rows\":1", "\"rows\":0"), payload.Replace("\"rows\":4", "\"rows\":5"),
            payload.Replace("\"gapXmm\":0", "\"gapXmm\":-1"), payload.Replace("\"gapYmm\":4", "\"gapYmm\":5"),
            payload.Replace("\"gapXmm\":4", "\"gapXmm\":4.5"), payload.Replace("\"fontPt\":6", "\"fontPt\":5"), payload.Replace("\"fontPt\":20", "\"fontPt\":21"),
            payload.Replace("\"fontPt\":6", "\"fontpt\":6"), payload.Replace("\"gapXmm\":0", "\"gapXMM\":0"),
            payload.Replace("\"rows\":4", "\"rows\":\"4\""), payload.Replace("\"rows\":4", "\"rows\":null"),
            payload.Replace("\"columns\":4", "\"columns\":4,\"columns\":5"),
            payload.Replace(combFields, "\"source\":\"project\",\"columns\":4"),
            payload.Replace(combFields, "\"columns\":4"),
            payload.Replace(combFields, "\"text\":\"not allowed\"," + combFields),
            payload.Replace("\"source\":\"text\"", "\"source\":\"firstStockCode\""),
            payload.Replace("," + textField, ""), payload.Replace(textField, "\"text\":null"),
            payload.Replace(textField, "\"text\":\"satır\\nsonu\""), payload.Replace(textField, "\"text\":\"satır\\u2028sonu\""),
            payload.Replace(textField, "\"text\":\"" + new string('a', 129) + "\""),
            payload.Replace(textField, textField + ",\"cells\":[[\"not allowed\"]]"),
            payload.Replace(textField, textField + ",\"bindings\":[[\"documentNo\"]]"),
            payload.Replace(textField, textField + ",\"cellWidths\":[[1000]]"),
            payload.Replace(textField, textField + ",\"cellStyles\":[[null]]"),
            payload.Replace(textField, textField + ",\"dataUrl\":\"data:image/png;base64," + ToolboxPng + "\""),
            payload.Replace("\"type\":\"barcode\"", "\"type\":\"barcode\",\"columns\":4"),
            payload.Replace("\"type\":\"barcode\"", "\"type\":\"barcode\",\"text\":\"\""),
            payload.Replace("\"x\":2.5,\"y\":75", "\"x\":95,\"y\":75"),
        })
        {
            Assert.NotEqual(payload, invalid);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url,
                input with { Title = "Rejected", SalesOrderDesign = Design(invalid.Replace(",}", "}", StringComparison.Ordinal)) })).StatusCode);
        }
        var reread = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Revision, reread.Revision);
        Assert.Equal(saved.Title, reread.Title);
        Assert.Equal(toolbox, reread.SalesOrderDesign!.Toolbox);

        var changed = payload.Replace(combFields, "\"source\":\"firstStockCode\",\"columns\":4").Replace(textField, "\"text\":\"\"");
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(changed) })).IsSuccessStatusCode);
        var updated = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.Toolbox!;
        Assert.Equal("firstStockCode", updated[1].Source);
        Assert.Equal("", updated[2].Text);
    }

    [Fact]
    public async Task Rich_text_toolbox_roundtrips_literal_mixed_runs_and_rejects_malformed_content()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string basis = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "toolbox":[{"id":"tool-1","type":"richText","position":{"x":4,"y":6,"width":30,"height":10}
            """;
        const string other = """
            },{"id":"tool-2","type":"pageInfo","position":{"x":4,"y":30,"width":25,"height":6},"source":"page"}]}
            """;
        const string first = """{"text":"<metin>&\nİkinci 😀","bold":true,"color":"#aB012F"}""";
        const string second = """{"text":"Ardından","italic":true,"underline":true}""";
        const string plain = """{"text":"sabit"}""";
        static JsonElement Design(string extra) => JsonSerializer.Deserialize<JsonElement>(basis + extra + other);
        static string Runs(string json) => ",\"runs\":[" + json + "]";
        static string Literal(string value) => JsonSerializer.Serialize(new { text = value });
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Rich text QA", "Order",
            SalesOrderDesign: Design(Runs(first + "," + second + "," + plain)));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var toolbox = saved.SalesOrderDesign!.Toolbox!;
        Assert.Equal("richText", toolbox[0].Type);
        var runs = toolbox[0].Runs!;
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderRichTextRun("<metin>&\nİkinci 😀", Bold: true, Color: "#aB012F"), runs[0]);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderRichTextRun("Ardından", Italic: true, Underline: true), runs[1]);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderRichTextRun("sabit"), runs[2]);
        Assert.Equal("pageInfo", toolbox[1].Type);
        Assert.Null(toolbox[1].Runs);
        var response = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var components = response.GetProperty("templates")[0].GetProperty("salesOrderDesign").GetProperty("toolbox");
        Assert.False(components[1].TryGetProperty("runs", out _));
        Assert.Equal("text", Assert.Single(components[0].GetProperty("runs")[2].EnumerateObject()).Name);

        var url = SalesOrder + "/" + saved.Id;
        var maxText = string.Join(",", Enumerable.Repeat(Literal(new string('a', 240)), 8));
        foreach (var extra in new[] {
            "", Runs(""), ",\"runs\":null", ",\"runs\":{}", Runs("null"), Runs("true"), Runs("\"text\""),
            Runs("{}"), Runs("{\"text\":false}"), Runs("{\"text\":null}"), Runs("{\"Text\":\"x\"}"),
            Runs("{\"text\":\"a\",\"text\":\"b\"}"), Runs("{\"text\":\"a\",\"fontPt\":10}"),
            Runs(first.Replace("\"bold\":true", "\"bold\":false")), Runs(first.Replace("\"bold\":true", "\"bold\":null")),
            Runs(first.Replace("\"bold\":true", "\"bold\":\"true\"")), Runs(first.Replace("\"bold\":true", "\"bold\":true,\"bold\":true")),
            Runs(second.Replace("\"italic\":true", "\"italic\":1")), Runs(second.Replace("\"underline\":true", "\"underline\":false")),
            Runs(first.Replace("\"#aB012F\"", "\"#aB012G\"")), Runs(first.Replace("\"#aB012F\"", "\"#ABC\"")),
            Runs(first.Replace("\"#aB012F\"", "\"#aB0１２F\"")), Runs(first.Replace("\"#aB012F\"", "null")),
            Runs(first.Replace("\"#aB012F\"", "\"#aB012F\",\"color\":\"#000000\"")),
            Runs(Literal("a\r\nb")), Runs(Literal("a\tb")), Runs(Literal("a\u2028b")), Runs(Literal("a\u2029b")), Runs(Literal("a\u0085b")),
            Runs(Literal(new string('a', 241))), Runs(Literal(string.Concat(Enumerable.Repeat("😀", 121)))),
            Runs(string.Join(",", Enumerable.Repeat(Literal(""), 25))), Runs(maxText + "," + Literal(new string('b', 81))),
            Runs(plain) + Runs(plain), Runs(plain) + ",\"source\":\"text\"", Runs(plain) + ",\"text\":\"other\"",
            Runs(plain) + ",\"cells\":[[\"other\"]]", Runs(plain) + ",\"cellStyles\":[[null]]",
            Runs(plain) + ",\"cellWidths\":[[1000]]", Runs(plain) + ",\"bindings\":[[\"documentNo\"]]",
            Runs(plain) + ",\"dataUrl\":\"data:image/png;base64," + ToolboxPng + "\"",
        })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with {
                Title = "Rejected", SalesOrderDesign = Design(extra)
            })).StatusCode);
        var oldWithRuns = Design(Runs(first)).GetRawText().Replace("\"source\":\"page\"", "\"source\":\"page\",\"runs\":[" + plain + "]");
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(oldWithRuns) })).StatusCode);
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(runs, unchanged.SalesOrderDesign!.Toolbox![0].Runs);

        var boundary = Runs(maxText + "," + Literal(new string('b', 80)) + "," + string.Join(",", Enumerable.Repeat(Literal(""), 15)));
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(boundary) })).IsSuccessStatusCode);
        var maxRuns = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.Toolbox![0].Runs!;
        Assert.Equal(24, maxRuns.Length);
        Assert.Equal(2000, maxRuns.Sum(run => run.Text.Length));
    }

    [Fact]
    public async Task Print_panels_roundtrip_members_and_appearance_without_allowing_nested_or_outside_members()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "pagePositions":{"documentNo":{"x":25,"y":20,"width":10,"height":6}},
             "textBoxes":[{"id":"text-20","text":"Not","position":{"x":10.1234,"y":20,"width":10,"height":6}}],
             "toolbox":[{"id":"tool-1","type":"panel","position":{"x":10.1234,"y":20,"width":50,"height":30},
               "members":["text-20","tool-12"],"border":false,"fill":"#Ab123F"},
               {"id":"tool-2","type":"panel","position":{"x":10.1234,"y":20,"width":50,"height":30},"members":[],"border":true},
               {"id":"tool-12","type":"richText","position":{"x":40.1234,"y":44,"width":20,"height":6},"runs":[{"text":"Sabit"}]},
               {"id":"tool-3","type":"pageInfo","position":{"x":25,"y":20,"width":10,"height":6},"source":"page"}]}
            """;
        static JsonElement Design(string json) => JsonSerializer.Deserialize<JsonElement>(json);
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Print panel QA", "Order", SalesOrderDesign: Design(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var toolbox = saved.SalesOrderDesign!.Toolbox!;
        Assert.Equal(new[] { "text-20", "tool-12" }, toolbox[0].Members);
        Assert.False(toolbox[0].Border);
        Assert.Equal("#Ab123F", toolbox[0].Fill);
        Assert.Empty(toolbox[1].Members!);
        Assert.True(toolbox[1].Border);
        Assert.Null(toolbox[1].Fill);
        Assert.Null(toolbox[2].Members);
        Assert.Equal("page", toolbox[3].Source);

        var response = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var rendered = response.GetProperty("templates")[0].GetProperty("salesOrderDesign").GetProperty("toolbox");
        Assert.False(rendered[0].GetProperty("border").GetBoolean());
        Assert.False(rendered[1].TryGetProperty("fill", out _));
        Assert.False(rendered[3].TryGetProperty("border", out _));

        const string list = "\"members\":[\"text-20\",\"tool-12\"]";
        const string empty = "\"members\":[]";
        var url = SalesOrder + "/" + saved.Id;
        foreach (var invalid in new[] {
            payload.Replace(list + ",", ""), payload.Replace(list, "\"members\":null"), payload.Replace(list, "\"members\":{}"),
            payload.Replace(list, list + "," + list),
            payload.Replace(list, "\"members\":[\"text-20\",\"text-20\"]"),
            payload.Replace(list, "\"members\":[\"text-21\"]"), payload.Replace(list, "\"members\":[\"text-01\"]"),
            payload.Replace(list, "\"members\":[\"text-1\"]"), payload.Replace(list, "\"members\":[\"tool-13\"]"),
            payload.Replace(list, "\"members\":[\"tool-4\"]"), payload.Replace(list, "\"members\":[\"Tool-12\"]"),
            payload.Replace(list, "\"members\":[\"documentNo\"]"), payload.Replace(list, "\"members\":[\"tool-1\"]"),
            payload.Replace(list, "\"members\":[\"tool-2\"]"), payload.Replace(list, "\"members\":[\"tool-3\"]"),
            payload.Replace(list, "\"members\":[null]"), payload.Replace(list, "\"members\":[1]"),
            payload.Replace(list, "\"members\":[\"text-20\",\"tool-12\"," + string.Join(",", Enumerable.Range(1, 11).Select(i => $"\"text-{i}\"")) + "]"),
            payload.Replace(empty, "\"members\":[\"text-20\"]"),
            payload.Replace("\"x\":10.1234,\"y\":20,\"width\":10", "\"x\":10.1233,\"y\":20,\"width\":10"),
            payload.Replace("\"x\":10.1234,\"y\":20,\"width\":10", "\"x\":10.1234,\"y\":19.9999,\"width\":10"),
            payload.Replace("\"width\":20,\"height\":6", "\"width\":20.0001,\"height\":6"),
            payload.Replace("\"width\":20,\"height\":6", "\"width\":20,\"height\":6.0001"),
            payload.Replace("\"border\":false,", ""), payload.Replace("\"border\":false", "\"border\":null"),
            payload.Replace("\"border\":false", "\"border\":\"false\""), payload.Replace("\"border\":false", "\"border\":false,\"border\":true"),
            payload.Replace("\"#Ab123F\"", "null"), payload.Replace("\"#Ab123F\"", "\"#ABC\""), payload.Replace("\"#Ab123F\"", "\"#Ab１２3F\""),
            payload.Replace("\"fill\":\"#Ab123F\"", "\"fill\":\"#Ab123F\",\"source\":\"text\""),
            payload.Replace("\"fill\":\"#Ab123F\"", "\"fill\":\"#Ab123F\",\"cells\":[[\"a\"]]"),
            payload.Replace("\"fill\":\"#Ab123F\"", "\"fill\":\"#Ab123F\",\"bindings\":[[\"documentNo\"]]"),
            payload.Replace("\"fill\":\"#Ab123F\"", "\"fill\":\"#Ab123F\",\"runs\":[{\"text\":\"a\"}]"),
            payload.Replace("\"source\":\"page\"", "\"source\":\"page\",\"members\":[]"),
            payload.Replace("\"source\":\"page\"", "\"source\":\"page\",\"border\":false"),
            payload.Replace("\"source\":\"page\"", "\"source\":\"page\",\"fill\":\"#Ab123F\""),
        })
        {
            Assert.NotEqual(payload, invalid);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url,
                input with { Title = "Rejected", SalesOrderDesign = Design(invalid) })).StatusCode);
        }
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(toolbox[0].Members, unchanged.SalesOrderDesign!.Toolbox![0].Members);

        // A single edit may remove and reassign membership across two overlapping panels.
        var migrated = payload.Replace(empty, list).Replace(list + ",\"border\":false", empty + ",\"border\":false");
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(migrated) })).IsSuccessStatusCode);
        var updated = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.Toolbox!;
        Assert.Empty(updated[0].Members!);
        Assert.Equal(toolbox[0].Members, updated[1].Members);
    }

    [Fact]
    public async Task Chart_toolbox_roundtrips_bounded_configuration_without_persisting_chart_data()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "toolbox":[{"id":"tool-1","type":"panel","position":{"x":4,"y":5,"width":75,"height":26},"members":["tool-2"],"border":true},
               {"id":"tool-2","type":"chart","position":{"x":4,"y":5,"width":70,"height":24},
                "groupBy":"stockCode","measure":"gross","maxCategories":3,"color":"#0aA012"},
               {"id":"tool-3","type":"pageInfo","position":{"x":4,"y":45,"width":30,"height":10},"source":"page"}]}
            """;
        static JsonElement Design(string value) => JsonSerializer.Deserialize<JsonElement>(value);
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Chart toolbox QA", "Order", SalesOrderDesign: Design(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var tools = saved.SalesOrderDesign!.Toolbox!;
        Assert.Equal("tool-2", Assert.Single(tools[0].Members!));
        Assert.Equal("chart", tools[1].Type);
        Assert.Equal("stockCode", tools[1].GroupBy);
        Assert.Equal("gross", tools[1].Measure);
        Assert.Equal(3, tools[1].MaxCategories);
        Assert.Equal("#0aA012", tools[1].Color);
        Assert.Equal("page", tools[2].Source);
        Assert.Null(tools[2].MaxCategories);

        var response = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var components = response.GetProperty("templates")[0].GetProperty("salesOrderDesign").GetProperty("toolbox");
        Assert.Equal(new[] { "color", "groupBy", "id", "maxCategories", "measure", "position", "type" },
            components[1].EnumerateObject().Select(property => property.Name).OrderBy(name => name, StringComparer.Ordinal));
        Assert.False(components[2].TryGetProperty("color", out _));
        var url = SalesOrder + "/" + saved.Id;
        const string color = "\"color\":\"#0aA012\"";
        foreach (var invalid in new[] {
            payload.Replace("\"groupBy\":\"stockCode\",", ""), payload.Replace("\"measure\":\"gross\",", ""),
            payload.Replace("\"maxCategories\":3,", ""),
            payload.Replace("\"groupBy\":\"stockCode\"", "\"groupBy\":\"StockCode\""),
            payload.Replace("\"groupBy\":\"stockCode\"", "\"groupBy\":\"customerName\""),
            payload.Replace("\"groupBy\":\"stockCode\"", "\"groupBy\":null"),
            payload.Replace("\"measure\":\"gross\"", "\"measure\":\"count\""),
            payload.Replace("\"measure\":\"gross\"", "\"measure\":null"),
            payload.Replace("\"maxCategories\":3", "\"maxCategories\":2"), payload.Replace("\"maxCategories\":3", "\"maxCategories\":9"),
            payload.Replace("\"maxCategories\":3", "\"maxCategories\":3.5"), payload.Replace("\"maxCategories\":3", "\"maxCategories\":\"3\""),
            payload.Replace("\"maxCategories\":3", "\"maxCategories\":null"),
            payload.Replace("\"maxCategories\":3", "\"maxCategories\":3,\"maxCategories\":4"),
            payload.Replace(color, "\"color\":null"), payload.Replace(color, "\"color\":\"#0011\""),
            payload.Replace(color, "\"color\":\"#001２３4\""), payload.Replace(color, "\"Color\":\"#0aA012\""),
            payload.Replace(color, color + ",\"source\":\"unit\""), payload.Replace(color, color + ",\"rows\":2"),
            payload.Replace(color, color + ",\"totals\":[200]"), payload.Replace(color, color + ",\"data\":[1,2]"),
            payload.Replace(color, color + ",\"formula\":\"qty*price\""),
            payload.Replace(color, color + ",\"cells\":[[\"data\"]]"),
            payload.Replace(color, color + ",\"bindings\":[[\"documentNo\"]]"),
            payload.Replace(color, color + ",\"cellStyles\":[[null]]"),
            payload.Replace(color, color + ",\"runs\":[{\"text\":\"other\"}]"),
            payload.Replace(color, color + ",\"members\":[],\"border\":true"),
            payload.Replace("\"source\":\"page\"", "\"source\":\"page\",\"groupBy\":\"unit\""),
            payload.Replace("\"source\":\"page\"", "\"source\":\"page\",\"color\":\"#0aA012\""),
            payload.Replace("\"x\":4,\"y\":5,\"width\":70", "\"x\":10,\"y\":5,\"width\":70"),
        })
        {
            Assert.NotEqual(payload, invalid);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url,
                input with { Title = "Rejected", SalesOrderDesign = Design(invalid) })).StatusCode);
        }
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(tools[1], unchanged.SalesOrderDesign!.Toolbox![1]);

        var changed = payload.Replace("\"stockCode\"", "\"unit\"").Replace("\"gross\"", "\"lineCount\"")
            .Replace("\"maxCategories\":3," + color, "\"maxCategories\":8");
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(changed) })).IsSuccessStatusCode);
        var updated = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.Toolbox!;
        Assert.Equal("unit", updated[1].GroupBy);
        Assert.Equal("lineCount", updated[1].Measure);
        Assert.Equal(8, updated[1].MaxCategories);
        Assert.Null(updated[1].Color);
        Assert.Equal("tool-2", Assert.Single(updated[0].Members!));
    }

    [Fact]
    public async Task Gauge_toolbox_persists_only_positive_canonical_target_and_currency_configuration()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "toolbox":[{"id":"tool-1","type":"panel","position":{"x":4,"y":5,"width":75,"height":26},"members":["tool-2"],"border":true},
               {"id":"tool-2","type":"gauge","position":{"x":4,"y":5,"width":38,"height":22},
                "measure":"grandTotal","target":"0.0001","currency":"TRY","color":"#0aA012"},
               {"id":"tool-3","type":"chart","position":{"x":4,"y":45,"width":30,"height":10},"groupBy":"unit","measure":"gross","maxCategories":4}]}
            """;
        static JsonElement Design(string value) => JsonSerializer.Deserialize<JsonElement>(value);
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Gauge toolbox QA", "Order", SalesOrderDesign: Design(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var tools = saved.SalesOrderDesign!.Toolbox!;
        Assert.Equal("tool-2", Assert.Single(tools[0].Members!));
        Assert.Equal("gauge", tools[1].Type);
        Assert.Equal("grandTotal", tools[1].Measure);
        Assert.Equal("0.0001", tools[1].Target);
        Assert.Equal("TRY", tools[1].Currency);
        Assert.Equal("#0aA012", tools[1].Color);
        Assert.Equal("gross", tools[2].Measure);
        Assert.Null(tools[2].Target);

        var rawResponse = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var components = rawResponse.GetProperty("templates")[0].GetProperty("salesOrderDesign").GetProperty("toolbox");
        Assert.Equal(new[] { "color", "currency", "id", "measure", "position", "target", "type" },
            components[1].EnumerateObject().Select(property => property.Name).OrderBy(name => name, StringComparer.Ordinal));
        Assert.Equal(JsonValueKind.String, components[1].GetProperty("target").ValueKind);
        Assert.False(components[2].TryGetProperty("currency", out _));

        var url = SalesOrder + "/" + saved.Id;
        const string target = "\"target\":\"0.0001\"";
        const string color = "\"color\":\"#0aA012\"";
        var invalidTargets = new[] { "", "0", "-0", "-0.0001", "-22.50", "+1", ".1", "01", "00.1", "1.", "1.0", "0.1000",
            "0.00001", "100000000000", "2e6", "10,2", "1,000", "1 000", " 1", "1 ", "1\u00a0", "１２", "١", "1.٢",
            "1\n", "1.1.1" }.Select(value => payload.Replace(target, "\"target\":" + JsonSerializer.Serialize(value)));
        foreach (var invalid in invalidTargets.Concat(new[] {
            payload.Replace(target + ",", ""), payload.Replace(target, "\"target\":0.0001"), payload.Replace(target, "\"target\":null"),
            payload.Replace(target, target + "," + target), payload.Replace("\"measure\":\"grandTotal\",", ""),
            payload.Replace("\"measure\":\"grandTotal\"", "\"measure\":\"gross\""), payload.Replace("\"measure\":\"grandTotal\"", "\"measure\":\"GrandTotal\""),
            payload.Replace("\"measure\":\"gross\"", "\"measure\":\"subtotal\""),
            payload.Replace("\"currency\":\"TRY\",", ""), payload.Replace("\"currency\":\"TRY\"", "\"currency\":\"try\""),
            payload.Replace("\"currency\":\"TRY\"", "\"currency\":\"TR\""), payload.Replace("\"currency\":\"TRY\"", "\"currency\":\"TRYX\""),
            payload.Replace("\"currency\":\"TRY\"", "\"currency\":\"TR1\""), payload.Replace("\"currency\":\"TRY\"", "\"currency\":\"TRİ\""),
            payload.Replace("\"currency\":\"TRY\"", "\"currency\":null"), payload.Replace(color, "\"color\":null"),
            payload.Replace(color, "\"color\":\"#0A120\""), payload.Replace(color, "\"color\":\"#0A1G20\""),
            payload.Replace(color, color + ",\"amount\":23"), payload.Replace(color, color + ",\"progress\":1"),
            payload.Replace(color, color + ",\"groupBy\":\"unit\""), payload.Replace(color, color + ",\"maxCategories\":4"),
            payload.Replace(color, color + ",\"source\":\"subtotal\""), payload.Replace(color, color + ",\"text\":\"other\""),
            payload.Replace(color, color + ",\"members\":[],\"border\":true"),
            payload.Replace(color, color + ",\"runs\":[{\"text\":\"other\"}]"),
            payload.Replace("\"measure\":\"gross\"", "\"measure\":\"gross\",\"target\":\"200\""),
            payload.Replace("\"measure\":\"gross\"", "\"measure\":\"gross\",\"currency\":\"TRY\""),
        }))
        {
            Assert.NotEqual(payload, invalid);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url,
                input with { Title = "Rejected", SalesOrderDesign = Design(invalid) })).StatusCode);
        }
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(tools[1], unchanged.SalesOrderDesign!.Toolbox![1]);

        var changed = payload.Replace(target, "\"target\":\"99999999999.9999\"").Replace("\"grandTotal\"", "\"subtotal\"")
            .Replace("\"TRY\"", "\"EUR\"").Replace("," + color, "");
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(changed) })).IsSuccessStatusCode);
        var updated = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.Toolbox!;
        Assert.Equal("subtotal", updated[1].Measure);
        Assert.Equal("99999999999.9999", updated[1].Target);
        Assert.Equal("EUR", updated[1].Currency);
        Assert.Null(updated[1].Color);
        Assert.Equal("tool-2", Assert.Single(updated[0].Members!));
    }

    [Fact]
    public async Task Sparkline_toolbox_roundtrips_configuration_and_never_accepts_runtime_points()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "toolbox":[{"id":"tool-1","type":"panel","position":{"x":4,"y":5,"width":75,"height":26},"members":["tool-2"],"border":true},
               {"id":"tool-2","type":"sparkline","position":{"x":4,"y":5,"width":38,"height":22},
                "measure":"gross","pointLimit":5,"highlights":false,"color":"#0aA012"},
               {"id":"tool-3","type":"gauge","position":{"x":4,"y":45,"width":30,"height":10},"measure":"grandTotal","target":"200","currency":"TRY"}]}
            """;
        static JsonElement Design(string value) => JsonSerializer.Deserialize<JsonElement>(value);
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Sparkline toolbox QA", "Order", SalesOrderDesign: Design(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var tools = saved.SalesOrderDesign!.Toolbox!;
        Assert.Equal("tool-2", Assert.Single(tools[0].Members!));
        Assert.Equal("sparkline", tools[1].Type);
        Assert.Equal("gross", tools[1].Measure);
        Assert.Equal(5, tools[1].PointLimit);
        Assert.False(tools[1].Highlights);
        Assert.Equal("#0aA012", tools[1].Color);
        Assert.Equal("grandTotal", tools[2].Measure);
        Assert.Null(tools[2].PointLimit);

        var rawResponse = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var components = rawResponse.GetProperty("templates")[0].GetProperty("salesOrderDesign").GetProperty("toolbox");
        Assert.Equal(new[] { "color", "highlights", "id", "measure", "pointLimit", "position", "type" },
            components[1].EnumerateObject().Select(property => property.Name).OrderBy(name => name, StringComparer.Ordinal));
        Assert.False(components[1].GetProperty("highlights").GetBoolean());
        Assert.False(components[2].TryGetProperty("highlights", out _));

        var url = SalesOrder + "/" + saved.Id;
        const string color = "\"color\":\"#0aA012\"";
        foreach (var invalid in new[] {
            payload.Replace("\"measure\":\"gross\",", ""), payload.Replace("\"pointLimit\":5,", ""), payload.Replace("\"highlights\":false,", ""),
            payload.Replace("\"measure\":\"gross\"", "\"measure\":\"lineCount\""), payload.Replace("\"measure\":\"gross\"", "\"measure\":\"Tax\""),
            payload.Replace("\"measure\":\"gross\"", "\"measure\":\"grandTotal\""), payload.Replace("\"measure\":\"gross\"", "\"measure\":null"),
            payload.Replace("\"measure\":\"grandTotal\"", "\"measure\":\"tax\""),
            payload.Replace("\"pointLimit\":5", "\"pointLimit\":4"), payload.Replace("\"pointLimit\":5", "\"pointLimit\":61"),
            payload.Replace("\"pointLimit\":5", "\"pointLimit\":5.5"), payload.Replace("\"pointLimit\":5", "\"pointLimit\":\"5\""),
            payload.Replace("\"pointLimit\":5", "\"pointLimit\":null"), payload.Replace("\"pointLimit\":5", "\"pointLimit\":5,\"pointLimit\":6"),
            payload.Replace("\"highlights\":false", "\"highlights\":\"false\""), payload.Replace("\"highlights\":false", "\"highlights\":0"),
            payload.Replace("\"highlights\":false", "\"highlights\":null"), payload.Replace("\"highlights\":false", "\"highlights\":false,\"highlights\":true"),
            payload.Replace(color, "\"color\":null"), payload.Replace(color, "\"color\":\"#aB1\""), payload.Replace(color, "\"color\":\"#aB１２3f\""),
            payload.Replace(color, color + ",\"data\":[1]"), payload.Replace(color, color + ",\"pointValues\":[1,2]"),
            payload.Replace(color, color + ",\"values\":[3]"), payload.Replace(color, color + ",\"series\":[3]"),
            payload.Replace(color, color + ",\"groupBy\":\"unit\""), payload.Replace(color, color + ",\"maxCategories\":4"),
            payload.Replace(color, color + ",\"target\":\"40\",\"currency\":\"TRY\""), payload.Replace(color, color + ",\"source\":\"unit\""),
            payload.Replace(color, color + ",\"cells\":[[\"not allowed\"]]"),
            payload.Replace("\"currency\":\"TRY\"", "\"currency\":\"TRY\",\"pointLimit\":5"),
            payload.Replace("\"currency\":\"TRY\"", "\"currency\":\"TRY\",\"highlights\":false"),
            payload.Replace("\"x\":4,\"y\":5,\"width\":38", "\"x\":45,\"y\":5,\"width\":38"),
        })
        {
            Assert.NotEqual(payload, invalid);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url,
                input with { Title = "Rejected", SalesOrderDesign = Design(invalid) })).StatusCode);
        }
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(tools[1], unchanged.SalesOrderDesign!.Toolbox![1]);

        var changed = payload.Replace("\"gross\"", "\"tax\"").Replace("\"pointLimit\":5", "\"pointLimit\":60")
            .Replace("\"highlights\":false", "\"highlights\":true").Replace("," + color, "");
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(changed) })).IsSuccessStatusCode);
        var updated = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.Toolbox!;
        Assert.Equal("tax", updated[1].Measure);
        Assert.Equal(60, updated[1].PointLimit);
        Assert.True(updated[1].Highlights);
        Assert.Null(updated[1].Color);
        Assert.Equal("tool-2", Assert.Single(updated[0].Members!));
    }

    [Fact]
    public async Task Cross_tab_toolbox_roundtrips_only_configuration_and_cannot_be_a_panel_member()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "toolbox":[{"id":"tool-1","type":"panel","position":{"x":4,"y":5,"width":75,"height":46},"members":["tool-3"],"border":true},
               {"id":"tool-2","type":"crossTab","position":{"x":4,"y":5,"width":38,"height":22},
                "rowBy":"stockCode","measure":"gross","rowLimit":3,"columnLimit":2,"showTotals":false},
               {"id":"tool-3","type":"chart","position":{"x":4,"y":35,"width":30,"height":10},"groupBy":"unit","measure":"lineCount","maxCategories":5}]}
            """;
        static JsonElement Design(string value) => JsonSerializer.Deserialize<JsonElement>(value);
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Cross-tab toolbox QA", "Order", SalesOrderDesign: Design(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var tools = saved.SalesOrderDesign!.Toolbox!;
        Assert.Equal("tool-3", Assert.Single(tools[0].Members!));
        Assert.Equal("crossTab", tools[1].Type);
        Assert.Equal("stockCode", tools[1].RowBy);
        Assert.Equal("gross", tools[1].Measure);
        Assert.Equal(3, tools[1].RowLimit);
        Assert.Equal(2, tools[1].ColumnLimit);
        Assert.False(tools[1].ShowTotals);
        Assert.Equal("lineCount", tools[2].Measure);
        Assert.Null(tools[2].RowBy);

        var rawResponse = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var components = rawResponse.GetProperty("templates")[0].GetProperty("salesOrderDesign").GetProperty("toolbox");
        Assert.Equal(new[] { "columnLimit", "id", "measure", "position", "rowBy", "rowLimit", "showTotals", "type" },
            components[1].EnumerateObject().Select(property => property.Name).OrderBy(name => name, StringComparer.Ordinal));
        Assert.False(components[1].GetProperty("showTotals").GetBoolean());
        Assert.False(components[2].TryGetProperty("showTotals", out _));

        var url = SalesOrder + "/" + saved.Id;
        const string totals = "\"showTotals\":false";
        foreach (var invalid in new[] {
            payload.Replace("\"rowBy\":\"stockCode\",", ""), payload.Replace("\"measure\":\"gross\",", ""),
            payload.Replace("\"rowLimit\":3,", ""), payload.Replace("\"columnLimit\":2,", ""), payload.Replace("," + totals, ""),
            payload.Replace("\"rowBy\":\"stockCode\"", "\"rowBy\":\"StockCode\""),
            payload.Replace("\"rowBy\":\"stockCode\"", "\"rowBy\":\"documentNo\""), payload.Replace("\"rowBy\":\"stockCode\"", "\"rowBy\":null"),
            payload.Replace("\"measure\":\"gross\"", "\"measure\":\"grandTotal\""), payload.Replace("\"measure\":\"gross\"", "\"measure\":\"tax\""),
            payload.Replace("\"measure\":\"gross\"", "\"measure\":null"), payload.Replace("\"rowLimit\":3", "\"rowLimit\":2"),
            payload.Replace("\"rowLimit\":3", "\"rowLimit\":11"), payload.Replace("\"rowLimit\":3", "\"rowLimit\":3.25"),
            payload.Replace("\"rowLimit\":3", "\"rowLimit\":\"3\""), payload.Replace("\"rowLimit\":3", "\"rowLimit\":null"),
            payload.Replace("\"columnLimit\":2", "\"columnLimit\":1"), payload.Replace("\"columnLimit\":2", "\"columnLimit\":7"),
            payload.Replace("\"columnLimit\":2", "\"columnLimit\":2,\"columnLimit\":3"),
            payload.Replace(totals, "\"showTotals\":0"), payload.Replace(totals, "\"showTotals\":null"),
            payload.Replace(totals, totals + ",\"data\":[1,2]"), payload.Replace(totals, totals + ",\"totals\":[200]"),
            payload.Replace(totals, totals + ",\"columnBy\":\"unit\""), payload.Replace(totals, totals + ",\"groupBy\":\"unit\""),
            payload.Replace(totals, totals + ",\"color\":\"#123456\""), payload.Replace(totals, totals + ",\"maxCategories\":4"),
            payload.Replace(totals, totals + ",\"cells\":[[\"not allowed\"]]"),
            payload.Replace(totals, totals + ",\"source\":\"documentNo\""),
            payload.Replace("\"maxCategories\":5", "\"maxCategories\":5,\"rowBy\":\"stockCode\""),
            payload.Replace("\"maxCategories\":5", "\"maxCategories\":5,\"showTotals\":false"),
            payload.Replace("\"members\":[\"tool-3\"]", "\"members\":[\"tool-3\",\"tool-2\"]"),
        })
        {
            Assert.NotEqual(payload, invalid);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url,
                input with { Title = "Rejected", SalesOrderDesign = Design(invalid) })).StatusCode);
        }
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(tools[1], unchanged.SalesOrderDesign!.Toolbox![1]);
        Assert.Equal("tool-3", Assert.Single(unchanged.SalesOrderDesign.Toolbox[0].Members!));

        var changed = payload.Replace("\"stockCode\"", "\"unit\"").Replace("\"gross\"", "\"lineCount\"")
            .Replace("\"rowLimit\":3", "\"rowLimit\":10").Replace("\"columnLimit\":2", "\"columnLimit\":6").Replace(totals, "\"showTotals\":true");
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(changed) })).IsSuccessStatusCode);
        var updated = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.Toolbox!;
        Assert.Equal("unit", updated[1].RowBy);
        Assert.Equal("lineCount", updated[1].Measure);
        Assert.Equal(10, updated[1].RowLimit);
        Assert.Equal(6, updated[1].ColumnLimit);
        Assert.True(updated[1].ShowTotals);
        Assert.Equal("tool-3", Assert.Single(updated[0].Members!));
    }

    [Fact]
    public async Task Sales_order_toolbox_rejects_invalid_components_without_overwriting_previous_design()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string basis = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],"toolbox":""";
        const string rect = """{"x":4,"y":5,"width":20,"height":10}""";
        static JsonElement Design(string toolbox) => JsonSerializer.Deserialize<JsonElement>(basis + toolbox + "}");
        static string Item(string typed, string id = "tool-1", string position = rect)
            => "{\"id\":\"" + id + "\",\"position\":" + position + "," + typed + "}";
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Toolbox rejects", "Sipariş", SalesOrderDesign: Design("[]"));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var created = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        var check = Item("\"type\":\"check\",\"source\":\"delivered\"");
        var invalidPng = Convert.FromBase64String(ToolboxPng);
        invalidPng[18] = 9; // Width = 2306, beyond the limit.
        var invalidItems = new[]
        {
            Item("\"type\":\"table\",\"cells\":[[\"ok\"],[\"short\",\"row\"]]"),
            Item("\"type\":\"table\",\"cells\":[[\"line\\nbreak\"]]"),
            Item("\"type\":\"table\",\"source\":\"logo\",\"cells\":[[\"ok\"]]"),
            Item("\"type\":\"check\",\"source\":\"true\""),
            Item("\"type\":\"barcode\",\"source\":\"project\""),
            Item("\"type\":\"picture\",\"source\":\"image\""),
            Item("\"type\":\"picture\",\"source\":\"logo\",\"dataUrl\":\"https://example.invalid/logo.png\""),
            Item("\"type\":\"picture\",\"source\":\"image\",\"dataUrl\":\"data:image/svg+xml;base64,PHN2Zz4=\""),
            Item("\"type\":\"picture\",\"source\":\"image\",\"dataUrl\":\"data:image/jpeg;base64," + ToolboxPng + "\""),
            Item("\"type\":\"picture\",\"source\":\"image\",\"dataUrl\":\"data:image/png;base64," + Convert.ToBase64String(invalidPng) + "\""),
            Item("\"type\":\"picture\",\"source\":\"image\",\"dataUrl\":\"data:image/png;base64,AAAA=A==\""),
            Item("\"type\":\"picture\",\"source\":\"image\",\"dataUrl\":\"data:image/png;base64," + new string('A', 100_000) + "\""),
            Item("\"type\":\"check\",\"source\":\"project\",\"source\":\"hasLines\""),
            Item("\"type\":\"check\",\"source\":\"hasLines\",\"style\":{}"),
            Item("\"type\":\"check\",\"source\":\"project\"", id: "tool-01"),
            Item("\"type\":\"check\",\"source\":\"project\"", id: "tool-13"),
            Item("\"type\":\"check\",\"source\":\"project\"", position: """{"x":98,"y":5,"width":6,"height":10}"""),
            Item("\"type\":\"check\",\"source\":\"project\"", position: """{"x":4,"y":5,"width":6,"height":2}"""),
            check + "," + check,
        };
        var invalid = invalidItems.Select(value => "[" + value + "]")
            .Concat(new[] { "null", "{}", JsonSerializer.Serialize(Enumerable.Repeat(new { id = "tool-1" }, 13)) });
        foreach (var value in invalid)
        {
            var response = await admin.PutAsJsonAsync(SalesOrder + "/" + created.Id, input with { Title = "Rejected", SalesOrderDesign = Design(value) });
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        }
        var persisted = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.Equal("Sipariş", persisted.Title);
        Assert.Equal(created.Revision, persisted.Revision);
        Assert.Empty(persisted.SalesOrderDesign!.Toolbox!);
    }

    [Fact]
    public async Task Sales_order_template_checks_expected_revision_inside_update_without_affecting_other_templates()
    {
        await using var app = await StartAsync();
        using var first = Client(app, Tenant, "TenantAdmin");
        using var second = Client(app, Tenant, "TenantAdmin");
        var original = new DocumentPrintTemplateEndpoints.TemplateInput("Fixture A", "Original",
            SalesOrderDesign: JsonSerializer.Deserialize<JsonElement>("""{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]}"""));
        Assert.Equal(HttpStatusCode.Created, (await first.PostAsJsonAsync(SalesOrder, original)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await first.PostAsJsonAsync(SalesOrder, original with { Name="Fixture B" })).StatusCode);
        var before = (await CollectionAsync(second, SalesOrder)).Templates;
        var a = Assert.Single(before, item => item.Name == "Fixture A");
        var b = Assert.Single(before, item => item.Name == "Fixture B");
        Assert.NotNull(a.Revision);
        Assert.NotNull(b.Revision);
        var current = original with { ExpectedRevision = a.Revision, SalesOrderDesign = JsonSerializer.Deserialize<JsonElement>(
            """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],"textBoxes":[{"id":"text-1","text":"","position":{"x":4,"y":4,"width":20,"height":6},"calculation":"grossLineAverage"}]}""") };
        var aUrl = SalesOrder + "/" + a.Id;
        Assert.Equal(HttpStatusCode.OK, (await first.PutAsJsonAsync(aUrl, current)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(first, SalesOrder)).Templates, item => item.Id == a.Id);
        Assert.NotEqual(a.Revision, saved.Revision);
        Assert.Equal(HttpStatusCode.OK, (await first.PutAsJsonAsync(SalesOrder + "/" + b.Id,
            original with { Name="Fixture B", Title="Control", ExpectedRevision=b.Revision })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await first.PutAsJsonAsync(SalesOrder + "/default", new { templateId = b.Id })).StatusCode);
        var stale = await second.PutAsJsonAsync(aUrl, original with { Title="Stale", ExpectedRevision=a.Revision });
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        Assert.Contains("print_template_stale", await stale.Content.ReadAsStringAsync());
        var after = (await CollectionAsync(first, SalesOrder)).Templates;
        var final = Assert.Single(after, item => item.Id == a.Id);
        Assert.Equal(saved.Revision, final.Revision);
        Assert.Equal("Original", final.Title);
        Assert.Equal("grossLineAverage", Assert.Single(final.SalesOrderDesign!.TextBoxes!).Calculation);
        Assert.Equal("Control", Assert.Single(after, item => item.Id == b.Id).Title);
        // A legacy caller may omit the design and revision. Its update still advances the revision.
        var legacy = new DocumentPrintTemplateEndpoints.TemplateInput("Fixture A", "Legacy compatible");
        Assert.Equal(HttpStatusCode.OK, (await first.PutAsJsonAsync(aUrl, legacy)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await second.PutAsJsonAsync(aUrl, current with { ExpectedRevision=saved.Revision })).StatusCode);
        var legacySaved = Assert.Single((await CollectionAsync(first, SalesOrder)).Templates, item => item.Id == a.Id);
        Assert.Equal("grossLineAverage", Assert.Single(legacySaved.SalesOrderDesign!.TextBoxes!).Calculation);
    }

    [Fact]
    public async Task Company_owned_templates_and_defaults_are_isolated_by_tenant_and_document_kind()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        using var other = Client(app, OtherTenant, "TenantAdmin");
        using var signedOut = app.GetTestClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await signedOut.GetAsync(Sales)).StatusCode);
        Assert.Empty((await CollectionAsync(admin, Sales)).Templates);
        Assert.Null((await CollectionAsync(reader, Sales)).DefaultTemplateId);
        var draft = new DocumentPrintTemplateEndpoints.TemplateInput("İhracat kopyası", "Ege Satış Faturası",
            "Sevkiyat nüshası", "Teslim imzası\nEge Endüstri", ShowLogo: false, AccentColor: "#f6c23e", Layout: "compact");
        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PostAsJsonAsync(Sales, draft)).StatusCode);
        var created = await admin.PostAsJsonAsync(Sales, draft);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var item = (await created.Content.ReadFromJsonAsync<DocumentPrintTemplateEndpoints.TemplateView>())!;
        Assert.NotEqual(Guid.Empty, item.Id);
        Assert.Equal("#F6C23E", item.AccentColor);
        Assert.Equal("compact", item.Layout);
        Assert.False(item.ShowLogo);
        Assert.True(item.ShowNotes);
        Assert.Equal(draft.Footer, item.Footer);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync(Sales, draft)).StatusCode);
        Assert.Equal(item, Assert.Single((await CollectionAsync(reader, Sales)).Templates));

        Assert.Equal(HttpStatusCode.NotFound, (await admin.PutAsJsonAsync(Purchase + "/default", new { templateId = item.Id })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PutAsJsonAsync(Sales + "/default", new { templateId = item.Id })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PutAsJsonAsync(Sales + "/" + item.Id, draft)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PutAsJsonAsync(Sales + "/default", new { templateId = item.Id })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(Sales + "/default", new { })).StatusCode);
        (await admin.PutAsJsonAsync(Sales + "/default", new { templateId = item.Id })).EnsureSuccessStatusCode();
        Assert.Equal(item.Id, (await CollectionAsync(reader, Sales)).DefaultTemplateId);
        Assert.Null((await CollectionAsync(admin, Purchase)).DefaultTemplateId);
        Assert.Empty((await CollectionAsync(other, Sales)).Templates);

        var saved = await admin.PutAsJsonAsync(Sales + "/" + item.Id, draft with { Title = "İhracat Faturası" });
        saved.EnsureSuccessStatusCode();
        var afterEdit = await CollectionAsync(admin, Sales);
        Assert.Equal(item.Id, afterEdit.DefaultTemplateId);
        Assert.Equal("İhracat Faturası", Assert.Single(afterEdit.Templates).Title);

        (await admin.PutAsJsonAsync(Sales + "/default", new { templateId = (Guid?)null })).EnsureSuccessStatusCode();
        Assert.Null((await CollectionAsync(admin, Sales)).DefaultTemplateId);
        Assert.Single((await CollectionAsync(admin, Sales)).Templates);
        await using var validationScope = app.Services.CreateAsyncScope();
        var db = validationScope.ServiceProvider.GetRequiredService<TenantDbContext>();
        Assert.Equal(4, await db.AuditEvents.CountAsync(x => x.TenantId == Tenant && x.Action.StartsWith("document-print-template.")));
    }

    [Fact]
    public async Task Sales_order_rows_layout_round_trips_but_rejects_invalid_styles_and_missing_required_lines()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string style = """
            {"x":8,"width":80,"offsetMm":10,"headerMm":8,"bodyMm":7,"repeatHeader":true,
            "headers":{"price":{"caption":"Birim Fiyat","align":"center"}},
            "cells":{"price":{"align":"right","edges":["bottom"],"borderColor":"#0a192f","borderPt":2}}}
            """;
        static JsonElement Design(string rows, string columns = """["item","quantity","price","total"]""") =>
            JsonSerializer.Deserialize<JsonElement>($$$"""{"version":1,"headerFields":[],"footerFields":[],"lineColumns":{{{columns}}},"rowsLayout":{{{rows}}}}""");

        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Satır tasarımı", "Sipariş", SalesOrderDesign: Design(style));
        var created = await admin.PostAsJsonAsync(SalesOrder, input);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.True(template.SalesOrderDesign!.RowsLayout.HasValue);
        var rows = template.SalesOrderDesign!.RowsLayout!.Value;
        Assert.Equal(2, rows.GetProperty("cells").GetProperty("price").GetProperty("borderPt").GetInt32());
        Assert.Equal("center", rows.GetProperty("headers").GetProperty("price").GetProperty("align").GetString());
        var target = SalesOrder + "/" + template.Id;
        foreach (var invalid in new[] {
            style.Replace("#0a192f", "#0a192f;display:none"),
            style.Replace("\"width\":80", "\"width\":99"),
            style.Replace("\"bottom\"", "\"bottom\",\"bottom\""),
            style.Replace("\"borderPt\":2", "\"borderPt\":2,\"source\":\"stockCode\""),
        })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(target, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(target, input with { SalesOrderDesign = Design(style, """["item","quantity","price"]""") })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync(Sales, input)).StatusCode);
        Assert.Equal(2, Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.RowsLayout!.Value
            .GetProperty("cells").GetProperty("price").GetProperty("borderPt").GetInt32());
    }


    [Theory]
    [InlineData("""{"heightMm":12,"fields":{}}""", true)]
    [InlineData("""{"heightMm":12,"fields":{},"returnToStandard":true}""", true)]
    [InlineData("""{"heightMm":12,"fields":{},"returnToStandard":false}""", false)]
    [InlineData("""{"heightMm":12,"fields":{},"returnToStandard":1}""", false)]
    [InlineData("""{"heightMm":80,"fields":{"description":{"x":0,"width":100,"y":79,"height":1},"stockCode":{"x":25,"width":50,"y":79,"height":1}}}""", true)]
    [InlineData("""{"heightMm":40,"fields":{"price":{"x":13,"width":87,"y":20,"height":20,"style":{"font":"Segoe UI","fontPt":16,"edges":["top"],"color":"#0A192F","background":"#F8F9FA","align":"right","vertical":"bottom","wrap":true}}}}""", true)]
    [InlineData("""{"heightMm":11,"fields":{}}""", true)]
    [InlineData("""{"heightMm":4,"fields":{"item":{"x":0,"y":0,"width":45,"height":4}}}""", true)]
    [InlineData("""{"heightMm":3,"fields":{"item":{"x":0,"y":0,"width":45,"height":3}}}""", false)]
    [InlineData("""{"heightMm":81,"fields":{}}""", false)]
    [InlineData("""{"heightMm":12.5,"fields":{}}""", false)]
    [InlineData("""{"heightMm":24}""", false)]
    [InlineData("""{"fields":{}}""", false)]
    [InlineData("""{"heightMm":24,"fields":[]}""", false)]
    [InlineData("""{"heightMm":24,"fields":{},"unknown":false}""", false)]
    [InlineData("""{"heightMm":24,"heightMm":25,"fields":{}}""", false)]
    [InlineData("""{"heightMm":24,"fields":{"Price":{"x":0,"width":20,"y":0,"height":10}}}""", false)]
    [InlineData("""{"heightMm":24,"fields":{"price":{"x":0,"width":20,"y":0,"height":10},"price":{"x":0,"width":20,"y":0,"height":10}}}""", false)]
    [InlineData("""{"heightMm":24,"fields":{"price":{"x":1,"width":100,"y":0,"height":10}}}""", false)]
    [InlineData("""{"heightMm":24,"fields":{"price":{"x":0,"width":20,"y":15,"height":10}}}""", false)]
    [InlineData("""{"heightMm":24,"fields":{"price":{"x":0,"width":0,"y":0,"height":10}}}""", false)]
    [InlineData("""{"heightMm":24,"fields":{"price":{"x":0,"width":20,"y":0,"height":0}}}""", false)]
    [InlineData("""{"heightMm":24,"fields":{"price":{"x":0,"width":20,"height":10}}}""", false)]
    [InlineData("""{"heightMm":24,"fields":{"price":{"x":0,"width":20,"y":0,"height":10,"x":1}}}""", false)]
    [InlineData("""{"heightMm":24,"fields":{"price":{"x":0,"width":20,"y":0,"height":10,"extra":1}}}""", false)]
    [InlineData("""{"heightMm":24,"fields":{"price":{"x":0,"width":20,"y":0,"height":10,"style":{"caption":"Ad"}}}}""", false)]
    [InlineData("""{"heightMm":24,"fields":{"price":{"x":0,"width":20,"y":0,"height":10,"style":{"source":"stockCode"}}}}""", false)]
    [InlineData("""{"heightMm":24,"fields":{"price":{"x":0,"width":20,"y":0,"height":10,"style":{"format":"currency"}}}}""", false)]
    [InlineData("""{"heightMm":24,"fields":{"price":{"x":0,"width":20,"y":0,"height":10,"style":{"fontPt":33}}}}""", false)]
    [InlineData("""{"heightMm":24,"fields":{"price":{"x":0,"width":20,"y":0,"height":10,"style":{"color":"#123456;overflow:visible"}}}}""", false)]
    public void Sales_order_free_row_band_validates_geometry_fields_and_style(string json, bool expected)
    {
        Assert.Equal(expected, DocumentPrintTemplateEndpoints.ValidFreeRowBand(JsonSerializer.Deserialize<JsonElement>(json)));
    }

    [Fact]
    public async Task Sales_order_free_rows_round_trip_without_changing_legacy_columns_or_styles()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string legacy = """
            "x":8,"width":80,"offsetMm":10,"headerMm":8,"bodyMm":7,"repeatHeader":true,
            "headers":{"price":{"caption":"Birim Fiyat"}},"cells":{"price":{"format":"number","align":"right"}}
            """;
        const string freeBand = """
            {"heightMm":20,"returnToStandard":true,"fields":{
              "description":{"x":0,"width":60,"y":9,"height":11,"style":{"fontPt":12,"wrap":true}},
              "vatPercent":{"x":85,"width":15,"y":0,"height":7}
            }}
            """;
        static JsonElement Design(string rows, string columns = """["item","quantity","price","total"]""") =>
            JsonSerializer.Deserialize<JsonElement>($$$"""{"version":1,"headerFields":[],"footerFields":[],"lineColumns":{{{columns}}},"rowsLayout":{ {{{rows}}} } }""");

        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Serbest satır", "Sipariş", SalesOrderDesign: Design(legacy));
        var created = await admin.PostAsJsonAsync(SalesOrder, input);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var original = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var route = SalesOrder + "/" + original.Id;
        Assert.False(original.SalesOrderDesign!.RowsLayout!.Value.TryGetProperty("freeBand", out _));

        var edit = input with { SalesOrderDesign = Design(legacy + ",\"freeBand\":" + freeBand) };
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync(Purchase, edit)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PutAsJsonAsync(route, edit)).StatusCode);
        (await admin.PutAsJsonAsync(route, edit)).EnsureSuccessStatusCode();
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Equal(original.SalesOrderDesign.LineColumns, saved.LineColumns);
        var rows = saved.RowsLayout!.Value;
        Assert.Equal("Birim Fiyat", rows.GetProperty("headers").GetProperty("price").GetProperty("caption").GetString());
        var band = rows.GetProperty("freeBand");
        Assert.Equal(20, band.GetProperty("heightMm").GetInt32());
        Assert.True(band.GetProperty("returnToStandard").GetBoolean());
        Assert.Equal(12, band.GetProperty("fields").GetProperty("description").GetProperty("style").GetProperty("fontPt").GetInt32());
        Assert.Equal(85, band.GetProperty("fields").GetProperty("vatPercent").GetProperty("x").GetInt32());

        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(route, edit with {
            SalesOrderDesign = Design(legacy + ",\"freeBand\":" + freeBand.Replace("\"heightMm\":20", "\"heightMm\":19"))
        })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(route, edit with {
            SalesOrderDesign = Design(legacy + ",\"freeBand\":" + freeBand, """["item","quantity","price","total","description"]""")
        })).StatusCode);
        var preserved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.RowsLayout!.Value;
        Assert.Equal(20, preserved.GetProperty("freeBand").GetProperty("heightMm").GetInt32());

        (await admin.PutAsJsonAsync(route, input)).EnsureSuccessStatusCode();
        var restored = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Equal(original.SalesOrderDesign.LineColumns, restored.LineColumns);
        Assert.Equal(original.SalesOrderDesign.RowsLayout!.Value.GetRawText(), restored.RowsLayout!.Value.GetRawText());
    }


    [Fact]
    public async Task Selected_document_field_styles_round_trip_and_keep_unsafe_values_out()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        static JsonElement Design(string styles) => JsonSerializer.Deserialize<JsonElement>($$$"""
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "pagePositions":{"customerLabel":{"x":0,"y":5,"width":30,"height":6}},
             "textBoxes":[{"id":"text-1","text":"","position":{"x":0,"y":45,"width":30,"height":6}}],
             "fieldStyles":{{{styles}}}}
            """);
        var data = new DocumentPrintTemplateEndpoints.TemplateInput("Alan biçimleri", "Sipariş", SalesOrderDesign: Design("""
            {"customerLabel":{"font":"Georgia","fontPt":17,"color":"#084E63","background":"#FFF7D5",
                "align":"right","vertical":"bottom","edges":["top","right"],"borderColor":"#123456","borderPt":2,"borderStyle":"dashed"},
             "taxTotal":{"align":"center"},"text-1":{"background":"#FFFFFF","edges":["bottom"]}}
            """));
        var saved = await admin.PostAsJsonAsync(SalesOrder, data);
        Assert.Equal(HttpStatusCode.Created, saved.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync(Purchase, data)).StatusCode);
        var template = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var styles = template.SalesOrderDesign!.FieldStyles!.Value;
        var customer = styles.GetProperty("customerLabel");
        Assert.Equal("#FFF7D5", customer.GetProperty("background").GetString());
        Assert.Equal("dashed", customer.GetProperty("borderStyle").GetString());
        Assert.Equal("center", styles.GetProperty("taxTotal").GetProperty("align").GetString());
        Assert.Equal("bottom", styles.GetProperty("text-1").GetProperty("edges")[0].GetString());
        var route = SalesOrder + "/" + template.Id;
        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PutAsJsonAsync(route, data)).StatusCode);
        foreach (var invalid in new[] {
            """{"copyStatus":{"color":"#FFFFFF"}}""", """{"text-2":{"fontPt":12}}""",
            """{"subtotalLabel":{"font":"Arial;display:none"}}""", """{"grandTotal":{"background":"#F8F9FA;display:none"}}""",
            """{"customerLabel":{"edges":["right","right"]}}""", """{"customerLabel":{"source":"taxAmount"}}""",
            """{"customerLabel":{"color":"#123456","color":"#FFFFFF"}}""", """{"customerLabel":{},"customerLabel":{}}"""
        })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(route, data with { SalesOrderDesign = Design(invalid) })).StatusCode);
        var preserved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.FieldStyles!.Value;
        Assert.Equal(styles.GetRawText(), preserved.GetRawText());
    }

    [Fact]
    public async Task Exact_document_kinds_and_plain_text_style_contract_are_enforced()
    {
        await using var app = await StartAsync();
        using var client = Client(app, Tenant, "TenantAdmin");
        const string prefix = "/api/settings/document-print-templates/";
        foreach (var kind in new[] { "sales-request", "sales-order", "sales-delivery", "sales-invoice",
                     "purchase-request", "purchase-order", "purchase-delivery", "purchase-invoice" })
        {
            var response = await CollectionAsync(client, prefix + kind);
            Assert.Equal(kind, response.Kind);
            Assert.Null(response.DefaultTemplateId);
            Assert.Empty(response.Templates);
        }
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(prefix + "sales-quote")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(prefix + "SALES-INVOICE")).StatusCode);
        var safe = new DocumentPrintTemplateEndpoints.TemplateInput("Müşteri nüshası", "Fatura");
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(Sales, safe with { Title = "<img src=x onerror=alert(1)>" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(Sales, safe with { AccentColor = "url(javascript:alert(1))" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(Sales, safe with { Layout = "custom-css" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(Sales, safe with { Footer = "Satır\0sonu" })).StatusCode);
        Assert.Empty((await CollectionAsync(client, Sales)).Templates);
    }

    [Fact]
    public async Task Whole_page_positions_round_trip_and_reject_wrong_fields()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var other = Client(app, OtherTenant, "TenantAdmin");
        var design = new
        {
            version = 1, headerFields = Array.Empty<string>(), footerFields = Array.Empty<string>(),
            lineColumns = new[] { "item", "quantity", "price", "total" },
            pagePositions = new Dictionary<string, object>
            {
                ["documentNo"] = new { x = 64, y = 97, width = 36, height = 3 },
                ["copyStatus"] = new { x = 15, y = 25, width = 30, height = 6 },
                ["documentTitle"] = new { x = 30, y = 6, width = 45, height = 6 },
            },
        };
        var body = new { name = "Full page", title = "Order", salesOrderDesign = design };
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync(Sales, body)).StatusCode);
        var created = await admin.PostAsJsonAsync(SalesOrder, body);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var view = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderFieldPosition(64, 97, 36, 3), view.SalesOrderDesign!.PagePositions!["documentNo"]);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderFieldPosition(15, 25, 30, 6), view.SalesOrderDesign.PagePositions["copyStatus"]);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderFieldPosition(30, 6, 45, 6), view.SalesOrderDesign.PagePositions["documentTitle"]);
        Assert.Empty((await CollectionAsync(other, SalesOrder)).Templates);

        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(SalesOrder + "/" + view.Id,
            body with { salesOrderDesign = design with { headerFields = new[] { "documentNo" } } })).StatusCode);
        design.pagePositions["documentNo"] = new { x = 70, y = 70, width = 36, height = 25 };
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(SalesOrder + "/" + view.Id, body)).StatusCode);
        design.pagePositions["unknown"] = design.pagePositions["documentNo"];
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(SalesOrder + "/" + view.Id, body)).StatusCode);
    }

    [Fact]
    public async Task Bounded_sales_order_layout_round_trips_and_legacy_updates_preserve_it()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        using var other = Client(app, OtherTenant, "TenantAdmin");
        var order = new[] { "notes", "subtitle", "after-lines", "footer", "company" };
        var body = new { name = "Sevk kopyası", title = "Satış siparişi", blockOrder = order };
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync(Sales, body)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PostAsJsonAsync(SalesOrder, body)).StatusCode);

        foreach (var bad in new object[] { "notes", new[] { "notes" }, new[] { "notes", "subtitle", "after-lines", "footer", "notes" },
                     new[] { "notes", "subtitle", "after-lines", "footer", "lines" },
                     new object[] { "notes", "subtitle", "after-lines", "footer", 42 } })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync(SalesOrder, new { body.name, body.title, blockOrder = bad })).StatusCode);
        Assert.Empty((await CollectionAsync(admin, SalesOrder)).Templates);

        var made = await admin.PostAsJsonAsync(SalesOrder, body);
        Assert.Equal(HttpStatusCode.Created, made.StatusCode);
        var item = (await made.Content.ReadFromJsonAsync<DocumentPrintTemplateEndpoints.TemplateView>())!;
        Assert.Equal(order, item.BlockOrder);
        Assert.Equal(order, Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).BlockOrder);
        var route = SalesOrder + "/" + item.Id;
        Assert.Equal(HttpStatusCode.NotFound, (await other.PutAsJsonAsync(route, body)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PutAsJsonAsync(route, body)).StatusCode);

        (await admin.PutAsJsonAsync(route, new DocumentPrintTemplateEndpoints.TemplateInput(body.name, "Değişen başlık"))).EnsureSuccessStatusCode();
        Assert.Equal(order, Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).BlockOrder);
        var reset = await admin.PutAsJsonAsync(route, new { body.name, body.title, blockOrder = (string[]?)null });
        reset.EnsureSuccessStatusCode();
        Assert.False((await reset.Content.ReadFromJsonAsync<JsonElement>()).TryGetProperty("blockOrder", out _));
        Assert.Null(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).BlockOrder);
        Assert.Empty((await CollectionAsync(other, SalesOrder)).Templates);
    }

    [Fact]
    public async Task Sales_order_studio_persists_typed_slots_without_changing_legacy_layout_or_authority()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        using var other = Client(app, OtherTenant, "TenantAdmin");
        var design = new { version = 1, headerFields = new[] { "customerName", "documentDate", "documentNo" },
            footerFields = new[] { "deliveryDate", "project", "currency" }, lineColumns = new[] { "quantity", "item", "total", "price" } };
        var blocks = new[] { "subtitle", "company", "after-lines", "footer", "notes" };
        var body = new { name = "Studio QA", title = "Satış siparişi", blockOrder = blocks, salesOrderDesign = design };
        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PostAsJsonAsync(SalesOrder, body)).StatusCode);
        var created = await admin.PostAsJsonAsync(SalesOrder, body);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var item = (await created.Content.ReadFromJsonAsync<DocumentPrintTemplateEndpoints.TemplateView>())!;
        var route = SalesOrder + "/" + item.Id;
        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PutAsJsonAsync(route, body)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PutAsJsonAsync(route, body)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PutAsJsonAsync(route, new { body.name, body.title, salesOrderDesign = (object?)null })).StatusCode);
        Assert.Empty((await CollectionAsync(other, SalesOrder)).Templates);
        Assert.Empty((await CollectionAsync(admin, Sales)).Templates);

        void Preserved(DocumentPrintTemplateEndpoints.TemplateView template)
        {
            var persisted = Assert.IsType<DocumentPrintTemplateEndpoints.SalesOrderDesign>(template.SalesOrderDesign);
            Assert.Equal(1, persisted.Version);
            Assert.Equal(design.headerFields, persisted.HeaderFields);
            Assert.Equal(design.footerFields, persisted.FooterFields);
            Assert.Equal(design.lineColumns, persisted.LineColumns);
            Assert.Equal(blocks, template.BlockOrder);
        }
        Preserved(item);
        Preserved(Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates));
        (await admin.PutAsJsonAsync(SalesOrder + "/default", new { templateId = item.Id })).EnsureSuccessStatusCode();
        (await admin.PutAsJsonAsync(route, new DocumentPrintTemplateEndpoints.TemplateInput(body.name, "Eski istemci başlığı"))).EnsureSuccessStatusCode();
        var saved = await CollectionAsync(admin, SalesOrder);
        Assert.Equal(item.Id, saved.DefaultTemplateId);
        Assert.Equal("Eski istemci başlığı", Assert.Single(saved.Templates).Title);
        Preserved(Assert.Single(saved.Templates));

        var reset = await admin.PutAsJsonAsync(route, new { body.name, body.title, salesOrderDesign = (object?)null });
        reset.EnsureSuccessStatusCode();
        var resetBody = await reset.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(resetBody.TryGetProperty("salesOrderDesign", out _));
        var afterReset = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.Null(afterReset.SalesOrderDesign);
        Assert.Equal(blocks, afterReset.BlockOrder);
    }

    [Fact]
    public async Task Sales_order_studio_only_accepts_the_exact_v1_layout_and_registered_identifiers()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string prefix = "/api/settings/document-print-templates/";
        const string name = "Geçersiz düzen QA";
        const string title = "Satış siparişi";
        var valid = JsonSerializer.Deserialize<JsonElement>("""
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]}
            """);
        var ordinary = await admin.PostAsJsonAsync(Sales, new { name = "Eski fatura", title = "Fatura" });
        ordinary.EnsureSuccessStatusCode();
        var ordinaryBody = await ordinary.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(ordinaryBody.TryGetProperty("salesOrderDesign", out _));
        var ordinaryRoute = Sales + "/" + ordinaryBody.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(ordinaryRoute, new { name = "Eski fatura", title = "Fatura", salesOrderDesign = valid })).StatusCode);
        foreach (var kind in new[] { "sales-request", "sales-delivery", "sales-invoice",
                     "purchase-request", "purchase-order", "purchase-delivery", "purchase-invoice" })
        {
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync(prefix + kind, new { name, title, salesOrderDesign = valid })).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync(prefix + kind, new { name, title, salesOrderDesign = (object?)null })).StatusCode);
        }
        var invalid = new[]
        {
            "[]",
            """{"version":2,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]}""",
            """{"version":"1","headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]}""",
            """{"version":1,"headerFields":[],"lineColumns":["item","quantity","price","total"]}""",
            """{"version":1,"headerFields":null,"footerFields":[],"lineColumns":["item","quantity","price","total"]}""",
            """{"version":1,"headerFields":[42],"footerFields":[],"lineColumns":["item","quantity","price","total"]}""",
            """{"version":1,"headerFields":["documentNo","documentNo"],"footerFields":[],"lineColumns":["item","quantity","price","total"]}""",
            """{"version":1,"headerFields":["documentNo"],"footerFields":["documentNo"],"lineColumns":["item","quantity","price","total"]}""",
            """{"version":1,"headerFields":["documentNo","documentDate","customerName","deliveryDate","project","currency"],"footerFields":["currency"],"lineColumns":["item","quantity","price","total"]}""",
            """{"version":1,"headerFields":["<b>not text</b>"],"footerFields":[],"lineColumns":["item","quantity","price","total"]}""",
            """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price"]}""",
            """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","price"]}""",
            """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["#","item","quantity","price","total"]}""",
            """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","tax"]}""",
            """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],"markup":"template"}""",
            """{"version":1,"headerFields":[],"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]}"""
        };
        foreach (var value in invalid)
        {
            var response = await admin.PostAsJsonAsync(SalesOrder, new { name, title, salesOrderDesign = JsonSerializer.Deserialize<JsonElement>(value) });
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.True(problem.GetProperty("errors").TryGetProperty("salesOrderDesign", out _), value);
        }
        Assert.Empty((await CollectionAsync(admin, SalesOrder)).Templates);
        var validResponse = await admin.PostAsJsonAsync(SalesOrder, new { name = "Boş ek alanlar QA", title, salesOrderDesign = valid });
        Assert.Equal(HttpStatusCode.Created, validResponse.StatusCode);
        var persisted = Assert.IsType<DocumentPrintTemplateEndpoints.SalesOrderDesign>(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign);
        Assert.Empty(persisted.HeaderFields);
        Assert.Empty(persisted.FooterFields);
        Assert.Equal(new[] { "item", "quantity", "price", "total" }, persisted.LineColumns);
    }

    [Fact]
    public async Task Malformed_stored_layout_falls_back_without_hiding_the_company_template()
    {
        await using var app = await StartAsync();
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        var id = Guid.NewGuid();
        db.Set<TenantDocumentPrintTemplateSettings>().Add(new TenantDocumentPrintTemplateSettings
        {
            TenantId = Tenant, DocumentKind = "sales-order",
            SettingsJson = JsonSerializer.Serialize(new { defaultTemplateId = id, templates = new[]
            {
                new { id, name = "Önceki nusha", title = "Başlık korunur", subtitle = "", footer = "", showLogo = true, showNotes = true,
                    accentColor = "#0A192F", layout = "classic", salesOrderDesign = new { version = 1, headerFields = "not an array",
                        footerFields = Array.Empty<string>(), lineColumns = new[] { "item", "quantity", "price", "total" } } }
            } })
        });
        await db.SaveChangesAsync();
        using var reader = Client(app, Tenant, "TenantUser");
        var result = await CollectionAsync(reader, SalesOrder);
        Assert.Equal(id, result.DefaultTemplateId);
        var item = Assert.Single(result.Templates);
        Assert.Equal("Başlık korunur", item.Title);
        Assert.Null(item.SalesOrderDesign);
        Assert.Equal(Guid.Empty, item.Revision);
        using var admin = Client(app, Tenant, "TenantAdmin");
        var repair = new DocumentPrintTemplateEndpoints.TemplateInput(item.Name, item.Title, ExpectedRevision: item.Revision);
        var url = SalesOrder + "/" + id;
        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PutAsJsonAsync(url, repair)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync(url, repair)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PutAsJsonAsync(url, repair)).StatusCode);
    }

    [Fact]
    public async Task Sales_order_placement_paper_and_literal_title_round_trip_without_changing_legacy_v1()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string name = "Serbest yerleşim";
        const string title = "Satış siparişi";
        var legacy = new { version = 1, headerFields = new[] { "documentNo", "customerName" }, footerFields = new[] { "deliveryDate" },
            lineColumns = new[] { "item", "quantity", "price", "total" } };
        var legacyResult = await admin.PostAsJsonAsync(SalesOrder, new { name, title, salesOrderDesign = legacy });
        Assert.Equal(HttpStatusCode.Created, legacyResult.StatusCode);
        var legacyJson = await legacyResult.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(new[] { "version", "headerFields", "footerFields", "lineColumns" },
            legacyJson.GetProperty("salesOrderDesign").EnumerateObject().Select(property => property.Name));
        var route = SalesOrder + "/" + legacyJson.GetProperty("id").GetGuid();

        var positions = new
        {
            documentNo = new { x = 88, y = 90, width = 12, height = 10 },
            customerName = new { x = 0, y = 0, width = 100, height = 100 },
            deliveryDate = new { x = 17, y = 27, width = 45, height = 25 },
            companyName = new { x = 10, y = 20, width = 35, height = 15 },
            grandTotal = new { x = 60, y = 75, width = 40, height = 15 }
        };
        var headerFields = new[] { "documentNo", "customerName", "documentDate", "companyName", "project", "currency" };
        var footerFields = new[] { "deliveryDate", "subtotal", "discountTotal", "taxTotal", "grandTotal" };
        var selectedColumns = new[] { "stockCode", "item", "stockName", "quantity", "unit", "price", "discountPercent",
            "vatPercent", "discountAmount", "total", "taxAmount" };
        var design = new { legacy.version, headerFields, footerFields, lineColumns = selectedColumns, positions,
            paper = new { widthMm = 594, heightMm = 420 }, companyTitle = "  Örnek <A> & B  " };
        var body = new { name, title, salesOrderDesign = design };
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync(Purchase, body)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PutAsJsonAsync(route, body)).StatusCode);
        var edited = await admin.PutAsJsonAsync(route, body);
        edited.EnsureSuccessStatusCode();
        var fromRead = Assert.IsType<DocumentPrintTemplateEndpoints.SalesOrderDesign>(Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderFieldPosition(88, 90, 12, 10), fromRead.Positions!["documentNo"]);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderFieldPosition(0, 0, 100, 100), fromRead.Positions["customerName"]);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderFieldPosition(17, 27, 45, 25), fromRead.Positions["deliveryDate"]);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderFieldPosition(10, 20, 35, 15), fromRead.Positions["companyName"]);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderFieldPosition(60, 75, 40, 15), fromRead.Positions["grandTotal"]);
        Assert.Equal(headerFields, fromRead.HeaderFields);
        Assert.Equal(footerFields, fromRead.FooterFields);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderPaper(594, 420), fromRead.Paper);
        Assert.Equal(selectedColumns, fromRead.LineColumns);
        Assert.Equal("Örnek <A> & B", fromRead.CompanyTitle);

        (await admin.PutAsJsonAsync(route, new DocumentPrintTemplateEndpoints.TemplateInput(name, "Eski istemci"))).EnsureSuccessStatusCode();
        var oldClient = Assert.IsType<DocumentPrintTemplateEndpoints.SalesOrderDesign>(Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign);
        Assert.Equal(fromRead.Paper, oldClient.Paper);
        Assert.Equal(fromRead.Positions!["documentNo"], oldClient.Positions!["documentNo"]);
        Assert.Equal(fromRead.CompanyTitle, oldClient.CompanyTitle);
        Assert.Equal(selectedColumns, oldClient.LineColumns);
        var portrait = new { legacy.version, headerFields, footerFields, lineColumns = selectedColumns, positions,
            paper = new { widthMm = 420, heightMm = 594 }, companyTitle = new string('A', 200) };
        (await admin.PutAsJsonAsync(route, new { name, title, salesOrderDesign = portrait })).EnsureSuccessStatusCode();
        var afterFlip = Assert.IsType<DocumentPrintTemplateEndpoints.SalesOrderDesign>(Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderPaper(420, 594), afterFlip.Paper);
        Assert.Equal(200, afterFlip.CompanyTitle!.Length);

        var emptyPositions = new { legacy.version, legacy.headerFields, legacy.footerFields, legacy.lineColumns, positions = new { } };
        var cleared = await admin.PutAsJsonAsync(route, new { name, title, salesOrderDesign = emptyPositions });
        cleared.EnsureSuccessStatusCode();
        var clearedDesign = (await cleared.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("salesOrderDesign");
        Assert.Empty(clearedDesign.GetProperty("positions").EnumerateObject().ToArray());
        Assert.False(clearedDesign.TryGetProperty("paper", out _));
        Assert.False(clearedDesign.TryGetProperty("companyTitle", out _));
    }

    [Fact]
    public async Task Sales_order_value_only_fields_and_free_text_round_trip_with_bounds()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        var position = new { x = 4, y = 8, width = 36, height = 6 };
        var box = new { id = "text-1", text = "Müşteri <başlığı>", position };
        var design = new { version = 1, headerFields = Array.Empty<string>(), footerFields = Array.Empty<string>(),
            lineColumns = new[] { "item", "quantity", "price", "total" }, pagePositions = new { documentNo = position, currencyLabel = position, currency = new { x = 40, y = 4, width = 20, height = 6 } },
            valueOnlyFields = new[] { "documentNo" }, textBoxes = new[] { box, box with { id = "text-2", text = "" } },
            hiddenFields = new[] { "customerLabel", "subtotalLabel", "discountTotalLabel", "taxTotalLabel", "grandTotalLabel" } };
        var created = await admin.PostAsJsonAsync(SalesOrder, new { name = "Serbest metin", title = "Sipariş", salesOrderDesign = design });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var json = await created.Content.ReadFromJsonAsync<JsonElement>();
        var route = SalesOrder + "/" + json.GetProperty("id").GetGuid();
        var currencyPositions = json.GetProperty("salesOrderDesign").GetProperty("pagePositions");
        Assert.Equal(40, currencyPositions.GetProperty("currency").GetProperty("x").GetInt32());
        Assert.Equal(position.x, currencyPositions.GetProperty("currencyLabel").GetProperty("x").GetInt32());
        var separate = design with { hiddenFields = Array.Empty<string>() };
        var separatedRaw = JsonSerializer.SerializeToNode(separate)!.AsObject();
        var separatedPositions = separatedRaw["pagePositions"]!.AsObject();
        foreach (var id in design.hiddenFields) separatedPositions[id] = JsonSerializer.SerializeToNode(position);
        (await admin.PutAsJsonAsync(route, new { name = "Serbest metin", title = "Sipariş", salesOrderDesign = separatedRaw })).EnsureSuccessStatusCode();
        var persistedCaptionPositions = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.PagePositions!;
        foreach (var id in design.hiddenFields) Assert.Equal(position.x, persistedCaptionPositions[id].X);
        (await admin.PutAsJsonAsync(route, new { name = "Serbest metin", title = "Sipariş", salesOrderDesign = design })).EnsureSuccessStatusCode();
        foreach (var invalid in new[] { design with { valueOnlyFields = new[] { "customerName" } },
            design with { textBoxes = new[] { box, box } },
            design with { textBoxes = new[] { box with { text = new string('A', 201) } } },
            design with { textBoxes = new[] { box with { position = position with { width = 100 } } } } })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(route, new { name = "Serbest metin", title = "Sipariş", salesOrderDesign = invalid })).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Equal(design.valueOnlyFields, saved.ValueOnlyFields);
        Assert.Equal(design.hiddenFields, saved.HiddenFields);
        Assert.Equal("Müşteri <başlığı>", saved.TextBoxes![0].Text);
        Assert.Equal("", saved.TextBoxes[1].Text);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderFieldPosition(4, 8, 36, 6), saved.TextBoxes[0].Position);
    }

    [Fact]
    public async Task Sales_order_print_hides_only_optional_fields_and_retains_them_in_the_template()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        var design = new { version = 1, headerFields = Array.Empty<string>(), footerFields = Array.Empty<string>(),
            lineColumns = new[] { "item", "quantity", "price", "total" }, hiddenFields = new[] { "notes", "project", "copyStatus" } };
        var created = await admin.PostAsJsonAsync(SalesOrder, new { name = "Alanları gizle", title = "Sipariş", salesOrderDesign = design });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var json = await created.Content.ReadFromJsonAsync<JsonElement>();
        var route = SalesOrder + "/" + json.GetProperty("id").GetGuid();
        foreach (var invalid in new[] { design with { hiddenFields = new[] { "documentNo" } },
            design with { hiddenFields = new[] { "notes", "notes" } }, design with { headerFields = new[] { "project" } } })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(route, new { name = "Alanları gizle", title = "Sipariş", salesOrderDesign = invalid })).StatusCode);
        Assert.Equal(design.hiddenFields, Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.HiddenFields);
    }

    [Fact]
    public async Task Converted_sales_order_heading_rejects_a_duplicate_position_and_round_trips()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        var position = new { x = 4, y = 6, width = 40, height = 7 };
        var design = new { version = 1, headerFields = Array.Empty<string>(), footerFields = Array.Empty<string>(),
            lineColumns = new[] { "item", "quantity", "price", "total" },
            hiddenFields = new[] { "documentTitle" }, textBoxes = new[] { new { id = "text-1", text = "Serbest sipariş başlığı", position } } };
        var result = await admin.PostAsJsonAsync(SalesOrder, new { name = "Serbest başlık", title = "Eski başlık", salesOrderDesign = design });
        Assert.Equal(HttpStatusCode.Created, result.StatusCode);
        var id = (await result.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        var conflicting = JsonSerializer.SerializeToNode(design)!.AsObject();
        conflicting["pagePositions"] = JsonSerializer.SerializeToNode(new { documentTitle = position });
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(SalesOrder + "/" + id,
            new { name = "Serbest başlık", title = "Eski başlık", salesOrderDesign = conflicting })).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal("Eski başlık", saved.Title);
        Assert.Equal(new[] { "documentTitle" }, saved.SalesOrderDesign!.HiddenFields);
        Assert.Equal("Serbest sipariş başlığı", Assert.Single(saved.SalesOrderDesign.TextBoxes!).Text);
        Assert.Null(saved.SalesOrderDesign.PagePositions);
    }

    [Fact]
    public async Task Primitive_shapes_and_converted_totals_round_trip_with_strict_bounds()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        var rect = new { x = 52, y = 23, width = 42, height = 4 };
        var line = new { id = "shape-1", kind = "line", position = rect, stroke = "#CCD3DC", strokePt = 0.75m, totalAnchor = "grandTotal" };
        var frame = new { id = "shape-2", kind = "rectangle", position = rect, stroke = "#193957", strokePt = 2.50m, fill = "#F8F9FA" };
        var design = new { version = 1, headerFields = Array.Empty<string>(), footerFields = Array.Empty<string>(),
            lineColumns = new[] { "item", "quantity", "price", "total" }, hideDefaultTotalRules = true, shapes = new object[] { line, frame } };
        var result = await admin.PostAsJsonAsync(SalesOrder, new { name = "Şekiller", title = "Sipariş", salesOrderDesign = design });
        Assert.Equal(HttpStatusCode.Created, result.StatusCode);
        var id = (await result.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        foreach (var invalid in new object[] {
            design with { shapes = new object[] { line, line } },
            design with { shapes = new object[] { line, line with { id = "shape-3" } } },
            design with { shapes = new object[] { line with { totalAnchor = "customerName" } } },
            design with { shapes = new object[] { frame with { kind = "line" } } },
            design with { shapes = new object[] { line with { strokePt = 0.8m } } },
            design with { shapes = new object[] { line with { stroke = "#FA0000;background:red" } } },
            design with { shapes = new object[] { line with { position = rect with { width = 80 } } } },
            design with { hideDefaultTotalRules = false } })
        {
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(SalesOrder + "/" + id,
                new { name = "Şekiller", title = "Sipariş", salesOrderDesign = invalid })).StatusCode);
        }
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.True(saved.HideDefaultTotalRules == true);
        Assert.Equal(0.75m, saved.Shapes!.Value[0].GetProperty("strokePt").GetDecimal());
        Assert.Equal("#F8F9FA", saved.Shapes.Value[1].GetProperty("fill").GetString());
    }

    [Fact]
    public async Task Expanded_print_shapes_keep_fill_geometry_and_layers_without_relaxing_anchors()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        var rect = new { x = 17.125m, y = 23.5m, width = 20m, height = 8m };
        var ellipse = new { id = "shape-3", kind = "ellipse", position = rect, stroke = "#03AbF0", strokePt = 1.25m, fill = "#F8F9FA" };
        var triangle = ellipse with { id = "shape-4", kind = "triangle", fill = "#00AAFF" };
        var diamond = ellipse with { id = "shape-5", kind = "diamond", strokePt = 0.25m, fill = "#Aa7800" };
        var line = new { id = "shape-1", kind = "line", position = rect, strokePt = 0.75m, totalAnchor = "grandTotal" };
        var rectangle = ellipse with { id = "shape-2", kind = "rectangle" };
        var payload = new { version = 1, headerFields = Array.Empty<string>(), footerFields = Array.Empty<string>(),
            lineColumns = new[] { "item", "quantity", "price", "total" }, hideDefaultTotalRules = true,
            shapes = new object[] { line, rectangle, ellipse, triangle, diamond }, layerOrder = new[] { "shape-2", "shape-4", "shape-5", "shape-3" } };
        static JsonElement Design<T>(T value) => JsonSerializer.SerializeToElement(value);
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Expanded shapes QA", "Order", SalesOrderDesign: Design(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var savedDesign = saved.SalesOrderDesign!;
        Assert.Equal(new[] { "line", "rectangle", "ellipse", "triangle", "diamond" },
            savedDesign.Shapes!.Value.EnumerateArray().Select(shape => shape.GetProperty("kind").GetString()));
        Assert.Equal(payload.layerOrder, savedDesign.LayerOrder);
        for (var index = 0; index < payload.shapes.Length; index++)
        {
            var shape = savedDesign.Shapes.Value[index];
            Assert.Equal(Design(payload.shapes[index]).GetRawText(), shape.GetRawText());
        }

        var url = SalesOrder + "/" + saved.Id;
        foreach (var invalid in new object[] {
            ellipse with { kind = "Ellipse" }, ellipse with { kind = "star" }, ellipse with { kind = null! },
            triangle with { strokePt = 1.1m }, diamond with { fill = "#FFFFF" }, diamond with { stroke = "#00GG22" },
            ellipse with { position = rect with { x = 81m } },
            ellipse with { kind = "line" }, new { line.id, line.kind, line.position, fill = "#abcdef" },
            new { ellipse.id, ellipse.kind, ellipse.position, totalAnchor = "subtotal" },
            new { triangle.id, triangle.kind, triangle.position, totalAnchor = "taxTotal" },
            new { diamond.id, diamond.kind, diamond.position, totalAnchor = "discountTotal" },
            new { rectangle.id, rectangle.kind, rectangle.position, totalAnchor = "grandTotal" },
            new { diamond.id, diamond.kind, diamond.position, rotation = 90 },
        })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with {
                Title = "Rejected", SalesOrderDesign = Design(new { payload.version, payload.headerFields, payload.footerFields,
                    payload.lineColumns, payload.hideDefaultTotalRules, shapes = new[] { invalid } })
            })).StatusCode);
        var readBack = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Revision, readBack.Revision);
        Assert.Equal(saved.Title, readBack.Title);
        Assert.Equal(savedDesign.Shapes.Value.GetRawText(), readBack.SalesOrderDesign!.Shapes!.Value.GetRawText());

        var changed = payload with { shapes = new object[] { line, rectangle, ellipse, triangle with { fill = "#FFF222" }, diamond },
            layerOrder = new[] { "shape-3", "shape-4", "shape-5", "shape-2" } };
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(changed) })).IsSuccessStatusCode);
        var updated = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Equal(changed.layerOrder, updated.LayerOrder);
        Assert.Equal("#FFF222", updated.Shapes!.Value[3].GetProperty("fill").GetString());
    }

    [Fact]
    public async Task Print_cross_bands_roundtrip_exact_geometry_and_reject_invalid_design_edits()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string basis = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "shapes":[{"id":"shape-1","kind":"line","position":{"x":10,"y":5,"width":15,"height":6}}]
            """;
        const string line = """
            {"id":"cross-a","kind":"line","startBand":"header","endBand":"footer","startOffsetMm":0,"endOffsetMm":100,
             "xMm":500,"widthMm":0,"stroke":"#Ab12F3","strokePt":0.25}
            """;
        const string box = """
            {"id":"cross-1234567890abcdef","kind":"box","startBand":"rows","endBand":"totals","startOffsetMm":1.125,"endOffsetMm":3.5,
             "xMm":498,"widthMm":2,"stroke":"#123456","strokePt":6}
            """;
        static string Bands(string value) => ",\"crossBands\":[" + value + "]";
        static JsonElement Design(string extra) => JsonSerializer.Deserialize<JsonElement>(basis + extra + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Cross bands QA", "Order", SalesOrderDesign: Design(Bands(line + "," + box)));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var bands = saved.SalesOrderDesign!.CrossBands!;
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderCrossBand("cross-a", "line", "header", "footer", 0m, 100m,
            500m, 0m, "#Ab12F3", 0.25m), bands[0]);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderCrossBand("cross-1234567890abcdef", "box", "rows", "totals", 1.125m, 3.5m,
            498m, 2m, "#123456", 6m), bands[1]);
        Assert.Equal("line", saved.SalesOrderDesign.Shapes!.Value[0].GetProperty("kind").GetString());
        var rawResponse = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var wire = rawResponse.GetProperty("templates")[0].GetProperty("salesOrderDesign").GetProperty("crossBands")[1];
        Assert.Equal(new[] { "endBand", "endOffsetMm", "id", "kind", "startBand", "startOffsetMm", "stroke", "strokePt", "widthMm", "xMm" },
            wire.EnumerateObject().Select(property => property.Name).OrderBy(name => name, StringComparer.Ordinal));
        Assert.Equal(498m, wire.GetProperty("xMm").GetDecimal());

        var url = SalesOrder + "/" + saved.Id;
        var invalidItems = new[] {
            "null", "[]",
            line.Replace("\"id\":\"cross-a\",", ""), line.Replace("cross-a", "cross-"), line.Replace("cross-a", "Cross-a"),
            line.Replace("cross-a", "cross-A"), line.Replace("cross-a", "cross-ä"), line.Replace("cross-a", "cross-0123456789abcdef0"),
            line.Replace("\"kind\":\"line\"", "\"kind\":\"rectangle\""), line.Replace("\"startBand\":\"header\"", "\"startBand\":\"Header\""),
            line.Replace("\"endBand\":\"footer\"", "\"endBand\":\"header\""), line.Replace("\"startBand\":\"header\"", "\"startBand\":\"footer\""),
            box.Replace("\"endBand\":\"totals\"", "\"endBand\":\"header\""), line.Replace("\"endBand\":\"footer\"", "\"endBand\":null"),
            line.Replace("\"startOffsetMm\":0", "\"startOffsetMm\":-0.01"), line.Replace("\"endOffsetMm\":100", "\"endOffsetMm\":100.01"),
            line.Replace("\"startOffsetMm\":0", "\"startOffsetMm\":\"0\""), line.Replace("\"endOffsetMm\":100", "\"endOffsetMm\":null"),
            line.Replace("\"xMm\":500", "\"xMm\":500.01"), line.Replace("\"xMm\":500", "\"xMm\":0.99"),
            line.Replace("\"widthMm\":0", "\"widthMm\":1"), box.Replace("\"widthMm\":2", "\"widthMm\":1.99"),
            box.Replace("\"widthMm\":2", "\"widthMm\":2.01"), box.Replace("\"xMm\":498", "\"xMm\":498.01"),
            box.Replace("\"strokePt\":6", "\"strokePt\":6.01"), line.Replace("\"strokePt\":0.25", "\"strokePt\":0.24"),
            line.Replace("\"stroke\":\"#Ab12F3\"", "\"stroke\":null"), line.Replace("#Ab12F3", "#Ab12G3"),
            line.Replace("#Ab12F3", "#Ab12F3;"), line.Replace("\"xMm\":500", "\"xMm\":500,\"xMm\":400"),
            line.Replace("\"xMm\":500", "\"xMm\":500,\"fill\":\"#123456\""), line.Replace("\"xMm\":500,", ""),
        };
        foreach (var invalid in invalidItems.Select(Bands).Concat(new[] {
            ",\"crossBands\":null", ",\"crossBands\":{}", Bands(""), Bands(line + "," + line),
            Bands(string.Join(",", Enumerable.Range(1, 9).Select(i => line.Replace("cross-a", $"cross-{i}")))),
            Bands(line) + Bands(box),
        }))
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with {
                Title = "Rejected", SalesOrderDesign = Design(invalid)
            })).StatusCode);
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(bands, unchanged.SalesOrderDesign!.CrossBands);

        var movedBox = box.Replace("\"xMm\":498", "\"xMm\":22.3").Replace("\"strokePt\":6", "\"strokePt\":0.8");
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(Bands(movedBox + "," + line)) })).IsSuccessStatusCode);
        var changed = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Equal(bands[1] with { XMm = 22.3m, StrokePt = 0.8m }, changed.CrossBands![0]);
        Assert.Equal(bands[0], changed.CrossBands[1]);
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design("") })).IsSuccessStatusCode);
        var legacy = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Null(legacy.CrossBands);
        Assert.Equal("line", legacy.Shapes!.Value[0].GetProperty("kind").GetString());
    }

    [Fact]
    public async Task Print_contents_page_roundtrips_trimmed_title_and_canonical_section_subsets()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string basis = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],"pageNumbering":"right"
            """;
        const string standardSections = """["header","rows","totals","footer"]""";
        const string title = "İçindekiler <Özet> 😀";
        static JsonElement Design(string extra) => JsonSerializer.Deserialize<JsonElement>(basis + extra + "}");
        static string Contents(string value, string sections) =>
            ",\"contentsPage\":{\"title\":" + JsonSerializer.Serialize(value) + ",\"sections\":" + sections + "}";
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Contents page QA", "Order", SalesOrderDesign: Design(Contents(title, standardSections)));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var contents = saved.SalesOrderDesign!.ContentsPage!;
        Assert.Equal(title, contents.Title);
        Assert.Equal(new[] { "header", "rows", "totals", "footer" }, contents.Sections);
        Assert.Equal("right", saved.SalesOrderDesign.PageNumbering);
        var rawResponse = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var raw = rawResponse.GetProperty("templates")[0].GetProperty("salesOrderDesign").GetProperty("contentsPage");
        Assert.Equal(new[] { "sections", "title" }, raw.EnumerateObject().Select(property => property.Name).OrderBy(name => name, StringComparer.Ordinal));
        Assert.Equal(title, raw.GetProperty("title").GetString());

        var url = SalesOrder + "/" + saved.Id;
        var invalidTitles = new[] { "", " ", "Başlık ", " Başlık", " \u00a0Başlık", "Başlık\u00a0", "\uFEFFBaşlık",
            "Başlık\u2029", "Başlık\u0000özet", "Başlık\nözet", "Başlık\fözet", "Başlık\u007fözet",
            new string('a', 61), string.Concat(Enumerable.Repeat("😀", 31)) };
        var invalidSections = new[] { "null", "[]", "false", """["header","rows","totals","footer","footer"]""",
            """["rows","header"]""", """["header","rows","rows"]""", """["Header"]""", """["name"]""", """[null]""", """[1]""" };
        foreach (var extra in invalidTitles.Select(value => Contents(value, standardSections))
            .Concat(invalidSections.Select(value => Contents(title, value))).Concat(new[] {
                ",\"contentsPage\":null", ",\"contentsPage\":[]", ",\"contentsPage\":{}",
                ",\"contentsPage\":{\"title\":3,\"sections\":[\"rows\"]}",
                ",\"contentsPage\":{\"title\":null,\"sections\":[\"rows\"]}",
                ",\"contentsPage\":{\"title\":\"Başlık\"}", ",\"contentsPage\":{\"sections\":[\"rows\"]}",
                ",\"contentsPage\":{\"title\":\"Başlık\",\"sections\":[\"rows\"],\"url\":\"example\"}",
                ",\"contentsPage\":{\"title\":\"Başlık\",\"title\":\"Başlık\",\"sections\":[\"rows\"]}",
                ",\"contentsPage\":{\"title\":\"Başlık\",\"sections\":[\"rows\"],\"sections\":[\"totals\"]}",
                Contents(title, standardSections) + Contents(title, standardSections),
            }))
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with {
                Title = "Rejected", SalesOrderDesign = Design(extra)
            })).StatusCode);
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(contents.Title, unchanged.SalesOrderDesign!.ContentsPage!.Title);
        Assert.Equal(contents.Sections, unchanged.SalesOrderDesign.ContentsPage.Sections);

        var longTitle = string.Concat(Enumerable.Repeat("😀", 30));
        Assert.True((await admin.PutAsJsonAsync(url,
            input with { SalesOrderDesign = Design(Contents(longTitle, """["rows","footer"]""")) })).IsSuccessStatusCode);
        var updated = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Equal(longTitle, updated.ContentsPage!.Title);
        Assert.Equal(new[] { "rows", "footer" }, updated.ContentsPage.Sections);

        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design("") })).IsSuccessStatusCode);
        var legacy = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Null(legacy.ContentsPage);
        Assert.Equal("right", legacy.PageNumbering);
        var rawLegacy = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        Assert.False(rawLegacy.GetProperty("templates")[0].GetProperty("salesOrderDesign").TryGetProperty("contentsPage", out _));
    }

    [Fact]
    public async Task Contents_bookmarks_roundtrip_canonical_targets_without_requiring_target_existence()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string basis = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]""";
        const string contents = ""","contentsPage":{"title":"İçindekiler","sections":["header","footer"]""";
        static string Bookmark(string target, string title) => JsonSerializer.Serialize(new { target, title });
        static string Bookmarks(string items) => ",\"bookmarks\":[" + items + "]";
        static JsonElement Design(string extra) => JsonSerializer.Deserialize<JsonElement>(basis + contents + extra + "}}");
        var items = new[] {
            Bookmark("reportFooter", "Son not"), Bookmark("text-20", "Serbest <başlık> 😀"), Bookmark("reportHeader", "İlk not"),
            Bookmark("text-1", "Aynı başlık"), Bookmark("text-2", "Aynı başlık"), Bookmark("text-3", "Üç"),
            Bookmark("appendixFooter", "Dört"), Bookmark("text-5", string.Concat(Enumerable.Repeat("😀", 30))),
        };
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Contents bookmarks QA", "Order",
            SalesOrderDesign: Design(Bookmarks(string.Join(",", items))));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var page = saved.SalesOrderDesign!.ContentsPage!;
        Assert.Equal(new[] { "header", "footer" }, page.Sections);
        Assert.Equal(new[] { "reportFooter", "text-20", "reportHeader", "text-1", "text-2", "text-3", "appendixFooter", "text-5" },
            page.Bookmarks!.Select(item => item.Target));
        Assert.Equal("Serbest <başlık> 😀", page.Bookmarks![1].Title);
        Assert.Equal(60, page.Bookmarks[^1].Title.Length);
        Assert.Null(saved.SalesOrderDesign.TextBoxes);
        Assert.Null(saved.SalesOrderDesign.ReportBands);
        var json = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var wire = json.GetProperty("templates")[0].GetProperty("salesOrderDesign").GetProperty("contentsPage").GetProperty("bookmarks")[0];
        Assert.Equal(new[] { "target", "title" }, wire.EnumerateObject().Select(entry => entry.Name).OrderBy(name => name, StringComparer.Ordinal));

        var url = SalesOrder + "/" + saved.Id;
        var invalidTitles = new[] { "", " Başlık", "Başlık ", "Başlık\u00a0", "\uFEFFBaşlık", "Başlık\nnot", "Başlık\u0000not",
            "Başlık\u007fnot", new string('a', 61), string.Concat(Enumerable.Repeat("😀", 31)) };
        var invalidTargets = new[] { "", "text-0", "text-21", "text-01", "text-+1", "text-1 ", "text-１", "text-1.0", "Text-1",
            "reportheader", "reportFooter ", "footer", "header", "tool-1", "documentNo" };
        var invalid = invalidTitles.Select(title => Bookmarks(Bookmark("text-1", title)))
            .Concat(invalidTargets.Select(target => Bookmarks(Bookmark(target, "Başlık"))))
            .Concat(new[] {
                ",\"bookmarks\":null", ",\"bookmarks\":{}", Bookmarks(""), Bookmarks("null"), Bookmarks("\"text-1\""),
                Bookmarks("""{"target":"text-1"}"""), Bookmarks("""{"title":"Başlık"}"""),
                Bookmarks("""{"target":null,"title":"Başlık"}"""), Bookmarks("""{"target":1,"title":"Başlık"}"""),
                Bookmarks("""{"target":"text-1","title":null}"""), Bookmarks("""{"target":"text-1","title":true}"""),
                Bookmarks("""{"target":"text-1","title":"Başlık","url":"unexpected"}"""),
                Bookmarks("""{"target":"text-1","target":"text-2","title":"Başlık"}"""),
                Bookmarks("""{"target":"text-1","title":"Başlık","title":"Başka"}"""),
                Bookmarks(Bookmark("text-1", "First") + "," + Bookmark("text-1", "Second")),
                Bookmarks(string.Join(",", items.Append(Bookmark("text-6", "Ninth")))),
                Bookmarks(items[0]) + Bookmarks(items[1]),
            });
        foreach (var extra in invalid)
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with {
                Title = "Rejected", SalesOrderDesign = Design(extra)
            })).StatusCode);
        var unordered = JsonSerializer.Deserialize<JsonElement>((basis + contents + Bookmarks(items[0]) + "}}")
            .Replace("[\"header\",\"footer\"]", "[\"footer\",\"header\"]"));
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = unordered })).StatusCode);

        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(page.Bookmarks, unchanged.SalesOrderDesign!.ContentsPage!.Bookmarks);

        Assert.True((await admin.PutAsJsonAsync(url,
            input with { SalesOrderDesign = Design(Bookmarks(Bookmark("text-20", "Yeni başlık"))) })).IsSuccessStatusCode);
        var updated = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.ContentsPage!;
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderContentsBookmark("text-20", "Yeni başlık"), Assert.Single(updated.Bookmarks!));
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design("") })).IsSuccessStatusCode);
        var legacy = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var legacyPage = legacy.GetProperty("templates")[0].GetProperty("salesOrderDesign").GetProperty("contentsPage");
        Assert.False(legacyPage.TryGetProperty("bookmarks", out _));
        Assert.Equal("footer", legacyPage.GetProperty("sections")[1].GetString());
    }

    [Fact]
    public async Task Template_appendix_reference_requires_local_source_and_selected_bands_and_preserves_legacy_metadata_updates()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        using var other = Client(app, OtherTenant, "TenantAdmin");
        const string basis = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]""";
        const string header = """{"heightMm":4,"cells":{"left":{"source":"company"}}}""";
        const string footer = """{"heightMm":6,"cells":{"right":{"source":"documentNo"}},"newPage":true}""";
        static string Bands(string elements) => ",\"reportBands\":{" + elements + "}";
        static string Appendix(string value) => ",\"templateAppendix\":" + value;
        static JsonElement Design(string extra) => JsonSerializer.Deserialize<JsonElement>(basis + extra + "}");
        static string Reference(Guid id, bool includeHeader = true, bool includeFooter = true, bool newPage = false) =>
            JsonSerializer.Serialize(new { templateId = id.ToString("D"), includeHeader, includeFooter, newPage });
        async Task<DocumentPrintTemplateEndpoints.TemplateView> Create(HttpClient client, string name, string extra)
        {
            using var response = await client.PostAsJsonAsync(SalesOrder, new DocumentPrintTemplateEndpoints.TemplateInput(name, "Order", SalesOrderDesign: Design(extra)));
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            return (await response.Content.ReadFromJsonAsync<DocumentPrintTemplateEndpoints.TemplateView>())!;
        }

        var sourceBands = Bands("\"header\":" + header + ",\"footer\":" + footer);
        var headerOnly = Bands("\"header\":" + header);
        var source = await Create(admin, "Local appendix source", sourceBands);
        var foreign = await Create(other, "Foreign appendix source", sourceBands);
        using var invoice = await admin.PostAsJsonAsync(Sales, new { name = "Invoice source", title = "Invoice" });
        Assert.Equal(HttpStatusCode.Created, invoice.StatusCode);
        var invoiceId = (await invoice.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        var localHeaderOnly = await Create(admin, "Header-only source", headerOnly);

        static async Task<string> AssertReferenceReject(HttpResponseMessage response)
        {
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            var json = await response.Content.ReadFromJsonAsync<JsonElement>();
            return json.GetProperty("errors").GetProperty("salesOrderDesign.templateAppendix")[0].GetString()!;
        }

        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Appendix parent", "Order",
            SalesOrderDesign: Design(sourceBands + Appendix(Reference(source.Id))));
        var externalErrors = new List<string>();
        foreach (var id in new[] { Guid.NewGuid(), foreign.Id, invoiceId, localHeaderOnly.Id })
        {
            using var rejected = await admin.PostAsJsonAsync(SalesOrder, input with { SalesOrderDesign = Design(Appendix(Reference(id))) });
            externalErrors.Add(await AssertReferenceReject(rejected));
        }
        Assert.Single(externalErrors.Distinct(StringComparer.Ordinal));
        Assert.DoesNotContain((await CollectionAsync(reader, SalesOrder)).Templates, template => template.Name == "Appendix parent");

        using var creation = await admin.PostAsJsonAsync(SalesOrder, input);
        Assert.Equal(HttpStatusCode.Created, creation.StatusCode);
        var parent = (await creation.Content.ReadFromJsonAsync<DocumentPrintTemplateEndpoints.TemplateView>())!;
        var url = SalesOrder + "/" + parent.Id;
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderTemplateAppendix(source.Id, true, true, false), parent.SalesOrderDesign!.TemplateAppendix);
        var wireResponse = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        var wireParent = wireResponse.GetProperty("templates").EnumerateArray().Single(template => template.GetProperty("id").GetGuid() == parent.Id);
        var wire = wireParent.GetProperty("salesOrderDesign").GetProperty("templateAppendix");
        Assert.Equal(new[] { "includeFooter", "includeHeader", "newPage", "templateId" }, wire.EnumerateObject()
            .Select(property => property.Name).OrderBy(name => name, StringComparer.Ordinal));
        Assert.Equal(source.Id.ToString("D"), wire.GetProperty("templateId").GetString());

        foreach (var id in new[] { parent.Id, foreign.Id, invoiceId, localHeaderOnly.Id })
        {
            using var rejected = await admin.PutAsJsonAsync(url, input with {
                Title = "Rejected", SalesOrderDesign = Design(sourceBands + Appendix(Reference(id)))
            });
            Assert.Equal(externalErrors[0], await AssertReferenceReject(rejected));
        }
        var exact = Reference(source.Id);
        foreach (var invalid in new[] {
            "null", "[]", "{}",
            exact.Replace("\"includeHeader\":true,", ""), exact.Replace("\"includeFooter\":true,", ""), exact.Replace(",\"newPage\":false", ""),
            exact.Replace("\"includeHeader\":true", "\"includeHeader\":null"),
            exact.Replace("\"includeHeader\":true", "\"includeHeader\":\"true\""),
            exact.Replace("\"includeFooter\":true", "\"includeFooter\":1"),
            exact.Replace("\"newPage\":false", "\"newPage\":null"),
            exact.Replace("\"newPage\":false", "\"newPage\":false,\"newPage\":false"),
            exact.Replace("\"newPage\":false", "\"newPage\":false,\"includeRows\":true"),
            Reference(source.Id, includeHeader: false, includeFooter: false),
            exact.Replace(source.Id.ToString("D"), source.Id.ToString("N")),
            exact.Replace(source.Id.ToString("D"), "ABCDEF01-2345-4666-8888-ABCDEF012345"),
            exact.Replace(source.Id.ToString("D"), " " + source.Id.ToString("D")),
            exact.Replace(source.Id.ToString("D"), Guid.Empty.ToString("D")),
            exact.Replace("\"" + source.Id.ToString("D") + "\"", "null"),
        })
        {
            using var rejected = await admin.PutAsJsonAsync(url, input with { Title = "Rejected", SalesOrderDesign = Design(Appendix(invalid)) });
            Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        }
        using var duplicate = await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(Appendix(exact) + Appendix(exact)) });
        Assert.Equal(HttpStatusCode.BadRequest, duplicate.StatusCode);
        var unchanged = (await CollectionAsync(reader, SalesOrder)).Templates.Single(template => template.Id == parent.Id);
        Assert.Equal(parent.Revision, unchanged.Revision);
        Assert.Equal(parent.Title, unchanged.Title);
        Assert.Equal(parent.SalesOrderDesign.TemplateAppendix, unchanged.SalesOrderDesign!.TemplateAppendix);

        // A selected source can later lose a band. Old metadata-only clients must still be able to edit.
        Assert.True((await admin.PutAsJsonAsync(SalesOrder + "/" + source.Id,
            new DocumentPrintTemplateEndpoints.TemplateInput(source.Name, "Edited source", SalesOrderDesign: Design(headerOnly)))).IsSuccessStatusCode);
        Assert.True((await admin.PutAsJsonAsync(url, new { name = parent.Name, title = "Legacy metadata edit" })).IsSuccessStatusCode);
        var legacy = (await CollectionAsync(reader, SalesOrder)).Templates.Single(template => template.Id == parent.Id);
        Assert.Equal(parent.SalesOrderDesign.TemplateAppendix, legacy.SalesOrderDesign!.TemplateAppendix);
        Assert.Equal("Legacy metadata edit", legacy.Title);
        using var staleReference = await admin.PutAsJsonAsync(url, input);
        Assert.Equal(externalErrors[0], await AssertReferenceReject(staleReference));

        // Reconfiguring the same source to use only the remaining header succeeds, and removal is allowed.
        var headerReference = Reference(source.Id, includeFooter: false, newPage: true);
        Assert.True((await admin.PutAsJsonAsync(url,
            input with { SalesOrderDesign = Design(sourceBands + Appendix(headerReference)) })).IsSuccessStatusCode);
        var updated = (await CollectionAsync(reader, SalesOrder)).Templates.Single(template => template.Id == parent.Id);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderTemplateAppendix(source.Id, true, false, true), updated.SalesOrderDesign!.TemplateAppendix);
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(sourceBands) })).IsSuccessStatusCode);
        var removed = (await CollectionAsync(reader, SalesOrder)).Templates.Single(template => template.Id == parent.Id);
        Assert.NotNull(removed.SalesOrderDesign!.ReportBands);
        Assert.Null(removed.SalesOrderDesign.TemplateAppendix);
        var untouched = Assert.Single((await CollectionAsync(other, SalesOrder)).Templates);
        Assert.Equal(foreign.Revision, untouched.Revision);
        Assert.Equal(foreign.SalesOrderDesign!.ReportBands!.Value.GetRawText(), untouched.SalesOrderDesign!.ReportBands!.Value.GetRawText());
    }

    [Fact]
    public async Task Sales_order_print_margins_round_trip_and_preserve_legacy_paper()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string name = "Kenar boşluğu";
        const string title = "Sipariş";
        var legacy = new { version = 1, headerFields = Array.Empty<string>(), footerFields = Array.Empty<string>(),
            lineColumns = new[] { "item", "quantity", "price", "total" }, paper = new { widthMm = 210, heightMm = 297 } };
        var created = await admin.PostAsJsonAsync(SalesOrder, new { name, title, salesOrderDesign = legacy });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var json = await created.Content.ReadFromJsonAsync<JsonElement>();
        var route = SalesOrder + "/" + json.GetProperty("id").GetGuid();
        Assert.False(json.GetProperty("salesOrderDesign").GetProperty("paper").TryGetProperty("margins", out _));

        var margins = new { topMm = 0, rightMm = 15, bottomMm = 24, leftMm = 7 };
        var adjusted = new { legacy.version, legacy.headerFields, legacy.footerFields, legacy.lineColumns,
            paper = new { widthMm = 210, heightMm = 297, margins } };
        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PutAsJsonAsync(route, new { name, title, salesOrderDesign = adjusted })).StatusCode);
        (await admin.PutAsJsonAsync(route, new { name, title, salesOrderDesign = adjusted })).EnsureSuccessStatusCode();
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign?.Paper;
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderPaper(210, 297, new(0, 15, 24, 7)), saved);

        var invalid = new object[]
        {
            new { widthMm = 100, heightMm = 297, margins = margins with { leftMm = 36 } },
            new { widthMm = 210, heightMm = 100, margins = margins with { topMm = 27 } },
            new { widthMm = 210, heightMm = 297, margins = margins with { topMm = -1 } },
            new { widthMm = 210, heightMm = 297, margins = margins with { topMm = 101 } },
            new { widthMm = 210, heightMm = 297, margins = new { topMm = 9, leftMm = 7 } },
            new { widthMm = 210, heightMm = 297, margins = new { topMm = 1.5, rightMm = 15, bottomMm = 24, leftMm = 7 } },
        };
        foreach (var paper in invalid)
        {
            var attempt = new { legacy.version, legacy.headerFields, legacy.footerFields, legacy.lineColumns, paper };
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(route, new { name, title, salesOrderDesign = attempt })).StatusCode);
        }
        Assert.Equal(saved, Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign?.Paper);
    }

    [Fact]
    public async Task Sales_order_placement_paper_and_title_reject_unregistered_duplicate_or_invalid_values()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string baseDesign = """
            {"version":1,"headerFields":["documentNo"],"footerFields":["deliveryDate"],"lineColumns":["item","quantity","price","total"],
            """;
        var invalid = new[]
        {
            """ "positions":null """,
            """ "positions":[] """,
            """ "positions":{"currency":{"x":0,"y":0,"width":12,"height":10}} """,
            """ "positions":{"grandTotal":{"x":0,"y":0,"width":12,"height":10}} """,
            """ "positions":{"item":{"x":0,"y":0,"width":12,"height":10}} """,
            """ "positions":{"documentNo":{"x":0,"y":0,"width":12,"height":10},"documentNo":{"x":1,"y":2,"width":12,"height":10}} """,
            """ "positions":{},"positions":{} """,
            """ "positions":{"documentNo":null} """,
            """ "positions":{"documentNo":{"x":0,"y":0,"width":12}} """,
            """ "positions":{"documentNo":{"x":0,"x":1,"y":0,"width":12,"height":10}} """,
            """ "positions":{"documentNo":{"x":0,"y":0,"width":12,"height":10,"z":1}} """,
            """ "positions":{"documentNo":{"x":0.5,"y":0,"width":12,"height":10}} """,
            """ "positions":{"documentNo":{"x":1e1,"y":0,"width":12,"height":10}} """,
            """ "positions":{"documentNo":{"x":-1,"y":0,"width":12,"height":10}} """,
            """ "positions":{"documentNo":{"x":0,"y":-1,"width":12,"height":10}} """,
            """ "positions":{"documentNo":{"x":0,"y":0,"width":11,"height":10}} """,
            """ "positions":{"documentNo":{"x":0,"y":0,"width":12,"height":9}} """,
            """ "positions":{"documentNo":{"x":89,"y":0,"width":12,"height":10}} """,
            """ "positions":{"documentNo":{"x":0,"y":91,"width":12,"height":10}} """,
            """ "positions":{"documentNo":{"x":10,"y":0,"width":2147483647,"height":10}} """,
            """ "paper":null """,
            """ "paper":[] """,
            """ "paper":{"widthMm":210} """,
            """ "paper":{"widthMm":210,"heightMm":297,"orientation":"portrait"} """,
            """ "paper":{"widthMm":210,"widthMm":220,"heightMm":297} """,
            """ "paper":{"widthMm":210,"heightMm":297},"paper":{"widthMm":297,"heightMm":210} """,
            """ "paper":{"widthMm":"210","heightMm":297} """,
            """ "paper":{"widthMm":99,"heightMm":297} """,
            """ "paper":{"widthMm":210,"heightMm":99} """,
            """ "paper":{"widthMm":595,"heightMm":420} """,
            """ "paper":{"widthMm":420,"heightMm":595} """,
            """ "paper":{"widthMm":420.0,"heightMm":594} """,
            """ "companyTitle":null """,
            """ "companyTitle":135 """,
            """ "companyTitle":{"text":"Örnek"} """,
            """ "companyTitle":"      " """,
            """ "companyTitle":"Önceki","companyTitle":"Sonraki" """,
            """ "companyTitle":" """ + new string('A', 201) + '"'
        };
        foreach (var extra in invalid)
        {
            var value = JsonSerializer.Deserialize<JsonElement>(baseDesign + extra + "}");
            var response = await admin.PostAsJsonAsync(SalesOrder, new { name = "Yerleşim QA", title = "Tasarım", salesOrderDesign = value });
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            var details = await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.True(details.GetProperty("errors").TryGetProperty("salesOrderDesign", out _), extra);
        }
        Assert.Empty((await CollectionAsync(admin, SalesOrder)).Templates);
    }

    [Fact]
    public async Task Optional_sales_order_line_columns_do_not_allow_unknown_duplicates_or_missing_required_columns()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        var invalid = new[]
        {
            new[] { "stockCode", "quantity", "price", "total" },
            new[] { "item", "stockName", "price", "total" },
            new[] { "item", "quantity", "unit", "total" },
            new[] { "item", "quantity", "price", "taxAmount" },
            new[] { "item", "quantity", "price", "total", "stockCode", "stockCode" },
            new[] { "item", "quantity", "price", "total", "item" },
            new[] { "item", "quantity", "price", "total", "#" },
            new[] { "item", "quantity", "price", "total", "discountPercent", "unsupported" }
        };
        foreach (var lineColumns in invalid)
        {
            var salesOrderDesign = new { version = 1, headerFields = Array.Empty<string>(), footerFields = Array.Empty<string>(), lineColumns };
            var response = await admin.PostAsJsonAsync(SalesOrder, new { name = "Satır QA", title = "Tasarım", salesOrderDesign });
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.True((await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors")
                .TryGetProperty("salesOrderDesign", out _));
        }
        Assert.Empty((await CollectionAsync(admin, SalesOrder)).Templates);
    }

    private static async Task<DocumentPrintTemplateEndpoints.TemplateCollection> CollectionAsync(HttpClient client, string route) =>
        (await client.GetFromJsonAsync<DocumentPrintTemplateEndpoints.TemplateCollection>(route))!;

    private static HttpClient Client(WebApplication app, Guid tenant, string role)
    {
        var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", tenant.ToString("D"));
        client.DefaultRequestHeaders.Add("X-Test-Role", role);
        return client;
    }

    [Fact]
    public async Task Section_minimum_heights_round_trip_without_changing_legacy_templates_or_replacing_on_invalid_payload()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string fields = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]""";
        static JsonElement Design(string suffix = "") => JsonSerializer.Deserialize<JsonElement>(fields + suffix + "}");

        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Bölüm yükseklikleri", "Satış siparişi", SalesOrderDesign: Design());
        var created = await admin.PostAsJsonAsync(SalesOrder, input);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.Null(template.SalesOrderDesign!.SectionHeightsMm);
        var target = SalesOrder + "/" + template.Id;
        var update = input with { SalesOrderDesign = Design(""","sectionHeightsMm":{"title":18,"identity":22,"totals":31,"footer":55}""") };
        Assert.True((await admin.PutAsJsonAsync(target, update)).IsSuccessStatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync(Sales, update)).StatusCode);
        foreach (var invalid in new[] {
            ""","sectionHeightsMm":{}""", ""","sectionHeightsMm":{"title":0}""", ""","sectionHeightsMm":{"identity":100.5}""",
            ""","sectionHeightsMm":{"totals":101}""", ""","sectionHeightsMm":{"footer":"12;overflow:hidden"}""",
            ""","sectionHeightsMm":{"groupFooter":12}""", ""","sectionHeightsMm":{"title":10,"title":12}""",
            ""","sectionHeightsMm":{"title":10},"sectionHeightsMm":{"identity":12}""",
        })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(target, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        var restored = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.SectionHeightsMm!;
        Assert.Equal(18, restored["title"]);
        Assert.Equal(22, restored["identity"]);
        Assert.Equal(31, restored["totals"]);
        Assert.Equal(55, restored["footer"]);
    }

    [Fact]
    public async Task Layer_order_round_trips_and_rejects_missing_duplicate_and_protected_components()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        static JsonElement Design(string order) => JsonSerializer.Deserialize<JsonElement>(
            """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],"pagePositions":{"documentNo":{"x":2,"y":5,"width":24,"height":8},"copyStatus":{"x":30,"y":5,"width":20,"height":8}},"shapes":[{"id":"shape-1","kind":"rectangle","position":{"x":2,"y":5,"width":24,"height":8}}],"layerOrder":""" + order + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Katmanlar", "Satış siparişi",
            SalesOrderDesign: Design("""["documentNo","shape-1"]"""));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.Equal(new[] { "documentNo", "shape-1" }, template.SalesOrderDesign!.LayerOrder);
        var target = SalesOrder + "/" + template.Id;
        foreach (var invalid in new[] { """[]""", """["shape-1","shape-1"]""", """["shape-1","shape-2"]""",
            """["shape-1","copyStatus"]""", """["shape-1",1]""", """["shape-1","documentNo"],"layerOrder":["documentNo","shape-1"]""" })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(target, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        Assert.Equal(new[] { "documentNo", "shape-1" }, Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.LayerOrder);
    }

    [Fact]
    public async Task Component_locks_round_trip_and_validate_references()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        static JsonElement Design(string locks) => JsonSerializer.Deserialize<JsonElement>(
            """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],"pagePositions":{"documentNo":{"x":2,"y":5,"width":24,"height":8},"copyStatus":{"x":30,"y":5,"width":20,"height":8}},"lockedComponents":""" + locks + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Konum kilidi", "Satış siparişi",
            SalesOrderDesign: Design("""["documentNo"]"""));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.Equal(new[] { "documentNo" }, template.SalesOrderDesign!.LockedComponents);
        var target = SalesOrder + "/" + template.Id;
        foreach (var invalid in new[] { """[]""", """["documentNo","documentNo"]""", """["text-1"]""",
            """["copyStatus"]""", """["documentNo",1]""", """["documentNo"],"lockedComponents":["documentNo"]""" })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(target, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        Assert.Equal(new[] { "documentNo" }, Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.LockedComponents);
    }

    [Fact]
    public async Task Component_groups_preserve_member_order_and_reject_cross_group_duplicates()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        static JsonElement Design(string groups) => JsonSerializer.Deserialize<JsonElement>(
            """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],"pagePositions":{"documentNo":{"x":2,"y":5,"width":24,"height":8},"documentDate":{"x":30,"y":5,"width":20,"height":8},"copyStatus":{"x":60,"y":5,"width":20,"height":8}},"shapes":[{"id":"shape-1","kind":"rectangle","position":{"x":2,"y":5,"width":24,"height":8}}],"componentGroups":""" + groups + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Kayıtlı grup", "Satış siparişi",
            SalesOrderDesign: Design("""[["documentDate","documentNo"]]"""));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.Equal(new[] { "documentDate", "documentNo" }, Assert.Single(template.SalesOrderDesign!.ComponentGroups!));
        var target = SalesOrder + "/" + template.Id;
        foreach (var invalid in new[] { """[]""", """[["documentNo"]]""", """[["documentNo","documentNo"]]""",
            """[["documentNo","documentDate"],["shape-1","documentNo"]]""", """[["documentNo","copyStatus"]]""",
            """[["documentNo","text-20"]]""", """[["documentNo",1]]""" })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(target, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        Assert.Equal(new[] { "documentDate", "documentNo" },
            Assert.Single(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.ComponentGroups!));
    }

    [Fact]
    public async Task Optional_page_numbering_round_trips_and_requires_a_printable_bottom_margin()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string fields = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]""";
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(fields + suffix + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Numaralı çıktı", "Satış siparişi",
            SalesOrderDesign: Design(",\"pageNumbering\":\"right\""));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.Equal("right", template.SalesOrderDesign!.PageNumbering);
        var target = SalesOrder + "/" + template.Id;
        foreach (var invalid in new[] { ",\"pageNumbering\":\"middle\"", ""","pageNumbering":null""",
            ",\"pageNumbering\":\"right\",\"pageNumbering\":\"left\"",
            ""","pageNumbering":"left","paper":{"widthMm":210,"heightMm":297,"margins":{"topMm":12,"rightMm":12,"bottomMm":6,"leftMm":12}}"""
        })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(target, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        Assert.Equal("right", Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.PageNumbering);
        Assert.True((await admin.PutAsJsonAsync(target, input with { SalesOrderDesign = Design("") })).IsSuccessStatusCode);
        Assert.Null(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.PageNumbering);
    }

    [Fact]
    public async Task Continuation_page_document_number_is_opt_in_and_needs_a_top_margin()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string fields = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]""";
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(fields + suffix + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Devam sayfası", "Satış siparişi",
            SalesOrderDesign: Design(""","repeatDocumentNumber":true"""));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.True(template.SalesOrderDesign!.RepeatDocumentNumber);
        var target = SalesOrder + "/" + template.Id;
        foreach (var invalid in new[] { ""","repeatDocumentNumber":false""", ""","repeatDocumentNumber":"true" """,
            ""","repeatDocumentNumber":true,"repeatDocumentNumber":true""",
            ""","repeatDocumentNumber":true,"paper":{"widthMm":210,"heightMm":297,"margins":{"topMm":6,"rightMm":12,"bottomMm":12,"leftMm":12}}""" })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(target, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        Assert.True((await admin.PutAsJsonAsync(target, input with { SalesOrderDesign = Design("") })).IsSuccessStatusCode);
        Assert.Null(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.RepeatDocumentNumber);
    }

    [Fact]
    public async Task Continuation_header_validates_content_alignment_and_reserved_margin()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string fields = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]""";
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(fields + suffix + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Devam başlığı", "Satış siparişi",
            SalesOrderDesign: Design(""","continuationHeader":{"text":"QA <b>","align":"center"},"repeatDocumentNumber":true"""));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.Equal(new DocumentPrintTemplateEndpoints.PrintContinuationHeader("QA <b>", "center"), template.SalesOrderDesign!.ContinuationHeader);
        Assert.True(template.SalesOrderDesign.RepeatDocumentNumber);
        var url = SalesOrder + "/" + template.Id;
        foreach (var invalid in new[] {
            ""","continuationHeader":{"text":"QA","align":"justify"}""",
            ""","continuationHeader":{"text":"QA","text":"duplicate","align":"left"}""",
            ""","continuationHeader":{"text":"QA\nline","align":"left"}""",
            ""","continuationHeader":{"text":"QA","align":"left"},"paper":{"widthMm":210,"heightMm":297,"margins":{"topMm":6,"leftMm":12,"rightMm":12,"bottomMm":12}}""",
        })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design("") })).IsSuccessStatusCode);
        Assert.Null(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.ContinuationHeader);
    }

    [Fact]
    public async Task Manual_page_break_sections_round_trip_and_reject_unknown_or_duplicate_keys()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string fields = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]""";
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(fields + suffix + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Sayfa geçişi", "Satış siparişi",
            SalesOrderDesign: Design(""","pageBreaks":["rows","totals","footer"]"""));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.Equal(new[] { "rows", "totals", "footer" }, template.SalesOrderDesign!.PageBreaks);
        var target = SalesOrder + "/" + template.Id;
        foreach (var invalid in new[] { ""","pageBreaks":[]""", ""","pageBreaks":["rows","rows"]""", ""","pageBreaks":["unknown"]""",
            ""","pageBreaks":["rows"],"pageBreaks":["totals"]""", ""","pageBreaks":null""" })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(target, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        Assert.True((await admin.PutAsJsonAsync(target, input with { SalesOrderDesign = Design("") })).IsSuccessStatusCode);
        Assert.Null(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.PageBreaks);
    }

    [Fact]
    public async Task Visibility_rules_round_trip_but_cannot_hide_mandatory_fields_or_reference_missing_components()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string basic = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],"pagePositions":{"project":{"x":10,"y":10,"width":25,"height":6},"documentNo":{"x":40,"y":10,"width":25,"height":6}},"textBoxes":[{"id":"text-1","text":"Proje notu","position":{"x":8,"y":30,"width":32,"height":6}}]""";
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(basic + suffix + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Koşullu tasarım", "Satış siparişi",
            SalesOrderDesign: Design(""","visibilityRules":{"text-1":"sourceQuote:present","project":"project:present"}"""));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.Equal("sourceQuote:present", template.SalesOrderDesign!.VisibilityRules!["text-1"]);
        Assert.Equal("project:present", template.SalesOrderDesign.VisibilityRules["project"]);
        var path = SalesOrder + "/" + template.Id;
        foreach (var invalid in new[] {
            ""","visibilityRules":{}""", ""","visibilityRules":null""",
            ""","visibilityRules":{"copyStatus":"lines:absent"}""", ""","visibilityRules":{"documentNo":"project:present"}""",
            ""","visibilityRules":{"text-2":"sourceQuote:present"}""", ""","visibilityRules":{"notes":"sourceQuote:present"}""",
            ""","visibilityRules":{"text-1":"amount:expression"}""", ""","visibilityRules":{"text-1":true}""",
            ""","visibilityRules":{"text-1":"sourceQuote:present","text-1":"project:absent"}""" })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(path, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        Assert.True((await admin.PutAsJsonAsync(path, input with { SalesOrderDesign = Design("") })).IsSuccessStatusCode);
        Assert.Null(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.VisibilityRules);
    }

    [Fact]
    public async Task Formula_visibility_rules_roundtrip_only_for_text_boxes_and_block_referenced_formula_removal()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string basis = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "pagePositions":{"project":{"x":10,"y":10,"width":25,"height":6},"deliveryDate":{"x":40,"y":10,"width":25,"height":6}},
             "textBoxes":[{"id":"text-1","text":"Proje notu","position":{"x":8,"y":30,"width":32,"height":6}}]
            """;
        const string library = """
            ,"sharedFormulas":[{"id":"calc-999999","name":"KDV","formula":{"left":"taxTotal","operation":"subtract","right":"subtotal"}}]
            """;
        static string Rules(string value) => ",\"visibilityRules\":{" + value + "}";
        static JsonElement Design(string extra) => JsonSerializer.Deserialize<JsonElement>(basis + extra + "}");
        const string visible = "\"text-1\":\"calc-999999:positive\"";
        const string legacy = "\"project\":\"project:present\",\"deliveryDate\":\"due:absent\"";
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Formula visibility QA", "Order",
            SalesOrderDesign: Design(library + Rules(visible + "," + legacy)));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal("calc-999999:positive", saved.SalesOrderDesign!.VisibilityRules!["text-1"]);
        Assert.Equal("project:present", saved.SalesOrderDesign.VisibilityRules["project"]);
        Assert.Equal("due:absent", saved.SalesOrderDesign.VisibilityRules["deliveryDate"]);

        var url = SalesOrder + "/" + saved.Id;
        var unchanged = saved;
        foreach (var condition in new[] { "zero", "negative", "available", "unavailable" })
        {
            var valid = visible.Replace("positive", condition);
            Assert.True((await admin.PutAsJsonAsync(url,
                input with { SalesOrderDesign = Design(library + Rules(valid + "," + legacy)) })).IsSuccessStatusCode);
            unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
            Assert.Equal($"calc-999999:{condition}", unchanged.SalesOrderDesign!.VisibilityRules!["text-1"]);
            Assert.Equal("calc-999999", Assert.Single(unchanged.SalesOrderDesign.SharedFormulas!).Id);
        }

        foreach (var invalid in new[] {
            Rules(visible), ",\"sharedFormulas\":[]" + Rules(visible),
            library.Replace("calc-999999", "calc-1") + Rules(visible),
            library + Rules(visible.Replace("text-1", "text-2")),
            library + Rules(visible.Replace("text-1", "project")),
            library + Rules(visible.Replace("text-1", "deliveryDate")),
            library + Rules(visible.Replace("text-1", "documentNo")),
            library + Rules(visible.Replace("text-1", "Text-1")),
            library + Rules(visible.Replace("calc-999999", "Calc-999999")),
            library + Rules(visible.Replace("calc-999999", "calc-09999")),
            library + Rules(visible.Replace("calc-999999", "calc-0")),
            library + Rules(visible.Replace("calc-999999", "calc-9999999")),
            library + Rules(visible.Replace("calc-999999", "calc-９９９９９９")),
            library + Rules(visible.Replace("positive", "Positive")),
            library + Rules(visible.Replace("positive", "present")),
            library + Rules(visible.Replace("positive", "positive ")),
            library + Rules(visible.Replace("positive", "positive:zero")),
            library + Rules(visible.Replace(":positive", "")),
            library + Rules("\"text-1\":null"),
            library + Rules(visible + "," + visible),
            library + ",\"visibilityRules\":null",
        })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url,
                input with { Title = "Rejected", SalesOrderDesign = Design(invalid) })).StatusCode);
        var reread = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(unchanged.Revision, reread.Revision);
        Assert.Equal(unchanged.Title, reread.Title);
        Assert.Equal("calc-999999:unavailable", reread.SalesOrderDesign!.VisibilityRules!["text-1"]);
        Assert.Equal("calc-999999", Assert.Single(reread.SalesOrderDesign.SharedFormulas!).Id);

        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(Rules(legacy)) })).IsSuccessStatusCode);
        var removed = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Null(removed.SharedFormulas);
        Assert.False(removed.VisibilityRules!.ContainsKey("text-1"));
        Assert.Equal("project:present", removed.VisibilityRules["project"]);
    }

    [Fact]
    public async Task Formula_visibility_thresholds_roundtrip_canonical_decimals_and_reject_invalid_or_dangling_rules()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string basis = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "pagePositions":{"project":{"x":4,"y":20,"width":25,"height":6}},
             "textBoxes":[{"id":"text-1","text":"Not","position":{"x":4,"y":4,"width":25,"height":6}}]
            """;
        const string library = """
            ,"sharedFormulas":[{"id":"calc-999999","name":"KDV","formula":{"left":"taxTotal","operation":"percent","right":"subtotal"}}]
            """;
        const string good = "calc-999999:gte:-99999999999.9999";
        static string Rule(string value, string target = "text-1") =>
            ",\"visibilityRules\":{" + JsonSerializer.Serialize(target) + ":" + JsonSerializer.Serialize(value) + "}";
        static JsonElement Design(string extra) => JsonSerializer.Deserialize<JsonElement>(basis + extra + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Formula threshold QA", "Order",
            SalesOrderDesign: Design(library + Rule(good)));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(good, saved.SalesOrderDesign!.VisibilityRules!["text-1"]);

        var url = SalesOrder + "/" + saved.Id;
        var lastGood = good;
        foreach (var condition in new[] { "gt:0", "gte:20", "eq:0.0001", "lte:-0.01", "lt:99999999999.1" })
        {
            lastGood = "calc-999999:" + condition;
            Assert.True((await admin.PutAsJsonAsync(url,
                input with { SalesOrderDesign = Design(library + Rule(lastGood)) })).IsSuccessStatusCode);
            saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
            Assert.Equal(lastGood, saved.SalesOrderDesign!.VisibilityRules!["text-1"]);
        }

        var malformed = new[] {
            "-0", "-00", "00", "01", "-01", "00.1", "+20", "20.0", "20.1200", "0.0000", "-0.0", "0.12345",
            "999999999999", "-100000000000", "1e2", "1E+2", ",1", "20,25", "1,000", "1.000,5", "1 000",
            " 20", "20 ", "20\n", "20\t", "２０", "١", "1.٢", "\u221220", "-", ".", ".1", "1.", "1..2", "1:0", ""
        }.Select(value => library + Rule("calc-999999:eq:" + value));
        var invalid = malformed.Concat(new[] {
            library + Rule("calc-999999:EQ:20"), library + Rule("calc-999999:ne:20"),
            library + Rule("calc-999999:gt"), library + Rule("calc-999999:positive:20"),
            library + Rule("calc-999999::20"), library + Rule("calc-1:gte:20"),
            library + Rule("Calc-999999:gte:20"), library + Rule(good, "project"), library + Rule(good, "text-2"),
            Rule(good), ",\"sharedFormulas\":[]" + Rule(good),
        });
        foreach (var extra in invalid)
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with {
                Title = "Rejected", SalesOrderDesign = Design(extra)
            })).StatusCode);
        var reread = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Revision, reread.Revision);
        Assert.Equal(saved.Title, reread.Title);
        Assert.Equal(lastGood, reread.SalesOrderDesign!.VisibilityRules!["text-1"]);
        Assert.Equal("calc-999999", Assert.Single(reread.SalesOrderDesign.SharedFormulas!).Id);
    }

    [Fact]
    public async Task Sales_order_row_grouping_round_trips_and_rejects_invalid_fields()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string basis = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]""";
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(basis + suffix + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Kalem grupları", "Satış siparişi",
            SalesOrderDesign: Design(""","rowGrouping":"unit" """));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.Equal("unit", template.SalesOrderDesign!.RowGrouping);
        var url = SalesOrder + "/" + template.Id;
        foreach (var invalid in new[] { ""","rowGrouping":"taxAmount" """, ""","rowGrouping":null""",
            ""","rowGrouping":{"field":"unit"}""", ""","rowGrouping":"unit","rowGrouping":"stockCode" """ })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(""","rowGrouping":"stockCode" """) })).IsSuccessStatusCode);
        Assert.Equal("stockCode", Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.RowGrouping);
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design("") })).IsSuccessStatusCode);
        Assert.Null(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.RowGrouping);
    }

    [Fact]
    public async Task Inner_row_grouping_requires_distinct_outer_group_and_supports_enabled_vertical_layout()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string basis = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]""";
        const string outer = ""","rowGrouping":"stockCode" """;
        const string inner = ""","innerRowGrouping":"unit" """;
        const string vertical = ""","verticalRows":{"enabled":true,"flow":"acrossOnly","headerMm":30,"detailMm":35,"fields":["item","total"],"total":"distinct"}""";
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(basis + suffix + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Nested row groups QA", "Order",
            SalesOrderDesign: Design(outer + inner + vertical));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal("stockCode", saved.SalesOrderDesign!.RowGrouping);
        Assert.Equal("unit", saved.SalesOrderDesign.InnerRowGrouping);
        Assert.True(saved.SalesOrderDesign.VerticalRows!.Value.GetProperty("enabled").GetBoolean());
        Assert.Equal("acrossOnly", saved.SalesOrderDesign.VerticalRows!.Value.GetProperty("flow").GetString());
        var raw = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        Assert.Equal("unit", raw.GetProperty("templates")[0].GetProperty("salesOrderDesign").GetProperty("innerRowGrouping").GetString());

        var url = SalesOrder + "/" + saved.Id;
        foreach (var invalid in new[] {
            inner, outer + ""","innerRowGrouping":"stockCode" """,
            ""","rowGrouping":"unit","innerRowGrouping":"unit" """,
            outer + ""","innerRowGrouping":null""",
            outer + ""","innerRowGrouping":false""",
            outer + ""","innerRowGrouping":{"field":"unit"}""",
            outer + ""","innerRowGrouping":"Unit" """,
            outer + ""","innerRowGrouping":"item" """,
            outer + ""","innerrowGrouping":"unit" """,
            outer + inner + inner,
            outer + inner + ""","innerRowGrouping":"stockCode" """,
            inner + vertical,
            (outer + inner).Replace("\"unit\"", "\"stockCode\"") + vertical,
            outer + inner + vertical.Replace("\"detailMm\":35", "\"detailMm\":121"),
            outer + inner + vertical.Replace("acrossOnly", "unknown"),
        })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with {
                Title = "Rejected", SalesOrderDesign = Design(invalid)
            })).StatusCode);
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal("unit", unchanged.SalesOrderDesign!.InnerRowGrouping);
        Assert.True(unchanged.SalesOrderDesign.VerticalRows!.Value.GetProperty("enabled").GetBoolean());
        Assert.Equal("acrossOnly", unchanged.SalesOrderDesign.VerticalRows!.Value.GetProperty("flow").GetString());

        var reverse = ""","innerRowGrouping":"stockCode","rowGrouping":"unit","repeatGroupHeader":true""";
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(reverse + vertical.Replace("acrossOnly", "acrossThenDown")) })).IsSuccessStatusCode);
        var edited = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Equal("unit", edited.RowGrouping);
        Assert.Equal("stockCode", edited.InnerRowGrouping);
        Assert.True(edited.RepeatGroupHeader);
        Assert.True(edited.VerticalRows!.Value.GetProperty("enabled").GetBoolean());
        Assert.Equal("acrossThenDown", edited.VerticalRows!.Value.GetProperty("flow").GetString());

        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(reverse + vertical.Replace("true", "false")) })).IsSuccessStatusCode);
        var horizontal = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Equal("stockCode", horizontal.InnerRowGrouping);
        Assert.False(horizontal.VerticalRows!.Value.GetProperty("enabled").GetBoolean());

        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(outer + vertical) })).IsSuccessStatusCode);
        var legacy = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Null(legacy.InnerRowGrouping);
        Assert.Equal("stockCode", legacy.RowGrouping);
        Assert.True(legacy.VerticalRows!.Value.GetProperty("enabled").GetBoolean());
        var rawLegacy = await reader.GetFromJsonAsync<JsonElement>(SalesOrder);
        Assert.False(rawLegacy.GetProperty("templates")[0].GetProperty("salesOrderDesign").TryGetProperty("innerRowGrouping", out _));
    }

    [Fact]
    public async Task Repeated_group_header_requires_a_group_and_is_opt_in()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string basis = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]""";
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(basis + suffix + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Grup başlığı", "Satış siparişi",
            SalesOrderDesign: Design(""","rowGrouping":"unit","repeatGroupHeader":true"""));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.True(template.SalesOrderDesign!.RepeatGroupHeader);
        var url = SalesOrder + "/" + template.Id;
        foreach (var invalid in new[] { ""","repeatGroupHeader":true""", ""","rowGrouping":"unit","repeatGroupHeader":false""",
            ""","rowGrouping":"unit","repeatGroupHeader":"true" """, ""","rowGrouping":"unit","repeatGroupHeader":true,"repeatGroupHeader":true""" })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(""","rowGrouping":"unit" """) })).IsSuccessStatusCode);
        Assert.Null(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.RepeatGroupHeader);
    }

    [Fact]
    public async Task Group_summary_roundtrips_only_allowed_calculations_and_requires_grouping()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string basis = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]""";
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(basis + suffix + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Grup özeti", "Satış siparişi",
            SalesOrderDesign: Design(""","rowGrouping":"unit","groupSummary":{"field":"gross","operation":"average"}"""));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderPrintSummary("gross", "average"), template.SalesOrderDesign!.GroupSummary);
        var url = SalesOrder + "/" + template.Id;
        foreach (var invalid in new[] {
            ""","groupSummary":{"field":"gross","operation":"sum"}""",
            ""","rowGrouping":"unit","groupSummary":{"field":"rows","operation":"sum"}""",
            ""","rowGrouping":"unit","groupSummary":{"field":"gross","operation":"average","operation":"sum"}""",
            ""","rowGrouping":"unit","groupSummary":{"field":"gross","operation":"sum","scope":"page"}""",
            ""","rowGrouping":"unit","groupSummary":null""",
        })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(""","rowGrouping":"unit" """) })).IsSuccessStatusCode);
        Assert.Null(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.GroupSummary);
    }

    [Fact]
    public async Task Compact_single_line_totals_allow_shorter_boxes_without_lowering_other_component_limits()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string basis = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],"pagePositions":{""";
        static JsonElement Design(string field, int height) => JsonSerializer.Deserialize<JsonElement>(
            basis + "\"" + field + "\":{\"x\":55,\"y\":50,\"width\":30,\"height\":" + height + "}}}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Kompakt toplam", "Satış siparişi",
            SalesOrderDesign: Design("subtotal", 2));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var created = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        var url = SalesOrder + "/" + created.Id;
        foreach (var invalid in new[] { Design("subtotal", 0), Design("copyStatus", 2) })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = invalid })).StatusCode);

        var compact = Design("subtotal", 2).GetRawText()[..^1];
        var invisible = JsonSerializer.Deserialize<JsonElement>(compact + ""","invisibleComponents":["subtotal"]}""");
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = invisible })).IsSuccessStatusCode);
        Assert.Equal(new[] { "subtotal" }, Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.InvisibleComponents);
        var mandatory = JsonSerializer.Deserialize<JsonElement>(compact + ""","invisibleComponents":["copyStatus"]}""");
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = mandatory })).StatusCode);
    }

    [Fact]
    public async Task Group_page_break_requires_a_group_and_can_be_saved_without_header_repeat()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string basis = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]""";
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(basis + suffix + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Grup sayfası", "Satış siparişi",
            SalesOrderDesign: Design(""","rowGrouping":"unit","startGroupsOnNewPage":true,"keepGroupsTogether":true,"groupFooterHidden":true"""));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.True(template.SalesOrderDesign!.StartGroupsOnNewPage);
        Assert.True(template.SalesOrderDesign.GroupFooterHidden);
        Assert.True(template.SalesOrderDesign.KeepGroupsTogether);
        Assert.Null(template.SalesOrderDesign.RepeatGroupHeader);
        var url = SalesOrder + "/" + template.Id;
        foreach (var invalid in new[] { ""","keepGroupsTogether":true""", ""","rowGrouping":"unit","keepGroupsTogether":false""",
            ""","rowGrouping":"unit","keepGroupsTogether":"true" """, ""","rowGrouping":"unit","keepGroupsTogether":true,"keepGroupsTogether":true""",
            ""","startGroupsOnNewPage":true""", ""","rowGrouping":"unit","startGroupsOnNewPage":false""",
            ""","groupFooterHidden":true""", ""","rowGrouping":"unit","groupFooterHidden":false""", ""","rowGrouping":"unit","groupFooterHidden":true,"groupFooterHidden":true""",
            ""","rowGrouping":"unit","startGroupsOnNewPage":"true" """, ""","rowGrouping":"unit","startGroupsOnNewPage":true,"startGroupsOnNewPage":true""" })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(""","rowGrouping":"unit" """) })).IsSuccessStatusCode);
        foreach (var invalid in new[] { ""","repeatGroupFooter":true""", ""","rowGrouping":"unit","repeatGroupFooter":false""",
            ""","rowGrouping":"unit","groupFooterHidden":true,"repeatGroupFooter":true""",
            ""","rowGrouping":"unit","repeatGroupFooter":true,"repeatGroupFooter":true""" })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        var repeatResult = await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(""","rowGrouping":"unit","repeatGroupFooter":true""") });
        Assert.True(repeatResult.IsSuccessStatusCode);
        Assert.True(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.RepeatGroupFooter);
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(""","rowGrouping":"unit" """) })).IsSuccessStatusCode);
        var restored = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Null(restored.StartGroupsOnNewPage);
        Assert.Null(restored.KeepGroupsTogether);
        Assert.Null(restored.RepeatGroupFooter);
        Assert.Null(restored.GroupFooterHidden);
    }

    [Fact]
    public async Task Running_footer_is_optional_literal_text_and_requires_bottom_margin()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string basis = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]""";
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(basis + suffix + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Altbilgi", "Satış siparişi",
            SalesOrderDesign: Design(""","runningFooter":"İç kullanım <QA>","pageNumbering":"left" """));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.Equal("İç kullanım <QA>", template.SalesOrderDesign!.RunningFooter);
        var url = SalesOrder + "/" + template.Id;
        foreach (var invalid in new[] {
            ""","runningFooter":"" """, ""","runningFooter":" A" """, ""","runningFooter":"A\nB" """,
            ""","runningFooter":"A\u202eB" """, ""","runningFooter":"X","runningFooter":"Y" """,
            ""","runningFooter":"A","paper":{"widthMm":210,"heightMm":297,"margins":{"topMm":12,"rightMm":12,"bottomMm":6,"leftMm":12}} """ })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design("") })).IsSuccessStatusCode);
        Assert.Null(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.RunningFooter);
    }

    [Fact]
    public async Task Calculated_text_fields_use_an_allowlist_and_preserve_legacy_text()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string basis = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],"textBoxes":[{"id":"text-1","text":"Sabit","position":{"x":4,"y":4,"width":20,"height":6}""";
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(basis + suffix + "}]}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Hesaplanan alan", "Satış siparişi",
            SalesOrderDesign: Design(""","calculation":"lineCount" """));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        var textBox = Assert.Single(template.SalesOrderDesign!.TextBoxes!);
        Assert.Equal("lineCount", textBox.Calculation);
        Assert.Equal("Sabit", textBox.Text);
        var url = SalesOrder + "/" + template.Id;
        foreach (var invalid in new[] { ""","calculation":"sum(line)" """, ""","calculation":null""", ""","calculation":42""",
            ""","calculation":"lineCount","calculation":"lineCount" """ })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(""","calculation":"grossLineAverage" """) })).IsSuccessStatusCode);
        Assert.Equal("grossLineAverage", Assert.Single(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.TextBoxes!).Calculation);
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design("") })).IsSuccessStatusCode);
        Assert.Null(Assert.Single(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.TextBoxes!).Calculation);
    }

    [Fact]
    public async Task Print_text_formula_uses_an_exact_allowlist_and_preserves_legacy_text_sources()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string payload = """
            {"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"],
             "textBoxes":[
              {"id":"text-1","text":"KDV oranı","position":{"x":4,"y":4,"width":20,"height":6},
               "formula":{"left":"taxTotal","operation":"percent","right":"subtotal"}},
              {"id":"text-2","text":"","position":{"x":4,"y":12,"width":20,"height":6},"calculation":"lineCount"},
              {"id":"text-3","text":"","position":{"x":4,"y":20,"width":20,"height":6},"binding":"documentNo"},
              {"id":"text-4","text":"Not","position":{"x":4,"y":28,"width":20,"height":6}}]}
            """;
        static JsonElement Design(string json) => JsonSerializer.Deserialize<JsonElement>(json);
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Print formula QA", "Order", SalesOrderDesign: Design(payload));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var boxes = saved.SalesOrderDesign!.TextBoxes!;
        Assert.Equal("KDV oranı", boxes[0].Text);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderPrintFormula("taxTotal", "percent", "subtotal"), boxes[0].Formula);
        Assert.Null(boxes[0].Calculation);
        Assert.Null(boxes[0].Binding);
        Assert.Equal("lineCount", boxes[1].Calculation);
        Assert.Equal("documentNo", boxes[2].Binding);
        Assert.Equal("Not", boxes[3].Text);
        Assert.All(boxes.Skip(1), box => Assert.Null(box.Formula));

        const string formula = "\"formula\":{\"left\":\"taxTotal\",\"operation\":\"percent\",\"right\":\"subtotal\"}";
        var url = SalesOrder + "/" + saved.Id;
        foreach (var invalid in new[] {
            payload.Replace(formula, "\"formula\":null"),
            payload.Replace(formula, "\"formula\":[]"),
            payload.Replace(formula, "\"formula\":\"10+2\""),
            payload.Replace(formula, "\"formula\":{\"left\":\"taxTotal\",\"operation\":\"percent\"}"),
            payload.Replace(formula, "\"formula\":{\"left\":42,\"operation\":\"percent\",\"right\":\"subtotal\"}"),
            payload.Replace(formula, "\"formula\":{\"left\":\"taxTotal\",\"operation\":\"percent\",\"right\":null}"),
            payload.Replace(formula, formula + "," + formula),
            payload.Replace("\"left\":\"taxTotal\"", "\"left\":\"taxTotal\",\"left\":\"discountTotal\""),
            payload.Replace("\"left\":\"taxTotal\"", "\"left\":\"taxTotal\",\"scale\":12"),
            payload.Replace("\"left\":\"taxTotal\"", "\"left\":\"customerName\""),
            payload.Replace("\"right\":\"subtotal\"", "\"right\":\"lineCount\""),
            payload.Replace("\"operation\":\"percent\"", "\"operation\":\"multiply\""),
            payload.Replace("\"operation\":\"percent\"", "\"operation\":\"Percent\""),
            payload.Replace(formula, formula + ",\"calculation\":\"lineCount\""),
            payload.Replace(formula, formula + ",\"binding\":\"documentNo\""),
            payload.Replace("KDV oranı", "Satır\\nSonu"),
            payload.Replace("KDV oranı", new string('a', 201)),
        })
        {
            Assert.NotEqual(payload, invalid);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url,
                input with { Title = "Rejected", SalesOrderDesign = Design(invalid) })).StatusCode);
        }
        var reread = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Revision, reread.Revision);
        Assert.Equal(saved.Title, reread.Title);
        Assert.Equal(boxes, reread.SalesOrderDesign!.TextBoxes!);

        foreach (var operation in new[] { "add", "subtract" })
        {
            var valid = payload.Replace("\"left\":\"taxTotal\"", "\"left\":\"grandTotal\"")
                .Replace("\"operation\":\"percent\"", $"\"operation\":\"{operation}\"")
                .Replace("\"right\":\"subtotal\"", "\"right\":\"discountTotal\"");
            Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(valid) })).IsSuccessStatusCode);
            var result = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
            Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderPrintFormula("grandTotal", operation, "discountTotal"),
                result.SalesOrderDesign!.TextBoxes![0].Formula);
        }
    }

    [Fact]
    public async Task Shared_print_formulas_roundtrip_two_references_and_reject_dangling_or_malformed_updates()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        using var reader = Client(app, Tenant, "TenantUser");
        const string basis = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]""";
        const string operands = """{"left":"taxTotal","operation":"percent","right":"subtotal"}""";
        const string entry = """{"id":"calc-999999","name":"KDV Oranı","formula":""" + operands + "}";
        const string library = ",\"sharedFormulas\":[" + entry + "]";
        const string box1 = """{"id":"text-1","text":"KDV","position":{"x":4,"y":4,"width":20,"height":6},"formulaId":"calc-999999"}""";
        const string box2 = """{"id":"text-2","text":"Oran","position":{"x":4,"y":12,"width":20,"height":6},"formulaId":"calc-999999"}""";
        const string boxes = ",\"textBoxes\":[" + box1 + "," + box2 + "]";
        static JsonElement Design(string extras) => JsonSerializer.Deserialize<JsonElement>(basis + extras + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Shared print formula QA", "Order",
            SalesOrderDesign: Design(boxes + library));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        var design = saved.SalesOrderDesign!;
        var shared = Assert.Single(design.SharedFormulas!);
        Assert.Equal("calc-999999", shared.Id);
        Assert.Equal("KDV Oranı", shared.Name);
        Assert.Equal(new DocumentPrintTemplateEndpoints.SalesOrderPrintFormula("taxTotal", "percent", "subtotal"), shared.Formula);
        Assert.Equal(new[] { "KDV", "Oran" }, design.TextBoxes!.Select(box => box.Text));
        Assert.All(design.TextBoxes!, box =>
        {
            Assert.Equal(shared.Id, box.FormulaId);
            Assert.Null(box.Formula);
            Assert.Null(box.Calculation);
            Assert.Null(box.Binding);
        });

        var url = SalesOrder + "/" + saved.Id;
        static string Library(string entries) => ",\"sharedFormulas\":[" + entries + "]";
        const string refField = "\"formulaId\":\"calc-999999\"";
        foreach (var invalid in new[] {
            boxes, boxes + Library(""), boxes + library + library,
            boxes + ",\"sharedFormulas\":null", boxes + ",\"sharedFormulas\":{}", boxes + Library("null"),
            boxes + library.Replace("calc-999999", "calc-1"),
            boxes + library.Replace("calc-999999", "calc-099999"),
            boxes.Replace("calc-999999", "Calc-999999") + library,
            boxes.Replace("calc-999999", "calc-1000000") + library,
            boxes.Replace("calc-999999", "calc-0") + library,
            boxes.Replace("calc-999999", "calc-１２") + library,
            boxes.Replace(refField, "\"formulaId\":null") + library,
            boxes.Replace(refField, "\"formulaId\":9") + library,
            boxes.Replace(refField, refField + "," + refField) + library,
            boxes.Replace(refField, refField + ",\"calculation\":\"lineCount\"") + library,
            boxes.Replace(refField, refField + ",\"binding\":\"documentNo\"") + library,
            boxes.Replace(refField, refField + ",\"formula\":" + operands) + library,
            boxes + library.Replace("KDV Oranı", " KDV Oranı"),
            boxes + library.Replace("KDV Oranı", "KDV\\nOranı"),
            boxes + library.Replace("KDV Oranı", "\\uFEFFKDV Oranı"),
            boxes + library.Replace("KDV Oranı", "   "),
            boxes + library.Replace("KDV Oranı", new string('a', 81)),
            boxes + library.Replace("\"name\":\"KDV Oranı\",", ""),
            boxes + library.Replace("\"name\":\"KDV Oranı\"", "\"name\":null"),
            boxes + library.Replace("\"name\":\"KDV Oranı\"", "\"name\":\"KDV Oranı\",\"name\":\"Başka\""),
            boxes + library.Replace("\"name\":\"KDV Oranı\"", "\"name\":\"KDV Oranı\",\"unused\":true"),
            boxes + library.Replace(operands, "null"),
            boxes + library.Replace(operands, operands.Replace("percent", "multiply")),
            boxes + Library(entry + "," + entry.Replace("KDV Oranı", "Başka")),
            boxes + Library(entry + "," + entry.Replace("calc-999999", "calc-1").Replace("KDV Oranı", "kdv oranı")),
            Library(string.Join(",", Enumerable.Range(1, 25).Select(n => entry.Replace("calc-999999", $"calc-{n}").Replace("KDV Oranı", $"Alan {n}")))),
        })
        {
            Assert.NotEqual(boxes + library, invalid);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url,
                input with { Title = "Rejected", SalesOrderDesign = Design(invalid) })).StatusCode);
        }
        var unchanged = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates);
        Assert.Equal(saved.Revision, unchanged.Revision);
        Assert.Equal(saved.Title, unchanged.Title);
        Assert.Equal(design.TextBoxes, unchanged.SalesOrderDesign!.TextBoxes);
        Assert.Equal(design.SharedFormulas, unchanged.SalesOrderDesign!.SharedFormulas);

        var changed = library.Replace("KDV Oranı", "Güncel KDV").Replace("\"operation\":\"percent\"", "\"operation\":\"subtract\"");
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(boxes + changed) })).IsSuccessStatusCode);
        var updated = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Equal("subtract", Assert.Single(updated.SharedFormulas!).Formula.Operation);
        Assert.Equal("Güncel KDV", Assert.Single(updated.SharedFormulas!).Name);
        Assert.Equal(design.TextBoxes, updated.TextBoxes);

        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(Library("")) })).IsSuccessStatusCode);
        Assert.Empty(Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.SharedFormulas!);
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design("") })).IsSuccessStatusCode);
        Assert.Null(Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!.SharedFormulas);
    }

    [Fact]
    public async Task Subtitle_parameter_definition_is_optional_and_does_not_change_saved_default()
    {
        await using var app = await StartAsync();
        using var admin = Client(app, Tenant, "TenantAdmin");
        const string basis = """{"version":1,"headerFields":[],"footerFields":[],"lineColumns":["item","quantity","price","total"]""";
        static JsonElement Design(string suffix) => JsonSerializer.Deserialize<JsonElement>(basis + suffix + "}");
        var input = new DocumentPrintTemplateEndpoints.TemplateInput("Alt başlık parametresi", "Satış siparişi",
            Subtitle: "Varsayılan", SalesOrderDesign: Design(""","allowSubtitleParameter":true"""));
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(SalesOrder, input)).StatusCode);
        var template = Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates);
        Assert.True(template.SalesOrderDesign!.AllowSubtitleParameter);
        Assert.Equal("Varsayılan", template.Subtitle);
        var url = SalesOrder + "/" + template.Id;
        foreach (var invalid in new[] { ""","allowSubtitleParameter":false""", ""","allowSubtitleParameter":1""",
            ""","allowSubtitleParameter":null""", ""","allowSubtitleParameter":true,"allowSubtitleParameter":true""" })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design(invalid) })).StatusCode);
        Assert.True((await admin.PutAsJsonAsync(url, input with { SalesOrderDesign = Design("") })).IsSuccessStatusCode);
        Assert.Null(Assert.Single((await CollectionAsync(admin, SalesOrder)).Templates).SalesOrderDesign!.AllowSubtitleParameter);
    }

    private static async Task<WebApplication> StartAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        var database = $"print-template-{Guid.NewGuid():N}";
        builder.Services.AddDbContext<TenantDbContext>(options => options.UseInMemoryDatabase(database));
        builder.Services.AddAuthentication("report-test")
            .AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("report-test", _ => { });
        builder.Services.AddAuthorization();
        var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapDocumentPrintTemplateEndpoints();
        await app.StartAsync();
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        db.Tenants.AddRange(
            new Tenant { Id = Tenant, Name = "Ege Endüstri", Slug = "ege-endustri" },
            new Tenant { Id = OtherTenant, Name = "Boğaz Endüstri", Slug = "bogaz-endustri" });
        await db.SaveChangesAsync();
        return app;
    }
}
