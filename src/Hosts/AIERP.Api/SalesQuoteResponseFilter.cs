using AIERP.Platform.Domain;

namespace AIERP.Api;

internal static class SalesQuoteResponseFilter
{
    // A quote awaits a response exactly while it is in the existing Sent status.
    internal static IQueryable<SalesQuote> Apply(IQueryable<SalesQuote> authorized, bool? awaitingResponse) =>
        awaitingResponse switch
        {
            true => authorized.Where(quote => quote.Status == SalesQuoteStatus.Sent),
            false => authorized.Where(quote => quote.Status != SalesQuoteStatus.Sent),
            null => authorized
        };
}
