using System.Security.Claims;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

/// <summary>İl ve ilçe tanımları. Okuma her oturum açmış kullanıcıya, yönetim firma yöneticisine açıktır.</summary>
public static class CustomerLocationDefinitionEndpoints
{
    public static void MapCustomerLocationDefinitionEndpoints(this WebApplication app)
    {
        var customerLocationDefinitions = app.MapGroup("/api/location-definitions").WithTags("Tanımlamalar").RequireAuthorization();
        customerLocationDefinitions.MapGet("/", async (TenantDbContext db) =>
        {
            var provinces = await db.CustomerLocationProvinces.AsNoTracking().Where(x => x.IsActive).OrderBy(x => x.Name)
                .Select(x => new CustomerLocationProvinceView(x.Id, x.Name, x.IsActive)).ToListAsync();
            var districts = await db.CustomerLocationDistricts.AsNoTracking().Where(x => x.IsActive && x.Province.IsActive).OrderBy(x => x.Name)
                .Select(x => new CustomerLocationDistrictView(x.Id, x.ProvinceId, x.Name, x.IsActive)).ToListAsync();
            return Results.Ok(new CustomerLocationDefinitionsView(provinces, districts));
        });
        customerLocationDefinitions.MapGet("/provinces", async (TenantDbContext db) =>
            Results.Ok(await db.CustomerLocationProvinces.AsNoTracking().Where(x => x.IsActive).OrderBy(x => x.Name)
                .Select(x => new CustomerLocationProvinceView(x.Id, x.Name, x.IsActive)).ToListAsync()));
        // By province id or by province name (customers store the il as its name); both given must agree. Neither: an empty list.
        // The name is trimmed and compared in the database collation (case-insensitive on SQL Server), as the unique name index.
        customerLocationDefinitions.MapGet("/districts", async (int? provinceId, string? provinceName, TenantDbContext db) =>
        {
            var name = provinceName?.Trim();
            if (provinceId is null && string.IsNullOrEmpty(name)) return Results.Ok(Array.Empty<CustomerLocationDistrictView>());
            var query = db.CustomerLocationDistricts.AsNoTracking().Where(x => x.IsActive && x.Province.IsActive);
            if (provinceId is { } id) query = query.Where(x => x.ProvinceId == id);
            if (!string.IsNullOrEmpty(name)) query = query.Where(x => x.Province.Name == name);
            return Results.Ok(await query.OrderBy(x => x.Name)
                .Select(x => new CustomerLocationDistrictView(x.Id, x.ProvinceId, x.Name, x.IsActive)).ToArrayAsync());
        });
        customerLocationDefinitions.MapGet("/admin", async (ClaimsPrincipal principal, TenantDbContext db) =>
        {
            if (principal.FindFirstValue("role") != "TenantAdmin") return Results.Forbid();
            var provinces = await db.CustomerLocationProvinces.AsNoTracking().OrderBy(x => x.Name)
                .Select(x => new CustomerLocationProvinceView(x.Id, x.Name, x.IsActive)).ToListAsync();
            var districts = await db.CustomerLocationDistricts.AsNoTracking().OrderBy(x => x.Name)
                .Select(x => new CustomerLocationDistrictView(x.Id, x.ProvinceId, x.Name, x.IsActive)).ToListAsync();
            return Results.Ok(new CustomerLocationDefinitionsView(provinces, districts));
        });
        customerLocationDefinitions.MapPost("/provinces", async (CustomerLocationDefinitionWriteRequest body, ClaimsPrincipal principal, TenantDbContext db) =>
        {
            if (principal.FindFirstValue("role") != "TenantAdmin") return Results.Forbid();
            var name = body.Name?.Trim();
            if (string.IsNullOrWhiteSpace(name) || name.Length > 100) return Results.BadRequest(new { error = "İl adı 1–100 karakter olmalıdır." });
            if (await db.CustomerLocationProvinces.AnyAsync(x => x.Name == name)) return Results.Conflict(new { error = "Bu il tanımı zaten kayıtlı." });
            var province = new CustomerLocationProvince { Name = name, IsActive = body.IsActive };
            db.CustomerLocationProvinces.Add(province);
            await db.SaveChangesAsync();
            return Results.Created($"/api/location-definitions/provinces/{province.Id}", new CustomerLocationProvinceView(province.Id, province.Name, province.IsActive));
        });
        customerLocationDefinitions.MapPut("/provinces/{id:int}", async (int id, CustomerLocationDefinitionWriteRequest body, ClaimsPrincipal principal, TenantDbContext db) =>
        {
            if (principal.FindFirstValue("role") != "TenantAdmin") return Results.Forbid();
            var province = await db.CustomerLocationProvinces.SingleOrDefaultAsync(x => x.Id == id);
            if (province is null) return Results.NotFound();
            var name = body.Name?.Trim();
            if (string.IsNullOrWhiteSpace(name) || name.Length > 100) return Results.BadRequest(new { error = "İl adı 1–100 karakter olmalıdır." });
            if (await db.CustomerLocationProvinces.AnyAsync(x => x.Id != id && x.Name == name)) return Results.Conflict(new { error = "Bu il tanımı zaten kayıtlı." });
            province.Name = name;
            province.IsActive = body.IsActive;
            await db.SaveChangesAsync();
            return Results.Ok(new CustomerLocationProvinceView(province.Id, province.Name, province.IsActive));
        });
        customerLocationDefinitions.MapPost("/districts", async (CustomerLocationDefinitionWriteRequest body, ClaimsPrincipal principal, TenantDbContext db) =>
        {
            if (principal.FindFirstValue("role") != "TenantAdmin") return Results.Forbid();
            var name = body.Name?.Trim();
            if (body.ProvinceId is not { } provinceId || string.IsNullOrWhiteSpace(name) || name.Length > 100)
                return Results.BadRequest(new { error = "İlçe için geçerli il ve 1–100 karakterlik ad zorunludur." });
            if (!await db.CustomerLocationProvinces.AnyAsync(x => x.Id == provinceId)) return Results.BadRequest(new { error = "Seçilen il tanımı bulunamadı." });
            if (await db.CustomerLocationDistricts.AnyAsync(x => x.ProvinceId == provinceId && x.Name == name)) return Results.Conflict(new { error = "Bu ilçede aynı ad zaten kayıtlı." });
            var district = new CustomerLocationDistrict { ProvinceId = provinceId, Name = name, IsActive = body.IsActive };
            db.CustomerLocationDistricts.Add(district);
            await db.SaveChangesAsync();
            return Results.Created($"/api/location-definitions/districts/{district.Id}", new CustomerLocationDistrictView(district.Id, district.ProvinceId, district.Name, district.IsActive));
        });
        customerLocationDefinitions.MapPut("/districts/{id:int}", async (int id, CustomerLocationDefinitionWriteRequest body, ClaimsPrincipal principal, TenantDbContext db) =>
        {
            if (principal.FindFirstValue("role") != "TenantAdmin") return Results.Forbid();
            var district = await db.CustomerLocationDistricts.SingleOrDefaultAsync(x => x.Id == id);
            if (district is null) return Results.NotFound();
            var name = body.Name?.Trim();
            if (body.ProvinceId is not { } provinceId || string.IsNullOrWhiteSpace(name) || name.Length > 100)
                return Results.BadRequest(new { error = "İlçe için geçerli il ve 1–100 karakterlik ad zorunludur." });
            if (!await db.CustomerLocationProvinces.AnyAsync(x => x.Id == provinceId)) return Results.BadRequest(new { error = "Seçilen il tanımı bulunamadı." });
            if (await db.CustomerLocationDistricts.AnyAsync(x => x.Id != id && x.ProvinceId == provinceId && x.Name == name)) return Results.Conflict(new { error = "Bu ilçede aynı ad zaten kayıtlı." });
            district.ProvinceId = provinceId;
            district.Name = name;
            district.IsActive = body.IsActive;
            await db.SaveChangesAsync();
            return Results.Ok(new CustomerLocationDistrictView(district.Id, district.ProvinceId, district.Name, district.IsActive));
        });
    }
}
