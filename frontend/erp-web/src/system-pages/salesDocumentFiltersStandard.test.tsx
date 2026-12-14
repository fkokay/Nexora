import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import orders from './salesOrdersOperations.fixture.json';
import requests from './salesCustomerRequestsOperations.fixture.json';
import deliveries from './salesDeliveriesOperations.fixture.json';
import { T, page, query, salesHarness } from './salesStandardHarness';

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));

const cases = [
  { key: 'sales-customer-requests', route: '/api/sales/requests', catalog: requests, status: 'PartiallyQuoted',
    option: 'Kısmen teklif verildi', main: 'Talep tarihi', dateField: 'requestDate', secondary: 'İhtiyaç tarihi', prefix: 'neededBy' },
  { key: 'sales-orders', route: '/api/sales/orders', catalog: orders, status: 'Invoiced',
    option: 'Faturalandı', main: 'Sipariş tarihi', dateField: 'orderDate', secondary: 'Teslim tarihi', prefix: 'delivery' },
  { key: 'sales-deliveries', route: '/api/sales/deliveries/all', catalog: deliveries, status: 'Posted',
    option: 'Sevk edildi', main: 'Sevk tarihi', dateField: 'deliveryDate' },
];

afterEach(() => { cleanup(); localStorage.clear(); api.mockReset(); });

for (const entry of cases) {
  it(entry.key + ' binds the native filters to the server list and resets them with heading search', async () => {
    const row = { id: 'aaaaaaaa-4444-0000-0000-000000000001', code: 'QA-BELGE', customerName: 'Sentetik müşteri',
      status: entry.status, [entry.dateField]: '2026-11-04', lineCount: 1, quoteCount: 0, hasSalesInvoice: false };
    const harness = salesHarness(entry.key, api, entry.catalog, (url) => url.split('?')[0] === entry.route ? page([row]) : []);
    const { container } = harness.setup();
    await screen.findByText(row.code, { selector: '.tenant-page-data-grid td, .tenant-page-data-grid td *' }, T);
    const panel = screen.getByRole('complementary', { name: 'Filtre paneli' });
    const toggle = screen.getByRole('button', { name: 'Filtre paneli' });
    expect(container.querySelector('.list-workspace-commands')?.firstElementChild?.contains(toggle)).toBe(true);
    const search = screen.getByRole('searchbox', { name: 'Listede ara' });
    const reset = within(panel).getByRole<HTMLButtonElement>('button', { name: 'Sıfırla' });
    expect(reset.disabled).toBe(true);

    async function choose(label: string, option: string) {
      fireEvent.click(within(panel).getByRole('combobox', { name: label }));
      const list = await screen.findByRole('listbox', { name: label }, T);
      fireEvent.click(within(list).getByRole('option', { name: option }));
    }
    function range(label: string, min: string, max: string) {
      fireEvent.change(within(panel).getByRole('textbox', { name: label + ' başlangıç' }), { target: { value: min } });
      fireEvent.change(within(panel).getByRole('textbox', { name: label + ' bitiş' }), { target: { value: max } });
    }
    fireEvent.change(search, { target: { value: 'QA' } });
    await choose('Durum', entry.option);
    range(entry.main, '04.11.2026', '05.11.2026');
    if (entry.secondary) range(entry.secondary, '07.11.2026', '09.11.2026');
    if (entry.key === 'sales-orders') fireEvent.change(within(panel).getByRole('textbox', { name: 'Döviz kodu' }), { target: { value: 'EUR' } });
    if (entry.key === 'sales-deliveries') await choose('Fatura', 'Faturalanmamış');
    const latest = () => Object.fromEntries(query(harness.lastGet(entry.route).url));
    const expected = {
      page: '1', pageSize: '25', q: 'QA', status: entry.status, dateFrom: '2026-11-04', dateTo: '2026-11-05',
      ...(entry.prefix ? { [entry.prefix + 'From']: '2026-11-07', [entry.prefix + 'To']: '2026-11-09' } : {}),
      ...(entry.key === 'sales-orders' ? { currencyCode: 'EUR' } : {}),
      ...(entry.key === 'sales-deliveries' ? { unbilledOnly: 'true' } : {}),
    };
    await waitFor(() => expect(latest()).toEqual(expected), T);
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    fireEvent.click(reset);
    await waitFor(() => expect(latest()).toEqual({ page: '1', pageSize: '25' }), T);
    expect((search as HTMLInputElement).value).toBe('');
    expect(reset.disabled).toBe(true);
    expect(harness.writes()).toEqual([]);
  }, 30000);
}
