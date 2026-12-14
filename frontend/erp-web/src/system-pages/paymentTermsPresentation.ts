type PageComponent = { id: string; name?: string; type: string; props?: Record<string, unknown> };
type PageQuery = { id: string; operation?: string | null };

export const paymentTermRowActionsMenu = Symbol("paymentTermRowActionsMenu");

export function isPaymentTermsList(c: PageComponent): boolean {
  return c.id === "liste" && c.name === "liste" && c.type === "dataTable"
    && c.props?.query === "kayitlar" && c.props?.slot === "list" && c.props?.rowOpenAction === "duzenleDugmesi";
}

// Temporary compatibility for the deployed v3 standard. Use only the canonical
// components, dialogs, operations, bindings and permissions already in the standard.
export function restoreStandardPaymentTermRowActions<T extends PageComponent>(
  components: T[], queries: readonly PageQuery[],
): T[] {
  const table = components.find(isPaymentTermsList);
  if (!table?.props) return components;
  const hasExplicitActions = Object.prototype.hasOwnProperty.call(table.props, "rowActions");
  const expectedQueries = {
    kayitlar: "tanim.vade.listele",
    guncelle: "tanim.vade.guncelle",
    pasifeAl: "tanim.vade.pasifeAl",
    etkinlestir: "tanim.vade.etkinlestir",
    sil: "tanim.vade.sil",
  };
  if (!Object.entries(expectedQueries).every(([id, operation]) => queries.some(q => q.id === id && q.operation === operation))) return components;
  const ids = ["duzenleDugmesi", "pasifDugmesi", "etkinDugmesi", "silDugmesi"];
  const edit = components.find(c => c.id === ids[0] && c.type === "button" && c.props?.slot === "rowActions"
    && c.props?.actionType === "openDialog" && c.props?.dialogId === "duzenlePenceresi");
  if (!edit || !components.some(c => c.id === "duzenlePenceresi" && c.type === "dialog" && c.props?.saveQuery === "guncelle")) return components;
  if (!ids.slice(1).every((id, index) => components.some(c => c.id === id && c.type === "button" && c.props?.slot === "rowActions"
    && c.props?.actionType === "query" && c.props?.queryId === ["pasifeAl", "etkinlestir", "sil"][index]
    && c.props?.confirmEnabled === true))) return components;
  return components.map(c => {
    // Row-open is an explicit data-table action. Hide only its redundant toolbar command.
    if (c.id === "komutlar" && c.type === "actionBar" && c.props?.openButton === edit.id) {
      const hidden = Array.isArray(c.props.hiddenCommands) ? c.props.hiddenCommands : [];
      return hidden.includes("open") ? c : { ...c, props: { ...c.props, hiddenCommands: [...hidden, "open"] } };
    }
    if (hasExplicitActions) return c;
    if (c === table) return { ...c, props: { ...c.props, rowActions: ids } };
    return c === edit && c.props?.text === "Aç" ? { ...c, props: { ...c.props, text: "Düzenle" } } : c;
  });
}
