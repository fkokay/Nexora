/// <summary>Shared sales invoice maturity calculation used by the finance aging report and customer card.</summary>
internal static class SalesInvoiceReceivableCalculator
{
    internal sealed record Source(Guid Id, string Code, string CustomerName, DateOnly InvoiceDate, string CurrencyCode,
        decimal Total, int PaymentTermDays);
    internal sealed record Row(Guid DocumentId, string DocumentCode, DateOnly DocumentDate, DateOnly DueDate, decimal Total,
        decimal Paid, decimal Remaining, string Currency, int DaysOverdue, bool IsOverdue);

    public static Row Calculate(Source invoice, decimal collected, decimal returned, DateOnly asOf)
    {
        var dueDate = invoice.InvoiceDate.AddDays(invoice.PaymentTermDays);
        var paid = collected;
        var remaining = Math.Max(0m, invoice.Total - collected - returned);
        var daysOverdue = Math.Max(0, asOf.DayNumber - dueDate.DayNumber);
        return new Row(invoice.Id, invoice.Code, invoice.InvoiceDate, dueDate, invoice.Total, paid, remaining,
            invoice.CurrencyCode, daysOverdue, daysOverdue > 0 && remaining > 0);
    }
}
