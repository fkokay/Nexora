import { chooseListFilter, listRowAction } from './listRowMenu';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setPageParams } from '../pageNavigation';
import catalog from './salesInvoicesOperations.fixture.json';
import { T, page, query, salesHarness } from './salesStandardHarness';

// "Satış Faturaları" standart tanımı (sales-invoices.json) gerçek çalışma zamanıyla çizilir; API sahte yanıtlar döner.
// `salesInvoicesOperations.fixture.json` ErpOperationCatalog'un bu sayfanın kullandığı işlemlerinin anlık görüntüsüdür.

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));

const KEY = 'sales-invoices';
const I1 = '99999999-0000-0000-0000-000000000001';
const I2 = '99999999-0000-0000-0000-000000000002';
const C1 = '22222222-0000-0000-0000-000000000001';
const A1 = '77777777-0000-0000-0000-000000000001';
const COL1 = '88888888-0000-0000-0000-000000000001';
const R1 = '66666666-0000-0000-0000-000000000001';
const D1 = '33333333-0000-4000-8000-000000000001';
const O1 = '44444444-0000-4000-8000-000000000001';

const invoice = (id: string, code: string, status: string, extra: Record<string, unknown> = {}) => ({
  id, code, deliveryId: 'd1', deliveryCode: 'IRS-1', orderId: 'o1', orderCode: 'S-1', customerId: C1, customerName: 'Acme', invoiceDate: '2026-11-04',
  currencyCode: 'TRY', status, grandTotal: 1200, lineCount: 1, createdAt: '2026-11-04T08:00:00Z', invoiceType: 'Wholesale', ...extra,
});
const detail = (id: string, code: string, status: string, extra: Record<string, unknown> = {}) => ({
  ...invoice(id, code, status), subtotal: 1000, discountTotal: 0, taxTotal: 200, paidAmount: 200, returnedAmount: 0, outstandingAmount: 1000, ledgerEntryId: 'le1',
  notes: null, customFields: [], eDocumentScenario: null, eDocumentTypeCode: null, eDocumentRecipientAlias: null,
  lines: [{ orderLineNumber: 1, stockItemId: 's1', stockCode: 'STK-1', stockName: 'Koli', unitCode: 'ADET', quantity: 10, unitPrice: 100, discountPercent: 0,
    discountAmount: 0, vatPercent: 20, taxAmount: 200, lineSubtotal: 1000, lineTotal: 1200 }],
  collections: [{ id: COL1, code: 'TAH-1', customerId: C1, customerName: 'Acme', salesInvoiceId: id, invoiceCode: code, collectionDate: '2026-11-05', amount: 200,
    currencyCode: 'TRY', paymentMethod: 'Cash', reference: null, status: 'Posted', createdAt: '2026-11-05T08:00:00Z', financialAccountId: A1, financialAccountName: 'Merkez kasa' }],
  returns: [{ id: R1, code: 'IADE-1', salesInvoiceId: id, invoiceCode: code, warehouseId: 'w1', warehouseName: 'Merkez', returnDate: '2026-11-06', status: 'Posted',
    grandTotal: 100, lineCount: 1, createdAt: '2026-11-06T08:00:00Z', lines: [] }],
  ...extra,
});

function respond(url: string, method: string): unknown {
  const [path] = url.split('?');
  if (method === 'GET') {
    if (path === '/api/sales/invoices') {
      const args = query(url);
      const items = [invoice(I1, 'F-1', 'Posted', { deliveryDocumentId: D1, orderDocumentId: O1 }),
        invoice(I2, 'F-2', 'Voided', { deliveryId: null, deliveryCode: null, orderCode: 'S-2' })]
        .filter((value) => (!args.has('status') || value.status === args.get('status'))
          && (!args.has('currencyCode') || value.currencyCode === args.get('currencyCode')?.toUpperCase())
          && (!args.has('hasDelivery') || Boolean(value.deliveryCode) === (args.get('hasDelivery') === 'true'))
          && (!args.has('dateFrom') || value.invoiceDate >= args.get('dateFrom')!)
          && (!args.has('dateTo') || value.invoiceDate <= args.get('dateTo')!));
      return page(items, { pageGrandTotal: 1200, pageCurrencyCode: 'TRY', pageMixedCurrencies: false, pagePostedCount: 1 });
    }
    if (path === `/api/sales/invoices/${I1}`) return detail(I1, 'F-1', 'Posted');
    if (path === `/api/sales/invoices/${I2}`) return detail(I2, 'F-2', 'Voided', { paidAmount: 0, outstandingAmount: 0, collections: [], returns: [] });
    if (path === '/api/finance/accounts') return [{ id: A1, code: 'K1', name: 'Merkez kasa', type: 'Cash', currencyCode: 'TRY', isActive: true }];
  } else if (method === 'POST') {
    if (path === `/api/sales/invoices/${I1}/collections`) return { id: 'col2', code: 'TAH-2', status: 'Posted', amount: 1000 };
    if (path === `/api/customer-collections/${COL1}/void`) return null;
    if (path === `/api/sales/returns/${R1}/void`) return null;
    if (path === `/api/sales/invoices/${I1}/void`) return null;
  }
  throw new Error(`unexpected ${method} ${url}`);
}

