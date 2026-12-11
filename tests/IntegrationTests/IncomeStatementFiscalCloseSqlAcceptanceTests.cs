using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class IncomeStatementFiscalCloseSqlAcceptanceTests
{
    [SqlServerAcceptanceFact]
    public async Task Income_statement_preserves_period_result_after_close_and_retains_ordinary_reversals_and_tenant_scope()
    {
        var server = Environment.GetEnvironmentVariable("AIERP_REPORT_TEST_SQL_CONNECTION_STRING")!;
        var disposable = new SqlConnectionStringBuilder(server)
        {
            InitialCatalog = $"AIERP_IncomeCloseTest_{Guid.NewGuid():N}",
            AttachDBFilename = ""
        }.ConnectionString;
        var options = new DbContextOptionsBuilder<TenantDbContext>().UseSqlServer(disposable).Options;
        await using var seed = new TenantDbContext(options);
        var created = false;
        try
        {
            created = await seed.Database.EnsureCreatedAsync();
            Assert.True(created);
            var tenantA = new Tenant { Id = Guid.NewGuid(), Name = "Income close A", Slug = "income-close-a", BaseCurrencyCode = "TRY" };
            var tenantB = new Tenant { Id = Guid.NewGuid(), Name = "Income close B", Slug = "income-close-b", BaseCurrencyCode = "TRY" };
            seed.Tenants.AddRange(tenantA, tenantB);
            var a = AddAccounts(seed, tenantA.Id);
            var b = AddAccounts(seed, tenantB.Id);
            await seed.SaveChangesAsync();

            var from = new DateOnly(2026, 1, 1);
            var to = new DateOnly(2026, 12, 31);
            AddJournal(seed, tenantA.Id, from.AddDays(1), "A-sales", a.Cash, a.Revenue, 120m);
            AddJournal(seed, tenantA.Id, from.AddDays(2), "A-expense", a.Expense, a.Cash, 30m);
            var adjustment = AddJournal(seed, tenantA.Id, from.AddDays(3), "A-ordinary-adjustment", a.Cash, a.Revenue, 40m);
            AddJournal(seed, tenantA.Id, from.AddDays(4), "A-ordinary-reversal", a.Revenue, a.Cash, 40m,
                JournalReversalRules.ReversalSourceType, adjustment);
            AddJournal(seed, tenantB.Id, from.AddDays(1), "B-sales", b.Cash, b.Revenue, 500m);
            AddJournal(seed, tenantB.Id, from.AddDays(2), "B-expense", b.Expense, b.Cash, 100m);
            await seed.SaveChangesAsync();

            var builder = WebApplication.CreateBuilder();
            builder.WebHost.UseTestServer();
            builder.Services.AddDbContext<TenantDbContext>(db => db.UseSqlServer(disposable));
            builder.Services.AddAuthentication("report-test").AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("report-test", _ => { });
            builder.Services.AddAuthorization();
            await using var app = builder.Build();
            app.UseAuthentication();
            app.UseAuthorization();
            var ledger = app.MapGroup("/api/finance/general-ledger").RequireAuthorization();
            ledger.MapBalanceSheetEndpoint();
            ledger.MapFiscalYearCloseEndpoints();
            ledger.MapTrialBalanceEndpoint();
            await app.StartAsync();

            using var client = app.GetTestClient();
            client.DefaultRequestHeaders.Add("X-Test-Role", "TenantAdmin");
            client.DefaultRequestHeaders.Add("X-Test-Tenant", tenantA.Id.ToString("D"));
            var dates = $"from={from:yyyy-MM-dd}&to={to:yyyy-MM-dd}";
            const string incomeRoute = "/api/finance/general-ledger/financial-statements/income-statement";
            var before = (await Get(client, $"{incomeRoute}?{dates}")).GetProperty("totals");
            Assert.Equal(120m, Money(before, "revenue"));
            Assert.Equal(30m, Money(before, "expenses"));
            Assert.Equal(90m, Money(before, "netIncome"));

            using var close = await client.PostAsJsonAsync("/api/finance/general-ledger/fiscal-year-close", new { fromDate = from, toDate = to, retainedEarningsAccountId = a.Retained });
            Assert.Equal(HttpStatusCode.Created, close.StatusCode);

            var balance = await Get(client, $"/api/finance/general-ledger/financial-statements/balance-sheet?asOfDate={to:yyyy-MM-dd}");
            Assert.True(balance.GetProperty("isBalanced").GetBoolean());
            Assert.Equal(90m, Money(balance.GetProperty("totals"), "equity"));
            Assert.Equal(0m, Money(balance.GetProperty("totals"), "cumulativeResult"));
            var trial = await Get(client, $"/api/finance/general-ledger/trial-balance?{dates}");
            var revenueRow = Assert.Single(trial.GetProperty("accounts").EnumerateArray(), row => row.GetProperty("accountId").GetString() == a.Revenue.ToString("D"));
            Assert.Equal(0m, Money(revenueRow, "balanceDebit"));
            Assert.Equal(0m, Money(revenueRow, "balanceCredit"));
            Assert.Equal(160m, Money(revenueRow, "debit"));
            Assert.Equal(160m, Money(revenueRow, "credit"));

            var system = await seed.JournalEntries.AsNoTracking().Where(x => x.TenantId == tenantA.Id &&
                (x.SourceType == "FiscalYearClose" || x.SourceType == "FiscalYearOpening")).Include(x => x.Lines).ToListAsync();
            var closing = Assert.Single(system, x => x.SourceType == "FiscalYearClose");
            var opening = Assert.Single(system, x => x.SourceType == "FiscalYearOpening");
            Assert.Equal(to, closing.EntryDate);
            Assert.Equal(to.AddDays(1), opening.EntryDate);
            Assert.Equal(90m, Assert.Single(closing.Lines, x => x.AccountId == a.Retained).Credit);
            Assert.DoesNotContain(opening.Lines, x => x.AccountId == a.Revenue || x.AccountId == a.Expense);

            var after = (await Get(client, $"{incomeRoute}?{dates}")).GetProperty("totals");
            Assert.True(Money(after, "netIncome") == 90m, $"Income statement after actual fiscal close and unchanged balance-sheet/trial-balance checks: {after}");
            Assert.Equal(120m, Money(after, "revenue"));
            Assert.Equal(30m, Money(after, "expenses"));
            Assert.Equal(90m, Money(after, "netIncome"));
            var nextDay = to.AddDays(1);
            var next = (await Get(client, $"{incomeRoute}?from={nextDay:yyyy-MM-dd}&to={nextDay:yyyy-MM-dd}")).GetProperty("totals");
            Assert.Equal(0m, Money(next, "netIncome"));

            client.DefaultRequestHeaders.Remove("X-Test-Tenant");
            client.DefaultRequestHeaders.Add("X-Test-Tenant", tenantB.Id.ToString("D"));
            var other = (await Get(client, $"{incomeRoute}?{dates}")).GetProperty("totals");
            Assert.Equal(500m, Money(other, "revenue"));
            Assert.Equal(100m, Money(other, "expenses"));
            Assert.Equal(400m, Money(other, "netIncome"));
        }
        finally
        {
            if (created) await seed.Database.EnsureDeletedAsync();
        }
    }

    private static (Guid Cash, Guid Revenue, Guid Expense, Guid Retained) AddAccounts(TenantDbContext db, Guid tenantId)
    {
        LedgerAccount Add(string code, string label, LedgerAccountStatementSection section)
        {
            var account = new LedgerAccount { TenantId = tenantId, Code = code, Name = label, StatementSection = section, IsActive = true };
            db.LedgerAccounts.Add(account);
            return account;
        }
        return (Add("100", "Cash", LedgerAccountStatementSection.Asset).Id,
            Add("600", "Revenue", LedgerAccountStatementSection.Revenue).Id,
            Add("760", "Expense", LedgerAccountStatementSection.Expense).Id,
            Add("570", "Retained", LedgerAccountStatementSection.Equity).Id);
    }

    private static Guid AddJournal(TenantDbContext db, Guid tenantId, DateOnly date, string code, Guid debit, Guid credit, decimal amount,
        string source = JournalReversalRules.ManualSourceType, Guid? sourceId = null)
    {
        var entry = new JournalEntry { TenantId = tenantId, EntryDate = date, Code = code, Description = code, SourceType = source, SourceId = sourceId ?? Guid.NewGuid() };
        entry.Lines.Add(new JournalEntryLine { TenantId = tenantId, JournalEntryId = entry.Id, AccountId = debit, LineNumber = 1, Description = code, Debit = amount });
        entry.Lines.Add(new JournalEntryLine { TenantId = tenantId, JournalEntryId = entry.Id, AccountId = credit, LineNumber = 2, Description = code, Credit = amount });
        db.JournalEntries.Add(entry);
        return entry.Id;
    }

    private static async Task<JsonElement> Get(HttpClient client, string route)
    {
        using var response = await client.GetAsync(route);
        var json = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, json);
        return JsonSerializer.Deserialize<JsonElement>(json);
    }

    private static decimal Money(JsonElement item, string property) => item.GetProperty(property).GetDecimal();
}

