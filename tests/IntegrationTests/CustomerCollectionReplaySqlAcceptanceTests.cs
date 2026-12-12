using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static AIERP.Api.IntegrationTests.FiscalCloseRouteSqlAcceptanceHarness;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class CustomerCollectionReplaySqlAcceptanceTests
{
    [SqlServerAcceptanceFact]
    public async Task Invoice_collection_replays_only_the_same_normalized_command_without_new_postings()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("CustomerCollectionReplay");
        var tenantId = harness.TenantId;
        var otherCompany = await harness.AddCompanyAsync();
        var date = DateOnly.FromDateTime(DateTime.UtcNow);
        var buyer = new CustomerAccount { TenantId = tenantId, Code = "QA-BUYER", Name = "Synthetic buyer", Type = CounterpartyType.Customer };
        var invoice = Invoice("SI-REPLAY");
        var otherInvoice = Invoice("SI-OTHER");
        var bank = Bank("QA-BANK");
        var otherBank = Bank("QA-BANK-2");
        var receivable = Account(tenantId, "120", "Customer receivable", LedgerAccountStatementSection.Asset);
        var ledgerBank = Account(tenantId, "102", "Bank account", LedgerAccountStatementSection.Asset);

        await using var db = harness.NewTenantDb();
        db.Tenants.Add(harness.Tenant);
        db.CustomerAccounts.Add(buyer);
        db.SalesInvoices.AddRange(invoice, otherInvoice);
        db.FinancialAccounts.AddRange(bank, otherBank);
        db.LedgerAccounts.AddRange(receivable, ledgerBank);
        db.LedgerAccountMappings.AddRange(
            new LedgerAccountMapping { TenantId = tenantId, MappingKey = LedgerMappingKeys.SalesReceivable, AccountId = receivable.Id },
            new LedgerAccountMapping { TenantId = tenantId, MappingKey = LedgerMappingKeys.FinancialAccountPrefix + bank.Id.ToString("D"), AccountId = ledgerBank.Id });
        await db.SaveChangesAsync();
        harness.StartApi();

        var request = new CustomerCollectionWriteRequest(Guid.NewGuid(), date, 25m, " Bank transfer ", "   ", bank.Id);
        var initial = await Post(harness.Client, invoice.Id, request, HttpStatusCode.Created);
        var collectionId = initial.GetProperty("id").GetGuid();
        Assert.Equal(25m, initial.GetProperty("amount").GetDecimal());
        Assert.Equal("TRY", initial.GetProperty("currencyCode").GetString());
        var replay = await Post(harness.Client, invoice.Id, request with
        {
            Amount = 25.00m, PaymentMethod = "Bank transfer", Reference = null
        }, HttpStatusCode.OK);
        Assert.Equal(collectionId, replay.GetProperty("id").GetGuid());

        foreach (var different in new[]
        {
            request with { Amount = 24m },
            request with { FinancialAccountId = otherBank.Id },
            request with { PaymentMethod = "Card", FinancialAccountId = null },
            request with { CollectionDate = date.AddDays(-1) },
            request with { Reference = "Different bank reference" }
        })
        {
            var conflict = await Post(harness.Client, invoice.Id, different, HttpStatusCode.Conflict);
            Assert.Equal("customer_collection_request_conflict", conflict.GetProperty("code").GetString());
        }
        var crossInvoice = await Post(harness.Client, otherInvoice.Id, request, HttpStatusCode.Conflict);
        Assert.Equal("customer_collection_request_conflict", crossInvoice.GetProperty("code").GetString());
        using var foreignClient = harness.ClientFor(otherCompany.UserId, otherCompany.TenantId);
        using var foreignResponse = await foreignClient.PostAsJsonAsync($"/api/sales/invoices/{invoice.Id}/collections", request);
        Assert.Equal(HttpStatusCode.NotFound, foreignResponse.StatusCode);

        // The original command remains replayable even if this account is now disabled for new payments.
        bank.IsActive = false;
        await db.SaveChangesAsync();
        Assert.Equal(collectionId, (await Post(harness.Client, invoice.Id, request, HttpStatusCode.OK)).GetProperty("id").GetGuid());

        var collection = await db.CustomerCollections.AsNoTracking().SingleAsync();
        Assert.Equal(collectionId, collection.Id);
        Assert.Null(collection.Reference);
        Assert.Equal(2, await db.SalesInvoices.AsNoTracking().CountAsync());
        var allocation = await db.CustomerCollectionAllocations.AsNoTracking().SingleAsync();
        Assert.Equal(invoice.Id, allocation.SalesInvoiceId);
        Assert.Equal(25m, allocation.Amount);
        var bankMovement = await db.FinancialAccountTransactions.AsNoTracking().SingleAsync();
        Assert.Equal(bank.Id, bankMovement.FinancialAccountId);
        Assert.Equal(25m, bankMovement.Amount);
        var ledgerMovement = await db.CustomerLedgerEntries.AsNoTracking().SingleAsync();
        Assert.Equal(collectionId, ledgerMovement.CustomerCollectionId);
        Assert.Equal(CustomerLedgerDirection.Credit, ledgerMovement.Direction);
        Assert.Equal(25m, ledgerMovement.Amount);
        var journal = await db.JournalEntries.AsNoTracking().SingleAsync();
        Assert.Equal(collectionId, journal.SourceId);
        Assert.Equal("CustomerCollection", journal.SourceType);
        Assert.Single(await db.AuditEvents.Where(x => x.Action == "customer-collection.posted").ToListAsync());

        SalesInvoice Invoice(string code) => new()
        {
            TenantId = tenantId, CustomerId = buyer.Id, Customer = buyer, Code = code,
            InvoiceDate = date.AddDays(-3), CurrencyCode = "TRY", Status = SalesInvoiceStatus.Posted,
            Subtotal = 100m, GrandTotal = 100m
        };
        FinancialAccount Bank(string code) => new()
        {
            TenantId = tenantId, Code = code, Name = code, Type = FinancialAccountType.Bank, IsActive = true, CurrencyCode = "TRY"
        };
    }

    private static async Task<JsonElement> Post(HttpClient client, Guid invoiceId, CustomerCollectionWriteRequest body,
        HttpStatusCode expected)
    {
        using var response = await client.PostAsJsonAsync($"/api/sales/invoices/{invoiceId}/collections", body);
        var raw = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == expected, $"Expected HTTP {(int)expected}, got {(int)response.StatusCode}: {raw}");
        using var json = JsonDocument.Parse(raw);
        return json.RootElement.Clone();
    }
}
