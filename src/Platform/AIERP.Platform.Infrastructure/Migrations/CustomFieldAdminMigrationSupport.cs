using Microsoft.EntityFrameworkCore.Migrations;

namespace AIERP.Platform.Infrastructure.Migrations;

internal static class CustomFieldAdminMigrationSupport
{
    private static readonly string[] Tables =
    [
        "CustomerCustomFieldDefinitions", "StockItemCustomFieldDefinitions", "WarehouseCustomFieldDefinitions",
        "PurchaseRequestCustomFieldDefinitions", "PurchaseSupplierQuoteCustomFieldDefinitions", "PurchaseOrderCustomFieldDefinitions",
        "PurchaseReceiptCustomFieldDefinitions", "SalesQuoteCustomFieldDefinitions", "SalesOrderCustomFieldDefinitions", "SalesInvoiceCustomFieldDefinitions",
        "CustomerCustomFieldDefinitionRevisions", "StockItemCustomFieldDefinitionRevisions", "WarehouseCustomFieldDefinitionRevisions",
        "PurchaseRequestCustomFieldDefinitionRevisions", "PurchaseSupplierQuoteCustomFieldDefinitionRevisions", "PurchaseOrderCustomFieldDefinitionRevisions",
        "PurchaseReceiptCustomFieldDefinitionRevisions", "SalesQuoteCustomFieldDefinitionRevisions", "SalesOrderCustomFieldDefinitionRevisions", "SalesInvoiceCustomFieldDefinitionRevisions"
    ];

    internal static void Up(MigrationBuilder migrationBuilder)
    {
        foreach (var table in Tables)
        {
            migrationBuilder.AddColumn<int>(name: "SortOrder", table: table, type: "int", nullable: false, defaultValue: 0);
            migrationBuilder.AddColumn<string>(name: "DefaultValue", table: table, type: "nvarchar(500)", maxLength: 500, nullable: true);
            migrationBuilder.AddColumn<string>(name: "HelpText", table: table, type: "nvarchar(500)", maxLength: 500, nullable: true);
            migrationBuilder.AddColumn<string>(name: "OptionsJson", table: table, type: "nvarchar(max)", nullable: true);
        }
        foreach (var table in Tables.Where(x => x.EndsWith("Definitions", StringComparison.Ordinal)))
            migrationBuilder.Sql($"EXEC(N'WITH Ranked AS (SELECT [Id], ROW_NUMBER() OVER (PARTITION BY [TenantId] ORDER BY [Label], [Id]) - 1 AS [Position] FROM [dbo].[{table}]) UPDATE target SET [SortOrder] = ranked.[Position] FROM [dbo].[{table}] AS target JOIN Ranked AS ranked ON target.[Id] = ranked.[Id];');");
    }

    internal static void Down(MigrationBuilder migrationBuilder)
    {
        foreach (var table in Tables)
        {
            migrationBuilder.DropColumn(name: "SortOrder", table: table);
            migrationBuilder.DropColumn(name: "DefaultValue", table: table);
            migrationBuilder.DropColumn(name: "HelpText", table: table);
            migrationBuilder.DropColumn(name: "OptionsJson", table: table);
        }
    }
}
