/// <summary>İş günü: sunucu UTC'de çalışsa da belge varsayılan tarihleri Türkiye günüdür (00:00–03:00 arası bir önceki güne düşmesin).</summary>
internal static class BusinessDate
{
    private static readonly TimeZoneInfo Zone = Resolve();

    public static DateOnly Today => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, Zone).DateTime);

    private static TimeZoneInfo Resolve()
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById("Europe/Istanbul"); }
        catch (TimeZoneNotFoundException) { return TimeZoneInfo.FindSystemTimeZoneById("Turkey Standard Time"); }
    }
}
