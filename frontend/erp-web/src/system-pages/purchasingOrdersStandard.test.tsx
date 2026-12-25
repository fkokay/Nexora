import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from './purchasingOrdersOperations.fixture.json';
import { T, createHarness, page } from './purchasingStandardHarness';

// "Satınalma siparişleri" standart tanımı (sales-purchasing.json, v3): liste, ayrıntı penceresi, mal kabul penceresi
// (siparişin kalanıyla doldurma, skipWhenZero, autoId requestId) ve eski ekran komutları.

vi.mock('../erpApi', () => ({ api: vi.fn() }));

const KEY = 'sales-purchasing';
const P1 = '55555555-0000-0000-0000-000000000001';
const P2 = '55555555-0000-0000-0000-000000000002';
const W1 = 'aaaaaaaa-0000-0000-0000-000000000001';
const L1 = 'bbbbbbbb-0000-0000-0000-000000000001';
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const today = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };
const RECEIPTS = `/api/purchasing/orders/${P1}/receipts`;
let receiptFailure: string | null = null;

const order = (id: string, code: string, status: string, extra: Record<string, unknown> = {}) => ({
  id, code, supplierId: 's1', supplierName: 'Ege Ambalaj', orderDate: '2026-11-01', expectedReceiptDate: '2026-11-15', lineCount: 1,
  receivedPercent: 40, grandTotal: 1200, currencyCode: 'TRY', status, delayDays: 0, receivedQuantity: 4, orderedQuantity: 10, ...extra,
});
const rows = () => [order(P1, 'SA-0001', 'PartiallyReceived'), order(P2, 'SA-0002', 'Received', { receivedPercent: 100 })];
let transitionRows: ReturnType<typeof order>[] | null = null;
const line = (n: number, code: string, name: string, unitCode: string, quantity: number, received: number) => ({
  lineNumber: n, orderLineNumber: n, stockItemId: `st${n}`, stockCode: code, stockName: name, unitCode, quantity, receivedQuantity: received,
  remainingQuantity: quantity - received, unitPrice: 100, discountPercent: 0, vatPercent: 20, lineTotal: 1200, trackingMode: 'None',
});
const detail = (id: string) => ({
  ...rows().find((row) => row.id === id), subtotal: 1000, discountTotal: 0, taxTotal: 200, notes: 'Acil', postedReceiptCount: 1, invoicedReceiptCount: 0, customFields: [],
  targetWarehouseId: W1,
  // Satır 2 tam alınmış (kalan 0): skipWhenZero onu göndermez.
  lines: [line(1, 'AMB-1', 'Koli 40x30', 'ADET', 10, 4), line(2, 'AMB-2', 'Bant', 'ADET', 5, 5), line(3, 'AMB-3', 'Streç', 'RULO', 5, 0)],
  receipts: [{ id: 'r1', code: 'MK-0001', receiptDate: '2026-11-04', warehouseName: 'Ana depo', lineCount: 1, status: 'Posted', invoice: null }],
});

function respond(path: string, method: string): unknown {
  if (method === 'POST' && (/\/approve$/.test(path) || /\/cancel$/.test(path))) return { status: 'Open' };
  if (method === 'POST' && path === RECEIPTS) {
    if (receiptFailure) { const message = receiptFailure; receiptFailure = null; throw Object.assign(new Error(message), { status: 409, serverError: message }); }
    return { id: 'r2', code: 'MK-0002', purchaseOrderId: P1, purchaseOrderCode: 'SA-0001', warehouseId: W1, warehouseName: 'Ana depo', receiptDate: today(), status: 'Posted', lineCount: 2 };
  }
  if (method !== 'GET') return undefined;
  if (path === '/api/warehouses') return [{ id: W1, code: 'D1', name: 'Ana depo', isActive: true, rowVersion: 'rv' }];
  if (path === `/api/warehouses/${W1}/locations`) return [{ id: L1, warehouseId: W1, code: 'A-01', name: 'Raf 1', parentLocationId: null, isActive: true, rowVersion: 'rv' }];
  if (path === '/api/purchasing/orders') return page(transitionRows ?? rows());
  const one = /^\/api\/purchasing\/orders\/([^/]+)$/.exec(path);
  if (one) return detail(one[1]);
  if (/\/custom-fields$/.test(path)) return [];
  return undefined;
}

