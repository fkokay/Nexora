namespace AIERP.Platform.Domain;

/// <summary>Özel alan tanımı ve sürüm kayıtlarının ortak alanları; yönetim uç noktalarında tipli ve kiracı filtreli sorgu için kullanılır.</summary>
public interface ICustomFieldShape
{
    Guid Id { get; set; }
    Guid TenantId { get; set; }
    string Code { get; set; }
    string Label { get; set; }
    CustomFieldDataType DataType { get; set; }
    int MaxLength { get; set; }
    int Version { get; set; }
    bool IsRequired { get; set; }
    bool IsActive { get; set; }
    int SortOrder { get; set; }
    string? DefaultValue { get; set; }
    string? HelpText { get; set; }
    string? OptionsJson { get; set; }
}

public interface ICustomFieldDefinition : ICustomFieldShape
{
}

public interface ICustomFieldRevision : ICustomFieldShape
{
    Guid DefinitionId { get; set; }
    string ChangeKind { get; set; }
    Guid? ChangedByUserId { get; set; }
}
