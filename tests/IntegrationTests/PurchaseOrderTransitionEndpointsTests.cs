using System.Net;
using System.Net.Http.Json;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class PurchaseOrderTransitionEndpointsTests
{
    private static Task<HttpResponseMessage> Post(HttpClient client, Guid id, string transition, string? reason = null, Guid? requestId = null) =>
        client.PostAsJsonAsync($"/api/purchasing/orders/{id}/{transition}", new { reason, requestId });

    private static Task<PurchaseOrder> ReadOrder(SalesOrderApiFactory factory, Guid id) =>
        factory.WithTenantDbAsync(db => db.PurchaseOrders.AsNoTracking().SingleAsync(x => x.Id == id));

    private static Task<Guid> SeedOrder(SalesOrderApiFactory factory, SalesOrderSeed seed, PurchaseOrderStatus status = PurchaseOrderStatus.Draft) =>
        factory.WithTenantDbAsync(async db =>
        {
            var supplier = new CustomerAccount { TenantId = seed.TenantId, Code = "SUP-PO", Name = "Tedarikçi", Type = CounterpartyType.Supplier, CurrencyCode = "TRY" };
            var item = await db.StockItems.SingleAsync(x => x.Id == seed.StockItemId);
            var order = new PurchaseOrder { TenantId = seed.TenantId, Supplier = supplier, Code = $"PO-{Guid.NewGuid():N}"[..12],
                OrderDate = new DateOnly(2026, 11, 1), CurrencyCode = "TRY", Status = status, Subtotal = 10m, GrandTotal = 10m };
            order.Lines.Add(new PurchaseOrderLine { TenantId = seed.TenantId, PurchaseOrder = order, LineNumber = 1, StockItemId = item.Id,
                StockCode = item.Code, StockName = item.Name, UnitCode = item.UnitCode, Quantity = 1m, UnitPrice = 10m, LineTotal = 10m });
            db.PurchaseOrders.Add(order);
            await db.SaveChangesAsync();
            return order.Id;
        });

    [Fact]
    public async Task Document_returns_the_order_under_the_key_the_belge_screen_reads()
    {
        await using var factory = new SalesOrderApiFactory();
        var seed = await factory.SeedAsync();
        var id = await SeedOrder(factory, seed);
        using var client = factory.Client(seed);

        var body = await client.GetFromJsonAsync<System.Text.Json.JsonElement>($"/api/purchasing/orders/{id}/document");

        var order = body.GetProperty("order");
        Assert.Equal("Tedarikçi", order.GetProperty("supplierName").GetString());
        Assert.Equal(1, order.GetProperty("lines").GetArrayLength());
    }

    [Theory]
    [InlineData(PurchaseOrderStatus.Draft, "onayla,iptal")]
    [InlineData(PurchaseOrderStatus.Open, "iptal")]
    [InlineData(PurchaseOrderStatus.Cancelled, "")]
    public async Task Document_offers_the_transitions_the_state_allows(PurchaseOrderStatus status, string expected)
    {
        await using var factory = new SalesOrderApiFactory();
        var seed = await factory.SeedAsync();
        var id = await SeedOrder(factory, seed, status);
        using var client = factory.Client(seed);

        var body = await client.GetFromJsonAsync<System.Text.Json.JsonElement>($"/api/purchasing/orders/{id}/document");

        Assert.Equal(expected, string.Join(",", body.GetProperty("allowedTransitions").EnumerateArray().Select(x => x.GetString())));
    }

    [Fact]
    public async Task Document_shows_the_activity_after_a_transition_and_hides_cancel_once_a_receipt_exists()
    {
        await using var factory = new SalesOrderApiFactory();
        var seed = await factory.SeedAsync();
        var id = await SeedOrder(factory, seed);
        using var client = factory.Client(seed);
        (await Post(client, id, "approve")).EnsureSuccessStatusCode();
        await factory.WithTenantDbAsync(async db =>
        {
            var order = await db.PurchaseOrders.SingleAsync(x => x.Id == id);
            db.PurchaseReceipts.Add(new PurchaseReceipt { TenantId = seed.TenantId, PurchaseOrderId = id, PurchaseOrder = order,
                WarehouseId = seed.WarehouseId, Code = "GR-PO-2", RequestId = Guid.NewGuid(), ReceiptDate = new DateOnly(2026, 11, 2) });
            await db.SaveChangesAsync();
        });

        var body = await client.GetFromJsonAsync<System.Text.Json.JsonElement>($"/api/purchasing/orders/{id}/document");

        Assert.Equal(0, body.GetProperty("allowedTransitions").GetArrayLength());
        Assert.Equal("onayla", Assert.Single(body.GetProperty("activity").EnumerateArray()).GetProperty("transition").GetString());
        Assert.False(body.GetProperty("activityStartedLate").GetBoolean());
    }

    [Fact]
    public async Task Approve_draft_moves_to_open_and_writes_audit_and_activity()
    {
        await using var factory = new SalesOrderApiFactory();
        var seed = await factory.SeedAsync();
        var id = await SeedOrder(factory, seed);
        using var client = factory.Client(seed);
        var requestId = Guid.NewGuid();

        using var response = await Post(client, id, "approve", requestId: requestId);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(PurchaseOrderStatus.Open, (await ReadOrder(factory, id)).Status);
        Assert.True(await factory.WithTenantDbAsync(db => db.AuditEvents.AnyAsync(x => x.Action == "purchase-order.approved")));
        Assert.True(await factory.WithTenantDbAsync(db => db.TenantDocumentActivities.AnyAsync(x => x.DocumentId == id && x.RequestId == requestId)));
    }

    [Fact]
    public async Task Cancel_is_blocked_when_a_goods_receipt_depends_on_order()
    {
        await using var factory = new SalesOrderApiFactory();
        var seed = await factory.SeedAsync();
        var id = await SeedOrder(factory, seed, PurchaseOrderStatus.Open);
        await factory.WithTenantDbAsync(async db =>
        {
            var order = await db.PurchaseOrders.SingleAsync(x => x.Id == id);
            db.PurchaseReceipts.Add(new PurchaseReceipt { TenantId = seed.TenantId, PurchaseOrderId = id, PurchaseOrder = order,
                WarehouseId = seed.WarehouseId, Code = "GR-PO-1", RequestId = Guid.NewGuid(), ReceiptDate = new DateOnly(2026, 11, 2) });
            await db.SaveChangesAsync();
        });
        using var client = factory.Client(seed);

        using var response = await Post(client, id, "cancel", "Sipariş iptali");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(PurchaseOrderStatus.Open, (await ReadOrder(factory, id)).Status);
    }

    [Fact]
    public async Task Approve_rejects_self_approval_when_a_document_rule_requires_approval()
    {
        await using var factory = new SalesOrderApiFactory();
        var seed = await factory.SeedAsync();
        var id = await SeedOrder(factory, seed);
        using var client = factory.Client(seed);
        const string rules = "/api/document-rules/satinalma.siparis/onayla";
        var rule = new { code = "highValue", order = 1, enabled = true, always = true, action = "approval", approverUserIds = new[] { seed.AdminUserId } };
        using (var draft = await client.PutAsJsonAsync(rules + "/draft", new { rules = new[] { rule } })) Assert.Equal(HttpStatusCode.OK, draft.StatusCode);
        using (var publish = await client.PostAsJsonAsync(rules + "/publish", new { })) Assert.Equal(HttpStatusCode.OK, publish.StatusCode);

        using var response = await Post(client, id, "approve");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(PurchaseOrderStatus.Draft, (await ReadOrder(factory, id)).Status);
    }

    [Fact]
    public async Task Approval_workflow_decision_still_moves_pending_order_to_open()
    {
        await using var factory = new SalesOrderApiFactory();
        var seed = await factory.SeedAsync();
        var id = await SeedOrder(factory, seed);
        using var admin = factory.Client(seed);
        using var approver = factory.Client(seed, "TenantUser");
        await factory.WithPlatformDbAsync(async platform =>
        {
            foreach (var code in new[] { "erp.workflows.read", "erp.workflows.execute" })
            {
                var permission = await platform.PermissionDefinitions.SingleAsync(x => x.Code == code);
                platform.TenantPermissionRules.Add(new TenantPermissionRule
                {
                    TenantId = seed.TenantId, SubjectType = TenantPermissionSubjectType.Role, SubjectRole = "TenantUser", PermissionCode = code,
                    Permission = permission, Effect = TenantPermissionEffect.Allow, ResourceType = permission.ResourceType
                });
            }
            await platform.SaveChangesAsync();
        });
        const string rulesRoute = "/api/document-rules/satinalma.siparis/onayla";
        using (var draft = await admin.PutAsJsonAsync(rulesRoute + "/draft", new { rules = new[] { DocumentRuleEndpointsTests.ApprovalRule(seed.UserId, value: "0") } }))
            Assert.True(draft.StatusCode == HttpStatusCode.OK, await draft.Content.ReadAsStringAsync());
        using (var publish = await admin.PostAsJsonAsync(rulesRoute + "/publish", new { }))
            Assert.True(publish.StatusCode == HttpStatusCode.OK, await publish.Content.ReadAsStringAsync());

        using (var sent = await Post(admin, id, "approve")) Assert.Equal(HttpStatusCode.OK, sent.StatusCode);
        Assert.Equal(PurchaseOrderStatus.PendingApproval, (await ReadOrder(factory, id)).Status);
        var workflowId = await factory.WithTenantDbAsync(db => db.TenantWorkflowInstances.Where(x => x.SubjectId == id && x.Status == "Pending")
            .Select(x => x.Id).SingleAsync());

        using var decision = await approver.PostAsJsonAsync($"/api/workflows/instances/{workflowId}/decision", new { decision = "Approved" });

        Assert.Equal(HttpStatusCode.OK, decision.StatusCode);
        Assert.Equal(PurchaseOrderStatus.Open, (await ReadOrder(factory, id)).Status);
        Assert.True(await factory.WithTenantDbAsync(db => db.AuditEvents.AnyAsync(x => x.Action == "purchase-order.approved-by-workflow")));
    }

    [Fact]
    public async Task Cancel_without_downstream_documents_sets_cancelled_and_audits_reason()
    {
        await using var factory = new SalesOrderApiFactory();
        var seed = await factory.SeedAsync();
        var id = await SeedOrder(factory, seed);
        using var client = factory.Client(seed);

        using var response = await Post(client, id, "cancel", "Siparişten vazgeçildi");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(PurchaseOrderStatus.Cancelled, (await ReadOrder(factory, id)).Status);
        Assert.True(await factory.WithTenantDbAsync(db => db.AuditEvents.AnyAsync(x => x.Action == "purchase-order.cancelled" && x.Resource.Contains("Siparişten vazgeçildi"))));
    }
}
