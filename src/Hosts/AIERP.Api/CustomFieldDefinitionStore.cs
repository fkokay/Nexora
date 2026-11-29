using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

internal interface IDefinitionStore
{
    Task<(int Active, int Inactive)> GetCountsAsync(Guid tenantId, CancellationToken ct);
    Task<IReadOnlyList<ICustomFieldDefinition>> ListAsync(Guid tenantId, bool includeInactive, CancellationToken ct);
    Task<ICustomFieldDefinition?> FindAsync(Guid tenantId, Guid id, CancellationToken ct);
    Task<int> CountAsync(Guid tenantId, CancellationToken ct);
    Task<string[]> GetCodesAsync(Guid tenantId, CancellationToken ct);
    Task<IReadOnlyList<ICustomFieldDefinition>> ListTenantAsync(Guid tenantId, CancellationToken ct);
    Task<IReadOnlyList<ICustomFieldRevision>> HistoryAsync(Guid tenantId, Guid definitionId, CancellationToken ct);
    Task<ICustomFieldRevision?> FindRevisionAsync(Guid tenantId, Guid definitionId, int version, CancellationToken ct);
    ICustomFieldDefinition CreateDefinition(Guid tenantId, string code);
    void AddDefinition(ICustomFieldDefinition definition);
    ICustomFieldRevision CreateRevision(ICustomFieldDefinition definition, Guid? userId, string changeKind);
    void AddRevision(ICustomFieldRevision revision);
}

internal sealed class DefinitionStore<TDefinition, TRevision>(TenantDbContext db) : IDefinitionStore
    where TDefinition : class, ICustomFieldDefinition, new()
    where TRevision : class, ICustomFieldRevision, new()
{
    public async Task<(int Active, int Inactive)> GetCountsAsync(Guid tenantId, CancellationToken ct)
    {
        var query = db.Set<TDefinition>().Where(x => x.TenantId == tenantId);
        var active = await query.CountAsync(x => x.IsActive, ct);
        var inactive = await query.CountAsync(x => !x.IsActive, ct);
        return (active, inactive);
    }

    public async Task<IReadOnlyList<ICustomFieldDefinition>> ListAsync(Guid tenantId, bool includeInactive, CancellationToken ct)
    {
        var query = db.Set<TDefinition>().Where(x => x.TenantId == tenantId);
        if (!includeInactive) query = query.Where(x => x.IsActive);
        var rows = await query.OrderBy(x => x.SortOrder).ThenBy(x => x.Label).ToListAsync(ct);
        return rows;
    }

    public async Task<ICustomFieldDefinition?> FindAsync(Guid tenantId, Guid id, CancellationToken ct) =>
        await db.Set<TDefinition>().FirstOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);

    public Task<int> CountAsync(Guid tenantId, CancellationToken ct) =>
        db.Set<TDefinition>().CountAsync(x => x.TenantId == tenantId, ct);

    public Task<string[]> GetCodesAsync(Guid tenantId, CancellationToken ct) =>
        db.Set<TDefinition>().Where(x => x.TenantId == tenantId).Select(x => x.Code).ToArrayAsync(ct);

    public async Task<IReadOnlyList<ICustomFieldDefinition>> ListTenantAsync(Guid tenantId, CancellationToken ct)
    {
        var rows = await db.Set<TDefinition>().Where(x => x.TenantId == tenantId).ToListAsync(ct);
        return rows;
    }

    public async Task<IReadOnlyList<ICustomFieldRevision>> HistoryAsync(Guid tenantId, Guid definitionId, CancellationToken ct)
    {
        var rows = await db.Set<TRevision>()
            .Where(x => x.TenantId == tenantId && x.DefinitionId == definitionId)
            .OrderByDescending(x => x.Version).ToListAsync(ct);
        return rows;
    }

    public async Task<ICustomFieldRevision?> FindRevisionAsync(Guid tenantId, Guid definitionId, int version, CancellationToken ct) =>
        await db.Set<TRevision>().FirstOrDefaultAsync(x => x.TenantId == tenantId && x.DefinitionId == definitionId && x.Version == version, ct);

    public ICustomFieldDefinition CreateDefinition(Guid tenantId, string code) => new TDefinition { TenantId = tenantId, Code = code };
    public void AddDefinition(ICustomFieldDefinition definition) => db.Set<TDefinition>().Add((TDefinition)definition);

    public ICustomFieldRevision CreateRevision(ICustomFieldDefinition definition, Guid? userId, string changeKind) => new TRevision
    {
        TenantId = definition.TenantId,
        DefinitionId = definition.Id,
        Version = definition.Version,
        Code = definition.Code,
        Label = definition.Label,
        DataType = definition.DataType,
        MaxLength = definition.MaxLength,
        IsRequired = definition.IsRequired,
        IsActive = definition.IsActive,
        SortOrder = definition.SortOrder,
        DefaultValue = definition.DefaultValue,
        HelpText = definition.HelpText,
        OptionsJson = definition.OptionsJson,
        ChangeKind = changeKind,
        ChangedByUserId = userId
    };

    public void AddRevision(ICustomFieldRevision revision) => db.Set<TRevision>().Add((TRevision)revision);
}
