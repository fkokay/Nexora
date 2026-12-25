import { listRowAction } from './listRowMenu';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageParamsOf, setPageParams } from '../pageNavigation';
import catalog from './purchasingQuotesOperations.fixture.json';
import { T, page, query, salesHarness } from './salesStandardHarness';

// "Tedarikçi teklifleri" standart tanımı (sales-purchase-quotes.json, Liste kalıbı): liste, detay ve talep üzerinden teklif girişi.

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));

const KEY = 'sales-purchase-quotes';
const SQ1 = 'bbbbbbbb-0000-0000-0000-000000000001';
const REQ = '33333333-0000-0000-0000-000000000001';
const PO = '55555555-0000-0000-0000-000000000001';
const supplier = { id: 's1', code: 'TED-1', name: 'Ege Ambalaj', type: 'Supplier', isActive: true };
const request = { id: REQ, code: 'TLP-0001', description: 'Ambalaj ihtiyacı', status: 'Approved', lineCount: 1 };
let created: Record<string, unknown> | null;
const quote = { id: SQ1, code: 'TT-0001', purchaseRequestId: REQ, requestCode: 'TLP-0001', supplierId: 's1', supplierName: 'Ege Ambalaj', quoteDate: '2026-11-11',
  validUntil: '2026-12-01', status: 'Selected', grandTotal: 8400, currencyCode: 'TRY', purchaseOrderId: PO };

function respond(url: string, method: string, body?: string): unknown {
  const [path] = url.split('?');
  if (method === 'GET') {
    if (path === '/api/purchasing/supplier-quotes') {
      const params = query(url);
      if (params.get('pageSize') === '1') {
        const totals: Record<string, number> = { Submitted: created ? 8 : 7, Selected: 12, NotSelected: 0 };
        return { items: params.get('status') === 'Selected' ? [quote] : [], page: 1, pageSize: 1, totalCount: totals[params.get('status') ?? ''] ?? 0 };
      }
      return page(created ? [quote, created] : [quote]);
    }
    if (path === '/api/purchasing/requests') return page([request]);
    if (path === `/api/purchasing/requests/${REQ}`) return { ...request, lines: [{ lineNumber: 1, stockCode: 'AMB-1', stockName: 'Koli 40x30', unitCode: 'ADET', quantity: 200 }] };
    if (path === '/api/customers') return page([supplier]);
    if (path === '/api/customers/s1') return supplier;
    if (path === `/api/purchasing/supplier-quotes/${SQ1}`)
      return { ...quote, subtotal: 7000, discountTotal: 0, taxTotal: 1400, notes: 'Teslim 5 iş günü', baseCurrencyCode: 'TRY',
        lines: [{ stockCode: 'AMB-1', stockName: 'Koli 40x30', quantity: 200, unitPrice: 35, discountPercent: 0, vatPercent: 20, lineTotal: 8400 }], customFields: [] };
  }
  if (method === 'POST' && path === `/api/purchasing/requests/${REQ}/supplier-quotes`) {
    created = { ...JSON.parse(body ?? '{}'), id: 'sq-new', code: 'TKL-9', requestCode: request.code, supplierName: supplier.name };
    return created;
  }
  throw new Error(`unexpected ${method} ${url}`);
}

const h = salesHarness(KEY, api, catalog, respond);
beforeEach(() => { api.mockReset(); localStorage.clear(); created = null; setPageParams(KEY, {}); h.listen(); });
afterEach(() => { h.reset(); cleanup(); });

