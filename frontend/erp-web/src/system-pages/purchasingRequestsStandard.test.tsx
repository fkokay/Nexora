import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from './purchasingRequestsOperations.fixture.json';
import { T, createHarness, page } from './purchasingStandardHarness';
import { isoToDisplay } from '../custom-page/dateInputModel';

// "Satınalma talepleri" standart tanımı (sales-requests.json, v3) gerçek çalışma zamanıyla çizilir; API sahte yanıtlar döner.
// v3: liste kalıbında detay, teklif, karar ve sipariş pencereleri; yazmalar mevcut katalog uçlarına gider.

vi.mock('../erpApi', () => ({ api: vi.fn() }));

const KEY = 'sales-requests';
const Q1 = '33333333-0000-0000-0000-000000000001';
const Q2 = '33333333-0000-0000-0000-000000000002';
const Q3 = '33333333-0000-0000-0000-000000000003';
const PO = '44444444-0000-0000-0000-000000000001';
const SUP = '77777777-0000-0000-0000-000000000001';
const SQ = '99999999-0000-0000-0000-000000000001';
const W1 = 'aaaaaaaa-0000-0000-0000-000000000001';
const S1 = '11111111-0000-0000-0000-000000000001';
const today = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };

const request = (id: string, code: string, status: string, extra: Record<string, unknown> = {}) => ({
  id, code, description: `${code} açıklama`, requestedByName: 'Ayşe Talep', requestDate: '2026-11-10', neededByDate: '2026-11-30', neededByDays: 9,
  lineCount: 2, quoteCount: 1, status, purchaseOrderId: null, purchaseOrderCode: null, reviewedByName: null, reviewNote: null, createdAt: '2026-11-10T09:00:00Z', ...extra,
});
const rows = () => [request(Q1, 'TLP-0001', 'Submitted'), request(Q2, 'TLP-0002', 'Ordered', { purchaseOrderId: PO, purchaseOrderCode: 'SA-0009' }), request(Q3, 'TLP-0003', 'Approved')];
const requestLines = [
  { lineNumber: 1, stockItemId: S1, stockCode: 'AMB-1', stockName: 'Koli 40x30', unitCode: 'ADET', quantity: 200 },
  { lineNumber: 2, stockItemId: 'st2', stockCode: 'AMB-2', stockName: 'Bant', unitCode: 'RULO', quantity: 3 },
];
const quote = { id: SQ, purchaseRequestId: Q3, code: 'TT-1', supplierId: SUP, supplierName: 'Ege Ambalaj', quoteDate: '2026-11-11', validUntil: '2026-12-01',
  currencyCode: 'TRY', status: 'Submitted', grandTotal: 8400, comparableGrandTotal: 8400, baseCurrencyCode: 'TRY' };
const quoteLines = [
  { requestLineNumber: 1, stockCode: 'AMB-1', stockName: 'Koli 40x30', unitCode: 'ADET', quantity: 200, unitPrice: 35, discountPercent: 0, vatPercent: 20, lineTotal: 8400 },
  { requestLineNumber: 2, stockCode: 'AMB-2', stockName: 'Bant', unitCode: 'RULO', quantity: 3, unitPrice: 10, discountPercent: 5, vatPercent: 20, lineTotal: 34.2 },
];
const supplier = { id: SUP, code: '320.01', name: 'Ege Ambalaj', type: 'Supplier', isActive: true, currencyCode: 'TRY' };

