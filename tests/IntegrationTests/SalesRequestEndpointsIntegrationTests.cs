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

public sealed class SalesRequestEndpointsIntegrationTests
{
    private static readonly Guid TenantId = Guid.Parse("11111111-1111-1111-1111-111111111111");
    private static readonly Guid OtherTenantId = Guid.Parse("22222222-2222-2222-2222-222222222222");
    private static readonly Guid CustomerId = Guid.Parse("a1000000-0000-0000-0000-000000000001");
    private static readonly Guid SupplierId = Guid.Parse("a1000000-0000-0000-0000-000000000002");
    private static readonly Guid InactiveCustomerId = Guid.Parse("a1000000-0000-0000-0000-000000000003");
    private static readonly Guid StockId = Guid.Parse("b1000000-0000-0000-0000-000000000001");
    private static readonly Guid InactiveStockId = Guid.Parse("b1000000-0000-0000-0000-000000000002");
    private static readonly Guid QuotedRequestId = Guid.Parse("c1000000-0000-0000-0000-000000000001");
    private static readonly Guid OtherTenantRequestId = Guid.Parse("c1000000-0000-0000-0000-000000000002");

    [Fact]
    public async Task Sales_request_detail_resolves_creator_only_through_current_tenant_membership()
    {
        await using var app = await StartAsync();
        using var client = Client(app);
        var creator = new AppUser { Email = "ayse.yilmaz@example.test", DisplayName = "Ayşe Yılmaz" };
        var member = new TenantMembership { TenantId = TenantId, User = creator };
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var tenantDb = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            var request = await tenantDb.SalesRequests.SingleAsync(row => row.Id == QuotedRequestId);
            request.CreatedByUserId = creator.Id;
            await tenantDb.SaveChangesAsync();
            var platformDb = scope.ServiceProvider.GetRequiredService<PlatformDbContext>();
            platformDb.Tenants.AddRange(new Tenant { Id = TenantId, Name = "Rota Endüstri", Slug = "rota" },
                new Tenant { Id = OtherTenantId, Name = "Başka şirket", Slug = "another" });
            platformDb.TenantMemberships.AddRange(member, new TenantMembership { TenantId = OtherTenantId, User = creator });
            await platformDb.SaveChangesAsync();
        }
        var detailUrl = $"/api/sales/requests/{QuotedRequestId:D}";
        using var detail = await GetJsonAsync(client, detailUrl);
        Assert.Equal("Ayşe Yılmaz", detail.RootElement.GetProperty("createdByDisplayName").GetString());
        Assert.False(detail.RootElement.TryGetProperty("createdByUserId", out _));
        using var list = await GetJsonAsync(client, "/api/sales/requests/");
        Assert.False(Assert.Single(list.RootElement.GetProperty("items").EnumerateArray()).TryGetProperty("createdByDisplayName", out _));

