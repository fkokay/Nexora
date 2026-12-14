import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sessionPreferenceOwner } from './authApi';
import { CustomerReportsPage } from './CustomerReportsPage';
import { CommandProvider } from './commands/CommandProvider';

const token = 'x.' + btoa(JSON.stringify({ sub: 'report-test', tenant_id: 'qa' })) + '.z';
const gridSettingsKey = 'nexora.grid.user.v1:' + JSON.stringify([sessionPreferenceOwner(token), 'customer-report-balances']);
const balanceLayoutKey = 'nexora.grid.user.v1:' + JSON.stringify([sessionPreferenceOwner(token), 'customer-report-balances-v2']);
const apiMock = vi.hoisted(() => vi.fn());
vi.mock('./erpApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('./erpApi')>()), api: apiMock }));
vi.mock('./commands/PageCommandsSlot', () => ({ PageCommandsSlot: () => null }));

afterEach(() => { cleanup(); apiMock.mockReset(); localStorage.clear(); });

describe('Cari raporları', () => {
  it.each(['balances', 'aging'] as const)('keeps the %s filter rail beside the results toolbar', async (report) => {
    apiMock.mockResolvedValue({ rows: [], total: 0, page: 1, pageSize: 50, totals: {} });
    const { container } = render(<CustomerReportsPage token={token} report={report} />, { wrapper: CommandProvider });
    const work = container.querySelector('.list-workspace')!;
    const toolbar = work.querySelector('.list-workspace-results > .list-workspace-commands')!;
    const [toggle] = screen.getAllByRole('button', { name: 'Filtre paneli' });
    const rail = screen.getByRole('complementary', { name: 'Filtre' });
    expect(work.hasAttribute('data-full-width-toolbar')).toBe(false);
    expect(rail.parentElement).toBe(work);
    expect(rail.nextElementSibling).toBe(toolbar.parentElement);
    expect(toolbar.querySelector('.list-workspace-filter-lane button')).toBe(toggle);
    expect(toggle.getAttribute('aria-controls')).toBe(rail.id);
    expect(work.getAttribute('data-filters-open')).toBe('true');
    await waitFor(() => expect(work.querySelector('[aria-busy]')?.getAttribute('aria-busy')).toBe('false'));
    fireEvent.click(toggle);
    expect(work.getAttribute('data-filters-open')).toBe('false');
    expect(rail.hidden).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toolbar.contains(toggle)).toBe(true);
    fireEvent.click(toggle);
    expect(rail.hidden).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(apiMock.mock.calls.filter(([path]) => path.includes('/reports/'))).toHaveLength(1);
  });

  it('requests and displays a balance report with the selected filters', async () => {
    apiMock.mockResolvedValue({ rows: [{ customerId: '1', code: 'C-01', name: 'Örnek', type: 'Customer', currencyCode: 'TRY', debit: 125, credit: 0, balance: 125, balanceDirection: 'B' }], total: 1, page: 1, pageSize: 50, totals: { debit: { TRY: 125 }, credit: { TRY: 0 }, net: { TRY: 125 } } });
    render(<CustomerReportsPage token={token} report="balances" />, { wrapper: CommandProvider });
    await waitFor(() => expect(screen.getByText(/C-01/)).toBeTruthy());
    expect(screen.getByRole('heading', { name: 'Cari Bakiye Listesi' })).toBeTruthy();
    expect(apiMock.mock.calls.some(([path]) => path.includes('/api/customers/reports/balances?'))).toBe(true);
    expect(screen.getAllByText(/125,00 TRY/).length).toBeGreaterThan(0);
    expect(screen.getByText(/C-01/).closest('table')).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: /Bakiye \(B\/A\)/ })).toBeTruthy();
    expect(screen.queryAllByRole('checkbox', { name: /satır/i })).toHaveLength(0);
  });

  it('uses the shared Balance sidebar without changing its accessible fields or report query', async () => {
    apiMock.mockImplementation(async (path: string) => path === '/api/customers/currency-options'
      ? [{ code: 'TRY', label: 'TRY · Türk Lirası' }, { code: 'CHF', label: 'CHF · İsviçre Frangı' }]
      : { rows: [], total: 0, page: 1, pageSize: 50, totals: {} });
    const { container } = render(<CustomerReportsPage token={token} report="balances" />, { wrapper: CommandProvider });
    const filters = container.querySelector<HTMLElement>('.list-workspace-filters')!;
    const scoped = within(filters);
    const date = scoped.getByLabelText('Tarih itibarıyla');
    const type = scoped.getByRole('combobox', { name: 'Cari türü' });
    const hide = scoped.getByRole('combobox', { name: 'Sıfır bakiyeleri gizle' });
    const currency = scoped.getByRole('combobox', { name: 'Döviz' });
    expect([...filters.querySelectorAll('input')]).toEqual([date]);
    expect(currency.textContent).toBe('Tümü');
    fireEvent.click(type);
    const picker = await screen.findByRole('listbox', { name: 'Cari türü' });
    expect(within(picker).getAllByRole('option').map(option => option.textContent)).toEqual(['Tümü', 'Müşteri', 'Tedarikçi', 'Her ikisi']);
    fireEvent.click(within(picker).getByRole('option', { name: 'Tedarikçi' }));
    expect(hide.textContent).toBe('Evet');
    fireEvent.change(date, { target: { value: '2026-11-13' } });
    fireEvent.click(hide);
    const hidePicker = screen.getByRole('listbox', { name: 'Sıfır bakiyeleri gizle' });
    expect(within(hidePicker).getAllByRole('option').map(option => option.textContent)).toEqual(['Evet', 'Hayır']);
    fireEvent.click(within(hidePicker).getByRole('option', { name: 'Hayır' }));
    fireEvent.click(currency);
    const currencyPicker = screen.getByRole('listbox', { name: 'Döviz' });
    const chf = await within(currencyPicker).findByRole('option', { name: 'CHF · İsviçre Frangı' });
    expect(within(currencyPicker).getAllByRole('option')).toHaveLength(2);
    fireEvent.click(chf);
    await waitFor(() => {
      const [path] = apiMock.mock.calls.at(-1)!;
      expect(path.split('?')[0]).toBe('/api/customers/reports/balances');
      expect(Object.fromEntries(new URLSearchParams(path.split('?')[1]))).toEqual({
        asOfDate: '2026-11-13', page: '1', pageSize: '50', currencyCode: 'CHF', type: 'supplier', hideZero: 'false',
      });
    });
    fireEvent.click(scoped.getByRole('button', { name: 'Sıfırla' }));
    await waitFor(() => {
      expect(hide.textContent).toBe('Evet');
      expect(currency.textContent).toBe('Tümü');
      const params = new URLSearchParams(apiMock.mock.calls.at(-1)![0].split('?')[1]);
      expect(params.get('hideZero')).toBe('true');
      expect(params.has('currencyCode')).toBe(false);
    });
    expect(apiMock.mock.calls.every(([, , init]) => !init?.method || init.method === 'GET')).toBe(true);
  });

  it('uses only the current filter’s server totals and removes the summary for an empty result', async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path === '/api/customers/currency-options') return [{ code: 'EUR', label: 'EUR' }, { code: 'CHF', label: 'CHF' }];
      const currency = new URLSearchParams(path.split('?')[1]).get('currencyCode');
      if (currency === 'CHF') return { rows: [], total: 0, page: 1, pageSize: 50, totals: {} };
      const code = currency === 'EUR' ? 'EUR' : 'TRY';
      return {
        rows: [{ customerId: '1', code: 'C-QA', name: 'Deneme', type: 'Customer', currencyCode: code, debit: 3, credit: 0, balance: 3, balanceDirection: 'B' }],
        total: 83, page: 1, pageSize: 50, totals: { debit: { [code]: 48 }, credit: { [code]: 7 }, net: { [code]: 41 } },
      };
    });
    render(<CustomerReportsPage token={token} report="balances" />, { wrapper: CommandProvider });
    expect(await screen.findByText('41,00 TRY B')).toBeTruthy();
    const currency = screen.getByRole('combobox', { name: 'Döviz' });
    fireEvent.click(currency);
    fireEvent.click(await screen.findByRole('option', { name: 'EUR' }));
    expect(await screen.findByText('41,00 EUR B')).toBeTruthy();
    expect(screen.queryByText('41,00 TRY B')).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Bakiye toplamları' })).queryByText('3,00 EUR B')).toBeNull();
    fireEvent.click(currency);
    fireEvent.click(await screen.findByRole('option', { name: 'CHF' }));
    await screen.findByText('Kayıtları göster 0-0 / Toplam 0');
    expect(screen.queryByRole('region', { name: 'Bakiye toplamları' })).toBeNull();
  });

  it('keeps the unfiltered report usable when currency definitions cannot be loaded', async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path === '/api/customers/currency-options') throw new Error('lookup unavailable');
      return { rows: [], total: 0, page: 1, pageSize: 50, totals: {} };
    });
    render(<CustomerReportsPage token={token} report="balances" />, { wrapper: CommandProvider });
    expect(await screen.findByText('Döviz seçenekleri yüklenemedi.')).toBeTruthy();
    const currency = screen.getByRole('combobox', { name: 'Döviz' });
    expect(currency.textContent).toBe('Tümü');
    fireEvent.click(currency);
    expect(within(screen.getByRole('listbox', { name: 'Döviz' })).queryAllByRole('option')).toHaveLength(0);
    expect(apiMock.mock.calls.some(([path]) => path.includes('/reports/balances?') && !path.includes('currencyCode='))).toBe(true);
  });

  it.each([undefined, 240])('uses a wider default Cari column without replacing a saved width (%s)', async (storedWidth) => {
    if (storedWidth) localStorage.setItem(gridSettingsKey, JSON.stringify({ order: [0, 2, 1], widths: { 0: storedWidth }, pinned: { 2: 'left' }, hidden: [4], hiddenSet: true }));
    const customerName = 'Birlikova Paslanmaz Gıda Makine ve Otomasyon Sanayi Ticaret Limited Şirketi';
    apiMock.mockResolvedValue({
      rows: [{ customerId: '1', code: '120.01.087', name: customerName, type: 'Customer', currencyCode: 'EUR', debit: 56, credit: 156, balance: 100, balanceDirection: 'A' }],
      total: 1, page: 1, pageSize: 50, totals: { debit: { TRY: 1243.25, EUR: 56 }, credit: { TRY: 43.25, EUR: 156 }, net: { TRY: 1200, EUR: -100 } },
    });
    render(<CustomerReportsPage token={token} report="balances" />, { wrapper: CommandProvider });
    const customer = await screen.findByRole('cell', { name: customerName });
    const code = screen.getByRole('cell', { name: '120.01.087' });
    if (!storedWidth) expect(code.nextElementSibling).toBe(customer);
    expect(code.style.width).toBe('126px');
    expect(screen.getByRole('columnheader', { name: /^Cari kodu/ }).querySelector('button')).toBeNull();
    expect(customer.style.width).toBe(`${storedWidth ?? 336}px`);
    if (storedWidth) {
      expect(JSON.parse(localStorage.getItem(gridSettingsKey)!).widths[0]).toBe(storedWidth);
      expect(JSON.parse(localStorage.getItem(balanceLayoutKey)!)).toMatchObject({
        widths: { 1: storedWidth }, order: [0, 1, 3, 2], hidden: [5], pinned: { 3: 'left' },
      });
    }
    const region = screen.getByRole('region', { name: 'Bakiye toplamları' });
    expect(region.previousElementSibling).toBe(customer.closest('table'));
    expect(region.closest('.advanced-grid-scroll')).not.toBeNull();
    const pager = region.closest('.list-workspace-results')?.querySelector('.tenant-page-pager');
    expect(pager).not.toBeNull();
    expect(region.compareDocumentPosition(pager!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getAllByRole('region', { name: 'Bakiye toplamları' })).toHaveLength(1);
    const totals = within(region);
    expect(totals.getByText('Toplam borç bakiye')).toBeTruthy();
    expect(totals.getByText('1.243,25 TRY · 56,00 EUR')).toBeTruthy();
    expect(totals.getByText('43,25 TRY · 156,00 EUR')).toBeTruthy();
    expect(totals.getByText('1.200,00 TRY B · 100,00 EUR A')).toBeTruthy();
  });

  it('presents all six aging bucket totals separately for each server currency', async () => {
    apiMock.mockResolvedValue({ rows: [], total: 0, page: 1, pageSize: 50, totals: {
      TRY: { notDue: 31, days1To30: 7, days31To60: 3.25, days61To90: 1.5, over90: 2.25, total: 45 },
      EUR: { notDue: 12.5, days1To30: 6, days31To60: 4, days61To90: 2, over90: 0.5, total: 25 },
    } });
    render(<CustomerReportsPage token={token} report="aging" />, { wrapper: CommandProvider });
    const region = await screen.findByRole('region', { name: 'Döviz bazında toplamlar' });
    expect(region.previousElementSibling?.tagName).toBe('TABLE');
    expect(region.closest('.advanced-grid-scroll')).not.toBeNull();
    expect(region.closest('.list-workspace-results')?.querySelector('.customer-aging-totals')).toBeNull();
    expect(region.closest("main")!.querySelector(".customer-report-filters.list-v2-toolbar")).toBeNull();
    const totals = within(region);
    for (const [currency, expected] of [
      ['TRY', ['31,00', '7,00', '3,25', '1,50', '2,25', '45,00']],
      ['EUR', ['12,50', '6,00', '4,00', '2,00', '0,50', '25,00']],
    ] as const) {
      const item = totals.getByRole('heading', { name: `Toplam · ${currency}` }).parentElement!;
      expect([...item.querySelectorAll('dt')].map((e) => e.textContent)).toEqual(['Vadesi gelmemiş', '1–30', '31–60', '61–90', '90+', 'Toplam']);
      expect([...item.querySelectorAll('dd')].map((e) => e.textContent)).toEqual(expected.map(value => `${value} ${currency}`));
    }
  });

  it('opens the selected customer’s open invoices in the aging report', async () => {
    apiMock.mockResolvedValue({ rows: [{ customerId: '2', code: 'S-02', name: 'Tedarikçi', currencyCode: 'EUR', notDue: 0, days1To30: 70, days31To60: 0, days61To90: 0, over90: 0, total: 70 }], total: 1, page: 1, pageSize: 50, totals: { EUR: { days1To30: 70 } }, invoices: [{ id: 'f', customerId: '2', code: 'AF-2', invoiceDate: '2026-11-01', dueDate: '2026-11-20', currencyCode: 'EUR', remaining: 70 }] });
    render(<CustomerReportsPage token={token} report="aging" />, { wrapper: CommandProvider });
    await waitFor(() => expect(screen.getByText(/S-02/)).toBeTruthy());
    expect(screen.getByRole('columnheader', { name: /Vadesi gelmemiş/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Açık faturalar: S-02/ }));
    expect(screen.getByText(/AF-2/)).toBeTruthy();
    expect(apiMock.mock.calls[0][0]).toContain('direction=receivables');
  });
});

