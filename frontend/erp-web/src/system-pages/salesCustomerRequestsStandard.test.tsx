import { closeListRowMenu, listRowAction } from './listRowMenu';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from './salesCustomerRequestsOperations.fixture.json';
import { T, createHarness, page } from './purchasingStandardHarness';

// "Satış Talepleri" standart tanımı (sales-customer-requests.json, v1): liste ve detay paneli, yeni ve düzenleme penceresi,
// teklif hazırlama, gerekçeli iptal ve teklifli talepte kapalı komutlar.

vi.mock('../erpApi', () => ({ api: vi.fn() }));

const R1 = 'aaaaaaaa-4444-0000-0000-000000000001';
const R2 = 'aaaaaaaa-4444-0000-0000-000000000002';
const CUSTOMER = 'aaaaaaaa-4444-0000-0000-000000000009';
const STOCK = 'aaaaaaaa-4444-0000-0000-000000000008';
const open = { id: R1, code: 'ST-0011', customerId: CUSTOMER, customerName: 'Deneme Gıda', requestDate: '2026-11-28', neededByDate: null, description: 'Numune', status: 'Open', lineCount: 1, quoteCount: 0, createdAt: '2026-11-28T08:00:00Z' };
const quoted = { ...open, id: R2, code: 'ST-0010', status: 'Quoted', quoteCount: 1 };
const line = { lineNumber: 1, stockItemId: STOCK, stockCode: 'KMS-001', stockName: 'Kumaş', unitCode: 'M', quantity: 500, enteredQuantity: 5, enteredUnitCode: 'TOP', quoteCodes: [], stockText: 'KMS-001 · Kumaş', inputQuantity: 5, inputUnitCode: 'TOP', quoteText: 'Açık' };

function respond(path: string, method: string): unknown {
  if (method === 'GET') {
    if (path === '/api/sales/requests') return page([open, quoted]);
    const one = [open, quoted].find((x) => path === `/api/sales/requests/${x.id}`);
    if (one) return { ...one, currencyCode: 'TRY', cancelReason: null, statusText: 'Açık', lines: [line], quotes: [] };
    if (path === '/api/customers') return page([{ id: CUSTOMER, code: 'C-1', name: 'Deneme Gıda', isActive: true }]);
    if (path === '/api/stock/items') return page([{ id: STOCK, code: 'KMS-001', name: 'Kumaş', unitCode: 'M', isActive: true }]);
  }
  if (method === 'POST' && path === `/api/sales/requests/${R1}/cancel`) return { id: R1 };
  if (method === 'PUT' && path === `/api/sales/requests/${R1}`) return { id: R1 };
  return undefined;
}

const h = createHarness('sales-customer-requests', catalog);
const rowAction = async (code: string, name: RegExp) => listRowAction(await h.row(code), name);
const off = (button: HTMLElement) => button.getAttribute('aria-disabled') ?? String((button as HTMLButtonElement).disabled);
beforeEach(() => h.before());
afterEach(() => h.after(['sales-quote-document']));