const h = salesHarness(KEY, api, catalog, respond);
beforeEach(() => { api.mockReset(); localStorage.clear(); h.listen(); });
afterEach(() => { h.reset(); cleanup(); setPageParams(KEY, {}); });

// Aç and Yeni go to the Belge page; the collections / returns window opens from the row's "Tahsilat ve iadeler" button.
const openInvoice = async (code: string) => {
  const rowOf = () => screen.getAllByRole('row').find((item) => within(item).queryByText(code))!;
  await h.selectRow(code);
  fireEvent.click(listRowAction(rowOf(), 'Tahsilat ve iadeler'));
  const dialog = await h.dialog(/^Satış faturası$/);
  await within(dialog).findByText(code, {}, T);
  return dialog;
};

describe('Satış Faturaları standart tanımı', { timeout: 30000 }, () => {
  it('is a v7 preview standard that uses only operations from the catalog fixture', () => {
    expect(h.standard).toMatchObject({ screenKey: KEY, version: 7, stage: 'preview' });
    const names = new Set(catalog.operations.map((operation) => operation.name));
    expect(h.standard.definition.queries.filter((item) => !names.has(item.operation))).toEqual([]);
  });

  it('opens the exact authorized delivery and order cells, without opening the invoice row', async () => {
    h.setup();
    const dispatch = await screen.findByRole('button', { name: 'İrsaliyeyi aç: IRS-1' });
    const invoiceRow = dispatch.closest('tr')!;
    const appearance = screen.getByLabelText('Görünüm ayarları');
    fireEvent.click(appearance);
    const orderToggle = await screen.findByRole('checkbox', { name: 'Sipariş' });
    if (!(orderToggle as HTMLInputElement).checked) fireEvent.click(orderToggle);
    fireEvent.click(appearance);
    const order = within(invoiceRow).getByRole('button', { name: 'Siparişi aç: S-1' });
    expect(screen.queryByRole('button', { name: 'Siparişi aç: S-2' })).toBeNull();
    fireEvent.click(dispatch);
    fireEvent.doubleClick(dispatch);
    fireEvent.click(order);
    await waitFor(() => expect(h.state.navigations).toMatchObject([
      { page: 'sales-delivery-document', params: { id: D1 } },
      { page: 'sales-order-document', params: { id: O1 } },
    ]), T);
  });

  it('the customerId page param filters the list and invoiceId opens that invoice on the Belge page', async () => {
    setPageParams(KEY, { customerId: C1, invoiceId: I1 });
    h.setup();
    await waitFor(() => expect(h.state.navigations.some((item) => item.page === 'sales-invoice-document')).toBe(true), T);
    expect(h.state.navigations.find((item) => item.page === 'sales-invoice-document')).toMatchObject({ params: { id: I1 } });
    expect(query(h.gets('/api/sales/invoices')[0].url).get('customerId')).toBe(C1);
    expect(query(h.gets('/api/sales/invoices')[0].url).get('pageSize')).toBe('25');
    expect(screen.getByText('Seçili carinin faturaları gösteriliyor.')).toBeTruthy();
  });

  it('binds status, inclusive invoice dates, currency and NO dispatch with existing heading search and resets', async () => {
    setPageParams(KEY, { customerId: C1 });
    h.setup();
    await screen.findByText('F-1', { selector: '.tenant-page-data-grid td, .tenant-page-data-grid td *' }, T);
    const rail = screen.getByRole('complementary', { name: 'Filtre paneli' });
    const q = () => query(h.gets('/api/sales/invoices').at(-1)!.url);
    const clear = within(rail.querySelector<HTMLElement>('.list-workspace-filter-header')!).getByRole<HTMLButtonElement>('button', { name: 'Sıfırla' });
    expect(clear.disabled).toBe(true);
    expect(q().has('hasDelivery')).toBe(false);
    fireEvent.change(within(rail).getByRole('textbox', { name: 'Fatura tarihi başlangıç' }), { target: { value: '04.11.2026' } });
    fireEvent.change(within(rail).getByRole('textbox', { name: 'Fatura tarihi bitiş' }), { target: { value: '04.11.2026' } });
    await chooseListFilter(rail, 'Durum', 'İptal');
    await chooseListFilter(rail, 'İrsaliye', 'Yok');
    fireEvent.change(within(rail).getByRole('textbox', { name: 'Para birimi kodu' }), { target: { value: 'TRY' } });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Listede ara' }), { target: { value: 'Acme' } });
    await waitFor(() => expect(Object.fromEntries(q())).toMatchObject({
      q: 'Acme', status: 'Voided', dateFrom: '2026-11-04', dateTo: '2026-11-04', hasDelivery: 'false',
      currencyCode: 'TRY', customerId: C1, page: '1',
    }), T);
    await waitFor(() => expect(screen.queryByText('F-1', { selector: '.tenant-page-data-grid td, .tenant-page-data-grid td *' })).toBeNull(), T);
    fireEvent.click(clear);
    await waitFor(() => expect(Object.fromEntries(q())).toEqual({ customerId: C1, page: '1', pageSize: '25' }), T);
    expect(h.writes()).toEqual([]);
  });

  it('shows the page total of posted invoices and the cancelled counter', async () => {
    h.setup();
    await screen.findByText('F-1', { selector: '.tenant-page-data-grid td, .tenant-page-data-grid td *' }, T);
    await waitFor(() => expect(document.body.textContent).toContain('1 fatura · bu sayfa · TRY'), T);
    expect(screen.queryByText('Seçili carinin faturaları gösteriliyor.')).toBeNull();
  });

  it('shows two primary totals and stocked line columns, with other details on demand', async () => {
    h.setup();
    const opened = await openInvoice('F-1');
    expect(within(opened).getByText('Genel toplam')).toBeTruthy();
    expect(within(opened).getByText('Açık bakiye')).toBeTruthy();
    expect(within(opened).getByText('1.200,00 TRY', { selector: '.invoice-detail-amount strong' })).toBeTruthy();
    const summary = within(opened).getByText('Fatura özeti').closest('details')!;
    expect(summary.open).toBe(false);
    fireEvent.click(summary.querySelector('summary')!);
    expect(summary.open).toBe(true);
    expect(within(summary).getByText('Ara toplam')).toBeTruthy();
    expect(within(summary).getByText('S-1')).toBeTruthy();
    const table = await within(opened).findByRole('table', { name: 'Fatura satırları' }, T);
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Stok Kodu', 'Stok Adı', 'Miktar', 'Birim fiyat', 'Toplam', 'Satır işlemleri']);
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(within(table).getByText('STK-1')).toBeTruthy();
    expect(table.classList.contains('advanced-grid-table')).toBe(true);
    expect(within(opened).queryByRole('button', { name: 'Sonraki' })).toBeNull();
    fireEvent.click(within(table).getByRole('button', { name: 'Koli · Detaylar' }));
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(within(table).getByText('STK-1')).toBeTruthy();
    expect(within(table).getByText('(%20)')).toBeTruthy();
    expect(h.writes()).toHaveLength(0);
  });

  it('Tahsilatı kaydet posts with a stable requestId and the selected account', async () => {
    h.setup();
    const opened = await openInvoice('F-1');
    fireEvent.click(within(opened).getByRole('tab', { name: /Tahsilatlar/ }));
    await within(opened).findByText('TAH-1', {}, T);
    fireEvent.click(within(opened).getByRole('combobox', { name: /Kasa \/ banka hesabı/ }));
    fireEvent.click(await screen.findByRole('option', { name: /^Merkez kasa/ }, T));
    fireEvent.click(within(opened).getByRole('button', { name: 'Tahsilatı kaydet' }));
    await h.waitWrites(1);
    expect(h.writes()[0]).toMatchObject({ method: 'POST', url: `/api/sales/invoices/${I1}/collections` });
    const body = JSON.parse(h.writes()[0].body!);
    expect(body).toMatchObject({ amount: 1000, paymentMethod: 'Bank transfer', financialAccountId: A1 });
    expect(body.requestId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('collection and return rows cancel after confirmation; fatura iptal is admin-only with the agreed text', async () => {
    h.setup();
    const opened = await openInvoice('F-1');
    const actions = within(opened).getByText('İşlemler', { selector: 'summary' });
    expect(actions.closest('details')?.open).toBe(false);
    fireEvent.click(actions);
    const cancelInvoice = within(opened).getByRole('button', { name: 'Faturayı iptal et' });
    expect((cancelInvoice as HTMLButtonElement).disabled).toBe(true);
    expect(cancelInvoice.classList.contains('is-danger')).toBe(true);
    expect(cancelInvoice.classList.contains('is-secondary')).toBe(true);
    expect(within(opened).queryByRole('button', { name: 'Faturayı iptal et' })).toBeTruthy();
    fireEvent.click(within(opened).getByRole('tab', { name: /Tahsilatlar/ }));
    const collection = (await within(opened).findByText('TAH-1', {}, T)).closest('tr')!;
    fireEvent.click(within(collection).getByRole('button', { name: 'İptal et' }));
    await h.confirm('“TAH-1” tahsilatı iptal edilsin mi?');
    await h.waitWrites(1);
    expect(h.writes()[0]).toMatchObject({ method: 'POST', url: `/api/customer-collections/${COL1}/void` });
    fireEvent.click(within(opened).getByRole('tab', { name: /İadeler/ }));
    const ret = (await within(opened).findByText('IADE-1', {}, T)).closest('tr')!;
    fireEvent.click(within(ret).getByRole('button', { name: 'İptal et' }));
    await h.confirm('“IADE-1” iadesi iptal edilsin mi?');
    await h.waitWrites(2);
    expect(h.writes()[1]).toMatchObject({ method: 'POST', url: `/api/sales/returns/${R1}/void` });
    fireEvent.click(within(opened).getByRole('button', { name: 'Kapat' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), T);
    fireEvent.click(await h.menuItem(/İptal et/));
    await h.confirm('“F-1” iptal edilecek ve cari hareketi ters kayıtla kapatılacak.');
    await h.waitWrites(3);
    expect(h.writes()[2]).toMatchObject({ method: 'POST', url: `/api/sales/invoices/${I1}/void` });
  });

  it('Yeni and Aç open the Belge page', async () => {
    h.setup();
    await screen.findByText('F-1', { selector: '.tenant-page-data-grid td, .tenant-page-data-grid td *' }, T);
    fireEvent.click(h.command('new'));
    await waitFor(() => expect(h.state.navigations).toHaveLength(1), T);
    expect(h.state.navigations[0]).toMatchObject({ page: 'sales-invoice-document', params: {} });
    await h.selectRow('F-1');
    await waitFor(() => expect(h.command('open').getAttribute('aria-disabled')).not.toBe('true'), T);
    fireEvent.click(h.command('open'));
    await waitFor(() => expect(h.state.navigations).toHaveLength(2), T);
    expect(h.state.navigations[1]).toMatchObject({ page: 'sales-invoice-document', params: { id: I1 } });
  });

  it('İade ekle opens the return action on modern invoice detail; a TenantUser cannot cancel the invoice', async () => {
    h.setup('TenantUser');
    const opened = await openInvoice('F-1');
    expect(within(opened).queryByRole('button', { name: 'Faturayı iptal et' })).toBeNull();
    expect(within(opened).queryByText('İşlemler', { selector: 'summary' })).toBeNull();
    fireEvent.click(within(opened).getByRole('button', { name: /İade ekle/ }));
    await waitFor(() => expect(h.state.navigations).toHaveLength(1), T);
    expect(h.state.navigations[0]).toMatchObject({ page: 'sales-invoice-view', params: { id: I1, tab: 'transactions', initialAction: 'return', intent: expect.any(String) } });
  });
});
