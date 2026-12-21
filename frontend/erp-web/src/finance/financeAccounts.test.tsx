import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { CommandProvider } from '../commands/CommandProvider';
import { KeepAliveViews } from '../WorkspaceComponents';
import { ConfirmDialogHost } from '../confirmDialog';
import { FinancePage } from '../FinancePages';
import { commandReason } from '../action-bar/commandReason';

const account = (id: string, code: string, name: string, type: 'Cash' | 'Bank', balance: number, transactionCount: number, isActive = true) => ({
  id, code, name, type, currencyCode: 'TRY', balance, transactionCount, isActive, createdAt: '2026-01-02T10:00:00Z',
});
const accounts = [
  account('b1', 'BNK-01', 'Ana banka', 'Bank', 2500, 4),
  account('b2', 'BNK-02', 'Kredi kartı hesabı', 'Bank', -1000, 2),
  account('b3', 'BNK-03', 'Yeni banka', 'Bank', 0, 0),
  account('b4', 'BNK-04', 'Eski banka', 'Bank', -50, 0, false),
  account('c1', 'KASA-01', 'Merkez kasa', 'Cash', 800, 51),
  account('c2', 'KASA-02', 'Boş kasa', 'Cash', 0, 0),
];
const movement = (id: string, direction: 'Inflow' | 'Outflow', amount: number, sourceType: string | null, extra: Record<string, unknown> = {}) => ({
  id, transactionDate: '2026-11-10', direction, amount, currencyCode: 'TRY', description: `${id} açıklaması`, reference: null, sourceType,
  sourceCode: null, reversalOfId: null, createdAt: '2026-11-10T10:00:00Z', transferId: null, cashFlowCategory: 'Unclassified', ...extra,
});
const detailOf = (id: string, url: string) => {
  const row = accounts.find((item) => item.id === id)!;
  const page = Number(new URL(url, 'http://example.test').searchParams.get('page') || 1);
  return {
    id: row.id, code: row.code, name: row.name, type: row.type, currencyCode: row.currencyCode, isActive: row.isActive, balance: row.balance,
    createdAt: row.createdAt, transactionPage: page, transactionPageSize: 50, transactionTotalCount: row.type === 'Bank' ? 3 : row.transactionCount,
    transactions: id === 'c2' ? [] : page === 2 ? [movement('m51', 'Inflow', 10, 'Manuel hareket')] : [
      movement('m1', 'Inflow', 3000, 'Manuel hareket'),
      movement('m2', 'Outflow', 500, 'Hesap transferi', { transferId: 't1', sourceCode: 'TR-1' }),
      movement('m3', 'Outflow', 100, null, { reversalOfId: 'm0' }),
    ],
  };
};

function respond(url: string): unknown {
  const path = url.split('?')[0];
  if (path === '/api/finance/accounts') return accounts;
  const m = path.match(/^\/api\/finance\/accounts\/([^/]+)$/);
  if (m) return detailOf(m[1], url);
  if (path.startsWith('/api/screen-views/')) return { fields: [] };
  return {};
}

const apiMock = vi.hoisted(() => vi.fn());
vi.mock('../erpApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('../erpApi')>()), api: apiMock }));
vi.mock('../authApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../authApi')>()),
  authenticatedFetch: vi.fn(async (url: string) =>
    new Response(JSON.stringify(respond(url)), { status: 200, headers: { 'Content-Type': 'application/json' } })),
}));

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  if (!HTMLElement.prototype.scrollTo) HTMLElement.prototype.scrollTo = () => {};
  apiMock.mockImplementation(async (url: string) => respond(url));
});
afterAll(() => vi.unstubAllGlobals());
afterEach(() => {
  cleanup();
  apiMock.mockClear();
  sessionStorage.clear();
  localStorage.clear();
});

