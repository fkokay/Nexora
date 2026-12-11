import { useRef, useState } from "react";

type PendingInvoiceAttempt = { requestId: string; body: Record<string, unknown>; customerLabel?: string; rejected?: false };
type InvoiceAttempt = PendingInvoiceAttempt | { requestId: string; rejected: true };

const prefix = "nexora.standalone-sales-invoice.pending.v1:";
const attempts = new Map<string, InvoiceAttempt>();
const inFlight = new Set<string>();

/** The claims are used only to isolate a browser-tab draft, never to authorize a server action. */
export function invoiceRetryScope(token: string | undefined): string | null {
  try {
    const part = token?.split(".")[1]?.replaceAll("-", "+").replaceAll("_", "/");
    if (!part) return null;
    const { sub, tenant_id } = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, "=")));
    return typeof sub === "string" && sub && typeof tenant_id === "string" && tenant_id
      ? prefix + JSON.stringify([tenant_id, sub]) : null;
  } catch { return null; }
}

export function readInvoiceAttempt(scope: string | null): InvoiceAttempt | null {
  if (!scope) return null;
  const cached = attempts.get(scope);
  if (cached) return cached;
  try {
    const stored = sessionStorage.getItem(scope);
    if (!stored) return null;
    const attempt = JSON.parse(stored) as Partial<Omit<PendingInvoiceAttempt, "rejected">> & { rejected?: boolean };
    if (typeof attempt.requestId !== "string") return null;
    if (attempt.rejected === true) return { requestId: attempt.requestId, rejected: true };
    if (!attempt.body || attempt.body.requestId !== attempt.requestId || !Array.isArray(attempt.body.lines)
      || typeof attempt.body.customerId !== "string") return null;
    return { requestId: attempt.requestId, body: attempt.body, customerLabel: typeof attempt.customerLabel === "string" ? attempt.customerLabel : undefined };
  } catch { return null; }
}

export function rememberInvoiceAttempt(scope: string | null, attempt: InvoiceAttempt | null): void {
  if (!scope) return;
  if (attempt) attempts.set(scope, attempt); else attempts.delete(scope);
  try {
    if (attempt) sessionStorage.setItem(scope, JSON.stringify(attempt)); else sessionStorage.removeItem(scope);
  } catch { /* In a restricted browser, the in-memory attempt still protects this tab. */ }
}

export function beginInvoicePosting(scope: string | null): boolean {
  if (!scope) return true;
  if (inFlight.has(scope)) return false;
  inFlight.add(scope);
  return true;
}

export function finishInvoicePosting(scope: string | null): void {
  if (scope) inFlight.delete(scope);
}

export function confirmedInvoiceRejection(failure: unknown, recovering: boolean): boolean {
  if (!failure || typeof failure !== "object") return false;
  const { status, serverCode } = failure as { status?: number; serverCode?: string };
  if (serverCode === "sales_invoice_request_conflict" || serverCode === "sales_invoice_request_unavailable") return false;
  // After a lost response, only a response from the posting handler can say that the old command did not write.
  if (recovering) return serverCode === "sales_invoice_not_posted";
  return status === 400 || status === 401 || status === 403 || status === 404 || status === 409 || status === 422;
}

export const INVOICE_RECOVERY_ACTION = "Önceki kaydı yeniden dene";
export const INVOICE_RECOVERY_HELP = 'Önceki faturanın kaydedilip kaydedilmediği doğrulanamadı. Yeni fatura kesmeden önce bu kaydı sonuçlandırın. "Önceki kaydı yeniden dene" aynı bilgileri yeniden gönderir; kayıt varsa onu açar, yoksa oluşturur. Satış faturaları listesinden de kontrol edebilirsiniz.';

export function useStandaloneInvoicePosting(token: string | undefined) {
  const scope = invoiceRetryScope(token);
  const [local, setLocal] = useState<{ scope: string | null; attempt: InvoiceAttempt | null }>();
  const [savedScope, setSavedScope] = useState<string | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const started = useRef(false);
  const remembered = readInvoiceAttempt(scope) ?? (local?.scope === scope ? local.attempt : null);
  const pending = remembered && !remembered.rejected ? remembered : null;
  const saved = savedScope === scope;

  async function submit(
    write: (body: Record<string, unknown>, acceptsToken?: (token: string | undefined) => boolean) => Promise<{ id: string }>,
    body: Record<string, unknown> | null, customerLabel?: string,
  ): Promise<string | null> {
    if (started.current || saved || !beginInvoicePosting(scope)) return null;
    started.current = true;
    const previous = readInvoiceAttempt(scope) ?? remembered;
    const unresolved = previous && !previous.rejected ? previous : null;
    const remember = (attempt: InvoiceAttempt | null) => { rememberInvoiceAttempt(scope, attempt); setLocal({ scope, attempt }); };
    try {
      // A new submission never implicitly replays an older payload (including submissions from another form).
      if (body && unresolved) { setLocal({ scope, attempt: unresolved }); return null; }
      if (!body && !unresolved) return null;
      const requestId = previous?.requestId ?? crypto.randomUUID();
      const attempt: PendingInvoiceAttempt = unresolved ?? { requestId, body: { ...body, requestId }, customerLabel };
      remember(attempt); // Write the recovery snapshot before fetch, including if the browser refreshes mid-request.
      setBusy(true); setError("");
      try {
        const invoice = await write(attempt.body, scope ? (latest) => invoiceRetryScope(latest) === scope : undefined);
        if (!invoice?.id) throw new Error("Faturanın kayıt numarası doğrulanamadı.");
        remember(null);
        setSavedScope(scope);
        return invoice.id;
      } catch (failure) {
        const confirmed = confirmedInvoiceRejection(failure, Boolean(unresolved));
        if (confirmed) {
          // An earlier delayed POST may still arrive; editing reuses this key so only one payload can win.
          remember({ requestId, rejected: true });
        }
        const code = (failure as { serverCode?: string } | null)?.serverCode;
        if (confirmed || code === "sales_invoice_request_conflict" || code === "sales_invoice_request_unavailable")
          setError(failure instanceof Error ? failure.message : "Fatura kaydı doğrulanamadı.");
        return null;
      }
    } finally {
      started.current = false;
      finishInvoicePosting(scope);
      setBusy(false);
    }
  }

  return { busy, pending, saved, error, clearError: () => setError(""), submit };
}
