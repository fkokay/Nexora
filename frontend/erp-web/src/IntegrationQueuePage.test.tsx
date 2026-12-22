import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import IntegrationQueuePage from './IntegrationQueuePage';

afterEach(cleanup);
import { CommandProvider } from './commands/CommandProvider';
const doc = (id: string) => ({id, number: 'QA-'+id, issueDate:'2026-12-01',currencyCode:'TRY',counterpartyName:'Synthetic',total:33,status:'Posted'});
const detailed = (id: string) => ({documentType:'e-invoice', documentId:id, documentNumber:doc(id).number, issueDate:doc(id).issueDate,currencyCode:'TRY',document:{marker:'fixture-'+id}});
const approval = (id: string) => ({operationId:id,documentType:'e-invoice',documentId:id,documentNumber:doc(id).number,issueDate:doc(id).issueDate,currencyCode:'TRY',status:'AwaitingApproval',createdAt:'2026-12-01T12:00:00Z',requestedByUserId:'tester'});
const deferred = () => {
 let resolve!: (value: unknown) => void;
 let reject!: (reason: Error) => void;
 const promise = new Promise<unknown>((pass, fail) => { resolve = pass; reject = fail; });
 return { promise, resolve, reject };
};
function mount(extra:(url:string)=>Promise<unknown>|undefined,pending:unknown[]=[], operations:unknown[]=[],canManageEDocuments=true){
 const seen:{url:string;method:string;signal?:AbortSignal|null}[]=[];
 render(<CommandProvider><IntegrationQueuePage token="offline-only" canManageEDocuments={canManageEDocuments} requestApi={async (url, _token, options) => {
   seen.push({url, method:options?.method ?? 'GET', signal:options?.signal});
   if ((options?.method ?? 'GET')!=='GET') throw Error('No mutations allowed in offline UI tests');
   const supplied=extra(url); if(supplied) return await supplied as never;
   if(url.startsWith('/api/integrations/operations?')) return {items:operations,page:1,pageSize:25,totalCount:operations.length} as never;
   if(url==='/api/e-documents/submissions') return pending as never;
   if(url.startsWith('/api/screen-views/')) return {fields:[]} as never;
   if(url.startsWith('/api/e-documents/source-documents?')) return [doc('A'),doc('B')] as never;
   throw Error('Unexpected local fixture request '+url);
 }} /></CommandProvider>);
 return seen;
}