function renderScreen(view: ReactNode) {
  return render(
    <CommandProvider>
      <ActionBar locale="tr" />
      <KeepAliveViews activeKey="v" openKeys={['v']}>{view}</KeepAliveViews>
      <ConfirmDialogHost />
    </CommandProvider>,
  );
}
async function settle(ms = 300) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}
const bar = () => screen.getByRole('toolbar', { name: 'İşlemler çubuğu' });
const command = (id: string) => bar().querySelector<HTMLElement>(`[data-command="${id}"]`)!;
const reason = (id: string) => commandReason(command(id)) ?? '';
function menuItem(id: string) {
  if (!document.querySelector('[role="menu"]')) fireEvent.click(command('more'));
  return document.querySelector<HTMLElement>(`[role="menuitem"][data-item="${id}"]`)!;
}
const closeMenu = () => {
  if (document.querySelector('[role="menu"]')) fireEvent.click(command('more'));
};
const grid = () => document.querySelector<HTMLElement>('.fin-acc-list table')!;
const row = (code: string) => within(grid()).getByText(code).closest('tr')!;
const filters = () => screen.getByRole('complementary', { name: 'Filtre' });
function chooseFilter(label: string, value: string) {
  fireEvent.click(within(filters()).getByRole('combobox', { name: label }));
  fireEvent.click(within(screen.getByRole('listbox', { name: label })).getByRole('option', { name: value }));
}
const posts = (path: string) =>
  apiMock.mock.calls.filter(([url, , init]) => String(url) === path && (init as RequestInit | undefined)?.method === 'POST');

describe('Bankalar / Kasalar list', () => {
  it('uses the shared list shell with status tags but no cards or automatic detail panel', async () => {
    renderScreen(<FinancePage token="t" role="TenantAdmin" section="finance-banks" />);
    await settle();
    expect(screen.getByRole('heading', { name: 'Bankalar' })).toBeTruthy();
    expect(document.querySelector('.native-list-page .fin-acc-list')).toBeTruthy();
    expect(document.querySelector('.nx-summary-item, .record-detail-panel')).toBeNull();
    expect(within(row('BNK-02')).getByText('-1.000,00 TRY').closest('td')!.className).toContain('nx-num');
    expect(within(row('BNK-01')).getByText('Aktif').getAttribute('data-value')).toBe('true');
    expect(within(grid()).queryByRole('button', { name: 'Pasifleştir' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Yeni banka/ })).toBeNull();
    expect(reason('open')).toBe('Önce bir kayıt seçin');
    expect(reason('view')).toBe('Önce bir kayıt seçin');
    expect(within(bar()).getAllByRole('button', { name: 'Görüntüle' })).toHaveLength(1);
    expect(within(bar()).getAllByRole('button', { name: 'Düzenle' })).toHaveLength(1);
    expect(reason('delete')).toBe('Önce bir kayıt seçin');
    expect(within(grid()).queryByText('KASA-01')).toBeNull();
    fireEvent.click(row('BNK-01').cells[2]);
    expect(document.querySelector('.record-detail-panel, .doc-surface')).toBeNull();
  });

  it('combines bank balance, status and debounced search filters; resets all without replacing the grid', async () => {
    renderScreen(<FinancePage token="t" role="TenantAdmin" section="finance-banks" />);
    await settle();
    const originalGrid = grid();
    chooseFilter('Eksi bakiyeli hesap', 'Evet');
    expect(within(grid()).queryByText('BNK-01')).toBeNull();
    expect(within(grid()).getByText('BNK-02')).toBeTruthy();
    expect(within(grid()).getByText('BNK-04')).toBeTruthy();
    expect(within(bar()).queryByRole('button', { name: 'Hareketler' })).toBeNull();
    chooseFilter('Durum', 'Aktif');
    expect(within(grid()).queryByText('BNK-04')).toBeNull();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Hesap ara' }), { target: { value: '12345' } });
    await settle();
    expect(within(grid()).getByText('Filtreye uygun kasa veya banka hesabı yok.')).toBeTruthy();
    expect(grid()).toBe(originalGrid);
    fireEvent.click(within(filters()).getByRole('button', { name: 'Sıfırla' }));
    expect(screen.getByRole<HTMLInputElement>('searchbox', { name: 'Hesap ara' }).value).toBe('');
    expect(within(grid()).getByText('BNK-01')).toBeTruthy();
    expect(within(grid()).getByText('BNK-04')).toBeTruthy();
    expect(within(filters()).getByRole<HTMLButtonElement>('button', { name: 'Sıfırla' }).disabled).toBe(true);
  });

  it('uses the same shell for Kasalar without bank-only controls', async () => {
    renderScreen(<FinancePage token="t" role="TenantAdmin" section="finance-accounts" />);
    await settle();
    expect(screen.getByRole('heading', { name: 'Kasalar' })).toBeTruthy();
    expect(within(filters()).queryByRole('combobox', { name: 'Eksi bakiyeli hesap' })).toBeNull();
    expect(within(grid()).getByText('KASA-01')).toBeTruthy();
    expect(within(grid()).queryByText('BNK-01')).toBeNull();
    const toggle = screen.getByRole('button', { name: 'Filtre paneli' });
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('complementary', { name: 'Filtre' })).toBeNull();
    expect(within(grid()).getByText('KASA-01')).toBeTruthy();
  });

  it('Sil keeps today\'s rule; Pasifleştir in İşlemler posts the same status change', async () => {
    renderScreen(<FinancePage token="t" role="TenantAdmin" section="finance-banks" />);
    await settle();
    fireEvent.click(row('BNK-01').cells[2]);
    await settle(50);
    expect(reason('delete')).toBe('Hareketi olan hesap silinemez; pasifleştirin.');
    fireEvent.click(menuItem('account-status'));
    await settle();
    expect(posts('/api/finance/accounts/b1/status?isActive=false')).toHaveLength(1);
    fireEvent.click(row('BNK-03').cells[2]);
    await settle(50);
    expect(command('delete').getAttribute('aria-disabled')).not.toBe('true');
  });
});