const age = { customerId: "qa-1", code: "C-QA", name: "Sentetik Makine", currencyCode: "TRY", notDue: 80, days1To30: 20, days31To60: 0, days61To90: 0, over90: 0, total: 100 };
const result = (rows = [age]) => ({ rows, total: rows.length, page: 1, pageSize: 50, totals: rows.length ? { TRY: { ...age, total: 150 } } : {}, invoices: [
  { id: "x", customerId: "qa-1", currencyCode: "TRY", code: "INV-TRY", invoiceDate: "2026-12-01", dueDate: "2026-12-10", remaining: 120 },
  { id: "y", customerId: "qa-1", currencyCode: "EUR", code: "INV-EUR", invoiceDate: "2026-12-01", dueDate: "2026-12-10", remaining: 90 },
] });
it("docks the required filters first, keeps server totals, and opens only the explicit scoped invoice action", async () => {
  apiMock.mockResolvedValue(result());
  const { container } = render(<CommandProvider><CustomerReportsPage report="aging" token="synthetic" /></CommandProvider>);
  const grid = await screen.findByText("C-QA · Sentetik Makine");
  const toggle = screen.getByRole("button", { name: "Filtre paneli" });
  const panel = screen.getByRole("complementary", { name: "Filtre" });
  expect(container.querySelector(".list-workspace-results > .list-workspace-commands .list-workspace-filter-toggle")).toBe(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(panel.contains(screen.getByLabelText("Tarih itibarıyla"))).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.doubleClick(grid);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Açık faturalar:/ }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText(/INV-TRY/)).toBeTruthy();
  expect(within(dialog).queryByText(/INV-EUR/)).toBeNull();
  expect(screen.getByText("150,00 TRY")).toBeTruthy();
  expect(apiMock.mock.calls.every(([url, , options]) => String(url).startsWith("/api/customers/reports/aging?") && !options?.method)).toBeTruthy();
});