describe('isolated operations UI', () => {
 it('conceals e-document submission UI and does not load administrative records for employees', async () => {
   const seen=mount(()=>undefined,[approval('A')],[],false);
   await act(async()=>{});
   expect(seen.some(x=>x.url.startsWith('/api/integrations/operations?'))).toBe(true);
   expect(seen.some(x=>x.url.startsWith('/api/e-documents/'))).toBe(false);
   expect(screen.queryByRole('button',{name:/Yeni gönderim|New submission/})).toBeNull();
   expect(screen.queryByText('QA-A')).toBeNull();
 });
 it('closes the unsubmitted draft on Escape and returns focus without sending a write', async () => {
   const seen=mount(()=>undefined);
   const open=await screen.findByRole('button',{name:/Yeni gönderim|New submission/});
   fireEvent.click(open);
   const dialog=screen.getByRole('dialog');
   expect(document.activeElement).toBe(dialog);
   fireEvent.keyDown(dialog,{key:'Escape'});
   expect(screen.queryByRole('dialog')).toBeNull();
   expect(document.activeElement).toBe(open);
   expect(seen.every(x=>x.method==='GET')).toBe(true);
 });
 it.each(['response', 'error'] as const)('does not apply an old preview %s or unlock a newer request', async stale => {
   const pending=deferred();
   const current=deferred();
   const seen=mount(url => url.endsWith('/A/preview')?pending.promise:url.endsWith('/B/preview')?current.promise:undefined);
   const open=(await screen.findAllByRole('button')).find(b=>/yeni gönderim|new submission/i.test(b.textContent??''));
   if(!open) throw Error('No new action: '+JSON.stringify(screen.getAllByRole('button').map(b=>b.textContent)));
   fireEvent.click(open);
   const dialog=screen.getByRole('dialog');
   const box=(within(dialog).getAllByRole('combobox') as HTMLSelectElement[]).find(b=>[...b.options].some(o=>o.value==='A'))!;
   expect(box).toBeDefined();
   fireEvent.change(box,{target:{value:'A'}});
   const preview=within(dialog).getAllByRole('button').find(b=>/belge içeriğini önizle|preview document/i.test(b.textContent??''))!;
   expect(preview).toBeDefined();
   fireEvent.click(preview);
   fireEvent.change(box,{target:{value:'B'}});
   expect(preview).toHaveProperty('disabled',false);
   fireEvent.click(preview);
   expect(seen.find(item=>item.url.endsWith('/A/preview'))?.signal?.aborted).toBe(true);
   await act(async () => {
     if (stale === 'response') pending.resolve(detailed('A'));
     else pending.reject(new Error('Obsolete document error'));
   });
   expect(screen.queryByText('Obsolete document error')).toBeNull();
   expect(box.value).toBe('B');
   expect(seen.every(item=>item.method==='GET')).toBe(true);
   expect(within(dialog).queryByText(/QA-A.*TRY/,{selector:'p'})).toBeNull();
   expect(preview).toHaveProperty('disabled',true);
   await act(async()=>current.resolve(detailed('B')));
   expect(within(dialog).getByText(/QA-B.*TRY/,{selector:'p'})).toBeDefined();
 });
 it('keeps the latest review when two approval details return out of order', async () => {
   const a=deferred(), b=deferred();
   const seen=mount(url => url.endsWith('/submissions/A')?a.promise:url.endsWith('/submissions/B')?b.promise:undefined,[approval('A'),approval('B')]);
   const found=await screen.findAllByRole('button',{name:/^(İncele|Review)$/});
   expect(found).toHaveLength(2);
   fireEvent.click(found[0]!);
   fireEvent.click(found[1]!);
   expect(seen.find(item=>item.url.endsWith('/submissions/A'))?.signal?.aborted).toBe(true);
   await act(async()=>b.resolve(detailed('B')));
   expect(screen.getByText(/fixture-B/)).toBeDefined();
   await act(async()=>a.resolve(detailed('A')));
   expect(seen.every(item=>item.method==='GET')).toBe(true);
   expect(screen.queryByText(/fixture-A/)).toBeNull();
   expect(screen.getByText(/fixture-B/)).toBeDefined();
 });
 it('does not expose approval controls for a detail that does not match the selected pending submission', async () => {
   const pending=deferred();
   const seen=mount(url => url.endsWith('/submissions/A') ? pending.promise : undefined,[approval('A')]);
   fireEvent.click(await screen.findByRole('button',{name:/^(İncele|Review)$/}));
   await act(async()=>pending.resolve(detailed('B')));
   expect(screen.queryByText(/fixture-B/)).toBeNull();
   expect(screen.getByText(/İnceleme seçili belgeyle eşleşmedi|The review did not match the selected document/)).toBeDefined();
   expect(seen.every(item=>item.method==='GET')).toBe(true);
 });
});


const reconcileOperation = (id: string) => ({
  operationId: id, integrationCode: "tr.e-document.submit", status: "Indeterminate", attempts: 1,
  createdAt: "2026-12-01T12:00:00Z", updatedAt: "2026-12-01T12:00:00Z", startedAt: null,
  completedAt: null, errorCode: "delivery_indeterminate",
});
const reconcileProviderStatus = (id: string) => ({
  operationId: id, operationStatus: "Indeterminate", externalReference: "provider-" + id,
  providerStatus: { documentType: "e-invoice", documentUuid: id, status: 40, gibStatusCode: null,
    gibStatus: null, replyLookupStatus: null, sentReply: null },
});
const reference = /Sağlayıcı belge referansı|Provider document reference/;
const evidence = /Kontrol kanıtı özeti|Evidence summary of the check/;
const verifiedOutcome = /Doğrulanan sonuç|Verified outcome/;
const lookup = /Sağlayıcı durumunu sorgula|Check provider status/;
const ops = [reconcileOperation("operation-A"), reconcileOperation("operation-B")];

