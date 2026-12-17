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
