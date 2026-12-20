import { afterEach, expect, it, vi } from "vitest";
import { prepareStandardPdfHandoff, startLocalPdfHandoff } from "./localPdfHandoff";

const html = '<html><body><main data-nx-physical-page="">Locally prepared</main></body></html>';
const nonce = "45454545-4545-4545-8545-454545454545";
const origin = "http://127.0.0.1:8766";
function harness(source = "http://127.0.0.1:5173") {
  const popup = { postMessage: vi.fn() };
  let received: ((event: MessageEvent) => void) | undefined;
  const app = {
    location: { origin: source },
    crypto: { randomUUID: () => nonce },
    open: vi.fn((_url: string, _target: string) => popup),
    setTimeout, clearTimeout,
    addEventListener: vi.fn((_type, listener) => { received = listener; }),
    removeEventListener: vi.fn(() => { received = undefined; }),
  };
  return { app, popup, call: (value: string | undefined, onResult = vi.fn()) =>
    startLocalPdfHandoff(app as unknown as Window, value, onResult),
    deliver: (event: unknown) => received?.(event as MessageEvent) };
}
afterEach(() => vi.useRealTimers());

it("marks the classic native print document without changing its CSS, content or pagination", () => {
  const source = '<!doctype html><html><head><style>@page{size:A4}</style></head><body><main><table><tr><td>KA-01</td></tr></table></main></body></html>';
  const prepared = prepareStandardPdfHandoff(source);
  expect(prepared).toBe(source.replace("<main>", '<main data-nx-standard-document="">'));
  expect(prepareStandardPdfHandoff(prepared)).toBeUndefined();
  expect(prepareStandardPdfHandoff(html)).toBeUndefined();
  expect(prepareStandardPdfHandoff("<main>Not a native document</main>")).toBeUndefined();
  vi.useFakeTimers();
  const qa = harness();
  const release = qa.call(prepared);
  expect(qa.app.open).toHaveBeenCalledTimes(1);
  release?.();
});

it("only gives the complete preview to the expected local popup and nonce", () => {
  const qa = harness();
  const result = vi.fn();
  qa.call(html, result);
  const opened = new URL(qa.app.open.mock.calls[0]![0]);
  expect(opened.origin).toBe(origin);
  expect([...opened.searchParams.keys()]).toEqual(["handoff","source"]);
  expect(opened.toString()).not.toContain("Locally");
  const ready = { origin, source: qa.popup, data: {type:"nexora-pdf-ready",nonce}};
  qa.deliver({...ready, origin:"https://example.invalid"});
  qa.deliver({...ready, source:{}});
  qa.deliver({...ready, data:{...ready.data, nonce:"wrong"}});
  expect(qa.popup.postMessage).not.toHaveBeenCalled();
  qa.deliver(ready);
  qa.deliver(ready);
  expect(qa.popup.postMessage).toHaveBeenCalledExactlyOnceWith({ type:"nexora-pdf-layout", nonce, html },origin);
  expect(result).toHaveBeenCalledExactlyOnceWith("sent");
});

it("keeps ordinary print and remote origins out, and cancels an unopened handoff", () => {
  const remote = harness("https://erp.example.invalid");
  const bad = vi.fn();
  remote.call(html,bad);
  expect(bad).toHaveBeenCalledWith("unavailable");
  expect(remote.app.open).not.toHaveBeenCalled();
  vi.useFakeTimers();
  const qa = harness();
  qa.call("<main>Continuous print</main>",bad);
  expect(qa.app.open).not.toHaveBeenCalled();
  const late = vi.fn();
  qa.call(html,late);
  vi.advanceTimersByTime(15000);
  expect(late).toHaveBeenCalledExactlyOnceWith("unavailable");
  expect(qa.app.removeEventListener).toHaveBeenCalledTimes(1);
});
