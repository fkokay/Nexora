import AdvancedDataGrid from "../../AdvancedDataGrid";
import { useEffect, useId, useState } from "react";
import { ListOrdered } from "lucide-react";
import { api } from "../../erpApi";
import type { CustomerLedgerItem, CustomerStatementLine } from "../../erp-types";
import { openWorkspacePage } from "../../pageNavigation";
import { ledgerSourceTarget } from "../customerLedgerSource";
import { money2 } from "../customerLabels";

const LIMIT = 5;
type State = { phase: "loading" | "forbidden" | "error" } | { phase: "ready"; items: CustomerLedgerItem[] };
const entryDay = /^\d{4}-\d{2}-\d{2}$/;
const dateText = (date: string) => entryDay.test(date) ? date.split("-").reverse().join(".") : date;
const lacksSourceFields = (item: CustomerLedgerItem) =>
  !["sourceCode", "sourceType", "sourceOpenId"].some((key) => Object.hasOwn(item, key));

async function resolveLegacySources(accountPath: string, rows: CustomerLedgerItem[], token: string, signal: AbortSignal) {
  const pending = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!lacksSourceFields(row) || !entryDay.test(row.entryDate)) continue;
    const ids = pending.get(row.entryDate) ?? new Set<string>();
    ids.add(row.id);
    pending.set(row.entryDate, ids);
  }
  if (!pending.size) return rows;

  const sources = new Map<string, CustomerStatementLine>();
  await Promise.all([...pending].map(async ([day, ids]) => {
    try {
      // Older APIs omit the document fields on ledger. Ask only for each displayed day
      // once; the statement and linked document screens apply their existing access checks.
      const { items } = await api<{ items: CustomerStatementLine[] }>(
        accountPath + "/statement?" + new URLSearchParams({ from: day, to: day }), token, { signal });
      if (!Array.isArray(items)) return;
      for (const item of items) if (ids.has(item.id) && item.entryDate === day) sources.set(item.id, item);
    } catch {
      // An inaccessible or unavailable statement must not hide the ledger itself.
    }
  }));
  return rows.map((row) => {
    // Modern nulls are intentional, especially an explicitly denied sourceOpenId.
    const source = lacksSourceFields(row) ? sources.get(row.id) : undefined;
    return source ? { ...row, sourceCode: source.sourceCode, sourceType: source.sourceType, sourceOpenId: source.sourceOpenId } : row;
  });
}

export function RecentCustomerMovements({ customerId, token, onOpen }: { customerId: string; token: string; onOpen: () => void }) {
  const headingId = useId();
  const [state, setState] = useState<State>({ phase: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const accountPath = "/api/customers/" + encodeURIComponent(customerId);
    // This existing route reads posted entries for one authorized account, newest date/time first, and pages at the API.
    void api<{ items: CustomerLedgerItem[] }>(accountPath + "/ledger?page=1&pageSize=" + LIMIT + "&includeSources=true", token, { signal: controller.signal })
      .then(async (response) => {
        if (!Array.isArray(response?.items)) throw new Error("Invalid customer ledger page");
        if (controller.signal.aborted) return;
        const rows = response.items.slice(0, LIMIT);
        setState({ phase: "ready", items: rows });
        const enriched = await resolveLegacySources(accountPath, rows, token, controller.signal);
        if (!controller.signal.aborted && enriched !== rows) setState({ phase: "ready", items: enriched });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const status = (error as { status?: number } | null)?.status;
        setState({ phase: status === 401 || status === 403 ? "forbidden" : "error" });
      });
    return () => controller.abort();
  }, [customerId, token, attempt]);
  return <section className="cari-view-section is-wide cari-recent" aria-labelledby={headingId}>
    <header>
      <h2 id={headingId}><ListOrdered size={16} aria-hidden="true" />Son hareketler</h2>
      {state.phase !== "forbidden" && <button type="button" className="tenant-page-button cari-view-ledger" onClick={onOpen}>Hareketler</button>}
    </header>
    {state.phase === "loading" && <p className="cari-view-note" role="status">Son hareketler yükleniyor…</p>}
    {state.phase === "forbidden" && <p className="cari-view-note">Hareketleri görüntüleme yetkiniz yok.</p>}
    {state.phase === "error" && <p className="cari-view-note" role="alert">Hareketler alınamadı. <button type="button" className="cari-view-retry" onClick={() => { setState({ phase: "loading" }); setAttempt((value) => value + 1); }}>Tekrar dene</button></p>}
    {state.phase === "ready" && (state.items.length ? <div className="cari-overview-grid"><AdvancedDataGrid gridId="customer-overview.recent-movements" className="cari-view-movements" aria-label="Son hareketler" embedded hideFooter hideSearch hideFilters hideExport hideExportCommand hideColumnChooser hidePivot enableRowSelection={false}>
      <thead><tr><th scope="col">Tarih</th><th scope="col">Belge No</th><th scope="col">Açıklama</th><th scope="col">Tutar</th></tr></thead>
      <tbody>{state.items.map((item) => {
        const code = item.sourceCode?.trim();
        const target = code ? ledgerSourceTarget(item) : null;
        return <tr key={item.id}>
          <td><time dateTime={item.entryDate}>{dateText(item.entryDate)}</time></td>
          <td>{target ? <button type="button" className="cari-view-source-link" aria-label={code + " belge detayını aç"}
            onClick={() => openWorkspacePage({ ...target, replace: false, legacy: true })}>{code}</button> : code || "—"}</td>
          <td>{item.description || "—"} {item.isReversal && <small>Ters kayıt</small>}</td>
          <td><strong>{money2(item.amount)} {item.currencyCode}</strong><small>{item.direction === "Debit" ? "Borç" : item.direction === "Credit" ? "Alacak" : "—"}</small></td>
        </tr>;
      })}</tbody>
    </AdvancedDataGrid></div> : <p className="cari-view-note">Bu hesaba ait kayıtlı hareket yok.</p>)}
  </section>;
}
