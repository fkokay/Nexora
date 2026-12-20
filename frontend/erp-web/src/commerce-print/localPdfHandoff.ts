const localService = "http://127.0.0.1:8766";
const appOrigins = new Set(["http://127.0.0.1:5173", "http://localhost:5173"]);
const layoutLimit = 2 * 1024 * 1024;
const printRoot = /<main(?=\s|>)[^<>]*\sdata-nx-(?:physical-page|standard-document)(?=\s|=|>)[^<>]*>/i;

export const canUseLocalPdfHandoff = (origin: string) => appOrigins.has(origin);

/** Mark only the exact classic print document. Existing native CSS/markup is left intact. */
export function prepareStandardPdfHandoff(native: string | undefined): string | undefined {
  if (!native || printRoot.test(native)) return;
  const body = /<body><main(?=\s|>)/i;
  if (!body.test(native) || !native.endsWith("</main></body></html>")) return;
  return native.replace(body, '$& data-nx-standard-document=""');
}

/** Transfer only upon explicit click to a specific local popup. No document in URL, browser storage, or links. */
export function startLocalPdfHandoff(app: Window, html: string | undefined,
  result: (status: "sent" | "unavailable") => void): (() => void) | undefined {
  const source = app.location.origin;
  if (!canUseLocalPdfHandoff(source) || !html || !printRoot.test(html)
    || new TextEncoder().encode(html).length > layoutLimit || typeof app.crypto?.randomUUID !== "function") {
    result("unavailable");
    return;
  }
  const nonce = app.crypto.randomUUID();
  const endpoint = new URL("/", localService);
  endpoint.searchParams.set("handoff", nonce);
  endpoint.searchParams.set("source", source);
  const popup = app.open(endpoint.toString(), "_blank");
  if (!popup) {
    result("unavailable");
    return;
  }
  const finish = () => {
    app.removeEventListener("message", receive);
    app.clearTimeout(timeout);
  };
  function receive(event: MessageEvent) {
    if (event.origin !== localService || event.source !== popup || event.data?.type !== "nexora-pdf-ready" || event.data?.nonce !== nonce) return;
    finish();
    try {
      popup!.postMessage({ type: "nexora-pdf-layout", nonce, html }, localService);
      result("sent");
    } catch {
      result("unavailable");
    }
  }
  const timeout = app.setTimeout(() => { finish(); result("unavailable"); }, 15_000);
  app.addEventListener("message", receive);
  return finish;
}
