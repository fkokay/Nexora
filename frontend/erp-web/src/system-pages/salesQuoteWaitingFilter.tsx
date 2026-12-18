import type { PageQueryDefinition } from "../custom-page/usePageQueries";
import type { ErpOperation } from "../custom-page/erpOperations";

export const quoteWaitingControl = Symbol("quoteWaitingControl");
export const quoteWaitingOperation = "satis.teklif.listele";
export const quoteWaitingParameter = "awaitingResponse";
export const quoteWaitingChoices = [{ value: "true", label: "Evet" }, { value: "false", label: "Hayır" }];

export function supportsQuoteWaitingFilter(op?: ErpOperation) {
  return op?.allowed === true && op.parameters.some((p) => p.name === quoteWaitingParameter && p.in === "query" && p.type === "bool");
}

/** Replace only the maintained Sales Quotes chip. Tenant-published definitions are not rewritten. */
export function adaptQuoteWaitingFilter<T extends {
  id: string; type: string; props?: Record<string, unknown>; [quoteWaitingControl]?: true;
}>(components: T[], queryDefinitions: PageQueryDefinition[]) {
  const filterBar = components.find((item) => item.id === "suzgec" && item.type === "filterBar" && item.props?.table === "liste"
    && Array.isArray(item.props.filters));
  const metric = components.find((item) => item.id === "yanitGostergesi" && item.type === "metric"
    && item.props?.filterInput === "suzgec.status" && item.props.filterValue === "Sent");
  const quotes = queryDefinitions.find((query) => query.id === "teklifler" && query.kind === "read" && query.operation === quoteWaitingOperation);
  if (!filterBar || !metric || !quotes || quotes.parameters.some((p) => p.name === quoteWaitingParameter)) return { components, queryDefinitions };
  return {
    components: components.map((item) => item === filterBar ? { ...item, [quoteWaitingControl]: true as const, props: {
      ...item.props, filters: [...(item.props!.filters as unknown[]), "awaitingResponse|select|row|awaitingResponse|Yanıt bekleyen"],
    } } : item === metric ? { ...item, [quoteWaitingControl]: true as const } : item),
    queryDefinitions: queryDefinitions.map((query) => query === quotes ? { ...query, parameters: [
      ...query.parameters, { name: quoteWaitingParameter, type: "bool", binding: "{{suzgec.awaitingResponse}}" },
    ] } : query),
  };
}

export function QuoteWaitingSelect({ id, label, value, change }: {
  id: string; label: string; value: string; change: (value?: string) => void;
}) {
  return <div className="tenant-page-input tenant-page-input-select sales-quote-waiting-filter">
    <label className="list-v2-filter" htmlFor={id}><span>{label}</span>
      <select id={id} value={value === "true" || value === "false" ? value : ""}
        onChange={(event) => {
          const next = event.target.value;
          change(next === "true" || next === "false" ? next : undefined);
        }}>
        <option value="">Tümü</option>
        {quoteWaitingChoices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
      </select>
    </label>
  </div>;
}
