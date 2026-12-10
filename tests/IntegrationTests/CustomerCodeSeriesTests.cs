using AIERP.Api;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class CustomerCodeSeriesTests
{
    [Fact]
    public async Task Preview_reads_only_its_tenant_and_does_not_reserve_a_code()
    {
        var options = new DbContextOptionsBuilder<TenantDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new TenantDbContext(options);
        var tenant = Guid.NewGuid();
        db.CustomerAccounts.AddRange(
            new CustomerAccount { TenantId = tenant, Code = "120.003", Name = "Own card" },
            new CustomerAccount { TenantId = Guid.NewGuid(), Code = "120.999", Name = "Other tenant card" });
        await db.SaveChangesAsync();
        var codes = await CustomerCodeSeries.ReadCodesAsync(db, tenant, "120", lockForWrite: false, CancellationToken.None);
        Assert.Equal(new[] { "120.003" }, codes);
        Assert.True(CustomerCodeSeries.TrySuggest("120", codes, out var code, out _));
        Assert.Equal("120.004", code);
        Assert.Equal(2, await db.CustomerAccounts.CountAsync());
    }

    [Theory]
    [InlineData("120", "120.01.046", "120.01.045", "1200.01.099", "120.SABLON")]
    [InlineData("120.01", "120.01.046", "120.01.045", "120.02.999", "120.010.099")]
    [InlineData("120.", "120.008", "120.007", "120.01.045", "1200.099")]
    [InlineData("120", "120-010", "120-009", "120-2", "120-NA")]
    [InlineData("120", "120.011", "120.9", "120.010", "1200.099")]
    [InlineData("120", "120.1000", "120.999", "120.001", "1200.099")]
    [InlineData("120", "120.001", "1200.099", "120.NA", "120")]
    [InlineData("STK_", "STK_010", "STK_009", "STKX999", "STK_01_045")]
    public void Picks_numeric_maximum_plus_one_and_preserves_the_series(string prefix, string expected, params string[] existing)
    {
        Assert.True(CustomerCodeSeries.TrySuggest(prefix, existing, out var code, out var error));
        Assert.Equal(expected, code);
        Assert.Null(error);
    }

    [Fact]
    public void Requests_exact_prefix_when_codes_belong_to_multiple_series()
    {
        Assert.False(CustomerCodeSeries.TrySuggest("120", ["120.01.045", "120.02.018"], out _, out var error));
        Assert.Equal(CustomerCodeSeries.AmbiguousSeries, error);
    }

    [Theory]
    [InlineData(null)]
    [InlineData(" ")]
    [InlineData("120..01")]
    [InlineData("120%")]
    [InlineData("12 0")]
    public void Rejects_invalid_series_prefix(string? prefix) => Assert.False(CustomerCodeSeries.TryNormalize(prefix, out _));
}
