namespace AIERP.Platform.Domain;

public sealed class CustomerBankAccount
{
    public Guid TenantId { get; set; }
    public Guid CustomerId { get; set; }
    public Guid Id { get; set; } = Guid.NewGuid();
    public string? BankName { get; set; }
    public string? BankBranchCode { get; set; }
    public string? Iban { get; set; }
    public bool IsPrimary { get; set; }
    public bool IsActive { get; set; } = true;
}