describe('Tedarikçi teklifleri standart tanımı', { timeout: 30000 }, () => {
  it('is a v6 preview Liste standard that uses operations from the catalog fixture', () => {
    expect(h.standard).toMatchObject({ screenKey: KEY, version: 6, stage: 'preview' });
    const names = new Set(catalog.operations.map((operation) => operation.name));
    expect(h.standard.definition.queries.filter((item) => !names.has(item.operation))).toEqual([]);
    expect((h.standard.definition.queries as unknown as { kind: string }[]).filter((item) => item.kind !== 'read').length).toBe(1);
    expect((h.standard.definition as unknown as { template: unknown }).template).toEqual({ name: 'list' });
  });

  it('keeps real status totals from the API below the grid, including an empty status', async () => {
    const { container } = h.setup();
    await waitFor(() => {
      const cards = container.querySelector('.list-workspace-metric-totals');
      const filters = container.querySelector('.list-template-filters');
      expect(cards).not.toBeNull();
      expect(filters).not.toBeNull();
      expect(filters!.compareDocumentPosition(cards!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      const values = within(cards as HTMLElement).getAllByText(/^(7|12|0)$/).map(element => element.textContent);
      expect(values).toEqual(['7', '12', '0']);
    }, T);
    const sizeOne = h.gets('/api/purchasing/supplier-quotes').map(x => query(x.url)).filter(p => p.get('pageSize') === '1');
    expect(new Set(sizeOne.map(p => p.get('status')))).toEqual(new Set(['Submitted', 'Selected', 'NotSelected']));
    fireEvent.change(screen.getByPlaceholderText('Teklif no, talep veya tedarikçi ile ara'), { target: { value: 'Ege' } });
    await waitFor(() => {
      const filtered = h.gets('/api/purchasing/supplier-quotes').map(x => query(x.url))
        .filter(p => p.get('pageSize') === '1' && p.get('search') === 'Ege');
      expect(new Set(filtered.map(p => p.get('status')))).toEqual(new Set(['Submitted', 'Selected', 'NotSelected']));
    }, T);
  });

  it('opens the existing form with the validated supplier from Cari Hesaplar and does not write', async () => {
    setPageParams("purchase-quote-create", { quoteSupplierId: supplier.id });
    h.setup("TenantAdmin",undefined,undefined,"purchase-quote-create");
    const opened = (await screen.findByRole("heading",{name:"Yeni satınalma teklifi"},T)).closest("section")!;
    const input = within(opened).getByLabelText('Tedarik\u00e7i') as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe(supplier.name), T);
    expect(pageParamsOf("purchase-quote-create").quoteSupplierId).toBeUndefined();
    expect(h.writes()).toEqual([]);
  });

  it('Yeni teklif selects an approved request, supplier and line price, then posts to that request', async () => {
    const list = h.setup();
    await screen.findByText('TT-0001', { selector: '.tenant-page-data-grid td, .tenant-page-data-grid td *' }, T);
    fireEvent.click(screen.getByRole('button', { name: 'Yeni teklif' }));
    await waitFor(()=>expect(h.state.navigations.at(-1)).toMatchObject({page:"purchase-quote-create",replace:false}),T);
    expect(screen.queryByRole("dialog")).toBeNull();
    list.unmount();
    h.setup("TenantAdmin",undefined,undefined,"purchase-quote-create");
    const opened = (await screen.findByRole("heading",{name:"Yeni satınalma teklifi"},T)).closest("section")!;
    await waitFor(() => expect(query(h.gets('/api/purchasing/requests')[0].url).get('status')).toBe('Approved'), T);
    const requestInput = within(opened).getByLabelText('Onaylı talep');
    fireEvent.focus(requestInput);
    fireEvent.change(requestInput, { target: { value: 'TLP-0001' } });
    fireEvent.click(await screen.findByRole('option', { name: /^TLP-0001/ }, T));
    await waitFor(() => expect((within(opened).getByLabelText('Stok adı (satır 1)') as HTMLInputElement).value).toBe('Koli 40x30'), T);
    const supplierInput = within(opened).getByLabelText('Tedarikçi');
    fireEvent.focus(supplierInput);
    fireEvent.change(supplierInput, { target: { value: 'Ege' } });
    fireEvent.click(await screen.findByRole('option', { name: /^Ege Ambalaj/ }, T));
    fireEvent.change(within(opened).getByLabelText('Teklif no'), { target: { value: 'TKL-9' } });
    fireEvent.change(within(opened).getByLabelText(/^Birim fiyat/), { target: { value: '35' } });
    fireEvent.change(within(opened).getByLabelText(/^İskonto %/), { target: { value: '0' } });
    fireEvent.change(within(opened).getByLabelText(/^KDV %/), { target: { value: '20' } });
    fireEvent.click(within(opened).getByRole('button', { name: 'Teklifi kaydet' }));
    await waitFor(() => expect(h.writes().some((call) => call.url === `/api/purchasing/requests/${REQ}/supplier-quotes`)).toBe(true), T);
    const write = h.writes().find((call) => call.url === `/api/purchasing/requests/${REQ}/supplier-quotes`)!;
    expect(JSON.parse(write.body!)).toMatchObject({ code: 'TKL-9', supplierId: 's1', lines: [{ requestLineNumber: 1, unitPrice: 35, discountPercent: 0, vatPercent: 20 }] });
    await waitFor(()=>expect(h.state.navigations.at(-1)).toMatchObject({page:KEY,refresh:true}),T);
  });

  it('lists the quotes with the first page size; a quote opens its own record information on request', async () => {
    h.setup();
    await h.selectRow('TT-0001');
    await waitFor(() => expect(h.gets(`/api/purchasing/supplier-quotes/${SQ1}`).length).toBeGreaterThan(0), T);
    expect(h.gets('/api/purchasing/supplier-quotes').some(call => query(call.url).get('pageSize') === '50')).toBe(true);
    fireEvent.click(listRowAction(screen.getByText('TT-0001', { selector: '.tenant-page-data-grid td, .tenant-page-data-grid td *' }).closest('tr')!, 'Kayıt bilgileri'));
    const details = await screen.findByRole('dialog', { name: 'Kayıt bilgileri' }, T);
    await waitFor(() => expect(details.textContent).toContain('Teslim 5 iş günü'), T);
    expect(screen.getAllByText('Ege Ambalaj').length).toBeGreaterThan(0);
  });

  it('Aç opens the quote window with its lines', async () => {
    h.setup();
    await h.selectRow('TT-0001');
    await waitFor(() => expect(h.command('open').getAttribute('aria-disabled')).not.toBe('true'), T);
    fireEvent.click(h.command('open'));
    const opened = await h.dialog(/Teklif · TT-0001/);
    await waitFor(() => expect(opened.textContent).toContain('AMB-1'), T);
    expect(within(opened).getByRole('tab', { name: 'Teklif Bilgileri' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(within(opened).getByRole('tab', { name: 'İlgili Belgeler' }));
    fireEvent.click(await within(opened).findByRole('button', { name: 'Siparişi aç' }, T));
    await waitFor(() => expect(h.state.navigations[0]).toMatchObject({ page: 'purchase-order-document', params: { id: PO } }), T);
    expect(h.writes()).toEqual([]);
  });

  it('opens its request (legacy screen) and its order', async () => {
    h.setup();
    await h.selectRow('TT-0001');
    await waitFor(() => expect(h.gets(`/api/purchasing/supplier-quotes/${SQ1}`).length).toBeGreaterThan(0), T);
    fireEvent.click(listRowAction(screen.getByText('TT-0001', { selector: '.tenant-page-data-grid td, .tenant-page-data-grid td *' }).closest('tr')!, 'Kayıt bilgileri'));
    const details = await screen.findByRole('dialog', { name: 'Kayıt bilgileri' }, T);
    fireEvent.click(await within(details).findByRole('button', { name: /^Talebi aç/ }, T));
    await waitFor(() => expect(h.state.navigations).toHaveLength(1), T);
    expect(h.state.navigations[0]).toMatchObject({ page: 'purchase-request-view', params: { id: REQ }, legacy: false });
    fireEvent.click(within(details).getByRole('button', { name: 'Kapat' }));
    fireEvent.click(await h.menuItem(/^Siparişi aç/));
    await waitFor(() => expect(h.state.navigations).toHaveLength(2), T);
    expect(h.state.navigations[1]).toMatchObject({ page: 'sales-purchasing', params: { purchaseOrderId: PO } });
    expect(h.writes()).toEqual([]);
  });
});