        await using (var scope = app.Services.CreateAsyncScope())
        {
            var platformDb = scope.ServiceProvider.GetRequiredService<PlatformDbContext>();
            platformDb.TenantMemberships.Remove(await platformDb.TenantMemberships.SingleAsync(x => x.TenantId == TenantId));
            await platformDb.SaveChangesAsync();
        }
        using var privateDetail = await GetJsonAsync(client, detailUrl);
        Assert.Equal(JsonValueKind.Null, privateDetail.RootElement.GetProperty("createdByDisplayName").ValueKind);
    }

    [Fact]
    public async Task List_filters_exact_customer_before_count_and_page_and_combines_existing_filters()
    {
        await using var app = await StartAsync();
        using var client = Client(app);
        var sameNameId = Guid.NewGuid();
        var selectedRequestId = Guid.NewGuid();
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            var customer = await db.CustomerAccounts.SingleAsync(account => account.Id == CustomerId);
            db.CustomerAccounts.Add(new CustomerAccount { Id = sameNameId, TenantId = TenantId, Code = "C-QA", Name = customer.Name, Type = CounterpartyType.Customer });
            db.SalesRequests.AddRange(
                new SalesRequest { Id = selectedRequestId, TenantId = TenantId, CustomerId = CustomerId, Code = "MATCH-SELECTED", RequestDate = new(2026, 12, 2), NeededByDate = new(2026, 12, 10) },
                new SalesRequest { TenantId = TenantId, CustomerId = sameNameId, Code = "MATCH-DISTINCT-ID", RequestDate = new(2026, 12, 3), NeededByDate = new(2026, 12, 10) });
            await db.SaveChangesAsync();
        }

        const string filters = "q=MATCH&status=Open&dateFrom=2026-12-01&neededByTo=2026-12-10&pageSize=1";
        using var all = await GetJsonAsync(client, "/api/sales/requests/?" + filters);
        Assert.Equal(2, all.RootElement.GetProperty("totalCount").GetInt32());
        using var exact = await GetJsonAsync(client, $"/api/sales/requests/?customerId={CustomerId:D}&" + filters);
        Assert.Equal(1, exact.RootElement.GetProperty("totalCount").GetInt32());
        Assert.Equal(selectedRequestId, Assert.Single(exact.RootElement.GetProperty("items").EnumerateArray()).GetProperty("id").GetGuid());
        using var next = await GetJsonAsync(client, $"/api/sales/requests/?customerId={CustomerId:D}&page=2&" + filters);
        Assert.Equal(1, next.RootElement.GetProperty("totalCount").GetInt32());
        Assert.Empty(next.RootElement.GetProperty("items").EnumerateArray());
    }

    [Fact]
    public async Task Create_stores_base_quantities_and_lists_only_own_tenant_requests()
    {
        await using var app = await StartAsync();
        using var client = Client(app);

        var created = await client.PostAsJsonAsync("/api/sales/requests/", new
        {
            code = " st-0001 ", customerId = CustomerId, requestDate = "2026-11-10", neededByDate = "2026-11-20", description = "  Şantiye için  ",
            lines = new object[] { new { stockItemId = StockId, quantity = 2m, unitCode = "pal" }, new { stockItemId = StockId, quantity = 1.5m } }
        });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        using var summary = JsonDocument.Parse(await created.Content.ReadAsStringAsync());
        Assert.Equal("ST-0001", summary.RootElement.GetProperty("code").GetString());
        Assert.Equal("Open", summary.RootElement.GetProperty("status").GetString());
        var id = summary.RootElement.GetProperty("id").GetGuid();

        using var detail = await GetJsonAsync(client, $"/api/sales/requests/{id:D}");
        Assert.Equal("Şantiye için", detail.RootElement.GetProperty("description").GetString());
        Assert.Equal("EUR", detail.RootElement.GetProperty("currencyCode").GetString());
        var lines = detail.RootElement.GetProperty("lines").EnumerateArray().ToList();
        // 2 palet × 40 = 80 temel birim; girilen miktar ve birim ayrıca saklanır.
        Assert.Equal(80m, lines[0].GetProperty("quantity").GetDecimal());
        Assert.Equal("EA", lines[0].GetProperty("unitCode").GetString());
        Assert.Equal(2m, lines[0].GetProperty("enteredQuantity").GetDecimal());
        Assert.Equal("PAL", lines[0].GetProperty("enteredUnitCode").GetString());
        Assert.Equal(1.5m, lines[1].GetProperty("quantity").GetDecimal());
        Assert.Equal(JsonValueKind.Null, lines[1].GetProperty("enteredQuantity").ValueKind);

        using var list = await GetJsonAsync(client, "/api/sales/requests/");
        Assert.Equal(2, list.RootElement.GetProperty("totalCount").GetInt32());
        Assert.DoesNotContain(list.RootElement.GetProperty("items").EnumerateArray(), x => x.GetProperty("code").GetString() == "OTHER-1");
        using var searched = await GetJsonAsync(client, "/api/sales/requests/?q=ST-0001");
        Assert.Equal(2, Assert.Single(searched.RootElement.GetProperty("items").EnumerateArray()).GetProperty("lineCount").GetInt32());

        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        Assert.Single(await db.AuditEvents.Where(x => x.TenantId == TenantId && x.Action == "sales-request.created" && x.Resource == "ST-0001").ToListAsync());
    }

    [Fact]
    public async Task Company_policy_preserves_defaults_and_changes_sale_validation_only_in_the_selected_tenant()
    {
        await using var app = await StartAsync();
        using var client = Client(app);
        using var other = app.GetTestClient();
        other.DefaultRequestHeaders.Add("X-Test-Tenant", OtherTenantId.ToString());
        const string route = "/api/sales/requests/";
        const string policyRoute = "/api/settings/request-entry-policy";
        var policy = new { salesCustomerRequired = false, salesEstimatedUnitPriceRequired = true,
            purchaseSupplierRequired = true, purchaseEstimatedUnitPriceRequired = true, purchaseProjectRequired = false };
        object Body(decimal? estimatedUnitPrice, Guid? customerId = null) => new
        {
            code = "POLICY-1", customerId, requestDate = "2026-11-10",
            lines = new[] { new { stockItemId = StockId, quantity = 2m, unitCode = "PAL", estimatedUnitPrice } }
        };

        using (var defaultPolicy = await GetJsonAsync(client, policyRoute))
        {
            Assert.True(defaultPolicy.RootElement.GetProperty("salesCustomerRequired").GetBoolean());
            Assert.False(defaultPolicy.RootElement.GetProperty("salesEstimatedUnitPriceRequired").GetBoolean());
            Assert.False(defaultPolicy.RootElement.GetProperty("purchaseSupplierRequired").GetBoolean());
            Assert.False(defaultPolicy.RootElement.GetProperty("purchaseEstimatedUnitPriceRequired").GetBoolean());
            Assert.False(defaultPolicy.RootElement.GetProperty("purchaseProjectRequired").GetBoolean());
        }
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(route, Body(null))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync(policyRoute, new { salesCustomerRequired = false })).StatusCode);

        using (var nonAdmin = Client(app))
        {
            nonAdmin.DefaultRequestHeaders.Add("X-Test-Role", "TenantDeveloper");
            Assert.Equal(HttpStatusCode.Forbidden, (await nonAdmin.PutAsJsonAsync(policyRoute, policy)).StatusCode);
        }
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync(policyRoute, policy)).StatusCode);
        using (var otherDefaults = await GetJsonAsync(other, policyRoute))
            Assert.True(otherDefaults.RootElement.GetProperty("salesCustomerRequired").GetBoolean());

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(route, Body(null))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(route, Body(-1))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(route, Body(1.00001m))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(route, Body(1, SupplierId))).StatusCode);
        var response = await client.PostAsJsonAsync(route, Body(0));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        using var created = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var id = created.RootElement.GetProperty("id").GetGuid();
        Assert.Equal(JsonValueKind.Null, created.RootElement.GetProperty("customerId").ValueKind);
        using var detail = await GetJsonAsync(client, route + id);
        Assert.Equal("", detail.RootElement.GetProperty("currencyCode").GetString());
        Assert.Equal(0m, Assert.Single(detail.RootElement.GetProperty("lines").EnumerateArray()).GetProperty("estimatedUnitPrice").GetDecimal());

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync(route + id, Body(null))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync(route + id, Body(150.1234m, CustomerId))).StatusCode);
        using var updated = await GetJsonAsync(client, route + id);
        Assert.Equal(CustomerId, updated.RootElement.GetProperty("customerId").GetGuid());
        Assert.Equal(150.1234m, Assert.Single(updated.RootElement.GetProperty("lines").EnumerateArray()).GetProperty("estimatedUnitPrice").GetDecimal());
        using var otherList = await GetJsonAsync(other, route + "?q=POLICY-1");
        Assert.Empty(otherList.RootElement.GetProperty("items").EnumerateArray());
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        Assert.Single(await db.AuditEvents.Where(x => x.Action == "request-entry-policy.updated").ToListAsync());
    }

    [Fact]
    public async Task Create_allocates_blank_numbers_at_save_and_skips_manually_taken_codes()
    {
        await using var app = await StartAsync();
        using var client = Client(app);
        const string route = "/api/sales/requests/";
        var lines = new[] { new { stockItemId = StockId, quantity = 1m } };
        var first = await client.PostAsJsonAsync(route,
            new { code = "st-2026-0001", customerId = CustomerId, requestDate = "2026-11-10", lines });
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        var rejected = await client.PostAsJsonAsync(route,
            new { customerId = CustomerId, requestDate = "2026-11-10", lines = new[] { new { stockItemId = InactiveStockId, quantity = 1m } } });
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        var missing = await client.PostAsJsonAsync(route, new { customerId = CustomerId, requestDate = "2026-11-10", lines });
        var blank = await client.PostAsJsonAsync(route, new { code = "  ", customerId = CustomerId, requestDate = "2026-11-11", lines });
        var newYear = await client.PostAsJsonAsync(route, new { code = (string?)null, customerId = CustomerId, requestDate = "2027-01-01", lines });
        await MatchAsync(missing, "ST-2026-0002");
        await MatchAsync(blank, "ST-2026-0003");
        await MatchAsync(newYear, "ST-2027-0001");

        async Task MatchAsync(HttpResponseMessage response, string expected)
        {
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            Assert.Equal(expected, json.RootElement.GetProperty("code").GetString());
            using var record = await GetJsonAsync(client, route + json.RootElement.GetProperty("id").GetGuid());
            Assert.Equal(expected, record.RootElement.GetProperty("code").GetString());
        }
    }

    [Fact]
    public async Task Exact_request_code_lookup_is_normalized_and_tenant_scoped()
    {
        await using var app = await StartAsync();
        using var client = Client(app);
        using var exact = await GetJsonAsync(client, "/api/sales/requests/?requestCode=%20quoted-1%20&pageSize=2");
        Assert.Equal(1, exact.RootElement.GetProperty("totalCount").GetInt32());
        Assert.Equal(QuotedRequestId, Assert.Single(exact.RootElement.GetProperty("items").EnumerateArray()).GetProperty("id").GetGuid());

        using var partial = await GetJsonAsync(client, "/api/sales/requests/?requestCode=QUOTED");
        Assert.Equal(0, partial.RootElement.GetProperty("totalCount").GetInt32());
        using var other = await GetJsonAsync(client, "/api/sales/requests/?requestCode=OTHER-1");
        Assert.Equal(0, other.RootElement.GetProperty("totalCount").GetInt32());

        using var ordinary = await GetJsonAsync(client, "/api/sales/requests/?q=QUOTED");
        Assert.Equal(1, ordinary.RootElement.GetProperty("totalCount").GetInt32());
    }

    [Fact]
    public async Task Create_rejects_invalid_input_without_writing_anything()
    {
        await using var app = await StartAsync();
        using var client = Client(app);
        object Body(object? code = null, Guid? customerId = null, string neededBy = "2026-11-20", object[]? lines = null) => new
        {
            code = code ?? "NEW-1", customerId = customerId ?? CustomerId, requestDate = "2026-11-10", neededByDate = neededBy,
            lines = lines ?? [new { stockItemId = StockId, quantity = 1m }]
        };

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/sales/requests/", Body(code: new string('S', 41)))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/sales/requests/", Body(neededBy: "2026-11-09"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/sales/requests/", Body(lines: []))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/sales/requests/", Body(lines: [new { stockItemId = StockId, quantity = 0m }]))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/sales/requests/", Body(lines: [new { stockItemId = StockId, quantity = 1.23456m }]))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/sales/requests/", Body(lines: [new { stockItemId = InactiveStockId, quantity = 1m }]))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/sales/requests/", Body(lines: [new { stockItemId = StockId, quantity = 1m, unitCode = "BOX" }]))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/sales/requests/", Body(customerId: SupplierId))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/sales/requests/", Body(customerId: InactiveCustomerId))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync("/api/sales/requests/", Body(code: "quoted-1"))).StatusCode);

        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        Assert.Equal(1, await db.SalesRequests.CountAsync(x => x.TenantId == TenantId));
        Assert.Empty(await db.AuditEvents.Where(x => x.TenantId == TenantId && x.Action == "sales-request.created").ToListAsync());
    }

    [Fact]
    public async Task Cancel_requires_a_reason_and_only_applies_to_open_requests_of_the_same_tenant()
    {
        await using var app = await StartAsync();
        using var client = Client(app);
        var created = await client.PostAsJsonAsync("/api/sales/requests/", new
        {
            code = "OPEN-1", customerId = CustomerId, requestDate = "2026-11-10", lines = new[] { new { stockItemId = StockId, quantity = 1m } }
        });
        created.EnsureSuccessStatusCode();
        using var summary = JsonDocument.Parse(await created.Content.ReadAsStringAsync());
        var id = summary.RootElement.GetProperty("id").GetGuid();

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync($"/api/sales/requests/{id:D}/cancel", new { reason = " " })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync($"/api/sales/requests/{QuotedRequestId:D}/cancel", new { reason = "Vazgeçildi" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsJsonAsync($"/api/sales/requests/{OtherTenantRequestId:D}/cancel", new { reason = "Vazgeçildi" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/sales/requests/{OtherTenantRequestId:D}")).StatusCode);

        var cancelled = await client.PostAsJsonAsync($"/api/sales/requests/{id:D}/cancel", new { reason = " Müşteri vazgeçti " });
        cancelled.EnsureSuccessStatusCode();
        using var view = JsonDocument.Parse(await cancelled.Content.ReadAsStringAsync());
        Assert.Equal("Cancelled", view.RootElement.GetProperty("status").GetString());
        Assert.Equal("Müşteri vazgeçti", view.RootElement.GetProperty("cancelReason").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync($"/api/sales/requests/{id:D}/cancel", new { reason = "Tekrar" })).StatusCode);

        using var quoted = await GetJsonAsync(client, $"/api/sales/requests/{QuotedRequestId:D}");
        Assert.Equal("Quoted", quoted.RootElement.GetProperty("status").GetString());
        var quote = Assert.Single(quoted.RootElement.GetProperty("quotes").EnumerateArray());
        Assert.Equal("Q-1", quote.GetProperty("code").GetString());
        Assert.Equal(250m, quote.GetProperty("grandTotal").GetDecimal());
    }

    [Fact]
    public async Task Update_and_delete_only_apply_to_requests_without_quotes()
    {
        await using var app = await StartAsync();
        using var client = Client(app);
        var created = await client.PostAsJsonAsync("/api/sales/requests/", new
        {
            code = "EDIT-1", customerId = CustomerId, requestDate = "2026-11-10",
            lines = new object[] { new { stockItemId = StockId, quantity = 1m }, new { stockItemId = StockId, quantity = 2m } }
        });
        created.EnsureSuccessStatusCode();
        using var summary = JsonDocument.Parse(await created.Content.ReadAsStringAsync());
        var id = summary.RootElement.GetProperty("id").GetGuid();

        var updated = await client.PutAsJsonAsync($"/api/sales/requests/{id:D}", new
        {
            code = "edit-2", customerId = CustomerId, requestDate = "2026-11-11", neededByDate = "2026-11-25", description = " Güncel ",
            lines = new object[] { new { stockItemId = StockId, quantity = 5m } }
        });
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        using var view = JsonDocument.Parse(await updated.Content.ReadAsStringAsync());
        Assert.Equal("EDIT-2", view.RootElement.GetProperty("code").GetString());
        Assert.Equal("Güncel", view.RootElement.GetProperty("description").GetString());
        Assert.Equal("C-1", view.RootElement.GetProperty("customerCode").GetString());
        Assert.Equal(5m, Assert.Single(view.RootElement.GetProperty("lines").EnumerateArray()).GetProperty("quantity").GetDecimal());

        var quotedBody = new { code = "QUOTED-1", customerId = CustomerId, requestDate = "2026-11-01", lines = new[] { new { stockItemId = StockId, quantity = 1m } } };
        Assert.Equal(HttpStatusCode.Conflict, (await client.PutAsJsonAsync($"/api/sales/requests/{QuotedRequestId:D}", quotedBody)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.DeleteAsync($"/api/sales/requests/{QuotedRequestId:D}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync($"/api/sales/requests/{OtherTenantRequestId:D}")).StatusCode);

        var other = await client.PostAsJsonAsync("/api/sales/requests/", new
        {
            code = "DEL-2", customerId = CustomerId, requestDate = "2026-11-10", lines = new[] { new { stockItemId = StockId, quantity = 1m } }
        });
        using var otherSummary = JsonDocument.Parse(await other.Content.ReadAsStringAsync());
        var otherId = otherSummary.RootElement.GetProperty("id").GetGuid();

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/sales/requests/{id:D}")).StatusCode);
        var bulk = await client.PostAsJsonAsync("/api/sales/requests/bulk-delete", new { ids = new[] { otherId, QuotedRequestId, OtherTenantRequestId } });
        Assert.Equal(HttpStatusCode.OK, bulk.StatusCode);
        using var result = JsonDocument.Parse(await bulk.Content.ReadAsStringAsync());
        Assert.Equal(1, result.RootElement.GetProperty("deleted").GetInt32());
        Assert.Equal("QUOTED-1", Assert.Single(result.RootElement.GetProperty("skippedCodes").EnumerateArray()).GetString());

        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        Assert.Equal(["QUOTED-1"], await db.SalesRequests.Where(x => x.TenantId == TenantId).Select(x => x.Code).ToListAsync());
        Assert.True(await db.SalesRequests.AnyAsync(x => x.Id == OtherTenantRequestId));
        Assert.Equal(2, await db.AuditEvents.CountAsync(x => x.TenantId == TenantId && x.Action == "sales-request.deleted"));
    }

    [Fact]
    public async Task Quote_lines_linked_to_request_lines_drive_partial_and_full_quoted_status()
    {
        await using var app = await StartAsync();
        using var client = Client(app);
        var created = await client.PostAsJsonAsync("/api/sales/requests/", new
        {
            code = "PART-1", customerId = CustomerId, requestDate = "2026-11-10",
            lines = new object[] { new { stockItemId = StockId, quantity = 1m }, new { stockItemId = StockId, quantity = 2m } }
        });
        using var summary = JsonDocument.Parse(await created.Content.ReadAsStringAsync());
        var id = summary.RootElement.GetProperty("id").GetGuid();

        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        var linked = new AIERP.Platform.Application.SalesQuoteLineWriteRequest(StockId, 1m, 10m, SalesRequestLineNumber: 1);
        Assert.Null(await SalesRequestQuoteCoverage.ValidateAsync(db, TenantId, id, [linked]));
        Assert.NotNull(await SalesRequestQuoteCoverage.ValidateAsync(db, TenantId, id, [linked, linked]));
        Assert.NotNull(await SalesRequestQuoteCoverage.ValidateAsync(db, TenantId, id, [linked with { SalesRequestLineNumber = 9 }]));
        Assert.NotNull(await SalesRequestQuoteCoverage.ValidateAsync(db, TenantId, id, [linked with { StockItemId = InactiveStockId }]));
        Assert.NotNull(await SalesRequestQuoteCoverage.ValidateAsync(db, TenantId, null, [linked]));

        SalesQuote Quote(string code, int requestLine)
        {
            var quote = new SalesQuote
            {
                TenantId = TenantId, CustomerId = CustomerId, SourceSalesRequestId = id, Code = code,
                QuoteDate = new DateOnly(2026, 11, 12), ValidUntil = new DateOnly(2026, 11, 30), CurrencyCode = "EUR"
            };
            quote.Lines.Add(new SalesQuoteLine { TenantId = TenantId, Quote = quote, LineNumber = 1, StockItemId = StockId, StockCode = "STK-1", StockName = "Stock", SourceSalesRequestLineNumber = requestLine });
            return quote;
        }
        db.SalesQuotes.Add(Quote("PQ-1", 1));
        await db.SaveChangesAsync();
        await SalesRequestQuoteCoverage.RefreshStatusAsync(db, TenantId, id);
        Assert.Equal(SalesRequestStatus.PartiallyQuoted, (await db.SalesRequests.AsNoTracking().SingleAsync(x => x.Id == id)).Status);

        using (var detail = await GetJsonAsync(client, $"/api/sales/requests/{id:D}"))
        {
            var lines = detail.RootElement.GetProperty("lines").EnumerateArray().ToList();
            Assert.Equal("PQ-1", Assert.Single(lines[0].GetProperty("quoteCodes").EnumerateArray()).GetString());
            Assert.Empty(lines[1].GetProperty("quoteCodes").EnumerateArray());
        }
        // Kısmen teklif verilmiş talep iptal edilemez, düzenlenemez.
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync($"/api/sales/requests/{id:D}/cancel", new { reason = "Vazgeçildi" })).StatusCode);

        db.SalesQuotes.Add(Quote("PQ-2", 2));
        await db.SaveChangesAsync();
        await SalesRequestQuoteCoverage.RefreshStatusAsync(db, TenantId, id);
        Assert.Equal(SalesRequestStatus.Quoted, (await db.SalesRequests.AsNoTracking().SingleAsync(x => x.Id == id)).Status);
    }

    private static HttpClient Client(WebApplication app)
    {
        var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantId.ToString());
        return client;
    }

    private static async Task<JsonDocument> GetJsonAsync(HttpClient client, string url)
    {
        var response = await client.GetAsync(url);
        var body = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, $"{url} -> {(int)response.StatusCode}: {body}");
        return JsonDocument.Parse(body);
    }

    private static async Task<WebApplication> StartAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        var databaseName = $"sales-requests-{Guid.NewGuid():N}";
        builder.Services.AddDbContext<TenantDbContext>(options => options.UseInMemoryDatabase(databaseName));
        builder.Services.AddDbContext<PlatformDbContext>(options => options.UseInMemoryDatabase(databaseName + "-platform"));
        builder.Services.ConfigureHttpJsonOptions(options => options.SerializerOptions.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter()));
        builder.Services.AddAuthentication("report-test")
            .AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("report-test", _ => { });
        builder.Services.AddAuthorization();

        var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapSalesRequestEndpoints();
        app.MapRequestEntryPolicyEndpoints();
        await app.StartAsync();

        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        await db.Database.EnsureCreatedAsync();
        var tenant = new Tenant { Id = TenantId, Name = "Tenant", Slug = "tenant" };
        var otherTenant = new Tenant { Id = OtherTenantId, Name = "Other", Slug = "other" };
        var customer = new CustomerAccount { Id = CustomerId, TenantId = TenantId, Tenant = tenant, Code = "C-1", Name = "Customer", Type = CounterpartyType.Customer, CurrencyCode = "EUR" };
        var otherCustomer = new CustomerAccount { TenantId = OtherTenantId, Tenant = otherTenant, Code = "C-X", Name = "Other customer", Type = CounterpartyType.Customer };
        db.CustomerAccounts.AddRange(customer, otherCustomer,
            new CustomerAccount { Id = SupplierId, TenantId = TenantId, Tenant = tenant, Code = "S-1", Name = "Supplier", Type = CounterpartyType.Supplier },
            new CustomerAccount { Id = InactiveCustomerId, TenantId = TenantId, Tenant = tenant, Code = "C-2", Name = "Inactive", Type = CounterpartyType.Customer, IsActive = false });
        db.StockItems.AddRange(
            new StockItem { Id = StockId, TenantId = TenantId, Tenant = tenant, Code = "STK-1", Name = "Stock", UnitCode = "EA" },
            new StockItem { Id = InactiveStockId, TenantId = TenantId, Tenant = tenant, Code = "STK-2", Name = "Inactive stock", UnitCode = "EA", IsActive = false });
        db.StockItemUnitConversions.Add(new StockItemUnitConversion { TenantId = TenantId, StockItemId = StockId, UnitCode = "PAL", FactorToBase = 40m });
        var quotedRequest = new SalesRequest { Id = QuotedRequestId, TenantId = TenantId, Customer = customer, Code = "QUOTED-1", RequestDate = new DateOnly(2026, 11, 1), Status = SalesRequestStatus.Quoted };
        db.SalesRequests.AddRange(quotedRequest,
            new SalesRequest { Id = OtherTenantRequestId, TenantId = OtherTenantId, Customer = otherCustomer, Code = "OTHER-1", RequestDate = new DateOnly(2026, 11, 12) });
        db.SalesQuotes.Add(new SalesQuote
        {
            TenantId = TenantId, Tenant = tenant, Customer = customer, SourceSalesRequest = quotedRequest, Code = "Q-1",
            QuoteDate = new DateOnly(2026, 11, 2), ValidUntil = new DateOnly(2026, 11, 30), CurrencyCode = "EUR", GrandTotal = 250m
        });
        await db.SaveChangesAsync();
        return app;
    }
}