describe('Hesap ekstresi', () => {
  it('opens only a deliberately selected cash statement through the toolbar and uses one server pager', async () => {
    renderScreen(<FinancePage token="t" role="TenantAdmin" section="finance-accounts" />);
    await settle();
    const shortcut = within(bar()).getByRole('button', { name: 'Hareketler' });
    expect(shortcut.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(shortcut);
    expect(apiMock.mock.calls.some(([url]) => String(url).includes('/accounts/c1?'))).toBe(false);
    fireEvent.click(row('KASA-01').cells[2]);
    expect(shortcut.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(shortcut);
    const modal = await screen.findByRole('dialog', { name: 'Kasa ekstresi' });
    expect(within(modal).getByText('Merkez kasa')).toBeTruthy();
    expect(within(modal).getByText('KASA-01 · TRY ·')).toBeTruthy();
    const table = within(modal).getByRole('table', { name: 'Kasa hareketleri tablosu' });
    expect(table.closest('.advanced-grid')).toBeTruthy();
    expect(within(modal).getAllByRole('navigation', { name: 'Sayfalama' })).toHaveLength(1);
    expect(within(modal).queryByRole('searchbox')).toBeNull();
    expect(within(modal).queryByRole('button', { name: /Excel|CSV|Pivot/ })).toBeNull();
    expect(within(table).getByText('m1 açıklaması')).toBeTruthy();
    fireEvent.click(within(modal).getByRole('button', { name: 'Sonraki' }));
    expect(await within(table).findByText('m51 açıklaması')).toBeTruthy();
    expect(apiMock.mock.calls.some(([url]) => url === '/api/finance/accounts/c1?page=2&pageSize=50')).toBe(true);
    expect(apiMock.mock.calls.some(([, , init]) => (init as RequestInit | undefined)?.method === 'POST')).toBe(false);
    fireEvent.keyDown(within(modal).getByRole('button', { name: 'Kapat' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Kasa ekstresi' })).toBeNull();
  });

  it('keeps an empty cash statement and the selected-account toolbar available to a read-only role', async () => {
    renderScreen(<FinancePage token="t" role="TenantUser" section="finance-accounts" />);
    await settle();
    fireEvent.click(row('KASA-02').cells[2]);
    fireEvent.click(within(bar()).getByRole('button', { name: 'Hareketler' }));
    const modal = await screen.findByRole('dialog', { name: 'Kasa ekstresi' });
    expect(within(modal).getByText('Boş kasa')).toBeTruthy();
    expect(within(modal).getByText('Hesap hareketi yok.')).toBeTruthy();
    expect((within(modal).getByRole('button', { name: 'Sonraki' }) as HTMLButtonElement).disabled).toBe(true);
    expect(apiMock.mock.calls.some(([url]) => url === '/api/finance/accounts/c2?page=1&pageSize=50')).toBe(true);
    expect(apiMock.mock.calls.some(([url]) => String(url).includes('/accounts/c1?'))).toBe(false);
  });

  it('a double click opens the statement; reversals act on the selected movement with today\'s conditions', async () => {
    renderScreen(<FinancePage token="t" role="TenantAdmin" section="finance-banks" />);
    await settle();
    fireEvent.doubleClick(row('BNK-01').cells[2]);
    await settle();
    const surface = document.querySelector<HTMLElement>('.doc-surface')!;
    expect(surface).toBeTruthy();
    expect(within(surface).getAllByText('BNK-01').length).toBeGreaterThan(0);
    expect(surface.textContent).toContain('3.000,00 TRY');
    expect(reason('save')).toBe('Hesap ekstresi salt okunurdur');
    expect(reason('filter')).toBe('Belge açıkken kullanılamaz');
    expect(menuItem('movement-void').getAttribute('title')).toBe('Önce ekstreden bir hareket seçin');
    closeMenu();
    fireEvent.click(within(surface).getByText('m3 açıklaması'));
    expect(menuItem('movement-void').getAttribute('title')).toBe('Ters kayıt satırı iptal edilemez');
    closeMenu();
    fireEvent.click(within(surface).getByText('m2 açıklaması'));
    expect(menuItem('movement-void').getAttribute('title')).toBe('Yalnız manuel hareket iptal edilir');
    expect(menuItem('transfer-void').getAttribute('aria-disabled')).toBeNull();
    closeMenu();
    fireEvent.click(within(surface).getByText('m1 açıklaması'));
    fireEvent.click(menuItem('movement-void'));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ters kayıtla iptal et' }));
    await settle();
    expect(posts('/api/finance/accounts/b1/transactions/m1/void')).toHaveLength(1);
  });

  it('Transferi iptal et posts the same transfer void for the selected transfer movement', async () => {
    renderScreen(<FinancePage token="t" role="TenantAdmin" section="finance-banks" />);
    await settle();
    fireEvent.doubleClick(row('BNK-01').cells[2]);
    await settle();
    const surface = document.querySelector<HTMLElement>('.doc-surface')!;
    fireEvent.click(within(surface).getByText('m2 açıklaması'));
    fireEvent.click(menuItem('transfer-void'));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ters kayıtla iptal et' }));
    await settle();
    expect(posts('/api/finance/transfers/t1/void')).toHaveLength(1);
  });

  it('Transfer / döviz opens in the drawer and posts the same transfer body', async () => {
    renderScreen(<FinancePage token="t" role="TenantAdmin" section="finance-banks" />);
    await settle();
    fireEvent.doubleClick(row('BNK-01').cells[2]);
    await settle();
    fireEvent.click(menuItem('account-transfer'));
    await settle(50);
    const form = document.querySelector<HTMLElement>('.dd-drawer form')!;
    fireEvent.change(form.querySelector<HTMLSelectElement>('select.rf-must')!, { target: { value: 'b3' } });
    const numbers = form.querySelectorAll<HTMLInputElement>('input[type="number"].rf-must');
    fireEvent.change(numbers[0], { target: { value: '100' } });
    fireEvent.submit(form);
    await settle();
    const calls = posts('/api/finance/transfers');
    expect(calls).toHaveLength(1);
    const body = JSON.parse(String((calls[0][2] as RequestInit).body));
    expect(body).toMatchObject({ fromAccountId: 'b1', toAccountId: 'b3', amount: 100, exchangeRate: 1, reference: null, description: 'Kasa/banka döviz transferi' });
    expect(typeof body.requestId).toBe('string');
  });

  it('the cash-flow class posts the same change; a firm user cannot change it', async () => {
    renderScreen(<FinancePage token="t" role="TenantAdmin" section="finance-banks" />);
    await settle();
    fireEvent.doubleClick(row('BNK-01').cells[2]);
    await settle();
    const surface = document.querySelector<HTMLElement>('.doc-surface')!;
    const select = within(within(surface).getByText('m1 açıklaması').closest('tr')!).getByRole('combobox', { name: 'Nakit akışı sınıfı' });
    fireEvent.change(select, { target: { value: 'Investing' } });
    await settle();
    const reversalClass = within(within(surface).getByText('m3 açıklaması').closest('tr')!).getByRole('combobox', { name: 'Nakit akışı sınıfı' }) as HTMLSelectElement;
    expect(reversalClass.disabled).toBe(true);
    expect(reversalClass.closest('td')?.title).toContain('asıl hareket üzerinden');
    fireEvent.change(reversalClass, { target: { value: 'Financing' } });
    expect(posts('/api/finance/accounts/b1/transactions/m3/cash-flow-category')).toHaveLength(0);
    const calls = posts('/api/finance/accounts/b1/transactions/m1/cash-flow-category');
    expect(calls).toHaveLength(1);
    expect(JSON.parse(String((calls[0][2] as RequestInit).body))).toEqual({ cashFlowCategory: 'Investing' });
    cleanup();
    renderScreen(<FinancePage token="t" role="TenantUser" section="finance-banks" />);
    await settle();
    fireEvent.doubleClick(row('BNK-01').cells[2]);
    await settle();
    const userSurface = document.querySelector<HTMLElement>('.doc-surface')!;
    const userSelect = within(within(userSurface).getByText('m1 açıklaması').closest('tr')!).getByRole('combobox', { name: 'Nakit akışı sınıfı' });
    expect((userSelect as HTMLSelectElement).disabled).toBe(true);
  });

  it('Manuel hareket opens the form in a drawer and posts the same body', async () => {
    renderScreen(<FinancePage token="t" role="TenantAdmin" section="finance-banks" />);
    await settle();
    fireEvent.doubleClick(row('BNK-01').cells[2]);
    await settle();
    fireEvent.click(menuItem('account-movement'));
    await settle(50);
    const drawer = document.querySelector<HTMLElement>('.dd-drawer, [role="dialog"]')!;
    expect(drawer).toBeTruthy();
    const form = drawer.querySelector('form')!;
    const amount = form.querySelector<HTMLInputElement>('input[type="number"]')!;
    fireEvent.change(amount, { target: { value: '250' } });
    fireEvent.change(form.querySelector<HTMLInputElement>('input.rf-must:not([type])')!, { target: { value: 'Masraf' } });
    fireEvent.submit(form);
    await settle();
    const calls = posts('/api/finance/accounts/b1/movements');
    expect(calls).toHaveLength(1);
    const body = JSON.parse(String((calls[0][2] as RequestInit).body));
    expect(body).toMatchObject({ direction: 'Inflow', amount: 250, description: 'Masraf', reference: null, cashFlowCategory: 'Unclassified' });
    expect(typeof body.requestId).toBe('string');
  });
});
