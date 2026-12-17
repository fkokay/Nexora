import { useEffect, useState } from "react";
import TenantCustomPage from "../TenantCustomPage";
import { useErpOperations } from "../custom-page/useErpOperations";
import { setWorkspacePageTitle } from "../workspacePageTitles";
import { loadManufacturingOptions, PRODUCTION_CREATE_OPERATION, RECIPE_LIST_OPERATION, SALES_ORDER_OPERATION,
  type ProductionDraft } from "./manufacturingSalesDraft";
import "./manufacturing-sales-draft.css";

export default function ManufacturingSalesDraftPage({ token, orderId, tabKey }: { token: string; orderId: string; tabKey: string }) {
  const { operations, error: catalogError } = useErpOperations(token, true);
  const permitted = [PRODUCTION_CREATE_OPERATION, RECIPE_LIST_OPERATION, SALES_ORDER_OPERATION].every(name => operations?.get(name)?.allowed === true);
  const [options, setOptions] = useState<Awaited<ReturnType<typeof loadManufacturingOptions>> | null>(null);
  const [error, setError] = useState("");
  const [lineNumber, setLineNumber] = useState("");
  const [recipeId, setRecipeId] = useState("");
  const [draft, setDraft] = useState<ProductionDraft | null>(null);
  useEffect(() => {
    setWorkspacePageTitle(tabKey, "Siparişe üretim emri");
    return () => setWorkspacePageTitle(tabKey, null);
  }, [tabKey]);
  useEffect(() => {
    if (!permitted) return;
    const ctrl = new AbortController();
    void loadManufacturingOptions(token, orderId, ctrl.signal).then(value => {
      if (ctrl.signal.aborted) return;
      setOptions(value);
      if (value.lines.length === 1) {
        setLineNumber(String(value.lines[0].line.lineNumber));
        if (value.lines[0].recipes.length === 1) setRecipeId(value.lines[0].recipes[0].id);
      }
    }).catch((cause: unknown) => {
      if (!ctrl.signal.aborted) setError(cause instanceof Error ? cause.message : "Satış siparişi doğrulanamadı.");
    });
    return () => ctrl.abort();
  }, [permitted, orderId, token]);
  const selected = options?.lines.find(item => String(item.line.lineNumber) === lineNumber);
  const recipe = selected?.recipes.find(option => option.id === recipeId);
  if (error || catalogError || operations && !permitted) return <p role="alert">{error || catalogError || "Siparişe üretim emri hazırlama yetkiniz yok."}</p>;
  if (!options) return <p role="status">Satış siparişi ve aktif reçeteler doğrulanıyor…</p>;
  if (!options.lines.length) return <p role="status">Bu siparişte kalan miktarı ve aktif reçetesi olan bir satır bulunamadı.</p>;
  if (draft) return <div className="nx-manufacturing-sales-draft">
    <dl className="nx-manufacturing-sales-source">
      <div><dt>Kaynak satış siparişi</dt><dd>{draft.orderCode} · satır {draft.line.lineNumber}</dd></div>
      <div><dt>Mamul / reçete</dt><dd>{draft.line.stockName} · {draft.recipe.code} {draft.recipe.name}</dd></div>
      <div><dt>Taslak açılışında kalan</dt><dd>{draft.line.remainingQuantity.toLocaleString("tr-TR")} {draft.line.unitCode}</dd></div>
    </dl>
    <TenantCustomPage token={token} systemScreenKey="manufacturing-order-create" tabKey={tabKey} manufacturingSalesDraft={draft} />
  </div>;
  return <section className="nx-manufacturing-sales-draft">
    <h1>Siparişe üretim emri hazırla</h1>
    <p>{options.orderCode} · Açık sipariş</p>
    <form onSubmit={event => {
      event.preventDefault();
      if (selected && recipe) setDraft({ orderId, orderCode: options.orderCode, line: selected.line, recipe });
    }} className="nx-manufacturing-sales-choices">
      <label>Sipariş satırı<select required value={lineNumber} onChange={event => {
        const value = event.target.value;
        const match = options.lines.find(item => String(item.line.lineNumber) === value);
        setLineNumber(value);
        setRecipeId(match?.recipes.length === 1 ? match.recipes[0].id : "");
      }}>
        <option value="" disabled>Satır seçin</option>
        {options.lines.map(({ line }) => <option key={line.lineNumber} value={line.lineNumber}>
          {line.lineNumber} · {line.stockCode} · {line.stockName} · Kalan {line.remainingQuantity.toLocaleString("tr-TR")} {line.unitCode}
        </option>)}
      </select></label>
      <label>Aktif reçete<select required disabled={!selected} value={recipeId} onChange={event => setRecipeId(event.target.value)}>
        <option value="" disabled>Reçete seçin</option>
        {selected?.recipes.map(option => <option key={option.id} value={option.id}>{option.code} · {option.name}</option>)}
      </select></label>
      <button type="submit" className="primary" disabled={!selected || !recipe}>Üretim emri formunu aç</button>
    </form>
  </section>;
}
