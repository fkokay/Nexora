import React from 'react';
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
function mount(extra:(url:string)=>Promise<unknown>|undefined,pending:unknown[]=[]){
 const seen:{url:string;method:string;signal?:AbortSignal|null}[]=[];
 render(<CommandProvider><IntegrationQueuePage token="offline-only" requestApi={async (url, _token, options) => {
   seen.push({url, method:options?.method ?? 'GET', signal:options?.signal});
   if ((options?.method ?? 'GET')!=='GET') throw Error('No mutations allowed in offline UI tests');
   const supplied=extra(url); if(supplied) return await supplied as never;
   if(url.startsWith('/api/integrations/operations?')) return {items:[],page:1,pageSize:25,totalCount:0} as never;
   if(url==='/api/e-documents/submissions') return pending as never;
   if(url.startsWith('/api/screen-views/')) return {fields:[]} as never;
   if(url.startsWith('/api/e-documents/source-documents?')) return [doc('A'),doc('B')] as never;
   throw Error('Unexpected local fixture request '+url);
 }} /></CommandProvider>);
 return seen;
}
describe('isolated operations UI', () => {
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