async function switchToOperation(id: string) {
  const row = await screen.findByRole("row", { name: new RegExp(id) });
  fireEvent.click(row);
}
const reconciliationPanel = () => screen.getByRole("region", { name: /Dış sağlayıcıyla mutabakat|Reconcile with external provider/ });

describe("Reconciliation draft belongs to its operation", () => {
  it("does not show another operation's manual outcome, reference, or evidence", async () => {
    const seen = mount(() => undefined, [], ops);
    await switchToOperation("operation-A");
    const panel = reconciliationPanel();
    fireEvent.change(within(panel).getByLabelText(reference), { target: { value: "manually-verified-A" } });
    fireEvent.change(within(panel).getByLabelText(evidence), { target: { value: "Synthetic evidence for A" } });
    fireEvent.change(within(panel).getByLabelText(verifiedOutcome), { target: { value: "confirmed_not_submitted" } });
    await switchToOperation("operation-B");
    expect(within(reconciliationPanel()).getByLabelText(verifiedOutcome)).toHaveProperty("value", "confirmed_submitted");
    expect(within(reconciliationPanel()).getByLabelText(reference)).toHaveProperty("value", "");
    expect(within(reconciliationPanel()).getByLabelText(evidence)).toHaveProperty("value", "");
    await switchToOperation("operation-A");
    expect(within(reconciliationPanel()).getByLabelText(verifiedOutcome)).toHaveProperty("value", "confirmed_not_submitted");
    expect(within(reconciliationPanel()).getByLabelText(evidence)).toHaveProperty("value", "Synthetic evidence for A");
    fireEvent.change(within(reconciliationPanel()).getByLabelText(verifiedOutcome), { target: { value: "confirmed_submitted" } });
    expect(within(reconciliationPanel()).getByLabelText(reference)).toHaveProperty("value", "manually-verified-A");
    expect(seen.every(request => request.method === "GET")).toBe(true);
  });

  it("does not prefill B's reference from a delayed provider result for A", async () => {
    const a = deferred(), b = deferred();
    const seen = mount(url => url.endsWith("/operation-A/provider-status") ? a.promise
      : url.endsWith("/operation-B/provider-status") ? b.promise : undefined, [], ops);
    await switchToOperation("operation-A");
    fireEvent.click(within(reconciliationPanel()).getByRole("button", { name: lookup }));
    await switchToOperation("operation-B");
    fireEvent.click(within(reconciliationPanel()).getByRole("button", { name: lookup }));
    expect(seen.find(request => request.url.endsWith("/operation-A/provider-status"))?.signal?.aborted).toBe(true);
    await act(async () => a.resolve(reconcileProviderStatus("operation-A")));
    expect(within(reconciliationPanel()).getByLabelText(reference)).toHaveProperty("value", "");
    expect(within(reconciliationPanel()).getByRole("button", { name: /Durum sorgulanıyor|Checking provider status/ })).toHaveProperty("disabled", true);
    await act(async () => b.resolve(reconcileProviderStatus("operation-B")));
    expect(within(reconciliationPanel()).getByLabelText(reference)).toHaveProperty("value", "provider-operation-B");
    expect(seen.every(request => request.method === "GET")).toBe(true);
  });

  it("keeps the current operation's manually edited reference when its lookup completes", async () => {
    const a = deferred();
    const seen = mount(url => url.endsWith("/operation-A/provider-status") ? a.promise : undefined, [], ops);
    await switchToOperation("operation-A");
    fireEvent.click(within(reconciliationPanel()).getByRole("button", { name: lookup }));
    fireEvent.change(within(reconciliationPanel()).getByLabelText(reference), { target: { value: "manually-confirmed-A" } });
    await act(async () => a.resolve(reconcileProviderStatus("operation-A")));
    expect(within(reconciliationPanel()).getByLabelText(reference)).toHaveProperty("value", "manually-confirmed-A");
    expect(seen.every(request => request.method === "GET")).toBe(true);
  });
});
