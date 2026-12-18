import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { CommandProvider } from '../commands/CommandProvider';
import { KeepAliveViews } from '../WorkspaceComponents';
import { ConfirmDialogHost } from '../confirmDialog';
import FxSettingsPage from '../FxSettingsPage';

const rate = (id: string, currencyCode: string, rateDate: string, value: number, source: string | null, revision = 1) => ({
  id, currencyCode, rateDate, rate: value, source, revision, createdAt: `${rateDate}T16:50:00Z`, baseCurrencyCode: 'TRY',
});
let rates = [rate('r1', 'USD', '2026-11-17', 34.1234, 'TCMB ForexSelling · 2026-11-17'), rate('r2', 'EUR', '2026-11-17', 37.5, 'Banka satış kuru')];
const voucherSummary = { id: 'v1', code: 'KDF-2026-0001', asOfDate: '2026-10-31', baseCurrencyCode: 'TRY', lineCount: 2, totalDebit: 1250, totalCredit: 1250, createdAt: '2026-11-01T09:00:00Z' };
const voucher = { ...voucherSummary, lines: [] };

function respond(url: string, init?: RequestInit): unknown {
  const path = url.split('?')[0];
  if (path === '/api/finance/currency') return { baseCurrencyCode: init?.method === 'PUT' ? JSON.parse(String(init.body)).baseCurrencyCode : 'TRY' };
  if (path === '/api/finance/exchange-rates') return init?.method ? {} : rates;
  if (path === '/api/finance/exchange-rates/import-tcmb') return { rateDate: '2026-11-18', imported: 3, skipped: 1, baseCurrencyCode: 'TRY' };
  if (path === '/api/finance/fx-revaluations') return init?.method === 'POST' ? { ...voucher, id: 'v2', code: 'KDF-2026-0002' } : [voucherSummary];
  if (path === '/api/finance/fx-revaluations/v1') return voucher;
  if (path === '/api/finance/fx-exposure') return { baseCurrencyCode: 'TRY', summaries: [], invoices: [] };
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
  apiMock.mockImplementation(async (url: string, _token: string, init?: RequestInit) => respond(url, init));
});
afterAll(() => vi.unstubAllGlobals());
afterEach(() => {
  cleanup();
  apiMock.mockClear();
  sessionStorage.clear();
  localStorage.clear();
  rates = [rate('r1', 'USD', '2026-11-17', 34.1234, 'TCMB ForexSelling · 2026-11-17'), rate('r2', 'EUR', '2026-11-17', 37.5, 'Banka satış kuru')];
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
async function settle(ms = 200) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}
const calls = (path: string, method: string) =>
  apiMock.mock.calls.filter(([url, , init]) => url === path && (init as RequestInit | undefined)?.method === method);
const bodyOf = (call: unknown[]) => JSON.parse(String((call[2] as RequestInit).body));

// --- Interaction steps (the only part that follows the UI) ---
async function openPage(role = 'TenantAdmin') {
  renderScreen(<FxSettingsPage token="t" role={role} />);
  await settle();
}
const bar = () => screen.getByRole('toolbar', { name: 'İşlemler çubuğu' });
const barCommand = (id: string) => bar().querySelector<HTMLElement>(`[data-command="${id}"]`)!;
async function runMenu(id: string) {
  if (!document.querySelector('[role="menu"]')) fireEvent.click(barCommand('more'));
  fireEvent.click(document.querySelector<HTMLElement>(`[role="menuitem"][data-item="${id}"]`)!);
  await settle();
}
async function showTab(name: string) {
  fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`) }));
  await settle(50);
}
const rateForm = () => screen.getByLabelText(/^Kaynak \/ not$/).closest('form')!;
const rateField = (label: RegExp) => within(rateForm()).getByLabelText(label) as HTMLInputElement;
async function enterRate(code: string, date: string, value: string, source: string) {
  if (!screen.queryByLabelText(/^Kaynak \/ not$/)) {
    fireEvent.click(barCommand('new'));
    await settle(50);
  }
  fireEvent.change(rateField(/^Döviz/), { target: { value: code } });
  fireEvent.change(rateField(/^Tarih/), { target: { value: date } });
  fireEvent.change(rateField(/^1 .+ = \? TRY/), { target: { value } });
  fireEvent.change(rateField(/^Kaynak \/ not$/), { target: { value: source } });
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Kuru kaydet' }));
  await settle();
}
async function pickRate(text: string) {
  fireEvent.click([...document.querySelectorAll<HTMLElement>('tbody tr')].find((row) => row.textContent?.includes(text))!);
  await settle(50);
}
async function escape() {
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  await settle(50);
}
async function importTcmb() {
  await runMenu('fx-import-tcmb');
}
async function changeBase(code: string) {
  const input = screen.getByLabelText('Baz para birimi') as HTMLInputElement;
  fireEvent.change(input, { target: { value: code } });
  fireEvent.submit(input.closest('form')!);
  await settle();
}
async function createRevaluation(date: string) {
  await showTab('Değerleme fişleri');
  fireEvent.click(barCommand('new'));
  await settle(50);
  fireEvent.change(screen.getByLabelText(/^Dönem sonu tarihi/), { target: { value: date } });
  const dialog = screen.getByRole('dialog', { name: 'Dönem sonu değerleme' });
  expect(document.querySelector('.fx-workspace-tabpanel .nx-def.is-pane-open')).toBeNull();
  expect(document.querySelector('.fx-workspace-tabpanel')?.hasAttribute('inert')).toBe(true);
  expect(calls('/api/finance/fx-revaluations', 'POST')).toEqual([]);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Değerleme fişi oluştur' }));
  await settle(50);
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /^Fişi oluştur/ }));
  await settle();
}
async function openVoucher(code: string) {
  if (!screen.queryByText(code)) await showTab('Değerleme fişleri');
  const row = screen.getByText(code).closest('tr')!;
  fireEvent.click(row.querySelector('button.row-action') ?? row);
  await settle();
}
// ---

describe('Kur ve değerleme (characterization)', () => {
  it('keeps the two common list tabs independent, resetting only real rate filters', async () => {
    rates = [...rates, rate('r3', 'USD', '2026-11-16', 33, 'Arşiv banka kuru')];
    await openPage();
    expect(document.querySelector('.native-list-page .list-workspace-results')).not.toBeNull();
    expect(document.querySelector('.nx-summary-item')).toBeNull();
    const filters = screen.getByRole('complementary', { name: 'Filtre' });
    const reset = within(filters).getByRole<HTMLButtonElement>('button', { name: 'Sıfırla' });
    expect(reset.disabled).toBe(true);
    expect(screen.queryByText('Arşiv banka kuru')).toBeNull();
    const filter = within(filters).getByRole<HTMLSelectElement>('combobox', { name: 'Kur geçmişi' });
    expect(Array.from(filter.options, option => option.textContent)).toEqual(['Son kurlar (2)', 'Tüm geçmiş (3)', 'Elle girilen (2)']);
    fireEvent.change(filter, { target: { value: 'manual' } });
    expect(screen.getByText('Arşiv banka kuru')).toBeTruthy();
    expect(screen.queryByText('TCMB satış')).toBeNull();
    fireEvent.change(filter, { target: { value: 'all' } });
    const rateSearch = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Kur ara' });
    fireEvent.change(rateSearch, { target: { value: 'Arşiv' } });
    expect(screen.getByText('Arşiv banka kuru')).toBeTruthy();
    await showTab('Değerleme fişleri');
    expect(screen.queryByRole('button', { name: 'Filtre paneli' })).toBeNull();
    const voucherSearch = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Değerleme fişi ara' });
    fireEvent.change(voucherSearch, { target: { value: 'bulunamaz' } });
    expect(screen.queryByText('KDF-2026-0001')).toBeNull();
    await showTab('Döviz kurları');
    expect(screen.getByRole<HTMLInputElement>('searchbox', { name: 'Kur ara' }).value).toBe('Arşiv');
    expect(screen.getByText('Arşiv banka kuru')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('complementary', { name: 'Filtre' })).getByRole('button', { name: 'Sıfırla' }));
    expect(screen.getByRole<HTMLInputElement>('searchbox', { name: 'Kur ara' }).value).toBe('');
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Kur geçmişi' }).value).toBe('latest');
    expect(screen.queryByText('Arşiv banka kuru')).toBeNull();
    await showTab('Değerleme fişleri');
    expect(screen.getByRole<HTMLInputElement>('searchbox', { name: 'Değerleme fişi ara' }).value).toBe('bulunamaz');
    expect(apiMock.mock.calls.some(([, , init]) => !!(init as RequestInit | undefined)?.method)).toBe(false);
  });

  it('matches visible source and local dates, keeping footer refresh and F5 on the active list', async () => {
    await openPage('TenantUser');
    const rateSearch = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Kur ara' });
    expect(rateSearch.placeholder).toBe('Döviz, kaynak veya tarih');
    expect(rateSearch.getAttribute('aria-keyshortcuts')).toBe('Alt+S');
    fireEvent.change(rateSearch, { target: { value: 'TCMB satış' } });
    expect(screen.getByText('USD', { exact: true })).toBeTruthy();
    expect(screen.queryByText('EUR', { exact: true })).toBeNull();
    const footer = within(document.querySelector<HTMLElement>('.fx-workspace-footer')!);
    const refresh = footer.getByRole('button', { name: 'Yenile', exact: true });
    expect(refresh.getAttribute('aria-keyshortcuts')).toBe('F5');
    const counts = () => {
      const paths = apiMock.mock.calls.map(([url]) => url);
      return [paths.filter((url) => url === '/api/finance/exchange-rates').length,
        paths.filter((url) => url === '/api/finance/fx-revaluations').length];
    };
    const [initialRates, initialVouchers] = counts();
    fireEvent.click(refresh);
    await settle(50);
    fireEvent.keyDown(rateSearch, { key: 'F5' });
    await settle(50);
    expect(counts()).toEqual([initialRates + 2, initialVouchers]);
    expect(rateSearch.value).toBe('TCMB satış');
    expect(barCommand('delete').getAttribute('aria-disabled')).toBe('true');
    await showTab('Değerleme fişleri');
    const voucherSearch = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Değerleme fişi ara' });
    expect(voucherSearch.placeholder).toBe('Fiş kodu veya tarih');
    for (const term of ['31.10.2026', '2026-10-31', 'KDF-2026-0001']) {
      fireEvent.change(voucherSearch, { target: { value: term } });
      expect(screen.getByText('KDF-2026-0001', { exact: true })).toBeTruthy();
    }
    fireEvent.click(footer.getByRole('button', { name: 'Yenile', exact: true }));
    await settle(50);
    fireEvent.keyDown(voucherSearch, { key: 'F5' });
    await settle(50);
    expect(counts()).toEqual([initialRates + 2, initialVouchers + 2]);
    expect(barCommand('delete').getAttribute('aria-disabled')).toBe('true');
    expect(apiMock.mock.calls.every(([, , init]) => !init?.method || init.method === 'GET')).toBe(true);
  });

  it('posts a manual rate with currency, date, numeric rate and source', async () => {
    await openPage();
    await enterRate('usd', '2026-11-18', '34.5', 'Banka satış kuru');
    const posted = calls('/api/finance/exchange-rates', 'POST');
    expect(posted).toHaveLength(1);
    expect(bodyOf(posted[0])).toEqual({ currencyCode: 'USD', rateDate: '2026-11-18', rate: 34.5, source: 'Banka satış kuru' });
  });

  it('sends an empty source as null', async () => {
    await openPage();
    await enterRate('EUR', '2026-11-18', '37.25', '');
    expect(bodyOf(calls('/api/finance/exchange-rates', 'POST')[0])).toEqual({ currencyCode: 'EUR', rateDate: '2026-11-18', rate: 37.25, source: null });
  });

  it('imports TCMB rates with a bodyless POST', async () => {
    await openPage();
    await importTcmb();
    const posted = calls('/api/finance/exchange-rates/import-tcmb', 'POST');
    expect(posted).toHaveLength(1);
    expect((posted[0][2] as RequestInit).body).toBeUndefined();
  });

  it('changes the base currency with a PUT while no rate exists', async () => {
    rates = [];
    await openPage();
    await changeBase('eur');
    const put = calls('/api/finance/currency', 'PUT');
    expect(put).toHaveLength(1);
    expect(bodyOf(put[0])).toEqual({ baseCurrencyCode: 'EUR' });
  });

  it('creates a revaluation voucher for the chosen date after confirmation and opens a stored one', async () => {
    await openPage();
    await createRevaluation('2026-10-31');
    const posted = calls('/api/finance/fx-revaluations', 'POST');
    expect(posted).toHaveLength(1);
    expect(bodyOf(posted[0])).toEqual({ asOfDate: '2026-10-31' });
    await openVoucher('KDF-2026-0001');
    expect(apiMock.mock.calls.some(([url]) => url === '/api/finance/fx-revaluations/v1')).toBe(true);
  });

  it('keeps the full rate grid behind the popup and confirms before F2 replaces a typed rate', async () => {
    await openPage();
    fireEvent.click(barCommand('new'));
    await settle(50);
    const dialog = screen.getByRole('dialog', { name: 'Kur gir' });
    const tabpanel = document.querySelector('.fx-workspace-tabpanel');
    expect(tabpanel?.hasAttribute('inert')).toBe(true);
    expect(tabpanel?.querySelector('.nx-def.is-pane-open')).toBeNull();
    const value = rateField(/^1 .+ = \? TRY/);
    fireEvent.change(value, { target: { value: '35' } });
    fireEvent.keyDown(value, { key: 'Enter' });
    expect(calls('/api/finance/exchange-rates', 'POST')).toEqual([]);
    fireEvent.keyDown(value, { key: 'F2' });
    const confirm = await screen.findByRole('alertdialog', { name: 'Yeni kayıt' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Vazgeç' }));
    await settle(30);
    expect(rateField(/^1 .+ = \? TRY/).value).toBe('35');
    expect(dialog).toBeTruthy();
    fireEvent.keyDown(value, { key: 'Escape' });
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Devam' }));
    await settle(50);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(tabpanel?.hasAttribute('inert')).toBe(false);
  });

  it('opens the existing revision form for an authorized rate, not for a viewer', async () => {
    await openPage();
    await pickRate('Banka satış kuru');
    expect(screen.getByRole('dialog', { name: 'Kur düzeltmesi' })).toBeTruthy();
    expect(rateField(/^1 .+ = \? TRY/).value).toBe('37.5');
    expect(calls('/api/finance/exchange-rates', 'POST')).toEqual([]);
  });

  it('after a saved correction Esc closes without asking; a changed currency, date or source asks first', async () => {
    await openPage();
    await pickRate('Banka satış kuru');
    fireEvent.change(rateField(/^1 .+ = \? TRY/), { target: { value: '37.75' } });
    fireEvent.submit(rateForm());
    await settle();
    expect(bodyOf(calls('/api/finance/exchange-rates', 'POST')[0])).toEqual({ currencyCode: 'EUR', rateDate: '2026-11-17', rate: 37.75, source: 'Banka satış kuru' });
    expect(screen.getByLabelText(/^Kaynak \/ not$/)).toBeTruthy();
    await escape();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByLabelText(/^Kaynak \/ not$/)).toBeNull();
    for (const [label, value] of [[/^Döviz/, 'GBP'], [/^Tarih/, '2026-11-16'], [/^Kaynak \/ not$/, 'Başka kaynak']] as const) {
      await pickRate('Banka satış kuru');
      fireEvent.change(rateField(label), { target: { value } });
      await escape();
      expect(screen.getByText('Kaydedilmemiş değişiklikler kaybolacak. Devam edilsin mi?')).toBeTruthy();
      fireEvent.click(screen.getAllByRole('button', { name: /^Devam/ }).at(-1)!);
      await settle(50);
      expect(screen.queryByLabelText(/^Kaynak \/ not$/)).toBeNull();
    }
  });

  it('gives a tenant user no rate entry, TCMB import or revaluation', async () => {
    await openPage('TenantUser');
    expect(screen.queryByLabelText(/^Kaynak \/ not$/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'TCMB’den çek' })).toBeNull();
    expect(screen.queryByLabelText(/^Dönem sonu tarihi/)).toBeNull();
    fireEvent.click(barCommand('new'));
    await pickRate('Banka satış kuru');
    expect(screen.queryByRole('dialog')).toBeNull();
    // The rate list's CSV is in İşlemler (its XLSX is the bar's Excel).
    fireEvent.click(barCommand('more'));
    expect(document.querySelector('[role="menuitem"][data-item="export-csv"]')).not.toBeNull();
  });
});