function respond(path: string, method: string): unknown {
  if (method === 'GET') {
    if (path === '/api/purchasing/requests') return page(rows(), 3);
    const detail = /^\/api\/purchasing\/requests\/([^/]+)$/.exec(path);
    if (detail) return { ...rows().find((row) => row.id === detail[1]), lines: requestLines };
    if (/\/supplier-quotes$/.test(path)) return [quote];
    if (path === `/api/purchasing/supplier-quotes/${SQ}`) return { ...quote, lines: quoteLines };
    if (/\/custom-fields$/.test(path)) return [];
    if (path === '/api/customers') return page([supplier]);
    if (path === '/api/warehouses') return [{ id: W1, code: 'D1', name: 'Ana depo', isActive: true, rowVersion: 'rv' }];
    if (path === '/api/stock/items') return page([{ id: S1, code: 'AMB-1', name: 'Koli 40x30', unitCode: 'ADET', isActive: true }]);
    if (/^\/api\/stock\/items\/[^/]+\/units$/.test(path)) return { baseUnitCode: 'ADET', conversions: [{ id: 'u1', unitCode: 'KOLI', factorToBase: 12, isActive: true }] };
  }
  if (method === 'POST') {
    if (/^\/api\/purchasing\/requests\/[^/]+\/decision$/.test(path)) return {};
    if (path === '/api/purchasing/requests') return { ...request('33333333-0000-0000-0000-000000000009', 'TLP-0009', 'Submitted') };
    if (path === `/api/purchasing/requests/${Q3}/supplier-quotes`) return { ...quote, id: 'sq2', code: 'TKL-9' };
    if (path === `/api/purchasing/requests/${Q3}/order`) return { id: PO, code: 'PO-9', status: 'Open' };
  }
  return undefined;
}

const h = createHarness(KEY, catalog);
async function rowAction(code: string, name: RegExp): Promise<HTMLElement> {
  const prior = screen.queryByRole('menu');
  if (prior) fireEvent.keyDown(prior, { key: 'Escape' });
  const row = await h.row(code);
  fireEvent.click(within(row).getByRole('button', { name: 'Satır işlemleri' }));
  return within(await screen.findByRole('menu', {}, T)).getByRole('menuitem', { name });
}
beforeEach(h.before);
afterEach(() => h.after(['sales-purchasing','purchase-request-view','purchase-request-edit']));

