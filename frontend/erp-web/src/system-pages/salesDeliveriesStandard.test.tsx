import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from './salesDeliveriesOperations.fixture.json';
import { T, page, query, salesHarness } from './salesStandardHarness';
import { showAllGridColumns } from './gridShowAll';

// "Satış İrsaliyeleri" standart tanımı (sales-deliveries.json): siparişten irsaliyeler ve diğer satış irsaliyeleri tek listede (karar 2).
// Taslak 20: listede Tutar ve fiyat durumu; belgede satır fiyatı, Bedelsiz satır ve bedelsiz/fiyatsız satır notu.
// `salesDeliveriesOperations.fixture.json` ErpOperationCatalog'un bu sayfanın kullandığı işlemlerinin anlık görüntüsüdür.

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));

const KEY = 'sales-deliveries';
const D1 = 'ffffffff-0000-0000-0000-000000000001';
const D2 = 'ffffffff-0000-0000-0000-000000000002';
const D3 = 'ffffffff-0000-0000-0000-000000000003';
const O1 = 'dddddddd-0000-0000-0000-000000000001';
const I1 = '99999999-0000-0000-0000-000000000001';
const C1 = '22222222-0000-0000-0000-000000000001';

const row = (id: string, code: string, kind: 'Order' | 'Invoice' | 'Standalone', status: string, extra: Record<string, unknown> = {}) => ({
  id, kind, isStandalone: kind === 'Standalone', salesDeliveryId: kind === 'Standalone' ? null : id, code,
  orderId: kind === 'Order' ? O1 : null, orderCode: kind === 'Order' ? 'S-1' : null, customerId: C1, customerName: 'Acme',
  warehouseId: 'w1', warehouseName: 'Merkez', deliveryDate: '2026-11-03', status, lineCount: 1, createdAt: '2026-11-03T08:00:00Z',
  hasSalesInvoice: false, invoiceId: null, invoiceCode: null, invoiceStatus: null, ...extra,
});
const rows = () => [
  row(D1, 'IRS-1', 'Order', 'Posted', { currencyCode: 'TRY', pricedGrandTotal: 480, pricingState: 'PartlyFree', freeLineCount: 1, unpricedLineCount: 0 }),
  row(D2, 'IRS-2', 'Order', 'Posted', { hasSalesInvoice: true, invoiceId: I1, invoiceCode: 'F-1', invoiceStatus: 'Voided' }),
  row(D3, 'SI-3', 'Standalone', 'Draft'),
];
const view = (id: string, code: string, extra: Record<string, unknown> = {}) => ({
  id, code, orderId: O1, orderCode: 'S-1', customerId: C1, customerName: 'Acme', warehouseId: 'w1', warehouseName: 'Merkez', deliveryDate: '2026-11-03', status: 'Posted', createdAt: '2026-11-03T08:00:00Z',
  hasSalesInvoice: false, invoiceStatus: null, invoiceId: null,
  currencyCode: 'TRY', pricedNetTotal: 400, pricedVatTotal: 80, pricedGrandTotal: 480, freeLineCount: 1, unpricedLineCount: 0, pricingState: 'PartlyFree',
  lines: [
    { orderLineNumber: 1, stockItemId: 's1', stockCode: 'STK-1', stockName: 'Koli', unitCode: 'ADET', quantity: 4, unitPrice: 100, discountPercent: 0, vatPercent: 20, currencyCode: 'TRY',
      isFreeOfCharge: false, lineNetAmount: 400, lineVatAmount: 80, lineTotal: 480, orderUnitPrice: 100 },
    { orderLineNumber: 2, stockItemId: 's2', stockCode: 'STK-2', stockName: 'Numune', unitCode: 'ADET', quantity: 2, unitPrice: null, discountPercent: null, vatPercent: null, currencyCode: 'TRY',
      isFreeOfCharge: true, lineNetAmount: null, lineVatAmount: null, lineTotal: null, orderUnitPrice: 40 },
  ],
  ...extra,
});