describe('Satış Talepleri standart tanımı', { timeout: 60000 }, () => {
  it('uses only operations from the catalog fixture', () => h.usesOnlyCatalog());

  it('groups and icons the existing row actions and returns keyboard focus on Escape', async () => {
    h.setup(respond);
    const row = await h.row('ST-0011');
    const toggle = within(row).getByRole('button', { name: 'Satır işlemleri' });
    fireEvent.click(toggle);
    const menu = screen.getByRole('menu');
    const groups = within(menu).getAllByRole('group');
    expect(groups.map(group => group.getAttribute('aria-label'))).toEqual(['Talep', 'Teklif', 'İptal ve silme', 'Bilgi']);
    expect(groups.map(group => within(group).getAllByRole('menuitem').map(item => item.textContent))).toEqual([
      ['Aç', 'Düzenle'], ['Teklif hazırla'], ['Talebi iptal et', 'Sil'], ['Kayıt bilgileri'],
    ]);
    expect(within(menu).getAllByRole('menuitem').every(item => item.querySelector('svg[aria-hidden="true"]'))).toBe(true);
    expect(groups[2].getAttribute('data-danger')).toBe('true');
    const first = within(groups[0]).getByRole('menuitem', { name: 'Aç' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(toggle);
    expect(h.writes()).toEqual([]);
  });

  it('Yeni opens the sales request form in a separate workspace tab without a modal or POST', async () => {
    h.setup(respond);
    await h.cell('ST-0011');
    await h.ready('new');
    fireEvent.click(h.command('new'));
    await waitFor(() => expect(h.state.navigations).toContainEqual(expect.objectContaining({ page: 'sales-customer-request-create', from: 'sales-customer-requests', replace: false })), T);
    expect(screen.queryByRole('dialog', { name: 'Yeni satış talebi' })).toBeNull();
    expect(h.writes()).toEqual([]);
  });

  it('Teklif hazırla opens the quote document with the request', async () => {
    h.setup(respond);
    await h.select('ST-0011');
    fireEvent.click(await rowAction('ST-0011', /^Teklif hazırla/));
    await waitFor(() => expect(h.state.navigations).toHaveLength(1), T);
    expect(h.state.navigations[0]).toMatchObject({ page: 'sales-quote-document', params: { salesRequestId: R1 } });
    expect(h.writes()).toEqual([]);
  });

  it('explicit record information shows each line with its quantity and unit', async () => {
    h.setup(respond);
    await h.select('ST-0011');
    expect(screen.queryByRole('dialog', { name: 'Kayıt bilgileri' })).toBeNull();
    fireEvent.click(await rowAction('ST-0011', /^Kayıt bilgileri$/));
    const details = await screen.findByRole('dialog', { name: 'Kayıt bilgileri' }, T);
    await waitFor(() => expect([...details.querySelectorAll('.tenant-page-compact li')].map((item) => item.textContent).join('|')).toContain('5 TOP'), T);
  });

  it('a quoted request cannot be edited, cancelled or deleted', async () => {
    h.setup(respond);
    await h.select('ST-0010');
    expect(off(await rowAction('ST-0010', /^Düzenle/))).toBe('true');
    expect(off(await rowAction('ST-0010', /^Talebi iptal et/))).toBe('true');
    expect(off(await rowAction('ST-0010', /^Sil$/))).toBe('true');
    closeListRowMenu();
    expect(h.writes()).toEqual([]);
  });

  it('rejects a mixed bulk delete when a selected request already has a quote', async () => {
    h.setup(respond);
    const quotedRow = await h.row('ST-0010');
    const openRow = await h.row('ST-0011');
    fireEvent.click(within(quotedRow).getByRole('checkbox'));
    fireEvent.click(within(openRow).getByRole('checkbox'));
    const bulk = screen.getByRole('toolbar', { name: 'Toplu işlemler' });
    fireEvent.click(within(bulk).getByRole('button', { name: 'Seçilenleri sil' }));
    expect(await screen.findByText('Seçilen kayıtlardan en az biri silinemez. Seçimi değiştirin.', {}, T)).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(h.writes()).toEqual([]);
  });

  it('Talebi iptal et sends the reason', async () => {
    h.setup(respond);
    await h.select('ST-0011');
    fireEvent.click(await rowAction('ST-0011', /^Talebi iptal et/));
    await h.answer(/Onayla|Tamam|Talebi iptal et/, 'Vazgeçildi');
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.bodyOf(h.writes()[0])).toEqual({ reason: 'Vazgeçildi' });
  });

  it('Düzenle fills the saved lines in the entered unit and sends them back unchanged', async () => {
    h.setup(respond);
    await h.select('ST-0011');
    fireEvent.click(await rowAction('ST-0011', /^Düzenle/));
    const dialog = await screen.findByRole('dialog', { name: /Talebi düzenle · ST-0011/ }, T);
    await waitFor(() => expect(h.gridCell('duzenleKalemler', 'dolu-1', 'quantity')?.value).toBe('5'), T);
    expect(h.gridCell('duzenleKalemler', 'dolu-1', 'unitCode')!.value).toBe('TOP');
    await waitFor(() => expect(h.gets('/api/customers').some((call) => call.url.includes(`includeId=${CUSTOMER}`))).toBe(true), T);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Talebi kaydet' }));
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.bodyOf(h.writes()[0])).toMatchObject({ code: 'ST-0011', customerId: CUSTOMER, requestDate: '2026-11-28', description: 'Numune', lines: [{ stockItemId: STOCK, quantity: 5, unitCode: 'TOP' }] });
  });

  it('opens the request named by the requestId page parameter', async () => {
    h.setup(respond, { params: { requestId: R1 } });
    const dialog = await screen.findByRole('dialog', { name: /Satış talebi · ST-0011/ }, T);
    const details = within(dialog);
    expect(details.getByRole('tab', { name: 'Talep Bilgileri' }).getAttribute('aria-selected')).toBe('true');
    expect(details.getByRole('table', { name: 'Talep satırları' }).classList.contains('advanced-grid-table')).toBe(true);
    fireEvent.click(details.getByRole('tab', { name: 'İlgili Belgeler' }));
    expect(details.queryByRole('table', { name: 'Talep satırları' })).toBeNull();
    expect(await details.findByText('Bu talepten henüz teklif hazırlanmadı.', {}, T)).toBeTruthy();
    expect(h.writes()).toEqual([]);
  });
});