const h = createHarness(KEY, catalog);
const orderMenu = async (code: string) => {
  const prior = screen.queryByRole('menu');
  if (prior) fireEvent.keyDown(prior, { key: 'Escape' });
  fireEvent.click(within(await h.row(code)).getByRole('button', { name: 'Satır işlemleri' }));
  return within(await screen.findByRole('menu', {}, T));
};
const rowAction = async (code: string, name: RegExp) => (await orderMenu(code)).getByRole('menuitem', { name });
beforeEach(() => { h.before(); receiptFailure = null; transitionRows = null; });
afterEach(() => h.after(['sales-purchase-receipts', 'purchase-invoice-document']));

const openReceiptDialog = async () => {
  h.setup(respond);
  await h.select('SA-0001');
  fireEvent.click(await rowAction('SA-0001', /^Mal kabul oluştur/));
  await waitFor(()=>expect(h.state.navigations.at(-1)).toMatchObject({page:"purchase-order-receipt-create",params:{id:P1}}),T);
  expect(screen.queryByRole("dialog")).toBeNull();
  cleanup();
  h.setup(respond,{tabKey:"purchase-order-receipt-create",purchaseFormSeed:{liste:detail(P1)}});
  h.state.navigations.length=0;
  const dialog=(await screen.findByRole("heading",{name:"Siparişten mal kabul"},T)).closest("section")!;
  await waitFor(() => expect(h.gridCell('kabulKalemleri', 'dolu-1', 'quantity')?.value).toBe('6'), T);
  // Depo siparişin hedef deposuyla açılır.
  await waitFor(() => expect(h.input('kabulDepo').value).toBe('Ana depo'), T);
  return dialog;
};