it("drops older totals and lets only the current server filter result render", async () => {
  apiMock.mockResolvedValueOnce(result()).mockImplementationOnce(() => new Promise((resolve) => setTimeout(() => resolve(result()), 65))).mockResolvedValue(result([]));
  render(<CommandProvider><CustomerReportsPage report="aging" token="synthetic" /></CommandProvider>);
  await screen.findByText("150,00 TRY");
  const search = screen.getByRole("searchbox", { name: "Cari ara" });
  fireEvent.change(search, { target: { value: "old" } });
  fireEvent.change(search, { target: { value: "none" } });
  await waitFor(() => expect(apiMock.mock.calls.some(([url]) => String(url).includes("q=none"))).toBe(true));
  await screen.findByText("Kayıtları göster 0-0 / Toplam 0");
  await new Promise((resolve) => setTimeout(resolve, 90));
  expect(screen.queryByText("150,00 TRY")).toBeNull();
});

it("preserves the balance query and separate B/A totals without metric cards", async () => {
  apiMock.mockResolvedValue({ page: 1, pageSize: 50, total: 0, rows: [], totals: { debit: { TRY: 50 }, credit: { EUR: 5 }, net: { TRY: 50, EUR: -5 } } });
  const { container } = render(<CommandProvider><CustomerReportsPage report="balances" token="synthetic" /></CommandProvider>);
  expect(await screen.findByText("50,00 TRY B · 5,00 EUR A")).toBeTruthy();
  expect(container.querySelector(".nx-summary-row")).toBeNull();
  fireEvent.click(screen.getByRole("combobox", { name: "Sıfır bakiyeleri gizle" }));
  fireEvent.click(screen.getByRole("option", { name: "Hayır" }));
  await waitFor(() => expect(apiMock.mock.calls.some(([url]) => String(url).includes("/balances?") && String(url).includes("hideZero=false"))).toBe(true));
});

it('does not surface a previous company’s rows, totals or invoice dialog during a company switch', async () => {
  apiMock.mockResolvedValueOnce(result()).mockImplementationOnce(() => new Promise(() => {}));
  const { rerender } = render(<CustomerReportsPage report='aging' token='first-company' />, { wrapper: CommandProvider });
  expect(await screen.findByText('150,00 TRY')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Açık faturalar:/ }));
  expect(screen.getByRole('dialog')).toBeTruthy();
  rerender(<CustomerReportsPage report='aging' token='different-company' />);
  expect(screen.queryByText('150,00 TRY')).toBeNull();
  expect(screen.queryByText('C-QA · Sentetik Makine')).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
});
