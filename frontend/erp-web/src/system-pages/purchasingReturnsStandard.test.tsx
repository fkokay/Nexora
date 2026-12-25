import { listRowAction } from './listRowMenu';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from './purchasingReturnsOperations.fixture.json';
import { T, createHarness, page } from './purchasingStandardHarness';

// "Alış iadeleri" standart tanımı (sales-purchase-returns.json, v3): Liste kalıbı ve pencereler, onaylı iptal, eski ekrana geçiş ve
// seçilen faturanın iade edilebilir satırlarından yeni iade (fill + skipWhenZero, autoId requestId).

vi.mock('../erpApi', () => ({ api: vi.fn() }));

const KEY = 'sales-purchase-returns';
const S1 = 'aaaaaaaa-1111-0000-0000-000000000001';
const S2 = 'aaaaaaaa-1111-0000-0000-000000000002';
const INV = '88888888-0000-0000-0000-000000000001';
const W1 = 'aaaaaaaa-0000-0000-0000-000000000001';
const IL1 = 'dddddddd-0000-0000-0000-000000000001';
const IL2 = 'dddddddd-0000-0000-0000-000000000002';
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const today = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };
const invoice = (id: string, code: string, status: string) => ({ id, code, supplierId: 's1', supplierName: 'Ege Ambalaj', invoiceDate: '2026-11-05', currencyCode: 'TRY',
  status, grandTotal: 1200, paidAmount: 0, outstandingAmount: 1200, lineCount: 2 });
const returnable = (id: string, n: number, code: string, invoiced: number, returned: number) => ({
  purchaseInvoiceLineId: id, orderLineNumber: n, stockItemId: `st${n}`, stockCode: code, stockName: `${code} adı`, unitCode: 'ADET', invoicedQuantity: invoiced,
  returnedQuantity: returned, remainingQuantity: invoiced - returned, unitPrice: 200, discountPercent: 0, vatPercent: 20,
});
let returnFailure: string | null = null;
const ret = (id: string, code: string, status: string) => ({
  id, code, returnDate: '2026-11-12', supplierId: 's1', supplierName: 'Ege Ambalaj', purchaseInvoiceId: INV, invoiceCode: 'AF-0001',
  warehouseId: 'w1', warehouseName: 'Ana depo', lineCount: 1, grandTotal: 240, currencyCode: 'TRY', status, createdAt: '2026-11-12',
});
const rows = () => [ret(S1, 'AI-0001', 'Posted'), ret(S2, 'AI-0002', 'Voided')];

function respond(path: string, method: string): unknown {
  if (method === 'GET') {
    if (path === '/api/purchasing/returns') return page(rows());
    const one = /^\/api\/purchasing\/returns\/([^/]+)$/.exec(path);
    if (one) {
      return { ...rows().find((row) => row.id === one[1]), subtotal: 200, discountTotal: 0, taxTotal: 40, notes: null,
        lines: [{ orderLineNumber: 1, stockCode: 'AMB-1', stockName: 'Koli 40x30', unitCode: 'ADET', quantity: 1, enteredQuantity: 1, unitPrice: 200, discountAmount: 0, vatPercent: 20, taxAmount: 40, lineTotal: 240 }] };
    }
  }
  if (method === 'GET') {
    if (path === '/api/purchasing/invoices') return page([invoice(INV, 'AF-0001', 'Posted'), invoice('88888888-0000-0000-0000-000000000002', 'AF-0002', 'Voided')]);
    if (path === `/api/purchasing/invoices/${INV}/returnable-lines`) return [returnable(IL1, 1, 'AMB-1', 4, 1), returnable(IL2, 2, 'AMB-2', 2, 2)];
    if (path === '/api/warehouses') return [{ id: W1, code: 'D1', name: 'Ana depo', isActive: true, rowVersion: 'rv' }];
    if (path === `/api/warehouses/${W1}/locations`) return [];
  }
  if (method === 'POST' && /^\/api\/purchasing\/returns\/[^/]+\/void$/.test(path)) return {};
  if (method === 'POST' && path === `/api/purchasing/invoices/${INV}/returns`) {
    if (returnFailure) { const message = returnFailure; returnFailure = null; throw Object.assign(new Error(message), { status: 409, serverError: message }); }
    return { id: 'ret9', code: 'AI-0009', purchaseInvoiceId: INV, status: 'Posted' };
  }
  return undefined;
}