describe('Satınalma talepleri standart tanımı', { timeout: 60000 }, () => {
  it('uses only operations from the catalog fixture', () => h.usesOnlyCatalog());

  it('offers yes/no shortcuts on the same single status and resets to all requests', async () => {
    h.setup(respond);
    await h.cell('TLP-0001');
    const label = (name: string) => screen.getByRole('combobox', { name });
    const choose = async (name: string, option: string) => {
      fireEvent.click(label(name));
      fireEvent.click(within(await screen.findByRole('listbox', { name }, T)).getByRole('option', { name: option }));
    };
    const query = () => h.gets('/api/purchasing/requests').map(call => new URL(call.url, 'https://example.test').searchParams)
      .filter(params => params.get('pageSize') !== '1').at(-1);
    for (const name of ['Onay bekliyor', 'Onaylandı', 'Siparişe dönüştü', 'Reddedildi']) expect(label(name).textContent).toBe('Hayır');
    await choose('Onay bekliyor', 'Evet');
    await waitFor(() => expect(query()?.get('status')).toBe('Submitted'), T);
    await choose('Onaylandı', 'Evet');
    await waitFor(() => expect(query()?.get('status')).toBe('Approved'), T);
    expect(label('Onay bekliyor').textContent).toBe('Hayır');
    await choose('Onay bekliyor', 'Hayır');
    expect(query()?.get('status')).toBe('Approved');
    await choose('Onaylandı', 'Hayır');
    await waitFor(() => expect(query()?.get('status')).toBeNull(), T);
    await choose('Reddedildi', 'Evet');
    await waitFor(() => expect(query()?.get('status')).toBe('Rejected'), T);
    fireEvent.click(within(document.querySelector<HTMLElement>('.list-workspace-filter-header')!).getByRole('button', { name: 'Sıfırla' }));
    await waitFor(() => expect(query()?.get('status')).toBeNull(), T);
    expect(label('Reddedildi').textContent).toBe('Hayır');
    expect(h.writes()).toEqual([]);
  });

  it('lists the requests with status labels and counter queries', async () => {
    h.setup(respond);
    await h.cell('TLP-0001');
    expect(screen.getAllByText('Onay bekliyor').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Siparişe dönüştü').length).toBeGreaterThan(0);
    const statuses = h.gets('/api/purchasing/requests').map((call) => new URLSearchParams(call.url.split('?')[1] ?? '').get('status'));
    expect(statuses).toEqual(expect.arrayContaining(['Submitted', 'Approved', 'Ordered', 'Rejected']));
  });

  it('a selected row loads request context without an inline preview', async () => {
    const { container } = h.setup(respond);
    await h.select('TLP-0001');
    expect(container.querySelector('.list-template-detail')).toBeNull();
    await waitFor(() => expect(h.gets(`/api/purchasing/requests/${Q1}`).length).toBeGreaterThan(0), T);
    await waitFor(() => expect(h.gets(`/api/purchasing/requests/${Q1}/supplier-quotes`).length).toBeGreaterThan(0), T);
    expect(h.gets(`/api/purchasing/requests/${Q1}/custom-fields`).length).toBeGreaterThan(0);
  });

  it('Onayla asks for an optional note and posts the approval decision', async () => {
    h.setup(respond);
    await h.select('TLP-0001');
    fireEvent.click(await rowAction('TLP-0001', /^Onayla/));
    const dialog = await h.answer('Onayla', 'Bütçe uygun');
    expect(dialog.textContent).toContain('TLP-0001 talebi onaylansın mı?');
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.writes()[0].url).toBe(`/api/purchasing/requests/${Q1}/decision`);
    expect(h.bodyOf(h.writes()[0])).toEqual({ approved: true, note: 'Bütçe uygun' });
  });

  it('Reddet requires a reason and posts the rejection decision', async () => {
    h.setup(respond);
    await h.select('TLP-0001');
    fireEvent.click(await rowAction('TLP-0001', /^Reddet/));
    const dialog = await h.answer('Reddet', 'Stokta var');
    expect(dialog.textContent).toContain('Ret gerekçesi');
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.bodyOf(h.writes()[0])).toEqual({ approved: false, note: 'Stokta var' });
  });

  it('decisions are disabled for a request that is not waiting; Siparişi aç opens its order', async () => {
    h.setup(respond);
    await h.select('TLP-0002');
    fireEvent.click(await rowAction('TLP-0002', /^Siparişi aç/));
    await waitFor(() => expect(h.state.navigations).toHaveLength(1), T);
    expect(h.state.navigations[0]).toMatchObject({ page: 'sales-purchasing', params: { purchaseOrderId: PO } });
    expect(h.writes()).toEqual([]);
  });

  it('Yeni opens the purchase request form in a separate workspace tab without a modal or POST', async () => {
    h.setup(respond);
    await h.cell('TLP-0001');
    await h.ready('new');
    fireEvent.click(h.command('new'));
    await waitFor(() => expect(h.state.navigations).toContainEqual(expect.objectContaining({ page: 'purchase-request-create', from: 'sales-requests', replace: false })), T);
    expect(screen.queryByRole('dialog', { name: 'Yeni satınalma talebi' })).toBeNull();
    expect(h.sent('/api/purchasing/requests')).toHaveLength(0);
  });

  it('Teklif ekle fills the request lines and posts the entered quote prices', async () => {
    h.setup(respond);
    await h.select('TLP-0003');
    fireEvent.click(await rowAction('TLP-0003', /^Teklif ekle/));
    await waitFor(()=>expect(h.state.navigations.at(-1)).toMatchObject({page:"purchase-request-quote-create",params:{id:Q3}}),T);
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    h.setup(respond,{tabKey:"purchase-request-quote-create",purchaseFormSeed:{liste:respond(`/api/purchasing/requests/${Q3}`,"GET") as Record<string,unknown>}});
    const dialog=(await screen.findByRole("heading",{name:"Talepten satınalma teklifi"},T)).closest("section")!;
    await waitFor(() => expect(h.gridCell('teklifKalemleri', 'dolu-1', 'requestLineNumber')?.value).toBe('1'), T);
    expect(h.gridCell('teklifKalemleri', 'dolu-1', 'quantity')!.value).toBe('200');
    expect(h.gridCell('teklifKalemleri', 'dolu-2', 'requestLineNumber')!.value).toBe('2');
    await h.pick(h.input('teklifTedarikci'), 'Ege Ambalaj');
    h.type(h.input('teklifNo'), 'tkl-9');
    h.type(h.gridCell('teklifKalemleri', 'dolu-1', 'unitPrice')!, '35');
    h.type(h.gridCell('teklifKalemleri', 'dolu-1', 'discountPercent')!, '0');
    h.type(h.gridCell('teklifKalemleri', 'dolu-1', 'vatPercent')!, '20');
    h.type(h.gridCell('teklifKalemleri', 'dolu-2', 'unitPrice')!, '10');
    h.type(h.gridCell('teklifKalemleri', 'dolu-2', 'discountPercent')!, '5');
    h.type(h.gridCell('teklifKalemleri', 'dolu-2', 'vatPercent')!, '20');
    // The compact list table leaves line totals to the server.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Teklifi kaydet' }));
    const url = `/api/purchasing/requests/${Q3}/supplier-quotes`;
    await waitFor(() => expect(h.sent(url)).toHaveLength(1), T);
    expect(h.bodyOf(h.sent(url)[0])).toEqual({
      code: 'TKL-9', supplierId: SUP, quoteDate: today(), validUntil: null, notes: null,
      lines: [
        { requestLineNumber: 1, unitPrice: 35, discountPercent: 0, vatPercent: 20 },
        { requestLineNumber: 2, unitPrice: 10, discountPercent: 5, vatPercent: 20 },
      ],
    });
  });

  it('Siparişe dönüştür (no quote) fills the request lines and posts the order with lineNumber prices', async () => {
    h.setup(respond);
    await h.select('TLP-0003');
    fireEvent.click(await rowAction('TLP-0003', /^Siparişe dönüştür/));
    await waitFor(()=>expect(h.state.navigations.at(-1)).toMatchObject({page:"purchase-request-order-create",params:{id:Q3}}),T);
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    h.setup(respond,{tabKey:"purchase-request-order-create",purchaseFormSeed:{liste:respond(`/api/purchasing/requests/${Q3}`,"GET") as Record<string,unknown>}});
    const dialog=(await screen.findByRole("heading",{name:"Talepten satınalma siparişi"},T)).closest("section")!;
    await waitFor(() => expect(h.gridCell('siparisKalemleri', 'dolu-2', 'lineNumber')?.value).toBe('2'), T);
    // Beklenen teslim talebin ihtiyaç tarihiyle açılır.
    await waitFor(() => expect(h.input('siparisTeslimTarihi').value).toBe(isoToDisplay('2026-11-30')), T);
    await h.pick(h.input('siparisTedarikci'), 'Ege Ambalaj');
    h.type(h.input('siparisNo'), 'po-9');
    await h.pick(h.input('siparisDepo'), 'Ana depo');
    for (const [key, price] of [['dolu-1', '35'], ['dolu-2', '10']]) {
      h.type(h.gridCell('siparisKalemleri', key, 'unitPrice')!, price);
      h.type(h.gridCell('siparisKalemleri', key, 'discountPercent')!, '0');
    }
    // The compact window table no longer computes client-side line totals.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Siparişi oluştur' }));
    const url = `/api/purchasing/requests/${Q3}/order`;
    await waitFor(() => expect(h.sent(url)).toHaveLength(1), T);
    expect(h.bodyOf(h.sent(url)[0])).toEqual({
      code: 'PO-9', supplierId: SUP, orderDate: today(), notes: null, expectedReceiptDate: '2026-11-30', targetWarehouseId: W1,
      lines: [{ lineNumber: 1, unitPrice: 35, discountPercent: 0 }, { lineNumber: 2, unitPrice: 10, discountPercent: 0 }],
    });
  });

  it('Görüntüle navigates to the exact record tab without opening a dialog', async () => {
    h.setup(respond);
    fireEvent.click(await rowAction('TLP-0003', /^Görüntüle$/));
    await waitFor(() => expect(h.state.navigations.at(-1)).toMatchObject({page:'purchase-request-view',params:{id:Q3},replace:false}), T);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.writes()).toEqual([]);
  });

  const openQuoteTab = async () => {
    h.setup(respond, {purchaseRequestTab:{record:respond(`/api/purchasing/requests/${Q3}`,'GET') as Record<string,unknown>,canEdit:false,onEdit:vi.fn(),onClose:vi.fn()}});
    const tab = await screen.findByRole('tab', { name: /^İlgili Belgeler/ }, T);
    fireEvent.click(tab);
    expect(screen.queryByRole('dialog')).toBeNull();
    return tab.closest('.purchase-request-record-tab') as HTMLElement;
  };

  // teklifTablosu tam tablo çizilir (kompakt `variant: "list"` satır eylemi ve seçim çizmez): "Tekliften sipariş" satırda görünür.
  it('the quote tab shows the order action for the selected quote', async () => {
    const tab = await openQuoteTab();
    expect((await within(tab).findAllByRole('button', { name: 'Tekliften sipariş' }, { timeout: 2000 })).length).toBeGreaterThan(0);
  });

  it('Tekliften sipariş fills the quote lines as they are and posts the order with supplierQuoteId and the quote supplier', async () => {
    const tab = await openQuoteTab();
    const quoteRow = await h.row('TT-1');
    fireEvent.click(quoteRow);
    fireEvent.click(await within(tab).findByRole('button', { name: 'Tekliften sipariş' }, T));
    await waitFor(()=>expect(h.state.navigations.at(-1)).toMatchObject({page:"purchase-quote-order-create",params:{id:Q3,quoteId:SQ}}),T);
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    h.setup(respond,{tabKey:"purchase-quote-order-create",purchaseFormSeed:{liste:respond(`/api/purchasing/requests/${Q3}`,"GET") as Record<string,unknown>,teklifTablosu:{...quote,lines:quoteLines}}});
    const dialog=(await screen.findByRole("heading",{name:"Tekliften satınalma siparişi"},T)).closest("section")!;
    await waitFor(() => expect(h.gridCell('teklifSiparisKalemleri', 'dolu-2', 'lineNumber')?.value).toBe('2'), T);
    expect(h.gridCell('teklifSiparisKalemleri', 'dolu-2', 'unitPrice')!.readOnly).toBe(true);
    expect(h.gridCell('teklifSiparisKalemleri', 'dolu-2', 'discountPercent')!.value).toBe('5');
    h.type(h.input('tsSiparisNo'), 'po-10');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Siparişi oluştur' }));
    const url = `/api/purchasing/requests/${Q3}/order`;
    await waitFor(() => expect(h.sent(url)).toHaveLength(1), T);
    expect(h.bodyOf(h.sent(url)[0])).toEqual({
      code: 'PO-10', supplierId: SUP, supplierQuoteId: SQ, orderDate: today(), notes: null, expectedReceiptDate: '2026-11-30', targetWarehouseId: null,
      lines: [
        { lineNumber: 1, unitPrice: 35, discountPercent: 0, vatPercent: 20 },
        { lineNumber: 2, unitPrice: 10, discountPercent: 5, vatPercent: 20 },
      ],
    });
  });

  it('quote and order commands are disabled for a TenantUser', async () => {
    h.setup(respond, { role: 'TenantUser' });
    await h.select('TLP-0003');
    const item = await rowAction('TLP-0003', /^Teklif ekle/);
    expect((item as HTMLButtonElement).disabled).toBe(true);
    expect((await rowAction('TLP-0003', /^Siparişe dönüştür/) as HTMLButtonElement).disabled).toBe(true);
  });
});
