using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;
using Xunit;
using Xunit.Abstractions;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class TenantBudgetActualSqlAcceptanceTests(ITestOutputHelper output)
{
    [SqlServerAcceptanceFact]
    public async Task Budget_actuals_compare_only_planned_account_months_and_ignore_fiscal_close()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("BudgetActual");
        var tenantId = harness.TenantId;
        output.WriteLine($"Synthetic fixture: {harness.Suffix}|{tenantId:N}");
        var approverId = Guid.NewGuid();
        await using (var platform = harness.NewPlatformDb())
        {
            platform.Users.Add(new AppUser { Id = approverId, Email = $"budget-reviewer-{harness.Suffix}@example.invalid",
                DisplayName = "Synthetic budget reviewer", PasswordHash = "test" });
            platform.TenantMemberships.Add(new TenantMembership { TenantId = tenantId, UserId = approverId, Role = "TenantAdmin" });
            await platform.SaveChangesAsync();
        }
        var cash = FiscalCloseRouteSqlAcceptanceHarness.Account(tenantId, "100", "Cash", LedgerAccountStatementSection.Asset);
        var revenue = FiscalCloseRouteSqlAcceptanceHarness.Account(tenantId, "600", "Revenue", LedgerAccountStatementSection.Revenue);
        var expense = FiscalCloseRouteSqlAcceptanceHarness.Account(tenantId, "760", "Expense", LedgerAccountStatementSection.Expense);
        var equity = FiscalCloseRouteSqlAcceptanceHarness.Account(tenantId, "570", "Retained earnings", LedgerAccountStatementSection.Equity);
        var start = new DateOnly(2026, 1, 1);
        var december = new DateOnly(2026, 12, 1);
        var last = new DateOnly(2026, 12, 31);
        await using (var db = harness.NewTenantDb())
        {
            db.Tenants.Add(harness.Tenant);
            db.LedgerAccounts.AddRange(cash, revenue, expense, equity);
            var adjustment = FiscalCloseRouteSqlAcceptanceHarness.BalancedEntry(tenantId, "B-DEC-ADJ", december.AddDays(5), expense, cash, 20m);
            var reversal = FiscalCloseRouteSqlAcceptanceHarness.BalancedEntry(tenantId, "B-DEC-REV", december.AddDays(6), cash, expense, 20m);
            reversal.SourceType = JournalReversalRules.ReversalSourceType;
            reversal.SourceId = adjustment.Id;
            db.JournalEntries.AddRange(
                FiscalCloseRouteSqlAcceptanceHarness.BalancedEntry(tenantId, "B-DEC-SALES", december.AddDays(1), cash, revenue, 800m),
                FiscalCloseRouteSqlAcceptanceHarness.BalancedEntry(tenantId, "B-DEC-EXP", december.AddDays(2), expense, cash, 150m),
                FiscalCloseRouteSqlAcceptanceHarness.BalancedEntry(tenantId, "B-NOV-EXP", december.AddDays(-1), expense, cash, 90m),
                FiscalCloseRouteSqlAcceptanceHarness.BalancedEntry(tenantId, "B-DEC-OVERRUN", december.AddDays(4), expense, cash, 50m),
                adjustment, reversal);
            await db.SaveChangesAsync();
        }
        harness.StartApi();
        using var approver = harness.ClientFor(approverId);
        var creator = harness.Client;
        const string listRoute = "/api/finance/budgets/";
        var created = await Request(creator, HttpMethod.Post, listRoute, HttpStatusCode.Created, Payload("Synthetic December budget", 1000m, 400m, 0));
        var id = created.GetProperty("plan").GetProperty("id").GetGuid();
        var route = listRoute + id.ToString("D");
        Assert.Equal("Draft", created.GetProperty("plan").GetProperty("status").GetString());
        Assert.Equal(1, created.GetProperty("plan").GetProperty("revision").GetInt32());

        await Request(creator, HttpMethod.Put, route, HttpStatusCode.Conflict, Payload("Stale synthetic update", 1000m, 500m, 0));
        var updated = await Request(creator, HttpMethod.Put, route, HttpStatusCode.OK, Payload("Synthetic December budget v2", 1000m, 500m, 1));
        Assert.Equal(2, updated.GetProperty("plan").GetProperty("revision").GetInt32());
        await Request(creator, HttpMethod.Post, route + "/approve", HttpStatusCode.Conflict);
        var approved = await Request(approver, HttpMethod.Post, route + "/approve", HttpStatusCode.OK);
        var approvedPlan = approved.GetProperty("plan");
        Assert.Equal(3, approvedPlan.GetProperty("revision").GetInt32());
        Assert.Equal("Approved", approvedPlan.GetProperty("status").GetString());
        Assert.Equal(approverId, approvedPlan.GetProperty("approvedByUserId").GetGuid());
        await Request(creator, HttpMethod.Put, route, HttpStatusCode.Conflict, Payload("Immutable", 1000m, 500m, 3));

        var before = await ReadComparable();
        await harness.CloseAsync(start, last, equity.Id);
        await using (var db = harness.NewTenantDb())
        {
            var closing = await db.JournalEntries.AsNoTracking().Include(e => e.Lines)
                .SingleAsync(e => e.TenantId == tenantId && e.SourceType == "FiscalYearClose");
            Assert.Equal(last, closing.EntryDate);
            Assert.Equal(510m, closing.Lines.Single(l => l.AccountId == equity.Id).Credit);
        }
        var after = await ReadComparable();
        var novemberLedger = await Request(creator, HttpMethod.Get,
            "/api/finance/general-ledger/trial-balance?from=2026-11-01&to=2026-11-30", HttpStatusCode.OK);
        var novemberExpense = Assert.Single(novemberLedger.GetProperty("accounts").EnumerateArray(),
            row => row.GetProperty("accountId").GetGuid() == expense.Id);
        Assert.Equal(90m, novemberExpense.GetProperty("balanceDebit").GetDecimal());

        // December 800 revenue + (150 expense + 50 expense + 20 adjustment - 20 ordinary reversal) = 1,000.
        // The same expense account's November 90 affects the real fiscal close but has no plan row.
        // The resulting expense variance is 200 - 500 = -300, revenue 800 - 1000 = -200.
        var expected = new Totals(1500m, 1000m, 1000m, 1000m, -500m, 800m, -200m, 200m, -300m);
        Assert.True(before == expected && after == expected,
            $"Budget list/detail/assistant expected {expected}; before actual fiscal close {before}; after actual fiscal close {after}.");

        object Payload(string name, decimal plannedRevenue, decimal plannedExpense, int revision) => new
        {
            name, fiscalYear = start.Year, currencyCode = "TRY", revision, lines = new[]
            {
                new { accountId = revenue.Id, periodStart = december, plannedAmount = plannedRevenue },
                new { accountId = expense.Id, periodStart = december, plannedAmount = plannedExpense }
            }
        };

        async Task<Totals> ReadComparable()
        {
            var list = Assert.Single((await Request(creator, HttpMethod.Get, listRoute, HttpStatusCode.OK)).EnumerateArray());
            var detail = await Request(creator, HttpMethod.Get, route, HttpStatusCode.OK);
            var assistant = Assert.Single((await Request(creator, HttpMethod.Get, listRoute + "assistant-summary?term=Synthetic%20December", HttpStatusCode.OK))
                .GetProperty("items").EnumerateArray());
            var lines = detail.GetProperty("lines").EnumerateArray().ToArray();
            Assert.Equal(2, lines.Length);
            Assert.All(lines, line => Assert.Equal("2026-12-01", line.GetProperty("periodStart").GetString()));
            var revenueLine = lines.Single(x => x.GetProperty("accountId").GetGuid() == revenue.Id);
            var expenseLine = lines.Single(x => x.GetProperty("accountId").GetGuid() == expense.Id);
            return new Totals(list.GetProperty("plannedTotal").GetDecimal(), list.GetProperty("actualTotal").GetDecimal(),
                detail.GetProperty("plan").GetProperty("actualTotal").GetDecimal(), assistant.GetProperty("actualTotal").GetDecimal(),
                assistant.GetProperty("varianceTotal").GetDecimal(), revenueLine.GetProperty("actualAmount").GetDecimal(),
                revenueLine.GetProperty("variance").GetDecimal(), expenseLine.GetProperty("actualAmount").GetDecimal(),
                expenseLine.GetProperty("variance").GetDecimal());
        }
    }

    private static async Task<JsonElement> Request(HttpClient client, HttpMethod method, string route, HttpStatusCode status, object? body = null)
    {
        using var request = new HttpRequestMessage(method, route);
        if (body is not null) request.Content = JsonContent.Create(body);
        using var result = await client.SendAsync(request);
        var text = await result.Content.ReadAsStringAsync();
        Assert.True(result.StatusCode == status, $"{method} {route}: expected {status}, got {result.StatusCode}: {text}");
        return JsonSerializer.Deserialize<JsonElement>(text);
    }

    private sealed record Totals(decimal Planned, decimal ListActual, decimal DetailActual, decimal AssistantActual, decimal AssistantVariance,
        decimal RevenueActual, decimal RevenueVariance, decimal ExpenseActual, decimal ExpenseVariance);
}