const h = createHarness(KEY, catalog);
const rowAction = async (code: string, name: RegExp) => listRowAction(await h.row(code), name);
beforeEach(() => { h.before(); returnFailure = null; });
afterEach(() => h.after(['sales-purchase-invoices']));

describe('Alış iadeleri standart tanımı', { timeout: 60000 }, () => {
  it('uses only operations from the catalog fixture', () => h.usesOnlyCatalog());

  it('keeps the actual page-local voided count in one compact footer summary without a card', async () => {
    const { container } = h.setup(respond);
    await h.cell('AI-0001');
    const band = container.querySelector<HTMLElement>('.list-workspace-metric-totals')!;
    expect(band.querySelectorAll('.list-workspace-metric-value')).toHaveLength(1);
    expect(container.querySelector('.list-template-indicators')).toBeNull();
    expect(within(band).getByText('İptal', { exact: true })).toBeTruthy();
    expect(within(band).getByText('1', { exact: true })).toBeTruthy();
    expect(within(band).getByText('bu sayfa', { exact: true })).toBeTruthy();
    const grid = container.querySelector('.list-workspace-results .list-template-main')!;
    expect(grid.compareDocumentPosition(band) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps published title changes and leaves a different set of indicators alone', async () => {
    const compatible = structuredClone(h.standard.definition);
    compatible.components.find(item => item.id === 'iptalGostergesi')!.props!.title = 'İptal edilen iadeler';
    const { container } = h.setup(respond, { publishedOverride: compatible });
    await screen.findByText('İptal edilen iadeler', {}, T);
    expect(container.querySelector('.list-template-indicators.is-compact')).toBeTruthy();
    cleanup();
    const different = structuredClone(compatible);
    different.components.push({ id: 'taslakGostergesi', type: 'metric', props: {
      title: 'Taslak iadeler', query: 'iadeler', countWhen: "iadeler.satir.status == 'Draft'", slot: 'indicators',
    } });
    const view = h.setup(respond, { publishedOverride: different });
    await screen.findByText('Taslak iadeler', {}, T);
    expect(view.container.querySelector('.list-template-indicators.is-compact')).toBeNull();
    expect(view.container.querySelectorAll('.list-template-indicators .tenant-page-metric')).toHaveLength(2);
  });

  it('lists the returns and opens the read-only document with its lines', async () => {
    h.setup(respond);
    await h.select('AI-0001');
    await waitFor(() => expect(h.gets(`/api/purchasing/returns/${S1}`).length).toBeGreaterThan(0), T);
    expect(screen.getByRole('searchbox', { name: 'Listede ara' })).toBeTruthy();
    fireEvent.click(await rowAction('AI-0001', /^Aç/));
    const dialog = await screen.findByRole('dialog', { name: /Alış iadesi · AI-0001/ }, T);
    expect(await within(dialog).findByText('Koli 40x30', { selector: 'td, td *' }, T)).toBeTruthy();
    const table = within(dialog).getByRole('table', { name: 'Satırlar' });
    expect(table.classList.contains('advanced-grid-table')).toBe(true);
    expect(within(table).getByRole('columnheader', { name: 'Stok kodu' })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'Stok adı' })).toBeTruthy();
    expect(within(dialog).queryByRole('searchbox')).toBeNull();
    expect(dialog.querySelector('.advanced-grid-page-size, .list-workspace-page-size')).toBeNull();
    expect(h.writes()).toEqual([]);
  });

  it('İadeyi iptal et asks first and voids the selected return', async () => {
    h.setup(respond);
    await h.select('AI-0001');
    await waitFor(() => expect(h.gets(`/api/purchasing/returns/${S1}`).length).toBeGreaterThan(0), T);
    fireEvent.click(await rowAction('AI-0001', /^İptal et/));
    expect((await screen.findByRole('alertdialog', {}, T)).textContent).toContain('AI-0001 alış iadesi iptal edilsin mi?');
    await h.answer('Onayla');
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.writes()[0]).toMatchObject({ method: 'POST', url: `/api/purchasing/returns/${S1}/void` });
  });

  it('Faturayı aç opens the modern invoice detail by id', async () => {
    h.setup(respond);
    await h.select('AI-0002');
    fireEvent.click(await rowAction('AI-0002', /^Faturayı aç/));
    await waitFor(() => expect(h.state.navigations).toHaveLength(1), T);
    expect(h.state.navigations[0]).toMatchObject({ page: 'purchase-invoice-view', params: { id: INV } });
  });

  it('Yeni iade picks a posted invoice, fills its returnable lines and posts only the non-zero ones with a requestId', async () => {
    const list=h.setup(respond);
    await h.cell('AI-0001');
    await h.ready('new');
    fireEvent.click(h.command('new'));
    await waitFor(()=>expect(h.state.navigations.at(-1)).toMatchObject({page:"purchase-return-create",replace:false}),T);
    expect(screen.queryByRole("dialog")).toBeNull();
    list.unmount();
    h.setup(respond,{tabKey:"purchase-return-create"});
    const dialog=(await screen.findByRole("heading",{name:"Yeni alış iadesi"},T)).closest("section")!;
    // Yalnız işlenmiş faturalar seçilebilir.
    fireEvent.click(h.input('iadeFatura'));
    await screen.findByRole('option', { name: /^AF-0001/ }, T);
    expect(screen.queryByRole('option', { name: /^AF-0002/ })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: /^AF-0001/ }));
    await waitFor(() => expect(h.gridCell('iadeKalemleri', 'dolu-1', 'quantity')?.value).toBe('3'), T);
    expect(h.gridCell('iadeKalemleri', 'dolu-2', 'quantity')!.value).toBe('0');
    expect(await within(dialog).findByText(/Gönderilecek satır: 1\./, {}, T)).toBeTruthy();
    await h.pick(h.input('iadeDepo'), 'Ana depo');
    h.type(h.gridCell('iadeKalemleri', 'dolu-1', 'quantity')!, '2');
    returnFailure = 'İade miktarı depodaki stoğu aşıyor.';
    fireEvent.click(within(dialog).getByRole('button', { name: 'İadeyi kaydet' }));
    expect(await within(dialog).findByText(/İade miktarı depodaki stoğu aşıyor\./, {}, T)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'İadeyi kaydet' }));
    const url = `/api/purchasing/invoices/${INV}/returns`;
    await waitFor(() => expect(h.sent(url)).toHaveLength(2), T);
    const [first, second] = h.sent(url).map((call) => h.bodyOf(call));
    expect(second).toEqual({ requestId: expect.stringMatching(GUID), warehouseId: W1, returnDate: today(),
      lines: [{ purchaseInvoiceLineId: IL1, quantity: 2, unitCode: 'ADET' }] });
    // Yeniden deneme aynı istek kimliğini taşır (sunucu aynı içerikte var olan iadeyi döner).
    expect(second.requestId).toBe(first.requestId);
    await waitFor(()=>expect(h.state.navigations.at(-1)).toMatchObject({page:KEY,refresh:true}),T);
  });

  it('the list has no legacy screen action', async () => {
    h.setup(respond);
    await h.cell('AI-0001');
    await h.ready('new');
    expect(screen.queryByRole('button', { name: /Eski ekranda aç/ })).toBeNull();
  });
});
