namespace AIERP.Platform.Domain;

/// <summary>Auditable matching of an existing money movement to open items. Does not post cash or a journal.</summary>
public sealed class AccountClosure
{
    public Guid TenantId { get; set; }
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RequestId { get; set; }
    public Guid CustomerId { get; set; }
    public string CurrencyCode { get; set; } = "";
    public DateOnly ClosingDate { get; set; }
    public string SourceKind { get; set; } = "";
    public Guid SourceId { get; set; }
    public string Fingerprint { get; set; } = "";
    public Guid CreatedByUserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateOnly? VoidedDate { get; set; }
    public Guid? VoidedByUserId { get; set; }
    public ICollection<AccountClosureLine> Lines { get; set; } = new List<AccountClosureLine>();
}

public sealed class AccountClosureLine
{
    public Guid TenantId { get; set; }
    public Guid ClosureId { get; set; }
    public AccountClosure Closure { get; set; } = null!;
    public string DocumentKind { get; set; } = "";
    public Guid DocumentId { get; set; }
    public decimal Amount { get; set; }
}
