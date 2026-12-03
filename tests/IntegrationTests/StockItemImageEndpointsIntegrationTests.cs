using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using AIERP.Api;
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

public sealed class StockItemImageEndpointsIntegrationTests
{
    private static readonly Guid TenantId = Guid.NewGuid();
    private static readonly Guid ItemId = Guid.NewGuid();

    [Fact]
    public async Task Upload_uses_magic_bytes_and_tenant_scoped_authorized_file_content()
    {
        var root = Path.Combine(Path.GetTempPath(), "nexora-stock-images-" + Guid.NewGuid().ToString("N"));
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Configuration["StockImages:RootPath"] = root;
        var databaseName = "stock-images-" + Guid.NewGuid();
        builder.Services.AddDbContext<TenantDbContext>(o => o.UseInMemoryDatabase(databaseName));
        builder.Services.AddAuthentication("report-test").AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("report-test", _ => { });
        builder.Services.AddAuthorization();
        await using var app = builder.Build();
        app.UseAuthentication(); app.UseAuthorization();
        app.MapGroup("/api/stock/items").RequireAuthorization().MapStockItemImageEndpoints();
        await app.StartAsync();
        try
        {
            await using (var scope = app.Services.CreateAsyncScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
                await db.Database.EnsureCreatedAsync();
                db.Tenants.Add(new Tenant { Id = TenantId, Name = "Fixture" });
                db.StockItems.Add(new StockItem { Id = ItemId, TenantId = TenantId, Code = "IMG-1", Name = "Görselli ürün" });
                await db.SaveChangesAsync();
            }

            using var client = app.GetTestClient();
            client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantId.ToString());
            using var form = new MultipartFormDataContent();
            var jpeg = new ByteArrayContent([0xff, 0xd8, 0xff, 0x00]);
            jpeg.Headers.ContentType = new MediaTypeHeaderValue("text/plain");
            form.Add(jpeg, "file", "looks-like-text.txt");
            var uploaded = await client.PostAsync($"/api/stock/items/{ItemId}/images", form);
            Assert.Equal(HttpStatusCode.Created, uploaded.StatusCode);
            var image = await uploaded.Content.ReadFromJsonAsync<StockItemImageView>();
            Assert.NotNull(image);
            Assert.True(image.IsMain);
            Assert.Equal("image/jpeg", image.ContentType);
            var content = await client.GetAsync($"/api/stock/items/{ItemId}/images/{image.Id}/content");
            Assert.Equal("image/jpeg", content.Content.Headers.ContentType?.MediaType);
            Assert.Equal(new byte[] { 0xff, 0xd8, 0xff, 0x00 }, await content.Content.ReadAsByteArrayAsync());

            // Ana resim denetim kaydı, diğer resim işlemleri gibi stok kodunu kaynak olarak yazar.
            Assert.Equal(HttpStatusCode.OK, (await client.PutAsync($"/api/stock/items/{ItemId}/images/{image.Id}/main", null)).StatusCode);
            await using (var scope = app.Services.CreateAsyncScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
                var audit = await db.AuditEvents.SingleAsync(x => x.Action == "stock-item.image-main-set");
                Assert.Equal("IMG-1", audit.Resource);
            }

            using var invalid = new MultipartFormDataContent();
            invalid.Add(new ByteArrayContent("not an image"u8.ToArray()), "file", "valid.png");
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync($"/api/stock/items/{ItemId}/images", invalid)).StatusCode);

            using var otherTenant = app.GetTestClient();
            otherTenant.DefaultRequestHeaders.Add("X-Test-Tenant", Guid.NewGuid().ToString());
            Assert.Equal(HttpStatusCode.NotFound, (await otherTenant.GetAsync($"/api/stock/items/{ItemId}/images/{image.Id}/content")).StatusCode);
        }
        finally
        {
            await app.StopAsync();
            if (Directory.Exists(root)) Directory.Delete(root, recursive: true);
        }
    }
}