describe('Satınalma siparişleri standart tanımı', { timeout: 60000 }, () => {
  it('is a v11 preview standard', () => expect(h.standard).toMatchObject({ screenKey: KEY, version: 11, stage: 'preview' }));

  it('uses only operations from the catalog fixture', () => h.usesOnlyCatalog());

  it('has yes/no status shortcuts and an independent overdue select', async () => {
    h.setup(respond);
    await h.cell('SA-0001');
    const label = (name: string) => screen.getByRole('combobox', { name });
    const choose = async (name: string, option: string) => {
      fireEvent.click(label(name));
      fireEvent.click(within(await screen.findByRole('listbox', { name }, T)).getByRole('option', { name: option }));
    };
    const query = () => h.gets('/api/purchasing/orders').map(call => new URL(call.url, 'https://example.test').searchParams)
      .filter(params => params.get('pageSize') !== '1').at(-1);
    for (const name of ['Açık', 'Kısmen alındı', 'Gecikmiş']) expect(label(name).textContent).toBe('Hayır');
    expect(screen.queryByRole('checkbox', { name: 'Gecikmiş' })).toBeNull();
    await choose('Açık', 'Evet');
    await waitFor(() => expect(query()?.get('status')).toBe('Open'), T);
    await choose('Gecikmiş', 'Evet');
    await waitFor(() => expect(query()?.get('overdue')).toBe('true'), T);
    expect(query()?.get('status')).toBe('Open');
    await choose('Kısmen alındı', 'Evet');
    await waitFor(() => expect(query()?.get('status')).toBe('PartiallyReceived'), T);
    expect(label('Açık').textContent).toBe('Hayır');
    expect(query()?.get('overdue')).toBe('true');
    await choose('Gecikmiş', 'Hayır');
    await waitFor(() => expect(query()?.get('overdue')).not.toBe('true'), T);
    expect(query()?.get('status')).toBe('PartiallyReceived');
    await choose('Gecikmiş', 'Evet');
    await waitFor(() => expect(query()?.get('overdue')).toBe('true'), T);
    fireEvent.click(within(document.querySelector<HTMLElement>('.list-workspace-filter-header')!).getByRole('button', { name: 'Sıfırla' }));
    await waitFor(() => {
      expect(query()?.get('overdue')).not.toBe('true');
      expect(query()?.get('status')).toBeNull();
    }, T);
    expect(h.writes()).toEqual([]);
  });

  it('enables approve only on Draft and confirms before posting it', async () => {
    transitionRows = [order(P1, 'SA-DRAFT', 'Draft'), order(P2, 'SA-OPEN', 'Open')];
    h.setup(respond);
    expect((await orderMenu('SA-OPEN')).queryByRole('menuitem', { name: /^Onayla$/ })).toBeNull();
    fireEvent.click(await rowAction('SA-DRAFT', /^Onayla$/));
    expect(h.writes()).toEqual([]);
    await h.answer('Onayla');
    await waitFor(() => expect(h.sent(`/api/purchasing/orders/${P1}/approve`)).toHaveLength(1), T);
  });

  it('prompts for a cancel reason and confirms only cancellable statuses', async () => {
    transitionRows = [order(P1, 'SA-DRAFT', 'Draft'), order(P2, 'SA-RECEIVED', 'Received'), order('55555555-0000-0000-0000-000000000003', 'SA-PARTIAL', 'PartiallyReceived')];
    h.setup(respond);
    expect((await orderMenu('SA-RECEIVED')).queryByRole('menuitem', { name: /^İptal et$/ })).toBeNull();
    expect((await orderMenu('SA-PARTIAL')).queryByRole('menuitem', { name: /^İptal et$/ })).toBeNull();
    fireEvent.click(await rowAction('SA-DRAFT', /^İptal et$/));
    expect(h.writes()).toEqual([]);
    await h.answer('İptal et', 'Tedarik planı değişti');
    await waitFor(() => expect(h.sent(`/api/purchasing/orders/${P1}/cancel`)).toHaveLength(1), T);
    expect(h.bodyOf(h.sent(`/api/purchasing/orders/${P1}/cancel`)[0])).toMatchObject({ reason: 'Tedarik planı değişti' });
  });

  it('lists the orders with status labels and loads no document', async () => {
    h.setup(respond);
    await h.cell('SA-0001');
    expect(screen.getAllByText('Kısmen alındı').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Tam alındı').length).toBeGreaterThan(0);
    const overdue = h.gets('/api/purchasing/orders').map((call) => new URLSearchParams(call.url.split('?')[1] ?? '').get('overdue'));
    expect(overdue).toContain('true');
    expect(h.gets(`/api/purchasing/orders/${P1}`)).toEqual([]);
  });

  it('opens the read-only order detail window from its row action', async () => {
    h.setup(respond, { params: { purchaseOrderId: P1 } });
    await h.select('SA-0001');
    fireEvent.click(await rowAction('SA-0001', /^Aç/));
    const dialog = await screen.findByRole('dialog', {}, T);
    expect((await within(dialog).findAllByText('Koli 40x30', { selector: 'td, td *' }, T)).length).toBeGreaterThan(0);
    expect(h.gets(`/api/purchasing/orders/${P1}`).length).toBeGreaterThan(0);
    expect(h.writes()).toEqual([]);
  });

  it('does not open an order on double-click inside its actions column', async () => {
    h.setup(respond);
    const trigger = within(await h.row('SA-0001')).getByRole('button', { name: 'Satır işlemleri' });
    fireEvent.doubleClick(trigger.closest('td')!);
    fireEvent.doubleClick(trigger);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.gets(`/api/purchasing/orders/${P1}`)).toHaveLength(0);
    expect(h.writes()).toEqual([]);
  });

  it('a row double-click (Aç) opens the order document page', async () => {
    h.setup(respond);
    fireEvent.doubleClick(await h.cell('SA-0001'));
    expect(await screen.findByRole('dialog', {}, T)).toBeTruthy();
    expect(h.state.navigations).toEqual([]);
  });

  it('Mal kabul oluştur opens the receipt window; Yeni opens the new order system page', async () => {
    h.setup(respond);
    await h.select('SA-0001');
    fireEvent.click(await rowAction('SA-0001', /^Mal kabul oluştur/));
    await waitFor(()=>expect(h.state.navigations.at(-1)).toMatchObject({page:"purchase-order-receipt-create",params:{id:P1}}),T);
    expect(screen.queryByRole("dialog")).toBeNull();
    h.state.navigations.length=0;
    await h.ready('new');
    fireEvent.click(h.command('new'));
    await waitFor(() => expect(h.state.navigations).toHaveLength(1), T);
    expect(h.state.navigations[0]).toMatchObject({ page: 'purchase-order-document' });
    expect(h.state.navigations[0].legacy).toBeFalsy();
  });

  it('receipt dialog fills the remaining quantities; an edit and skipWhenZero shape the posted lines with a requestId', async () => {
    const dialog = await openReceiptDialog();
    // Kalan miktarla dolar: 6, 0 (tam alınmış), 5; sipariş miktarı `orderedQuantity` sütununda.
    expect(h.gridCell('kabulKalemleri', 'dolu-2', 'quantity')!.value).toBe('0');
    expect(h.gridCell('kabulKalemleri', 'dolu-3', 'quantity')!.value).toBe('5');
    expect(await within(dialog).findByText(/Gönderilecek satır: 2/, {}, T)).toBeTruthy();
    h.type(h.gridCell('kabulKalemleri', 'dolu-3', 'quantity')!, '2');
    await h.pick(h.gridCell('kabulKalemleri', 'dolu-3', 'storageLocationId')!, 'A-01');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mal kabulü kaydet' }));
    await waitFor(() => expect(h.sent(RECEIPTS)).toHaveLength(1), T);
    expect(h.bodyOf(h.sent(RECEIPTS)[0])).toEqual({
      requestId: expect.stringMatching(GUID), warehouseId: W1, receiptDate: today(),
      lines: [
        // Fiyatlar sipariş satırından dolar (aynı kodlu sütunlar) ve olduğu gibi gönderilir.
        { orderLineNumber: 1, quantity: 6, unitCode: 'ADET' },
        { orderLineNumber: 3, quantity: 2, unitCode: 'RULO', storageLocationId: L1 },
      ],
      trackingAllocations: [],
    });
    await waitFor(() => expect(screen.queryByRole("heading",{name:"Siparişten mal kabul"})).toBeNull(), T);
  });

  it('the compact receipt window does not expose legacy price or tracking editors', async () => {
    const dialog = await openReceiptDialog();
    expect(h.gridCell('kabulKalemleri', 'dolu-1', 'unitPrice')).toBeNull();
    expect(h.gridCell('kabulKalemleri', 'dolu-1', 'trackingCode')).toBeNull();
    expect(dialog.textContent).toContain('Kabul satırları');
  });

  it('a failed receipt keeps the dialog, shows the server text and retries with the same requestId', async () => {
    const dialog = await openReceiptDialog();
    receiptFailure = 'Sipariş satırında fazla teslim.';
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mal kabulü kaydet' }));
    expect(await within(dialog).findByText(/Sipariş satırında fazla teslim\./, {}, T)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mal kabulü kaydet' }));
    await waitFor(() => expect(h.sent(RECEIPTS)).toHaveLength(2), T);
    const [first, second] = h.sent(RECEIPTS).map((call) => h.bodyOf(call).requestId);
    expect(first).toMatch(GUID);
    expect(second).toBe(first);
  });

  it('Lot/seri izlemeli kabul opens the legacy order screen with the order', async () => {
    const dialog = await openReceiptDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lot/seri izlemeli kabul (eski ekran)' }));
    await waitFor(() => expect(h.state.navigations).toHaveLength(1), T);
    expect(h.state.navigations[0]).toMatchObject({ page: KEY, params: { purchaseOrderId: P1 }, legacy: true });
  });

  it('opens a lot and serial allocation window inside the order receipt flow', async () => {
    const dialog = await openReceiptDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lot/seri dağılımı' }));
    const trackingDialog = await screen.findByRole('dialog', { name: 'Lot/seri dağılımı' }, T);
    expect(within(trackingDialog).getByRole('button', { name: 'Satır ekle' })).toBeTruthy();
    expect(h.state.navigations).toEqual([]);
  });

  it('opens a read-only order detail window from the row action', async () => {
    h.setup(respond);
    await h.select('SA-0002');
    fireEvent.click(await rowAction('SA-0002', /^Aç/));
    expect(await screen.findByRole('dialog', {}, T)).toBeTruthy();
    expect(h.writes()).toEqual([]);
  });
});
