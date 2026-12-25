import { listRowAction } from './listRowMenu';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageParamsOf, setPageParams } from '../pageNavigation';
import catalog from './purchasingDeliveryNotesOperations.fixture.json';
import { T, createHarness, page } from './purchasingStandardHarness';

// "Gelen irsaliyeler" standart tanımı: Liste kalıbı, salt okunur pencere, bağlı kayıtlara geçiş,
// siparişin irsaliyelenmemiş kalanından yeni irsaliye (fill + skipWhenZero) ve mal kabul bağlama / bağlantı kaldırma.

vi.mock('../erpApi', () => ({ api: vi.fn() }));
const { downloadXlsx } = vi.hoisted(() => ({ downloadXlsx: vi.fn() }));
vi.mock('../general-ledger/ledgerReportUtils', async (load) => ({
  ...await load<typeof import('../general-ledger/ledgerReportUtils')>(), downloadXlsx,
}));

const KEY = 'sales-purchase-delivery-notes';
const N1 = 'cccccccc-0000-0000-0000-000000000001';
const N2 = 'cccccccc-0000-0000-0000-000000000002';
const PO = '55555555-0000-0000-0000-000000000001';
const R1 = '66666666-0000-0000-0000-000000000001';
const R2 = '66666666-0000-0000-0000-000000000002';
const today = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };
const note = { id: N1, documentNumber: 'IRS-0001', documentDate: '2026-11-03', purchaseOrderId: PO, purchaseOrderCode: 'SA-0001', supplierName: 'Ege Ambalaj',
  purchaseReceiptId: R1, purchaseReceiptCode: 'MK-0001', lineCount: 1, currencyCode: 'TRY', pricedGrandTotal: 480, pricingState: 'PartlyFree' };
const unlinked = { ...note, id: N2, documentNumber: 'IRS-0002', purchaseReceiptId: null, purchaseReceiptCode: null };
const receipt = (id: string, code: string, status: string) => ({ id, code, purchaseOrderId: PO, purchaseOrderCode: 'SA-0001', warehouseId: 'w1', warehouseName: 'Ana depo',
  receiptDate: '2026-11-04', status, lineCount: 1, invoice: null });
const order = { id: PO, code: 'SA-0001', supplierId: 's1', supplierName: 'Ege Ambalaj', orderDate: '2026-11-01', currencyCode: 'TRY', status: 'PartiallyReceived' };
const noteLines = [
  { orderLineNumber: 1, stockItemId: 'st1', stockCode: 'AMB-1', stockName: 'Koli 40x30', unitCode: 'ADET', orderedQuantity: 10, notedQuantity: 4, remainingQuantity: 6 },
  { orderLineNumber: 2, stockItemId: 'st2', stockCode: 'AMB-2', stockName: 'Bant', unitCode: 'ADET', orderedQuantity: 5, notedQuantity: 5, remainingQuantity: 0 },
  { orderLineNumber: 3, stockItemId: 'st3', stockCode: 'AMB-3', stockName: 'Streç', unitCode: 'RULO', orderedQuantity: 5, notedQuantity: 0, remainingQuantity: 5 },
];

function respond(path: string, method: string): unknown {
  if (method === 'GET') {
    if (path === '/api/purchasing/delivery-notes') return page([note, unlinked]);
    if (path === `/api/purchasing/delivery-notes/${N1}`) return { ...note, lines: [{ orderLineNumber: 1, unitCode: 'ADET', quantity: 4 }] };
    if (path === `/api/purchasing/delivery-notes/${N2}`) return { ...unlinked, lines: [{ orderLineNumber: 1, unitCode: 'ADET', quantity: 4 }] };
    if (path === '/api/purchasing/orders') return page([order]);
    if (path === `/api/purchasing/orders/${PO}`) return { ...order, lines: [], receipts: [receipt(R1, 'MK-0001', 'Posted'), receipt(R2, 'MK-0002', 'Posted'), receipt('rv', 'MK-0003', 'Voided')] };
    if (path === `/api/purchasing/delivery-notes/orders/${PO}/lines`) return noteLines;
    if (path === `/api/purchasing/delivery-notes/orders/${PO}`) return [note];
  }
  if (method === 'POST') {
    if (path === `/api/purchasing/delivery-notes/orders/${PO}`) return { ...unlinked, id: 'cccccccc-0000-0000-0000-000000000009', documentNumber: 'IRS-0009' };
    if (/^\/api\/purchasing\/delivery-notes\/[^/]+\/(link|unlink)-receipt$/.test(path)) return {};
  }
  return undefined;
}

