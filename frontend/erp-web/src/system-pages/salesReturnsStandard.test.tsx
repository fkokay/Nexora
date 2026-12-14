import { listRowAction } from './listRowMenu';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from './salesReturnsOperations.fixture.json';
import { T, createHarness, page } from './purchasingStandardHarness';

// "Satış İadeleri" standart tanımı (sales-returns.json, v1): liste, detay paneli, salt okunur belge penceresi, onaylı iptal,
// fatura sayfasına geçiş ve `returnId` ile doğrudan açılış.

vi.mock('../erpApi', () => ({ api: vi.fn() }));

const KEY = 'sales-returns';
const R1 = 'aaaaaaaa-2222-0000-0000-000000000001';
const R2 = 'aaaaaaaa-2222-0000-0000-000000000002';
const INV = '88888888-0000-0000-0000-000000000009';
const ret = (id: string, code: string, status: string) => ({
  id, code, returnDate: '2026-11-12', customerId: 'c1', customerName: 'Örnek Tekstil', salesInvoiceId: INV, invoiceCode: 'SF-0001',
  warehouseId: 'w1', warehouseName: 'Merkez', lineCount: 1, grandTotal: 240, currencyCode: 'TRY', status, createdAt: '2026-11-12',
});
const rows = () => [ret(R1, 'SI-0001', 'Posted'), ret(R2, 'SI-0002', 'Voided')];

function respond(path: string, method: string): unknown {
  if (method === 'GET') {
    if (path === '/api/sales/returns') return { ...page(rows()), pageGrandTotal: 240, pageCurrencyCode: 'TRY', pageMixedCurrencies: false };
    const one = /^\/api\/sales\/returns\/([^/]+)$/.exec(path);
    if (one) return { ...rows().find((row) => row.id === one[1]), subtotal: 200, discountTotal: 0, taxTotal: 40,
      lines: [{ orderLineNumber: 1, stockCode: 'KMS-1', stockName: 'Pamuklu kumaş', unitCode: 'M', quantity: 1, enteredQuantity: 1, unitPrice: 200, discountAmount: 0, vatPercent: 20, taxAmount: 40, lineTotal: 240 }] };
  }
  if (method === 'POST' && /^\/api\/sales\/returns\/[^/]+\/void$/.test(path)) return {};
  return undefined;
}

const h = createHarness(KEY, catalog);
const rowAction = async (code: string, name: RegExp) => listRowAction(await h.row(code), name);
beforeEach(() => h.before());
afterEach(() => h.after([]));

describe('Satış iadeleri standart tanımı', { timeout: 60000 }, () => {
  it('uses only operations from the catalog fixture', () => h.usesOnlyCatalog());

  it('lists the returns and opens the read-only document with its lines', async () => {
    h.setup(respond);
    await h.select('SI-0001');
    fireEvent.click(await rowAction('SI-0001', /^Aç/));
    const dialog = await screen.findByRole('dialog', { name: /Satış iadesi · SI-0001/ }, T);
    expect(await within(dialog).findByText('Pamuklu kumaş', { selector: 'td, td *' }, T)).toBeTruthy();
    expect(h.writes()).toEqual([]);
  });

  it('İadeyi iptal et asks first and voids the selected return', async () => {
    h.setup(respond);
    await h.select('SI-0001');
    fireEvent.click(await rowAction('SI-0001', /^İptal et/));
    expect((await screen.findByRole('alertdialog', {}, T)).textContent).toContain('SI-0001 satış iadesi iptal edilsin mi?');
    await h.answer('Onayla');
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.writes()[0]).toMatchObject({ method: 'POST', url: `/api/sales/returns/${R1}/void` });
  });

  it('Faturayı aç opens the invoice document page', async () => {
    h.setup(respond);
    await h.select('SI-0002');
    fireEvent.click(await rowAction('SI-0002', /^Faturayı aç/));
    await waitFor(() => expect(h.state.navigations).toHaveLength(1), T);
    expect(JSON.stringify(h.state.navigations[0])).toContain(INV);
  });

  it('opens the return named by the returnId page param', async () => {
    h.setup(respond, { params: { returnId: R2 } });
    expect(await screen.findByRole('dialog', { name: /Satış iadesi · SI-0002/ }, T)).toBeTruthy();
  });
});
