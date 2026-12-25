import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from './purchasingReceiptsOperations.fixture.json';
import { T, jwt, page, query, salesHarness } from './salesStandardHarness';
import { setPageParams } from '../pageNavigation';
import PurchaseReceiptViewPage from '../purchasing/PurchaseReceiptViewPage';
import { CommandProvider } from '../commands/CommandProvider';

// "Mal kabulleri" standart tanımı (sales-purchase-receipts.json, Liste kalıbı): liste, detay, siparişsiz kabul ve izlemeli kabul.

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));

const KEY = 'sales-purchase-receipts';
const SUPPLIER_ID = '77777777-0000-0000-0000-000000000002';
const WAREHOUSE_ID = '77777777-0000-0000-0000-000000000003';
const R1 = '66666666-0000-0000-0000-000000000001';
const R2 = '66666666-0000-0000-0000-000000000002';
const receipt = (id: string, code: string, status: string) => ({
  id, code, purchaseOrderId: 'po1', purchaseOrderCode: 'SA-0001', warehouseId: 'w1', warehouseName: 'Ana depo', receiptDate: '2026-11-04',
  status, lineCount: 1, createdAt: '2026-11-04T10:00:00Z',
});
const rows = () => [
  { ...receipt(R1, 'MK-0001', 'Posted'), currencyCode: 'TRY', pricedGrandTotal: 480, pricingState: 'PartlyFree' },
  receipt(R2, 'MK-0002', 'Voided'),
];
let voidFailure: { status: number; message: string } | null = null;
let detailPatch: Record<string, unknown> = {};
const ORDERLESS_ID = '77777777-0000-0000-0000-000000000001';

function respond(url: string, method: string): unknown {
  const [path] = url.split('?');
  if (method === 'GET') {
    if (path === '/api/purchasing/standalone-invoices/suppliers') return page([{ id: 'supplier-1', code: 'SUP-1', name: 'Tedarikçi' }]);
    if (path === '/api/warehouses') return [{ id: WAREHOUSE_ID, code: 'WH-1', name: 'Ana depo' }];
    if (path === '/api/purchasing/receipts/suppliers') return page([{ id: SUPPLIER_ID, code: 'SUP-1', name: 'Ege Ambalaj' }]);
    if (path === '/api/stock/items') return page([{ id: 'stock-1', code: 'MAT-1', name: 'Malzeme', unitCode: 'EA' }]);
    if (path === '/api/purchasing/receipts') return page(rows());
    const one = /^\/api\/purchasing\/receipts\/([^/]+)$/.exec(path);
    if (one) {
      return { ...rows().find((row) => row.id === one[1]), supplierId: 's1', supplierName: 'Ege Ambalaj', invoice: null, customFields: [],
        lines: [{ orderLineNumber: 1, stockItemId: 'st1', stockCode: 'AMB-1', stockName: 'Koli 40x30', unitCode: 'ADET', quantity: 4, enteredQuantity: 4, enteredUnitCode: 'ADET' }],
        ...detailPatch };
    }
  }
  if (method === 'POST' && path === '/api/purchasing/standalone-receipts') return { id: ORDERLESS_ID, code: 'GR-OPEN-1', status: 'Draft' };
  if (method === 'POST' && path === `/api/purchasing/standalone-receipts/${ORDERLESS_ID}/post`) return { id: ORDERLESS_ID, status: 'Posted' };
  if (method === 'POST' && /^\/api\/purchasing\/receipts\/[^/]+\/void$/.test(path)) {
    if (voidFailure) {
      const failure = voidFailure;
      voidFailure = null;
      throw Object.assign(new Error(failure.message), { status: failure.status });
    }
    return {};
  }
  throw new Error(`unexpected ${method} ${url}`);
}

const h = salesHarness(KEY, api, catalog, respond);
beforeEach(() => { api.mockReset(); localStorage.clear(); voidFailure = null; detailPatch = {}; h.listen(); });
afterEach(() => { h.reset(); cleanup(); setPageParams('purchase-receipt-view', {}); });