const h = createHarness(KEY, catalog);
const rowAction = async (code: string, name: RegExp) => listRowAction(await h.row(code), name);
beforeEach(h.before);
afterEach(() => h.after(['sales-purchasing', 'sales-purchase-receipts']));

describe('Gelen irsaliyeler standart tanımı', { timeout: 60000 }, () => {
  it('uses only operations from the catalog fixture', () => h.usesOnlyCatalog());

  it('opens the supplier shortcut and restricts eligible orders to the validated supplier', async () => {
    setPageParams('purchase-delivery-create', { deliverySupplierId: 's1' });
    h.setup((path, method) => {
      if (path === '/api/customers/s1') return { id: 's1', code: 'EGE', name: 'Ege Ambalaj', type: 'Supplier', isActive: true };
      if (path === '/api/purchasing/orders') return page([
        order, { ...order, id: 'other-id', code: 'SA-OTHER', supplierId: 's2' },
        { ...order, id: 'draft-id', code: 'SA-DRAFT', status: 'Draft' },
      ]);
      return respond(path, method);
    },{tabKey:'purchase-delivery-create'});
    const dialog=(await screen.findByRole("heading",{name:"Yeni satınalma irsaliyesi"},T)).closest("section")!;
    const picker = within(dialog).getByRole('combobox', { name: 'Satın alma siparişi' });
    fireEvent.click(picker);
    expect(await within(dialog).findByRole('option', { name: /^SA-0001/ }, T)).toBeTruthy();
    expect(within(dialog).queryByRole('option', { name: /^SA-(OTHER|DRAFT)/ })).toBeNull();
    expect(pageParamsOf("purchase-delivery-create").deliverySupplierId).toBeUndefined();
    expect(h.writes()).toEqual([]);
  });

  it('filters the server list by date, supplier and receipt link; Excel exports only the filtered visible page', async () => {
    downloadXlsx.mockReset();
    const path = '/api/purchasing/delivery-notes';
    h.setup((target, method, url) => {
      if (target !== path) return respond(target, method);
      const filters = new URL(url, 'https://fixture.invalid').searchParams;
      return page(filters.get('hasReceipt') === 'false' ? [unlinked] : [note, unlinked]);
    });
    await h.cell('IRS-0001');
    const panel = screen.getByRole('complementary', { name: 'Filtre paneli' });
    const reset = within(panel).getByRole<HTMLButtonElement>('button', { name: 'Sıfırla' });
    expect(reset.disabled).toBe(true);
    fireEvent.change(within(panel).getByRole('textbox', { name: 'Belge tarihi başlangıç' }), { target: { value: '03.11.2026' } });
    fireEvent.change(within(panel).getByRole('textbox', { name: 'Belge tarihi bitiş' }), { target: { value: '04.11.2026' } });
    fireEvent.change(within(panel).getByRole('textbox', { name: 'Tedarikçi' }), { target: { value: 'Ege' } });
    fireEvent.click(within(panel).getByRole('combobox', { name: 'Mal kabul bağlantısı' }));
    const choices = await screen.findByRole('listbox', { name: 'Mal kabul bağlantısı' }, T);
    fireEvent.click(within(choices).getByRole('option', { name: 'Bağlantısı yok' }));
    const latest = () => Object.fromEntries(new URL(h.gets(path).at(-1)!.url, 'https://fixture.invalid').searchParams);
    await waitFor(() => expect(latest()).toMatchObject({
      page: '1', dateFrom: '2026-11-03', dateTo: '2026-11-04', supplier: 'Ege', hasReceipt: 'false',
    }), T);
    await waitFor(() => expect(screen.queryByText('IRS-0001')).toBeNull(), T);
    await h.ready('export');
    fireEvent.click(h.command('export'));
    await waitFor(() => expect(downloadXlsx).toHaveBeenCalledOnce(), T);
    expect(JSON.stringify(downloadXlsx.mock.calls[0][2])).toContain('IRS-0002');
    expect(JSON.stringify(downloadXlsx.mock.calls[0][2])).not.toContain('IRS-0001');
    fireEvent.click(reset);
    await waitFor(() => expect(Object.keys(latest()).sort()).toEqual(['page', 'pageSize']), T);
    expect(reset.disabled).toBe(true);
    expect(h.writes()).toEqual([]);
  });

  it('lists the notes and opens the read-only document with its lines', async () => {
    h.setup(respond);
    fireEvent.doubleClick(await h.cell('IRS-0001'));
    await waitFor(() => expect(h.gets(`/api/purchasing/delivery-notes/${N1}`).length).toBeGreaterThan(0), T);
    const dialog = await screen.findByRole('dialog', {}, T);
    expect(dialog.textContent).toContain('IRS-0001');
    expect(within(dialog).getByRole('tab', { name: 'İrsaliye Bilgileri' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(within(dialog).getByRole('tab', { name: 'İlgili Belgeler' }));
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Siparişi aç' }, T));
    await waitFor(() => expect(h.state.navigations[0]).toMatchObject({ page: 'purchase-order-document', params: { id: PO } }), T);
    expect(h.writes()).toEqual([]);
  });

  it('Siparişi aç and Mal kabulü aç carry the linked ids', async () => {
    h.setup(respond);
    await h.select('IRS-0001');
    fireEvent.click(await rowAction('IRS-0001', /^Siparişi aç/));
    await waitFor(() => expect(h.state.navigations).toHaveLength(1), T);
    expect(h.state.navigations[0]).toMatchObject({ page: 'sales-purchasing', params: { purchaseOrderId: PO } });
    fireEvent.click(await rowAction('IRS-0001', /^Mal kabulü aç/));
    await waitFor(() => expect(h.state.navigations).toHaveLength(2), T);
    expect(h.state.navigations[1]).toMatchObject({ page: 'purchase-receipt-view', params: { id: R1 }, legacy: false });
  });

  it('Yeni irsaliye fills the order remaining lines; skipWhenZero and an edit shape the posted lines', async () => {
    h.setup(respond);
    await h.cell('IRS-0001');
    await h.ready('new');
    fireEvent.click(h.command('new'));
    await waitFor(()=>expect(h.state.navigations.at(-1)).toMatchObject({page:"purchase-delivery-create",replace:false}),T);
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    h.setup(respond,{tabKey:"purchase-delivery-create"});
    const dialog=(await screen.findByRole("heading",{name:"Yeni satınalma irsaliyesi"},T)).closest("section")!;
    await h.pick(h.input('irsaliyeSiparisi'), 'SA-0001');
    await waitFor(() => expect(h.gridCell('irsaliyeSatirlari', 'dolu-1', 'quantity')?.value).toBe('6'), T);
    expect(h.gridCell('irsaliyeSatirlari', 'dolu-2', 'quantity')!.value).toBe('0');
    expect(await within(dialog).findByText(/Gönderilecek satır: 2\./, {}, T)).toBeTruthy();
    h.type(h.input('belgeNo'), 'IRS-2026-0042');
    h.type(h.gridCell('irsaliyeSatirlari', 'dolu-3', 'quantity')!, '3');
    fireEvent.click(within(dialog).getByRole('button', { name: 'İrsaliyeyi kaydet' }));
    const url = `/api/purchasing/delivery-notes/orders/${PO}`;
    await waitFor(() => expect(h.sent(url)).toHaveLength(1), T);
    expect(h.bodyOf(h.sent(url)[0])).toEqual({
      documentNumber: 'IRS-2026-0042', documentDate: today(), purchaseReceiptId: null,
      lines: [{ orderLineNumber: 1, quantity: 6, unitCode: 'ADET' }, { orderLineNumber: 3, quantity: 3, unitCode: 'RULO' }],
    });
    await waitFor(()=>expect(h.state.navigations.at(-1)).toMatchObject({page:KEY,refresh:true}),T);
  });

  it('the list keeps the pricing state while its compact create grid posts order line quantities', async () => {
    h.setup(respond);
    await h.cell('IRS-0001');
    expect(screen.getAllByText('Kısmen bedelsiz').length).toBeGreaterThan(0);
    await h.ready('new');
    fireEvent.click(h.command('new'));
    await waitFor(()=>expect(h.state.navigations.at(-1)).toMatchObject({page:"purchase-delivery-create",replace:false}),T);
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    h.setup(respond,{tabKey:"purchase-delivery-create"});
    const dialog=(await screen.findByRole("heading",{name:"Yeni satınalma irsaliyesi"},T)).closest("section")!;
    await h.pick(h.input('irsaliyeSiparisi'), 'SA-0001');
    await waitFor(() => expect(h.gridCell('irsaliyeSatirlari', 'dolu-1', 'quantity')?.value).toBe('6'), T);
    h.type(h.input('belgeNo'), 'IRS-2026-0043');
    h.type(h.gridCell('irsaliyeSatirlari', 'dolu-3', 'quantity')!, '3');
    fireEvent.click(within(dialog).getByRole('button', { name: 'İrsaliyeyi kaydet' }));
    const url = `/api/purchasing/delivery-notes/orders/${PO}`;
    await waitFor(() => expect(h.sent(url)).toHaveLength(1), T);
    expect(h.bodyOf(h.sent(url)[0]).lines).toEqual(expect.arrayContaining([expect.objectContaining({ orderLineNumber: 3, quantity: 3 })]));
  });

  it('Yeni irsaliye can name a posted receipt of the order', async () => {
    h.setup(respond);
    await h.cell('IRS-0001');
    await h.ready('new');
    fireEvent.click(h.command('new'));
    await waitFor(()=>expect(h.state.navigations.at(-1)).toMatchObject({page:"purchase-delivery-create",replace:false}),T);
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    h.setup(respond,{tabKey:"purchase-delivery-create"});
    const dialog=(await screen.findByRole("heading",{name:"Yeni satınalma irsaliyesi"},T)).closest("section")!;
    await h.pick(h.input('irsaliyeSiparisi'), 'SA-0001');
    await waitFor(() => expect(h.gridCell('irsaliyeSatirlari', 'dolu-1', 'quantity')?.value).toBe('6'), T);
    const select = await waitFor(() => { const element = h.input('irsaliyeKabulu') as unknown as HTMLSelectElement; expect(element).toBeTruthy(); return element; }, T);
    await waitFor(() => expect([...select.options].map((option) => option.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('MK-0002')])), T);
    expect([...select.options].some((option) => option.textContent?.includes('MK-0003'))).toBe(false);
    fireEvent.change(select, { target: { value: R2 } });
    h.type(h.input('belgeNo'), 'IRS-43');
    fireEvent.click(within(dialog).getByRole('button', { name: 'İrsaliyeyi kaydet' }));
    const url = `/api/purchasing/delivery-notes/orders/${PO}`;
    await waitFor(() => expect(h.sent(url)).toHaveLength(1), T);
    expect(h.bodyOf(h.sent(url)[0])).toMatchObject({ documentNumber: 'IRS-43', purchaseReceiptId: R2 });
  });

  it('Mal kabul bağla posts the picked posted receipt of the note order', async () => {
    h.setup(respond);
    await h.select('IRS-0002');
    fireEvent.click(await rowAction('IRS-0002', /^Mal kabul bağla$/));
    const dialog = await screen.findByRole('dialog', { name: /Mal kabul bağla · IRS-0002/ }, T);
    const select = h.input('baglaKabulu') as unknown as HTMLSelectElement;
    await waitFor(() => expect([...select.options].some((option) => option.value === R2)).toBe(true), T);
    fireEvent.change(select, { target: { value: R2 } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bağla' }));
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.writes()[0].url).toBe(`/api/purchasing/delivery-notes/${N2}/link-receipt`);
    expect(h.bodyOf(h.writes()[0])).toEqual({ purchaseReceiptId: R2 });
  });

  it('Mal kabul bağlantısını kaldır asks first and posts the unlink with an empty body', async () => {
    h.setup(respond);
    await h.select('IRS-0001');
    fireEvent.click(await rowAction('IRS-0001', /^Mal kabul bağlantısını kaldır/));
    const confirm = await screen.findByRole('alertdialog', {}, T);
    expect(confirm.textContent).toContain('IRS-0001 irsaliyesinin MK-0001 mal kabul bağlantısı kaldırılsın mı?');
    expect(h.writes()).toEqual([]);
    await h.answer('Onayla');
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.writes()[0]).toMatchObject({ method: 'POST', url: `/api/purchasing/delivery-notes/${N1}/unlink-receipt` });
    // Gövdesiz işlem: çalışma zamanı boş nesne gönderir.
    expect(h.bodyOf(h.writes()[0])).toEqual({});
    expect(await screen.findByText(/^Mal kabul bağlantısı kaldırıldı\./, {}, T)).toBeTruthy();
  });

  it('link is disabled for a linked note and unlink for an unlinked one', async () => {
    h.setup(respond);
    await h.select('IRS-0001');
    expect((await rowAction('IRS-0001', /^Mal kabul bağla$/) as HTMLButtonElement).disabled).toBe(true);
    await h.select('IRS-0002');
    expect((await rowAction('IRS-0002', /^Mal kabul bağlantısını kaldır/) as HTMLButtonElement).disabled).toBe(true);
  });
});
