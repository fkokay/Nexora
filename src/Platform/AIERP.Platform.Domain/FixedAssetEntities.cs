namespace AIERP.Platform.Domain;

public enum FixedAssetStatus { Active = 1, Disposed = 2 }

public sealed class FixedAssetCategory
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public int DefaultUsefulLifeMonths { get; set; }
    public decimal DefaultResidualPercent { get; set; }
    public string? DefaultVukUsefulLifeCode { get; set; }
    public bool IsActive { get; set; } = true;
    public byte[] RowVersion { get; set; } = [];
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>Book asset record with an optional immutable accountant-confirmed tax-depreciation profile snapshot.</summary>
public sealed class FixedAsset
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }
    public string AssetCode { get; set; } = "";
    public string Name { get; set; } = "";
    public string? Category { get; set; }
    public Guid? CategoryId { get; set; }
    public DateOnly AcquisitionDate { get; set; }
    public DateOnly InServiceDate { get; set; }
    public decimal AcquisitionCostBase { get; set; }
    public decimal ResidualValueBase { get; set; }
    public int UsefulLifeMonths { get; set; }
    /// <summary>Immutable advisory snapshot of the GİB VUK depreciation lower limit applicable at acquisition.</summary>
    public int? VukTaxYear { get; set; }
    public decimal? VukDepreciationLowerLimitTry { get; set; }
    public int? VukCommuniqueNumber { get; set; }
    public string? VukSourceUrl { get; set; }
    /// <summary>Accountant-selected VUK useful-life row, captured immutably with the acquisition.</summary>
    public string? VukUsefulLifeCode { get; set; }
    public string? VukUsefulLifeDescription { get; set; }
    public int? VukUsefulLifeTableYear { get; set; }
    public int? VukUsefulLifeCommuniqueNumber { get; set; }
    public int? VukUsefulLifeMonths { get; set; }
    public decimal? VukNormalDepreciationRatePercent { get; set; }
    /// <summary>Accountant-approved tax depreciation commencement date for this asset class.</summary>
    public DateOnly? VukTaxDepreciationStartDate { get; set; }
    public Guid? SupplierAccountId { get; set; }
    /// <summary>Optional purchase invoice that is the accounting source for this acquisition.</summary>
    public Guid? PurchaseInvoiceId { get; set; }
    public string? SourceReference { get; set; }
    public decimal AccumulatedDepreciationBase { get; set; }
    public FixedAssetStatus Status { get; set; } = FixedAssetStatus.Active;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>Immutable posted depreciation period linked to its balanced general-ledger journal entry.</summary>
public sealed class FixedAssetDepreciationPosting
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }
    public Guid AssetId { get; set; }
    public DateOnly PeriodStart { get; set; }
    public DateOnly PeriodEnd { get; set; }
    public decimal AmountBase { get; set; }
    public Guid JournalEntryId { get; set; }
    public Guid PostedByUserId { get; set; }
    public DateTimeOffset PostedAt { get; set; } = DateTimeOffset.UtcNow;
    public Guid? RunId { get; set; }
}

/// <summary>Idempotent, atomic batch book-depreciation run.</summary>
public sealed class FixedAssetDepreciationRun
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }
    public DateOnly Through { get; set; }
    public bool CatchUp { get; set; }
    public string? Category { get; set; }
    public int AssetCount { get; set; }
    public int PeriodLineCount { get; set; }
    public decimal AmountBase { get; set; }
    public Guid IdempotencyKey { get; set; }
    public Guid PostedByUserId { get; set; }
    public string PostedByDisplayName { get; set; } = "";
    public DateTimeOffset PostedAt { get; set; } = DateTimeOffset.UtcNow;
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>
/// Immutable tenant-scoped record of an asset disposal. Book value is calculated from the
/// configured straight-line schedule through the last complete month before disposal; a
/// linked balanced general-ledger entry records the disposal and any depreciation catch-up.
/// This is operational book accounting and does not represent tax/statutory treatment.
/// </summary>
public sealed class FixedAssetDisposal
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }
    public Guid AssetId { get; set; }
    public DateOnly DisposalDate { get; set; }
    public string Reason { get; set; } = "";
    public decimal ProceedsBase { get; set; }
    public decimal PostedAccumulatedDepreciationBase { get; set; }
    public decimal ScheduleAccumulatedDepreciationBase { get; set; }
    public decimal BookValueBase { get; set; }
    public decimal GainLossBase { get; set; }
    public DateOnly? ScheduleThroughPeriod { get; set; }
    public Guid IdempotencyKey { get; set; }
    public Guid DisposedByUserId { get; set; }
    public DateTimeOffset DisposedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>Custody history; returning an asset closes the assignment without deleting its history.</summary>
public sealed class FixedAssetAssignment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }
    public Guid AssetId { get; set; }
    public Guid EmployeeId { get; set; }
    public DateOnly AssignedDate { get; set; }
    public DateOnly? ReturnedDate { get; set; }
    public string? Location { get; set; }
    public string? Notes { get; set; }
    public Guid AssignedByUserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public byte[] RowVersion { get; set; } = [];
}