describe('Mal kabulleri standart tanımı', { timeout: 30000 }, () => {
  it('is a v8 preview Liste standard that uses only operations from the catalog fixture', () => {
    expect(h.standard).toMatchObject({ screenKey: KEY, version: 8, stage: 'preview' });
    const names = new Set(catalog.operations.map((operation) => operation.name));
    expect(h.standard.definition.queries.filter((item) => !names.has(item.operation))).toEqual([]);
    expect((h.standard.definition as unknown as { template: unknown }).template).toEqual({ name: 'list' });
  });

  it('defines an orderless receipt dialog with a stop-on-error draft and post sequence', () => {
    const components = h.standard.definition.components;
    const dialog = components.find((item) => item.id === 'siparissizPencere');
    expect(dialog?.props).toMatchObject({ saveSequence: ['siparissizTaslak', 'siparissizKaydet'], stopOnError: true });
    expect(components.find((item) => item.id === 'siparissizKalemleri')?.props?.gridColumns).toHaveLength(7);
    expect(h.standard.definition.queries.find((item) => item.id === 'siparissizTaslak')?.operation).toBe('satinalma.malKabul.siparissizOlustur');
    expect(h.standard.definition.queries.find((item) => item.id === 'siparissizKaydet')?.operation).toBe('satinalma.malKabul.siparissizKaydet');
  });

  it('saves the orderless receipt window by creating a draft and then posting it', async () => {
    const components = h.standard.definition.components;
    components.find((item) => item.id === 'siparissizTedarikci')!.props!.staticOptions = ['supplier-1=Tedarikçi'];
    components.find((item) => item.id === 'siparissizDepo')!.props!.staticOptions = ['warehouse-1=Ana depo'];
    components.find((item) => item.id === 'siparissizKalemleri')!.props!.columnStaticOptions = ['stockItemId=stock-1=MAT-1 · Malzeme'];
    const list = h.setup();
    await h.selectRow('MK-0001');
    fireEvent.click(await h.menuItem(/^Siparişsiz mal kabul$/));
    await waitFor(()=>expect(h.state.navigations.at(-1)).toMatchObject({page:"purchase-receipt-create",replace:false}),T);
    expect(screen.queryByRole("dialog")).toBeNull();
    list.unmount();
    h.setup("TenantAdmin",undefined,undefined,"purchase-receipt-create");
    const dialog=(await screen.findByRole("heading",{name:"Siparişsiz mal kabul"},T)).closest("section")!;
    const supplier = within(dialog).getByLabelText('Tedarikçi');
    fireEvent.click(supplier);
    fireEvent.click(await within(dialog).findByRole('option', {name:"Tedarikçi",exact:true},T));
    const warehouse = within(dialog).getByLabelText('Depo');
    fireEvent.click(warehouse);
    fireEvent.click(await within(dialog).findByRole('option', {name:"Ana depo",exact:true},T));
    fireEvent.change(within(dialog).getByLabelText('Tarih'), { target: { value: '2026-11-28' } });
    fireEvent.change(within(dialog).getByLabelText('Mal kabul no'), { target: { value: 'GR-OPEN-1' } });
    const grid = within(dialog).getByText('Mal kabul satırları').closest('section')!;
    fireEvent.click(within(grid).getByRole('button', { name: 'Satır ekle' }));
    const stock = within(grid).getByLabelText('Stok (satır 1)');
    fireEvent.click(stock);
    fireEvent.click(await within(dialog).findByRole('option', { name: /MAT-1 · Malzeme/ }, T));
    expect((stock as HTMLInputElement).value).not.toBe('');
    fireEvent.change(within(grid).getByLabelText('Miktar (satır 1)'), { target: { value: '3' } });
    fireEvent.change(within(grid).getByLabelText('Birim (satır 1)'), { target: { value: 'EA' } });
    fireEvent.change(within(grid).getByLabelText('Birim maliyet (satır 1)'), { target: { value: '12.5' } });
    const save = within(dialog).getByRole('button', { name: 'Kaydet' });
    expect((save as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(save);
    await new Promise((resolve) => setTimeout(resolve, 100));
    await h.waitWrites(2);
    expect(h.writes().map((call) => call.url)).toEqual([
      '/api/purchasing/standalone-receipts', `/api/purchasing/standalone-receipts/${ORDERLESS_ID}/post`,
    ]);
    expect(JSON.parse(h.writes()[0].body!).lines).toMatchObject([{ stockItemId: 'stock-1', quantity: 3, unitCode: 'EA', unitCostBase: 12.5 }]);
  });

  it('lists the first page with status labels; a selected row loads the receipt', async () => {
    h.setup();
    await h.selectRow('MK-0001');
    expect(query(h.gets('/api/purchasing/receipts')[0].url).get('pageSize')).toBe('25');
    expect(screen.getAllByText('Kabul edildi').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Kısmen bedelsiz').length).toBeGreaterThan(0);
    await waitFor(() => expect(h.gets(`/api/purchasing/receipts/${R1}`).length).toBeGreaterThan(0), T);
  });

  it('Opening a record opens a new receipt tab instead of a dialog, without writing', async () => {
    h.setup();
    await h.selectRow('MK-0001');
    fireEvent.click(h.command('open'));
    await waitFor(() => expect(h.state.navigations.at(-1)).toMatchObject({
      page: 'purchase-receipt-view', params: { id: R1 }, replace: false,
    }), T);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.writes()).toHaveLength(0);
  });

  it('renders receipt data in a compact read-only grid on the new document page', async () => {
    detailPatch = { purchaseOrderId: null, purchaseOrderCode: '', invoice: { id: 'fi-1', code: 'AF-0042', grandTotal: 1123680, currencyCode: 'TRY' },
      lines: Array.from({ length: 28 }, (_, index) => ({
        orderLineNumber: index + 1, stockCode: 'AMB-' + (index + 1), stockName: 'Koli 40x30',
        unitCode: 'ADET', quantity: 4, enteredQuantity: 4, enteredUnitCode: 'ADET',
      })) };
    h.setup();
    setPageParams('purchase-receipt-view', { id: R1 });
    render(<CommandProvider><PurchaseReceiptViewPage token={jwt('TenantAdmin')} /></CommandProvider>);
    const grid = await screen.findByRole('table', { name: 'Mal kabul satırları' }, T);
    expect(grid.closest('.nx-record-grid-frame')).toBeTruthy();
    expect(within(grid).getByText('AMB-1')).toBeTruthy();
    expect(within(grid).getByText('AMB-28')).toBeTruthy();
    expect(within(grid).getAllByText('4 ADET')[0]).toBeTruthy();
    expect(within(grid).getByRole('columnheader', { name: /Girilen miktar/ })).toBeTruthy();
    const documentPage = within(grid.closest('.doc-surface')! as HTMLElement);
    expect(documentPage.getByText('Bağlı sipariş yok')).toBeTruthy();
    expect(documentPage.getByText('Ege Ambalaj')).toBeTruthy();
    expect(documentPage.getByText('1.123.680,00 TRY')).toBeTruthy();
    expect(documentPage.queryByRole('searchbox')).toBeNull();
    expect(documentPage.queryByText(/sayfa başına/i)).toBeNull();
    expect(documentPage.queryByRole('button', { name: /XLSX|CSV|Sütun filtreleri|Tam ekran|Kaydet/ })).toBeNull();
    fireEvent.click(documentPage.getByRole('button', { name: 'AF-0042' }));
    expect(h.state.navigations.at(-1)).toMatchObject({ page: 'purchase-invoice-view', params: { id: 'fi-1' } });
    expect(h.writes()).toHaveLength(0);
  });

  it('opens the full page for an otherwise unchanged published copy, without persisting a definition', async () => {
    const copy = structuredClone(h.standard.definition);
    copy.components.find((item) => item.id === 'liste')!.props!.optionalColumns = [];
    h.setup('TenantAdmin', copy);
    await h.selectRow('MK-0001');
    fireEvent.click(h.command('open'));
    await waitFor(() => expect(h.state.navigations.at(-1)).toMatchObject({ page: 'purchase-receipt-view', params: { id: R1 } }), T);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Tedarikçi' })).toBeTruthy();
    expect(h.writes()).toHaveLength(0);
  });

  it('keeps an explicitly published firm override on its own dialog layout', async () => {
    const override = structuredClone(h.standard.definition);
    override.components.find((item) => item.id === 'belgeBasligi')!.props!.subtitle = 'Firma özeti';
    h.setup('TenantAdmin', override);
    await h.selectRow('MK-0001');
    fireEvent.click(h.command('open'));
    const custom = await h.dialog(/Mal kabul · MK-0001/);
    expect(within(custom).getByText('Firma özeti')).toBeTruthy();
    expect(within(custom).getByRole('tab', { name: /Satırlar/ })).toBeTruthy();
    expect(h.state.navigations).toHaveLength(0);
  });

  it('puts exact supplier, status, dates and warehouse in the server query and clears them together', async () => {
    h.setup();
    await h.selectRow('MK-0001');
    const supplier = screen.getByRole('button', { name: 'Tedarikçi' });
    fireEvent.click(supplier);
    const picker = await screen.findByRole('dialog', { name: 'Tedarikçi seç' }, T);
    fireEvent.click(await within(picker).findByText(/Ege Ambalaj/, {}, T));
    await waitFor(() => expect(query(h.lastGet('/api/purchasing/receipts').url).get('supplierId')).toBe(SUPPLIER_ID), T);
    const sidebar = within(screen.getByRole('complementary', { name: 'Filtre paneli' }));
    const warehouse = sidebar.getByRole('button', { name: /^Depo$/ });
    fireEvent.click(warehouse);
    fireEvent.click(await screen.findByRole('option', { name: /WH-1.*Ana depo/ }, T));
    fireEvent.click(sidebar.getByRole('combobox', { name: 'Durum' }));
    fireEvent.click(screen.getByRole('option', { name: 'İptal' }));
    fireEvent.change(screen.getByLabelText('Kabul tarihi başlangıç'), { target: { value: '01.11.2026' } });
    fireEvent.change(screen.getByLabelText('Kabul tarihi bitiş'), { target: { value: '30.11.2026' } });
    await waitFor(() => expect(Object.fromEntries(query(h.lastGet('/api/purchasing/receipts').url))).toMatchObject({
      page: '1', pageSize: '25', supplierId: SUPPLIER_ID, warehouseId: WAREHOUSE_ID, status: 'Voided',
      dateFrom: '2026-11-01', dateTo: '2026-11-30',
    }), T);
    fireEvent.click(sidebar.getByRole('button', { name: 'Sıfırla' }));
    await waitFor(() => expect(Object.fromEntries(query(h.lastGet('/api/purchasing/receipts').url))).toEqual({ page: '1', pageSize: '25' }), T);
    expect(h.writes()).toHaveLength(0);
  });

  it('İptal et asks first and posts the void of the selected receipt', async () => {
    h.setup();
    await h.selectRow('MK-0001');
    await waitFor(() => expect(h.gets(`/api/purchasing/receipts/${R1}`).length).toBeGreaterThan(0), T);
    fireEvent.click(await h.menuItem(/^İptal et/));
    await h.confirm('MK-0001 mal kabulü iptal edilsin mi?');
    await h.waitWrites(1);
    expect(h.writes()[0]).toMatchObject({ method: 'POST', url: `/api/purchasing/receipts/${R1}/void` });
  });

  it('a 409 on cancel shows the configured text with the server reason', async () => {
    h.setup();
    await h.selectRow('MK-0001');
    await waitFor(() => expect(h.gets(`/api/purchasing/receipts/${R1}`).length).toBeGreaterThan(0), T);
    voidFailure = { status: 409, message: 'Bağlı alış faturası önce iptal edilmeli.' };
    fireEvent.click(await h.menuItem(/^İptal et/));
    await h.confirm();
    expect(await screen.findByText(/Mal kabul iptal edilemedi\. \(Bağlı alış faturası önce iptal edilmeli\.\)/, {}, T)).toBeTruthy();
  });

  it('Faturala opens invoice entry with receiptId; there is no Siparişsiz mal kabul / Eski ekranda aç command', async () => {
    h.setup();
    await h.selectRow('MK-0001');
    await waitFor(() => expect(h.gets(`/api/purchasing/receipts/${R1}`).length).toBeGreaterThan(0), T);
    fireEvent.click(await h.menuItem(/^Faturala/));
    await waitFor(() => expect(h.state.navigations).toHaveLength(1), T);
    expect(h.state.navigations[0]).toMatchObject({ page: 'sales-purchase-invoice-entry', params: { receiptId: R1 } });
    expect(h.menuItems().some((item) => /Siparişsiz mal kabul/.test(item))).toBe(true);
    expect(h.menuItems().some((item) => /Eski ekran/.test(item))).toBe(false);
  });
});
