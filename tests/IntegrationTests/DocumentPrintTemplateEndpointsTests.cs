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
            valueOnlyFields = new[] { "documentNo" }, textBoxes = new[] { box, box with { id = "text-2", text = "" } } };
        var created = await admin.PostAsJsonAsync(SalesOrder, new { name = "Serbest metin", title = "Sipariş", salesOrderDesign = design });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var json = await created.Content.ReadFromJsonAsync<JsonElement>();
        var route = SalesOrder + "/" + json.GetProperty("id").GetGuid();
        var currencyPositions = json.GetProperty("salesOrderDesign").GetProperty("pagePositions");
        Assert.Equal(40, currencyPositions.GetProperty("currency").GetProperty("x").GetInt32());
        Assert.Equal(position.x, currencyPositions.GetProperty("currencyLabel").GetProperty("x").GetInt32());
        foreach (var invalid in new[] { design with { valueOnlyFields = new[] { "customerName" } },
            design with { textBoxes = new[] { box, box } },
            design with { textBoxes = new[] { box with { text = new string('A', 201) } } },
            design with { textBoxes = new[] { box with { position = position with { width = 100 } } } } })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(route, new { name = "Serbest metin", title = "Sipariş", salesOrderDesign = invalid })).StatusCode);
        var saved = Assert.Single((await CollectionAsync(reader, SalesOrder)).Templates).SalesOrderDesign!;
        Assert.Equal(design.valueOnlyFields, saved.ValueOnlyFields);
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
            lineColumns = new[] { "item", "quantity", "price", "total" }, hiddenFields = new[] { "notes", "project" } };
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