function respond(url: string, method: string): unknown {
  const [path] = url.split('?');
  if (method === 'GET') {
    if (path === '/api/sales/deliveries/all') {
      const unbilled = query(url).get('unbilledOnly') === 'true';
      return page(rows().filter((item) => !unbilled || (item.status === 'Posted' && !item.hasSalesInvoice)));
    }
    if (path === `/api/sales/deliveries/${D1}`) return view(D1, 'IRS-1');
    if (path === `/api/sales/deliveries/${D2}`) return view(D2, 'IRS-2', { hasSalesInvoice: true, invoiceStatus: 'Voided', invoiceId: I1 });
    if (path === `/api/sales/invoices/${I1}`) return { id: I1, code: 'F-1', invoiceDate: '2026-11-04', grandTotal: 1250, status: 'Voided', paidAmount: 300, outstandingAmount: 950, currencyCode: 'TRY' };
    if (path === '/api/sales/invoices/custom-fields') return [];
  } else if (method === 'POST' && path === `/api/sales/deliveries/${D1}/invoice`) {
    return { id: I1, code: 'F-9', status: 'Posted' };
  } else if (method === 'POST' && path === `/api/sales/deliveries/${D1}/void`) {
    return null;
  }
  throw new Error(`unexpected ${method} ${url}`);
}

const h = salesHarness(KEY, api, catalog, respond);
showAllGridColumns();
beforeEach(() => { api.mockReset(); localStorage.clear(); h.listen(); });
afterEach(() => { h.reset(); cleanup(); });

// The window (items, Faturalaştır) opens from İşlemler → Faturalaştır; Aç and Yeni go to the Belge page.
const openDelivery = async (code: string) => {
  await h.selectRow(code);
  fireEvent.click(await h.menuItem(/Faturalaştır/));
  return h.dialog(new RegExp(`Satış irsaliyesi · ${code}`));
};

const chooseDeliveryFilter = async (name: string, option: string) => {
  fireEvent.click(screen.getByRole('combobox', { name }));
  const list = await screen.findByRole('listbox', { name }, T);
  fireEvent.click(within(list).getByRole('option', { name: option }));
};

