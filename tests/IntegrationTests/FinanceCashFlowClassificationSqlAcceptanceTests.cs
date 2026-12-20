using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class FinanceCashFlowClassificationSqlAcceptanceTests
{
    [SqlServerAcceptanceFact]
    public async Task Only_original_can_reclassify_linked_pair_and_reversal_request_writes_nothing()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("CashFlowClass");
        var tenantId = harness.TenantId;
        var account = new FinancialAccount { TenantId = tenantId, Code = "CASH-QA", Name = "Synthetic cash", Type = FinancialAccountType.Cash, CurrencyCode = "TRY" };
        var otherAccount = new FinancialAccount { TenantId = tenantId, Code = "CASH-QA-2", Name = "Synthetic other cash", Type = FinancialAccountType.Cash, CurrencyCode = "TRY" };
        var documentDate = new DateOnly(2026, 12, 10);
        var original = new FinancialAccountTransaction
        {
            TenantId = tenantId, FinancialAccount = account, FinancialAccountId = account.Id, TransactionDate = documentDate,
            Direction = FinancialDirection.Inflow, CashFlowCategory = CashFlowCategory.Operating, Amount = 100m, CurrencyCode = "TRY", Description = "Synthetic original"
        };
        var reversal = new FinancialAccountTransaction
        {
            TenantId = tenantId, FinancialAccount = account, FinancialAccountId = account.Id, TransactionDate = documentDate.AddDays(1),
            Direction = FinancialDirection.Outflow, CashFlowCategory = CashFlowCategory.Operating, Amount = 100m, CurrencyCode = "TRY", Description = "Synthetic reversal",
            ReversalOf = original, ReversalOfId = original.Id
        };
        await using (var db = harness.NewTenantDb())
        {
            db.Tenants.Add(harness.Tenant);
            db.FinancialAccounts.AddRange(account, otherAccount);
            db.FinancialAccountTransactions.AddRange(original, reversal);
            await db.SaveChangesAsync();
        }

        harness.StartApi();
        using (var edit = await Change(account.Id, original.Id, CashFlowCategory.Investing))
        {
            Assert.Equal(HttpStatusCode.OK, edit.StatusCode);
            Assert.True((await edit.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("reversalUpdated").GetBoolean());
        }
        await AssertPairAsync();

        using var rejected = await Change(account.Id, reversal.Id, CashFlowCategory.Financing);
        Assert.Equal(HttpStatusCode.Conflict, rejected.StatusCode);
        Assert.Contains("asıl hareket üzerinden", (await rejected.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
        using var wrongAccount = await Change(otherAccount.Id, original.Id, CashFlowCategory.Financing);
        Assert.Equal(HttpStatusCode.NotFound, wrongAccount.StatusCode);
        await AssertPairAsync();

        var statement = await harness.Client.GetFromJsonAsync<JsonElement>($"/api/finance/accounts/{account.Id:D}");
        var rows = statement.GetProperty("transactions").EnumerateArray().ToDictionary(row => row.GetProperty("id").GetGuid());
        Assert.True(rows[original.Id].GetProperty("canChangeCashFlow").GetBoolean());
        Assert.False(rows[reversal.Id].GetProperty("canChangeCashFlow").GetBoolean());

        Task<HttpResponseMessage> Change(Guid accountId, Guid movementId, CashFlowCategory cashFlowCategory) =>
            harness.Client.PostAsJsonAsync($"/api/finance/accounts/{accountId:D}/transactions/{movementId:D}/cash-flow-category", new { cashFlowCategory });

        async Task AssertPairAsync()
        {
            await using var db = harness.NewTenantDb();
            var rows = await db.FinancialAccountTransactions.AsNoTracking()
                .Where(x => x.TenantId == tenantId && x.FinancialAccountId == account.Id).ToDictionaryAsync(x => x.Id);
            Assert.Equal(2, rows.Count);
            Assert.Equal((CashFlowCategory.Investing, documentDate, 100m, FinancialDirection.Inflow, (Guid?)null),
                (rows[original.Id].CashFlowCategory, rows[original.Id].TransactionDate, rows[original.Id].Amount, rows[original.Id].Direction, rows[original.Id].ReversalOfId));
            Assert.Equal((CashFlowCategory.Investing, documentDate.AddDays(1), 100m, FinancialDirection.Outflow, (Guid?)original.Id),
                (rows[reversal.Id].CashFlowCategory, rows[reversal.Id].TransactionDate, rows[reversal.Id].Amount, rows[reversal.Id].Direction, rows[reversal.Id].ReversalOfId));
            var audit = await db.AuditEvents.SingleAsync(x => x.TenantId == tenantId && x.Action == "financial-account.cash-flow-classified");
            Assert.Equal($"{original.Id:N}:{CashFlowCategory.Investing}", audit.Resource);
        }
    }
}
