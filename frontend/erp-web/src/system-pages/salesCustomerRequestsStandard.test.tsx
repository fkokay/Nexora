import { closeListRowMenu, listRowAction } from './listRowMenu';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from './salesCustomerRequestsOperations.fixture.json';
import { openWorkspacePage } from '../pageNavigation';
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
    if (one) return { ...one, currencyCode: 'TRY', cancelReason: null, statusText: 'Açık',
      createdByDisplayName: one === open ? 'Ayşe Yılmaz' : null,
      lines: [one === open ? line : { ...line, quoteCodes: ['STK-0002'] }],
      quotes: one === open ? [] : [{ id: 'aaaaaaaa-4444-0000-0000-000000000004', code: 'STK-0002',
        quoteDate: '2026-12-01', grandTotal: 1400, currencyCode: 'TRY', status: 'Draft' }] };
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
afterEach(() => h.after(['sales-quote-document', 'sales-customer-request-view', 'sales-customer-request-edit']));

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
      ['Görüntüle', 'Düzenle'], ['Teklif hazırla'], ['Talebi iptal et', 'Sil'], ['Kayıt bilgileri'],
    ]);
    expect(within(menu).getAllByRole('menuitem').every(item => item.querySelector('svg[aria-hidden="true"]'))).toBe(true);
    expect(groups[2].getAttribute('data-danger')).toBe('true');
    const first = within(groups[0]).getByRole('menuitem', { name: 'Görüntüle' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(toggle);
    expect(h.writes()).toEqual([]);
  });

  it('Görüntüle in the row menu opens that request in the existing read-only page without a write', async () => {
    h.setup(respond);
    await h.select('ST-0011');
    const view = await rowAction('ST-0010', /^Görüntüle$/);
    expect(view.querySelector('svg.lucide-eye[aria-hidden="true"]')).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Aç' })).toBeNull();
    fireEvent.click(view);
    await waitFor(() => expect(h.state.navigations).toContainEqual(expect.objectContaining({
      page: 'sales-customer-request-view', params: { id: R2 }, replace: false,
    })), T);
    expect(screen.queryByRole('dialog')).toBeNull();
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
    fireEvent.click(await rowAction('ST-0011', /^Teklif hazırla/));
    await waitFor(() => expect(h.state.navigations).toHaveLength(1), T);
    expect(h.state.navigations[0]).toMatchObject({ page: 'sales-quote-document', params: { salesRequestId: R1 } });
    expect(h.writes()).toEqual([]);
  });

  it('shows the approved record information with distinct audit details and keyboard-accessible tabs', async () => {
    h.setup(respond);
    await h.select('ST-0011');
    expect(screen.queryByRole('dialog', { name: 'Kayıt bilgileri' })).toBeNull();
    fireEvent.click(await rowAction('ST-0011', /^Kayıt bilgileri$/));
    const details = await screen.findByRole('dialog', { name: 'Kayıt bilgileri' }, T);
    const body = within(details);
    const stock = await body.findByRole('table', { name: 'Talep satırları' }, T);
    expect(within(stock).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Stok kodu', 'Stok / Hizmet', 'Miktar', 'Birim', 'Durum']);
    expect(within(stock).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['KMS-001', 'Kumaş', '5', 'TOP', 'Açık']);
    expect(body.getByText('28.11.2026')).toBeTruthy();
    expect(body.getByText('28.11.2026 11:00')).toBeTruthy();
    expect(body.getByText('Ayşe Yılmaz')).toBeTruthy();
    expect(body.getByText('Numune')).toBeTruthy();
    expect(body.queryByRole('searchbox')).toBeNull();
    const tab = body.getByRole('tab', { name: 'Talep satırları' });
    fireEvent.keyDown(tab, { key: 'ArrowRight' });
    const related = body.getByRole('tab', { name: 'İlgili teklifler (0)' });
    expect(document.activeElement).toBe(related);
    expect(related.getAttribute('aria-selected')).toBe('true');
    expect(body.getByText('İlgili teklif yok.')).toBeTruthy();
    expect(body.queryByRole('table', { name: 'Talep satırları' })).toBeNull();
    fireEvent.keyDown(related, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Kayıt bilgileri' })).toBeNull();
    expect(document.activeElement).toBe(within(await h.row('ST-0011')).getByRole('button', { name: 'Satır işlemleri' }));
    expect(h.writes()).toEqual([]);
  });

  it('shows only real linked offers and does not invent a creator when missing', async () => {
    h.setup(respond);
    fireEvent.click(await rowAction('ST-0010', /^Kayıt bilgileri$/));
    const details = await screen.findByRole('dialog', { name: 'Kayıt bilgileri' }, T);
    const body = within(details);
    expect((await body.findByText('Kaydeden', {}, T)).nextElementSibling?.textContent).toBe('—');
    fireEvent.click(await body.findByRole('tab', { name: 'İlgili teklifler (1)' }, T));
    const offers = await body.findByRole('table', { name: 'İlgili teklifler' }, T);
    expect(within(offers).getByText('STK-0002')).toBeTruthy();
    expect(h.writes()).toEqual([]);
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

  it('replaces Aç with distinct Edit and View toolbar actions', async () => {
    h.setup(respond);
    const row = await h.row('ST-0011');
    expect(h.command('open').textContent).toContain('Düzenle');
    expect(h.command('view').textContent).toContain('Görüntüle');
    expect(off(h.command('open'))).toBe('true');
    expect(off(h.command('view'))).toBe('true');
    fireEvent.click(within(row).getByRole('cell', { name: 'Deneme Gıda' }));
    await h.ready('view');
    await h.ready('open');
    fireEvent.click(h.command('view'));
    await waitFor(() => expect(h.state.navigations.at(-1)).toMatchObject({ page: 'sales-customer-request-view', params: { id: R1 } }), T);
    fireEvent.click(h.command('open'));
    await waitFor(() => expect(h.state.navigations.at(-1)).toMatchObject({ page: 'sales-customer-request-edit', params: { id: R1 } }), T);
    expect(screen.queryByRole('dialog', { name: /Satış talebi · ST-0011/ })).toBeNull();
    expect(h.writes()).toEqual([]);
  });

  it('view remains enabled on quoted requests and row opening stays read-only', async () => {
    h.setup(respond);
    const row = await h.row('ST-0010');
    fireEvent.click(within(row).getByRole('cell', { name: 'Deneme Gıda' }));
    await h.ready('view');
    expect(off(h.command('open'))).toBe('true');
    fireEvent.click(h.command('view'));
    await waitFor(() => expect(h.state.navigations.at(-1)).toMatchObject({ page: 'sales-customer-request-view', params: { id: R2 } }), T);
    const openRow = await h.row('ST-0011');
    fireEvent.doubleClick(within(openRow).getByRole('cell', { name: 'Deneme Gıda' }));
    await waitFor(() => expect(h.state.navigations.at(-1)).toMatchObject({ page: 'sales-customer-request-view', params: { id: R1 } }), T);
    expect(h.writes()).toEqual([]);
  });

  it('does not offer an active edit action when the update operation is denied', async () => {
    const restricted = createHarness('sales-customer-requests', {
      operations: catalog.operations.map(operation => operation.name === 'satis.talep.guncelle'
        ? { ...operation, allowed: false } : operation),
    });
    restricted.before();
    try {
      restricted.setup(respond);
      const row = await restricted.row('ST-0011');
      fireEvent.click(within(row).getByRole('cell', { name: 'Deneme Gıda' }));
      await restricted.ready('view');
      expect(off(restricted.command('open'))).toBe('true');
      fireEvent.click(restricted.command('open'));
      expect(restricted.state.navigations).toEqual([]);
      expect(restricted.writes()).toEqual([]);
    } finally {
      restricted.after(['sales-customer-request-view', 'sales-customer-request-edit']);
    }
  });

  it('opens a case-insensitive exact request code only after explicit submission', async () => {
    h.setup((path, method, url) => {
      const code = new URL(url, 'https://fixture.invalid').searchParams.get('requestCode');
      if (path === '/api/sales/requests/' && method === 'GET' && code) return code === 'st-0011' ? page([open]) : page([]);
      if (path === '/api/sales/requests' && method === 'GET' && code) return code === 'st-0011' ? page([open]) : page([]);
      return respond(path, method);
    });
    await h.cell('ST-0011');
    const input = screen.getByRole('searchbox', { name: 'Listede ara' });
    fireEvent.change(input, { target: { value: '  st-0011  ' } });
    expect(h.state.navigations).toEqual([]);
    expect(h.state.calls.some(call => call.url.includes('requestCode='))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Talep numarasını ara' }));
    await waitFor(() => expect(h.state.navigations.at(-1)).toMatchObject({ page: 'sales-customer-request-view', params: { id: R1 } }), T);
    expect(h.writes()).toEqual([]);
  });

  it('does not treat a lone partial result or customer name as an exact request number', async () => {
    h.setup((path, method, url) => url.includes('requestCode=') ? page([open]) : respond(path, method));
    await h.cell('ST-0011');
    const input = screen.getByRole('searchbox', { name: 'Listede ara' });
    for (const value of ['ST-001', 'Deneme Gıda']) {
      fireEvent.change(input, { target: { value } });
      await act(async () => { fireEvent.submit(input.closest('form')!); });
      expect(h.state.navigations).toEqual([]);
    }
    expect(h.state.calls.filter(call => call.url.includes('requestCode='))).toHaveLength(2);
  });

  it('ignores an exact reply from a previous search after the input is changed', async () => {
    let resolveExact: ((result: ReturnType<typeof page<typeof open>>) => void) | undefined;
    h.setup((path, method, url) => url.includes('requestCode=ST-0011')
      ? new Promise<ReturnType<typeof page<typeof open>>>(resolve => { resolveExact = resolve; }) : respond(path, method));
    await h.cell('ST-0011');
    const input = screen.getByRole('searchbox', { name: 'Listede ara' });
    fireEvent.change(input, { target: { value: 'ST-0011' } });
    fireEvent.submit(input.closest('form')!);
    await waitFor(() => expect(resolveExact).toBeTypeOf('function'));
    fireEvent.change(input, { target: { value: 'ST-0010' } });
    await act(async () => resolveExact?.(page([open])));
    expect(h.state.navigations).toEqual([]);
    expect(h.writes()).toEqual([]);
  });

  it('opens a separate edit tab for an open request', async () => {
    h.setup(respond);
    fireEvent.click(await rowAction('ST-0011', /^Düzenle/));
    await waitFor(() => expect(h.state.navigations.at(-1)).toMatchObject({ page: 'sales-customer-request-edit', params: { id: R1 } }), T);
    expect(screen.queryByRole('dialog', { name: /Talebi düzenle · ST-0011/ })).toBeNull();
    expect(h.writes()).toEqual([]);
  });

  it('redirects linked legacy requestId navigation to the view tab', async () => {
    h.setup(respond);
    await h.cell('ST-0011');
    openWorkspacePage({ page: 'sales-customer-requests', params: { requestId: R1 }, replace: false });
    expect(h.state.navigations.at(-1)).toMatchObject({ page: 'sales-customer-request-view', params: { id: R1 } });
    expect(h.writes()).toEqual([]);
  });
});