describe('Satış İrsaliyeleri standart tanımı', { timeout: 30000 }, () => {
  it('is a v5 preview standard with the customer column and catalog-backed queries', () => {
    expect(h.standard).toMatchObject({ screenKey: KEY, version: 5, stage: 'preview' });
    expect(h.standard.definition.components.find((component) => component.id === 'liste')?.props?.columns).toContain('customerName');
    const names = new Set(catalog.operations.map((operation) => operation.name));
    expect(h.standard.definition.queries.filter((item) => !names.has(item.operation))).toEqual([]);
  });

  it('lists both kinds from the unified endpoint; Faturalanmamış filters to unbilled', async () => {
    h.setup();
    await screen.findByText('SI-3', { selector: '.tenant-page-data-grid td, .tenant-page-data-grid td *' }, T);
    expect(query(h.gets('/api/sales/deliveries/all')[0].url).get('pageSize')).toBe('25');
    expect(screen.getAllByText('Satış irsaliyesi').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Siparişten irsaliye').length).toBeGreaterThan(0);
    expect(screen.queryByText('Siparişsiz')).toBeNull();
    // Taslak 20: Tutar and the pricing state of each row.
    const priced = screen.getAllByRole('row').find((item) => within(item).queryByText('IRS-1'))!;
    expect(within(priced).getByText('Kısmen bedelsiz')).toBeTruthy();
    expect(priced.textContent).toMatch(/480/);
    expect(screen.queryByRole('button', { name: /Faturalanmamış/ })).toBeNull();
    expect(screen.getByText('Kayıtları göster 1–3 / Toplam 3')).toBeTruthy();
    await chooseDeliveryFilter('Fatura', 'Faturalanmamış');
    await waitFor(() => expect(query(h.lastGet('/api/sales/deliveries/all').url).get('unbilledOnly')).toBe('true'), T);
    await screen.findByText('Kayıtları göster 1–1 / Toplam 1', {}, T);
  });

  it('keeps the original search, status and invoicing bindings and resets them together', async () => {
    h.setup();
    await screen.findByText('SI-3', { selector: '.tenant-page-data-grid td, .tenant-page-data-grid td *' }, T);
    const panel = screen.getByRole('complementary', { name: 'Filtre paneli' });
    const search = screen.getByRole('searchbox', { name: 'Listede ara' });
    const reset = within(panel).getByRole('button', { name: 'Sıfırla' }) as HTMLButtonElement;
    expect(reset.disabled).toBe(true);
    fireEvent.change(search, { target: { value: 'IRS' } });
    await chooseDeliveryFilter('Durum', 'Sevk edildi');
    await chooseDeliveryFilter('Fatura', 'Faturalanmamış');
    const latest = () => query(h.lastGet('/api/sales/deliveries/all').url);
    await waitFor(() => {
      expect(latest().get('q')).toBe('IRS');
      expect(latest().get('status')).toBe('Posted');
      expect(latest().get('unbilledOnly')).toBe('true');
    }, T);
    expect(screen.queryByRole('group', { name: 'Etkin süzgeçler' })).toBeNull();
    expect(reset.disabled).toBe(false);
    fireEvent.click(reset);
    await waitFor(() => {
      expect(latest().get('q')).toBeNull();
      expect(latest().get('status')).toBeNull();
      expect(latest().get('unbilledOnly')).not.toBe('true');
      expect(reset.disabled).toBe(true);
    }, T);
    expect(h.writes()).toEqual([]);
  });

  it('uses the compatible published revision and preserves its filter, column and row-action bindings', async () => {
    const original = structuredClone(h.standard.definition);
    const published = structuredClone(original);
    const byId = (id: string) => published.components.find(item => item.id === id)!.props!;
    byId('durumSecimi').label = 'Firma sevk aşaması';
    byId('durumSecimi').staticOptions = ['=Tüm sevkler', 'Posted=Tamamlanan sevk'];
    byId('liste').columnLabels = (byId('liste').columnLabels as string[]).map(label =>
      label.startsWith('invoiceCode=') ? 'invoiceCode=Firma fatura numarası' : label);
    byId('faturaAcSatir').text = 'Firma faturasını görüntüle';
    const meta = { id: 'delivery-override-qa', revision: 12, name: 'Firma satış sevkleri' };
    const snapshot = JSON.stringify(published);
    const { container } = h.setup('TenantAdmin', published, meta);
    await screen.findByRole('heading', { name: meta.name }, T);
    await screen.findByRole('columnheader', { name: 'Firma fatura numarası' }, T);
    expect(container.querySelector('[data-list-workspace="true"]')).toBeTruthy();
    expect(api.mock.calls.filter(([url]) => url === '/api/system-pages/sales-deliveries/published')).toHaveLength(1);
    expect(screen.queryByRole('combobox', { name: 'Durum' })).toBeNull();
    await chooseDeliveryFilter('Firma sevk aşaması', 'Tamamlanan sevk');
    await waitFor(() => expect(query(h.lastGet('/api/sales/deliveries/all').url).get('status')).toBe('Posted'), T);
    const withInvoice = screen.getByText('IRS-2', { selector: '.tenant-page-data-grid td, .tenant-page-data-grid td *' }).closest('tr')!;
    const actions = within(withInvoice).getByRole('button', { name: 'Satır işlemleri' });
    fireEvent.doubleClick(actions.closest('td')!);
    fireEvent.doubleClick(actions);
    expect(h.state.navigations).toEqual([]);
    fireEvent.click(actions);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Firma faturasını görüntüle' }, T));
    expect(h.state.navigations).toEqual([expect.objectContaining({ page: 'sales-invoices', params: { invoiceId: I1 } })]);
    expect(JSON.stringify(published)).toBe(snapshot);
    expect(h.writes()).toEqual([]);
  });

  it('preserves the prior rendering of a structurally different published list', async () => {
    const different = structuredClone(h.standard.definition);
    different.components.find(item => item.id === 'durumSecimi')!.props!.label = 'Sevk aşaması (özel)';
    different.components.find(item => item.id === 'secimCipleri')!.props!.inputs = ['durumSecimi'];
    different.components.find(item => item.id === 'iptalGostergesi')!.props!.title = 'Özel iptal göstergesi';
    const { container } = h.setup('TenantAdmin', different, { id: 'delivery-custom-qa', revision: 19, name: 'Özel sevk ekranı' });
    await screen.findByRole('heading', { name: 'Özel sevk ekranı' }, T);
    const select = await screen.findByLabelText('Sevk aşaması (özel)', {}, T);
    expect(select.tagName).toBe('SELECT');
    expect(container.querySelector('[data-list-workspace]')).toBeNull();
    expect(screen.queryByRole('group', { name: 'İrsaliye süzgeçleri' })).toBeNull();
    expect(screen.getByText('Özel iptal göstergesi')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Fatura', exact: true })).toHaveProperty('id', 'page-input-faturaSecimi');
    expect(screen.getByLabelText('Ara')).toBeTruthy();
    await screen.findByText('IRS-2', { selector: '.tenant-page-data-grid td, .tenant-page-data-grid td *' }, T);
    fireEvent.change(select, { target: { value: 'Posted' } });
    await waitFor(() => expect(query(h.lastGet('/api/sales/deliveries/all').url).get('status')).toBe('Posted'), T);
    const withInvoice = screen.getByText('IRS-2', { selector: '.tenant-page-data-grid td, .tenant-page-data-grid td *' }).closest('tr')!;
    fireEvent.click(within(withInvoice).getByRole('button', { name: 'Faturayı aç' }));
    expect(h.state.navigations).toEqual([expect.objectContaining({ page: 'sales-invoices', params: { invoiceId: I1 } })]);
    expect(h.writes()).toEqual([]);
  });

  it('Yeni and Aç open the Belge page for any row (standalone included); the old screen button is gone', async () => {
    h.setup();
    await h.selectRow('SI-3');
    await waitFor(() => expect(h.command('open').getAttribute('aria-disabled')).not.toBe('true'), T);
    fireEvent.click(h.command('open'));
    await waitFor(() => expect(h.state.navigations).toHaveLength(1), T);
    expect(h.state.navigations[0]).toMatchObject({ page: 'sales-delivery-document', params: { id: D3 } });
    fireEvent.click(h.command('new'));
    await waitFor(() => expect(h.state.navigations).toHaveLength(2), T);
    expect(h.state.navigations[1]).toMatchObject({ page: 'sales-delivery-document', params: {} });
    expect(h.menuItems().some((item) => item.startsWith('Eski ekranda aç'))).toBe(false);
    expect(h.gets(`/api/sales/deliveries/${D3}`)).toEqual([]);
  });

  it('Faturalaştır posts the invoice form with the nested e-document fields', async () => {
    h.setup();
    const opened = await openDelivery('IRS-1');
    await waitFor(() => expect(opened.textContent).toContain('STK-1'), T);
    // The free line is marked; its amount is entered on the invoice.
    expect(within(opened).getAllByText('Bedelsiz').length).toBeGreaterThan(0);
    fireEvent.click(within(opened).getByRole('tab', { name: /Fatura İşlemleri/ }));
    await waitFor(() => expect(opened.textContent).toContain('1 bedelsiz ve 0 fiyatsız satır var'), T);
    fireEvent.change(await within(opened).findByLabelText('Alıcı e-Fatura etiketi', {}, T), { target: { value: 'urn:mail:a@b.test' } });
    fireEvent.click(within(opened).getByRole('button', { name: 'Faturalaştır' }));
    await h.waitWrites(1);
    expect(h.writes()[0]).toMatchObject({ method: 'POST', url: `/api/sales/deliveries/${D1}/invoice` });
    const body = JSON.parse(h.writes()[0].body!);
    expect(body).toMatchObject({ invoiceType: 'Wholesale', eDocument: { recipientAlias: 'urn:mail:a@b.test' } });
    expect(Object.keys(body).filter((key) => key.includes('.'))).toEqual([]);
  });

  it('İptal et is offered only to an admin, and the row invoice link shows only with an invoice', async () => {
    h.setup('TenantUser');
    await h.selectRow('IRS-1');
    expect(h.menuItems()).not.toContain('İptal et');
    cleanup();
    h.setup();
    await h.selectRow('IRS-1');
    expect(await h.menuAfter(`/api/sales/deliveries/${D1}`)).toContain('İptal et');
    const invoiced = screen.getAllByRole('row').find((item) => within(item).queryByText('IRS-2'))!;
    fireEvent.click(within(invoiced).getByRole('button', { name: 'Satır işlemleri' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Faturayı aç' }, T));
    await waitFor(() => expect(h.state.navigations.some((item) => item.page === 'sales-invoices')).toBe(true), T);
    expect(h.state.navigations.find((item) => item.page === 'sales-invoices')).toMatchObject({ params: { invoiceId: I1 } });
    const plain = screen.getAllByRole('row').find((item) => within(item).queryByText('IRS-1'))!;
    expect(within(plain).queryByRole('button', { name: 'Satır işlemleri' })).toBeNull();
    expect(h.writes()).toEqual([]);
  });
});
