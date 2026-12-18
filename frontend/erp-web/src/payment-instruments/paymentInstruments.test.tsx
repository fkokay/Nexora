import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useEffect, useState, type ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { CommandProvider } from '../commands/CommandProvider';
import { KeepAliveViews } from '../WorkspaceComponents';
import { ConfirmDialogHost } from '../confirmDialog';
import { localDateString } from '../dateUtils';
import PaymentInstrumentsPage from '../PaymentInstrumentsPage';
import PaymentInstrumentCreatePage from './PaymentInstrumentCreatePage';
import { PAYMENT_INSTRUMENT_CREATE, PAYMENT_INSTRUMENT_LIST } from './paymentInstrumentCreateNavigation';
import { CLOSE_PAGE_EVENT, OPEN_PAGE_EVENT, setPageParams, forgetOpener, type WorkspaceOpenRequest } from '../pageNavigation';

const item = (id: string, code: string, type: string, direction: string, status: string, instrumentNumber: string) => ({
  id, code, type, direction, status, instrumentNumber, counterpartyName: 'Akdeniz Market Ltd.', counterpartyAccountId: null, bankName: 'Ziraat',
  currencyCode: 'TRY', amount: 12500, issueDate: '2026-11-01', dueDate: '2026-12-15', portfolioDate: '2026-11-02', endorsedTo: null,
  endorsedAt: null, collectedAt: null, financialAccountId: null, notes: null, rowVersion: `rv-${id}`, createdAt: '2026-11-02T09:00:00Z',
});
const receivable = [
  item('i1', 'CS-0001', 'Check', 'Receivable', 'Portfolio', 'CK-1001'),
  item('i2', 'CS-0002', 'PromissoryNote', 'Receivable', 'Bounced', 'SN-2001'),
];
const payable = [item('i3', 'CS-0003', 'Check', 'Payable', 'Portfolio', 'CK-3001')];
const accounts = [
  { id: 'f1', name: 'Merkez kasa', code: 'KASA-01', type: 'Cash', currencyCode: 'TRY', isActive: true },
  { id: 'f2', name: 'Döviz kasası', code: 'KASA-USD', type: 'Cash', currencyCode: 'USD', isActive: true },
];
let listTotal = 2;
// Rows the list no longer returns (an action moved them out of the filter) and the record an action POST returns.
let leftList = new Set<string>();
let actionResult: ((id: string) => unknown) | null = null;
let events: Record<string, unknown[]> = {};

const fetchCalls: Array<{ url: string; method: string; body: unknown }> = [];
function respond(url: string, method: string): unknown {
  const parsed = new URL(url, 'http://localhost');
  const path = parsed.pathname;
  if (path === '/api/finance/payment-instruments/' && method === 'GET') {
    const rows = (parsed.searchParams.get('direction') === 'Payable' ? payable : receivable).filter((row) => !leftList.has(row.id));
    const pageSize = Number(parsed.searchParams.get('pageSize'));
    return { items: rows.slice(0, pageSize), page: 1, pageSize, totalCount: pageSize === 25 ? listTotal : rows.length, summary: { openByCurrency: [{ currencyCode: 'TRY', amount: 12500 }], dueCount: 0, bouncedCount: 0 } };
  }
  const eventsPath = /^\/api\/finance\/payment-instruments\/([^/]+)\/events$/.exec(path);
  if (eventsPath) return events[eventsPath[1]] ?? [];
  const actionPath = /^\/api\/finance\/payment-instruments\/([^/]+)\/[a-z]+$/.exec(path);
  if (actionPath && method === 'POST') return actionResult ? actionResult(actionPath[1]) : { ok: true };
  if (/^\/api\/finance\/payment-instruments\//.test(path)) return { ok: true };
  if (path === '/api/finance/accounts') return accounts;
  if (path === '/api/finance/currency') return { baseCurrencyCode: 'TRY' };
  if (path.startsWith('/api/screen-views/')) return { fields: [] };
  if (path === '/api/customers/') return { items: [] };
  return {};
}
vi.mock('../authApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../authApi')>()),
  authenticatedFetch: vi.fn(async (url: string, _token: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    fetchCalls.push({ url: String(url), method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(respond(String(url), method)), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }),
}));
beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  if (!HTMLElement.prototype.scrollTo) HTMLElement.prototype.scrollTo = () => {};
  if (!HTMLElement.prototype.scrollIntoView) HTMLElement.prototype.scrollIntoView = () => {};
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };
  }
});
afterAll(() => vi.unstubAllGlobals());
afterEach(() => {
  cleanup();
  fetchCalls.length = 0;
  listTotal = 2;
  leftList = new Set();
  actionResult = null;
  events = {};
  setPageParams(PAYMENT_INSTRUMENT_CREATE, {});
  forgetOpener(PAYMENT_INSTRUMENT_CREATE);
  sessionStorage.clear();
  localStorage.clear();
});
function renderScreen(node: ReactNode) {
  return render(
    <CommandProvider>
      <ActionBar locale="tr" />
      <KeepAliveViews activeKey="v" openKeys={['v']}>{node}</KeepAliveViews>
      <ConfirmDialogHost />
    </CommandProvider>,
  );
}
function CreateFlow() {
  const [active, setActive] = useState(PAYMENT_INSTRUMENT_LIST);
  const [draftOpen, setDraftOpen] = useState(false);
  useEffect(() => {
    const open = (event: Event) => {
      const request = (event as CustomEvent<WorkspaceOpenRequest>).detail;
      if (request.page === PAYMENT_INSTRUMENT_CREATE) setDraftOpen(true);
      setActive(request.page);
    };
    const close = () => { setDraftOpen(false); setPageParams(PAYMENT_INSTRUMENT_CREATE, {}); forgetOpener(PAYMENT_INSTRUMENT_CREATE); };
    window.addEventListener(OPEN_PAGE_EVENT, open);
    window.addEventListener(CLOSE_PAGE_EVENT, close);
    return () => { window.removeEventListener(OPEN_PAGE_EVENT, open); window.removeEventListener(CLOSE_PAGE_EVENT, close); };
  }, []);
  return <CommandProvider>
    <ActionBar locale="tr" />
    <KeepAliveViews activeKey={active} openKeys={draftOpen ? [PAYMENT_INSTRUMENT_LIST, PAYMENT_INSTRUMENT_CREATE] : [PAYMENT_INSTRUMENT_LIST]}>
      {active === PAYMENT_INSTRUMENT_CREATE ? <PaymentInstrumentCreatePage token="t" tenantId="t1" role="TenantAdmin" /> :
        <PaymentInstrumentsPage token="t" role="TenantAdmin" tenantId="t1" />}
    </KeepAliveViews>
    <ConfirmDialogHost />
  </CommandProvider>;
}

async function settle(ms = 400) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}
const LIST = '/api/finance/payment-instruments/';
const listUrls = () => fetchCalls.filter((call) => call.method === 'GET' && call.url.startsWith(`${LIST}?`)).map((call) => call.url.slice(LIST.length + 1));
const mainListUrls = () => listUrls().filter((query) => query.includes('pageSize=25'));
const posts = () => fetchCalls.filter((call) => call.method === 'POST').map(({ url, body }) => ({ url, body }));
const today = localDateString();
async function answerDialog(text: string | null, confirmLabel: string) {
  const dialog = screen.getByRole('alertdialog');
  if (text !== null) {
    const field = dialog.querySelector<HTMLInputElement | HTMLTextAreaElement>('textarea, input')!;
    fireEvent.change(field, { target: { value: text } });
  }
  fireEvent.click(within(dialog).getByRole('button', { name: confirmLabel }));
  await settle(50);
}

// --- Interaction steps (the only part that follows the UI) ---
// Yeni is the İşlem Çubuğu command; the record actions are in İşlemler and apply to the selected row.
const bar = () => screen.getByRole('toolbar', { name: 'İşlemler çubuğu' });
function menuItems() {
  if (!document.querySelector('[role="menu"]')) fireEvent.click(bar().querySelector<HTMLElement>('[data-command="more"]')!);
  return [...document.querySelectorAll<HTMLElement>('[role="menuitem"][data-item^="pi-"]')];
}
const closeMenu = () => {
  if (document.querySelector('[role="menu"]')) fireEvent.click(bar().querySelector<HTMLElement>('[data-command="more"]')!);
};
const ACTION_IDS: Record<string, string> = { 'Tahsil et': 'pi-collect', 'Ciro et': 'pi-endorse', 'Karşılıksız': 'pi-bounce', 'İptal': 'pi-cancel' };
async function selectRow(instrumentNumber: string) {
  fireEvent.click(screen.getAllByText(instrumentNumber)[0].closest('tr')!);
  await settle(100);
}
async function runAction(label: string) {
  fireEvent.click(menuItems().find((node) => node.dataset.item === ACTION_IDS[label])!);
  await settle(50);
}
function chooseAccount(code: string, accountId: string) {
  fireEvent.change(screen.getByLabelText(`${code} finans hesabı`), { target: { value: accountId } });
}
async function chooseFilter(label: 'Durum' | 'Tür', option: RegExp) {
  const select = screen.getByRole('combobox', { name: label });
  const value = (within(select).getByRole('option', { name: option }) as HTMLOptionElement).value;
  fireEvent.change(select, { target: { value } });
  await settle();
}
async function search(text: string) {
  const box = screen.getByRole('searchbox', { name: 'Çek/senet no, portföy kodu veya cari ara' });
  fireEvent.change(box, { target: { value: text } });
  fireEvent.keyDown(box, { key: 'Enter' });
  fireEvent.submit(box.closest('form') ?? box);
  await settle(600);
}
async function directionTab(name: RegExp) {
  fireEvent.click(screen.getByRole('tab', { name }));
  await settle();
}
async function nextPage() {
  fireEvent.click(screen.getByRole('button', { name: 'Sonraki' }));
  await settle();
}
async function startCreate() {
  fireEvent.click(bar().querySelector<HTMLElement>('[data-command="new"]')!);
  await settle(100);
}
async function submitCreate() {
  fireEvent.submit(screen.getByLabelText(/Çek\/senet numarası/).closest('form')!);
  await settle();
}
const formField = (label: RegExp) => screen.getAllByLabelText(label).find((node) => node.closest('form') && node.tagName === 'INPUT')!;
const createAvailable = () => bar().querySelector<HTMLElement>('[data-command="new"]')?.getAttribute('aria-disabled') !== 'true';
const surface = () => document.querySelector<HTMLElement>('.pi-surface');
const listRow = (instrumentNumber: string) =>
  within(document.querySelector<HTMLElement>('.pi-list table')!).getByRole('button', { name: instrumentNumber }).closest('tr')!;
async function openWithAc(instrumentNumber: string) {
  await selectRow(instrumentNumber);
  fireEvent.click(bar().querySelector<HTMLElement>('[data-command="open"]')!);
  await settle(100);
}
function openContextPanel() {
  fireEvent.keyDown(document.body, { key: '.', ctrlKey: true });
}
async function escape() {
  fireEvent.keyDown(document.body, { key: 'Escape' });
  await settle(50);
}
const barReason = (id: string) => bar().querySelector<HTMLElement>(`[data-command="${id}"]`)?.getAttribute('aria-disabled') === 'true';
const actionLabels = () => {
  const labels = menuItems()
    .filter((node) => node.getAttribute('aria-disabled') !== 'true')
    .map((node) => Object.keys(ACTION_IDS).find((label) => ACTION_IDS[label] === node.dataset.item));
  closeMenu();
  return labels;
};
// ---

describe('Çek ve Senet (characterization)', () => {
  it('keeps the compact heading search and full accessible name while preserving the submitted terms', async () => {
    renderScreen(<PaymentInstrumentsPage token="t" role="TenantUser" tenantId="t1" />);
    await settle();
    const box = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Çek/senet no, portföy kodu veya cari ara' });
    expect(box.placeholder).toBe('No, portföy kodu veya cari');
    expect(box.getAttribute('aria-keyshortcuts')).toBe('Alt+S');
    expect(box.closest('form[role="search"]')?.closest('.nx-page-heading')).toBeTruthy();
    const beforeSingle = mainListUrls().length;
    await search('C');
    expect(mainListUrls()).toHaveLength(beforeSingle);
    for (const term of ['  CK-1001  ', 'CS-0002', 'Akdeniz']) {
      await search(term);
      const query = new URLSearchParams(mainListUrls().at(-1));
      expect([query.get('term'), query.get('page'), query.get('direction')]).toEqual([term.trim(), '1', 'Receivable']);
    }
    await directionTab(/Verilen/);
    const query = new URLSearchParams(mainListUrls().at(-1));
    expect([query.get('term'), query.get('direction')]).toEqual(['Akdeniz', 'Payable']);
    fireEvent.click(within(screen.getByRole('complementary', { name: 'Filtre' })).getByRole('button', { name: 'Sıfırla', exact: true }));
    await settle();
    expect(box.value).toBe('');
    expect(new URLSearchParams(mainListUrls().at(-1)).has('term')).toBe(false);
    expect(fetchCalls.every(({ method }) => method === 'GET')).toBe(true);
  });

  it('renders the common list and selecting a row does not open details or read history', async () => {
    renderScreen(<PaymentInstrumentsPage token="t" role="TenantAdmin" />);
    await settle(900);
    expect(document.querySelector('.native-list-page .list-workspace-results .pi-list')).not.toBeNull();
    expect(document.querySelector('.nx-summary-item')).toBeNull();
    await selectRow('CK-1001');
    expect(screen.queryByRole('complementary', { name: 'Seçili çek/senet' })).toBeNull();
    expect(surface()).toBeNull();
    expect(fetchCalls.some((call) => call.url.endsWith('/events'))).toBe(false);
    expect(actionLabels()).toContain('Tahsil et');
  });

  it('on mount: the list, accounts, tab / status counts, screen view, base currency; no row is selected by itself (no history request)', async () => {
    renderScreen(<PaymentInstrumentsPage token="t" role="TenantAdmin" />);
    await settle(900);
    expect(mainListUrls()).toEqual(['page=1&pageSize=25&direction=Receivable']);
    expect(new Set(listUrls().filter((query) => query.includes('pageSize=1&')))).toEqual(new Set([
      'page=1&pageSize=1&direction=Payable',
      'page=1&pageSize=1&direction=Receivable&status=Portfolio',
      'page=1&pageSize=1&direction=Receivable&status=Endorsed',
      'page=1&pageSize=1&direction=Receivable&status=Collected',
      'page=1&pageSize=1&direction=Receivable&status=Bounced',
      'page=1&pageSize=1&direction=Receivable&status=Cancelled',
    ]));
    const gets = fetchCalls.filter((call) => call.method === 'GET').map((call) => call.url);
    expect(gets).toContain('/api/finance/accounts');
    expect(gets).toContain('/api/screen-views/payment-instruments/active');
    expect(gets).toContain('/api/finance/currency');
    expect(gets.some((url) => url.endsWith('/events'))).toBe(false);
    expect(surface()).toBeNull();
    expect(actionLabels()).toEqual([]);
  });

  it('status, type, search, direction and paging change the list query', async () => {
    listTotal = 30;
    renderScreen(<PaymentInstrumentsPage token="t" role="TenantAdmin" />);
    await settle(900);
    await chooseFilter('Durum', /^Karşılıksız/);
    expect(mainListUrls().at(-1)).toBe('page=1&pageSize=25&direction=Receivable&status=Bounced');
    await chooseFilter('Tür', /^Çek/);
    expect(mainListUrls().at(-1)).toBe('page=1&pageSize=25&direction=Receivable&status=Bounced&type=Check');
    await search('Akdeniz');
    expect(mainListUrls().at(-1)).toBe('page=1&pageSize=25&direction=Receivable&status=Bounced&type=Check&term=Akdeniz');
    await directionTab(/Verilen/);
    expect(mainListUrls().at(-1)).toBe('page=1&pageSize=25&direction=Payable&type=Check&term=Akdeniz');
    await nextPage();
    expect(mainListUrls().at(-1)).toBe('page=2&pageSize=25&direction=Payable&type=Check&term=Akdeniz');
    await chooseFilter('Tür', /^Tümü/);
    expect(mainListUrls().at(-1)).toBe('page=1&pageSize=25&direction=Payable&term=Akdeniz');
    const filters = screen.getByRole('combobox', { name: 'Durum' }).closest('.list-workspace-filters')!;
    fireEvent.click(within(filters as HTMLElement).getByRole('button', { name: 'Sıfırla' }));
    await settle();
    expect(mainListUrls().at(-1)).toBe('page=1&pageSize=25&direction=Payable');
    expect(posts()).toEqual([]);
  });

  it('opens a separate native draft without writing, posts the unchanged fields on explicit Save, and refreshes the original list', async () => {
    render(<CreateFlow />);
    await settle(900);
    await directionTab(/Verilen/);
    await startCreate();
    const create = screen.getByRole('heading', { name: 'Portföye ekle' });
    expect(create.closest('[data-nx-view]')?.getAttribute('data-nx-view')).toBe(PAYMENT_INSTRUMENT_CREATE);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((within(create.closest('[data-nx-view]') as HTMLElement).getByLabelText('Yön') as HTMLSelectElement).value).toBe('Payable');
    expect(posts()).toEqual([]);
    fireEvent.change(screen.getByLabelText(/Çek\/senet numarası/), { target: { value: 'CK-9001' } });
    fireEvent.click(screen.getByLabelText('Kayıtlı olmayan cari'));
    fireEvent.change(screen.getByLabelText(/Cari unvanı/), { target: { value: 'Yeni Cari Ltd.' } });
    fireEvent.change(formField(/^Banka/), { target: { value: 'Garanti' } });
    fireEvent.change(formField(/^Tutar/), { target: { value: '1500' } });
    const before = mainListUrls().length;
    await submitCreate();
    expect(posts()).toEqual([{ url: LIST, body: {
      type: 'Check', direction: 'Payable', instrumentNumber: 'CK-9001', counterpartyName: 'Yeni Cari Ltd.', bankName: 'Garanti',
      currencyCode: 'TRY', amount: 1500, issueDate: today, dueDate: today, portfolioDate: today, notes: '',
      counterpartyAccountId: null, requestId: expect.any(String),
    } }]);
    expect(mainListUrls().length).toBe(before + 1);
    expect(mainListUrls().at(-1)).toContain('direction=Payable');
  });

  it('keeps the read-only record open after returning from a separate new draft', async () => {
    render(<CreateFlow />);
    await settle(900);
    await openWithAc('CK-1001');
    expect(surface()).toBeTruthy();
    await startCreate();
    expect(screen.getByRole('heading', { name: 'Portföye ekle' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Vazgeç' }));
    await settle(100);
    expect(surface()).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Portföye ekle' })).toBeNull();
    expect(posts()).toEqual([]);
  });

  it('denies a direct new route for a company user without even loading the picker', async () => {
    renderScreen(<PaymentInstrumentCreatePage token="t" role="TenantUser" tenantId="t1" />);
    expect(screen.getByRole('status').textContent).toContain('yalnız firma yöneticisi');
    await settle();
    expect(fetchCalls).toEqual([]);
  });

  it('collect needs an account (no request without one), then POSTs the account and the event date', async () => {
    renderScreen(<PaymentInstrumentsPage token="t" role="TenantAdmin" />);
    await settle(900);
    await selectRow('CK-1001');
    await runAction('Tahsil et');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(posts()).toEqual([]);
    expect(screen.getByText('Tahsilat/ödeme için finans hesabı seçin.')).toBeTruthy();
    expect(surface()).not.toBeNull();
    expect(document.activeElement).toBe(within(surface()!).getByLabelText('CS-0001 finans hesabı'));
    chooseAccount('CS-0001', 'f1');
    await runAction('Tahsil et');
    await answerDialog(null, 'Devam');
    await settle();
    expect(posts()).toEqual([{ url: '/api/finance/payment-instruments/i1/collect', body: {
      requestId: expect.any(String), rowVersion: 'rv-i1', eventDate: today, financialAccountId: 'f1', endorsedTo: null, note: null,
    } }]);
  });

  it('endorse asks for a note and the endorsee; bounce requires a note; cancel asks again', async () => {
    renderScreen(<PaymentInstrumentsPage token="t" role="TenantAdmin" />);
    await settle(900);
    await selectRow('CK-1001');
    await runAction('Ciro et');
    await answerDialog('Ciro notu', 'Devam');
    await answerDialog('Ege Gıda A.Ş.', 'Ciro et');
    await settle();
    await selectRow('CK-1001');
    await runAction('Karşılıksız');
    await answerDialog('Yetersiz bakiye', 'Karşılıksız işaretle');
    await settle();
    await selectRow('CK-1001');
    await runAction('İptal');
    await answerDialog('', 'Devam');
    await answerDialog(null, 'İptal et');
    await settle();
    const common = { requestId: expect.any(String), rowVersion: 'rv-i1', eventDate: today, financialAccountId: null };
    expect(posts()).toEqual([
      { url: '/api/finance/payment-instruments/i1/endorse', body: { ...common, endorsedTo: 'Ege Gıda A.Ş.', note: 'Ciro notu' } },
      { url: '/api/finance/payment-instruments/i1/bounce', body: { ...common, endorsedTo: null, note: 'Yetersiz bakiye' } },
      { url: '/api/finance/payment-instruments/i1/cancel', body: { ...common, endorsedTo: null, note: null } },
    ]);
  });

  it('a bounced instrument offers only collect; a company user gets no create and no actions', async () => {
    const first = renderScreen(<PaymentInstrumentsPage token="t" role="TenantAdmin" />);
    await settle(900);
    await selectRow('SN-2001');
    expect(actionLabels()).toEqual(['Tahsil et']);
    first.unmount();
    renderScreen(<PaymentInstrumentsPage token="t" role="TenantUser" />);
    await settle(900);
    await selectRow('CK-1001');
    expect(createAvailable()).toBe(false);
    expect(actionLabels()).toEqual([]);
    expect(posts()).toEqual([]);
  });

  it('the rows carry no ⋯ menu: the record actions are only in İşlemler; the number button selects the row (keyboard path)', async () => {
    renderScreen(<PaymentInstrumentsPage token="t" role="TenantAdmin" />);
    await settle(900);
    const grid = document.querySelector<HTMLElement>('.pi-list table')!;
    expect(grid.querySelectorAll('tbody [role="menu"], tbody details, tbody [aria-haspopup]')).toHaveLength(0);
    expect(within(grid).queryByText('Ayrıntılar')).toBeNull();
    const number = within(grid).getByRole('button', { name: 'SN-2001' });
    expect(number.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(number);
    await settle(100);
    expect(number.getAttribute('aria-pressed')).toBe('true');
    expect(actionLabels()).toEqual(['Tahsil et']);
  });

  it('the compact filter lane toggles, and reset restores the active direction with no other conditions', async () => {
    listTotal = 30;
    renderScreen(<PaymentInstrumentsPage token="t" role="TenantAdmin" />);
    await settle(900);
    const toggle = screen.getByRole('button', { name: 'Filtre paneli' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('complementary', { name: 'Filtre' })).toBeNull();
    fireEvent.click(toggle);
    const panel = screen.getByRole('complementary', { name: 'Filtre' });
    const reset = within(panel).getByRole<HTMLButtonElement>('button', { name: 'Sıfırla' });
    expect(reset.disabled).toBe(true);
    await chooseFilter('Durum', /^Portföyde/);
    await chooseFilter('Tür', /^Çek/);
    await search('Akdeniz');
    expect(mainListUrls().at(-1)).toBe('page=1&pageSize=25&direction=Receivable&status=Portfolio&type=Check&term=Akdeniz');
    await directionTab(/Verilen/);
    await nextPage();
    expect(mainListUrls().at(-1)).toBe('page=2&pageSize=25&direction=Payable&type=Check&term=Akdeniz');
    expect(reset.disabled).toBe(false);
    fireEvent.click(reset);
    await settle();
    expect(mainListUrls().at(-1)).toBe('page=1&pageSize=25&direction=Payable');
    expect(reset.disabled).toBe(true);
    expect(posts()).toEqual([]);
  });
});

describe('Çek ve Senet kaydı', () => {
  it('Aç, Enter and a double click on the row, and Enter / a double click on the number open the record; a click only selects; Esc returns', async () => {
    renderScreen(<PaymentInstrumentsPage token="t" role="TenantAdmin" />);
    await settle(900);
    fireEvent.click(listRow('SN-2001'));
    await settle(100);
    expect(surface()).toBeNull();
    fireEvent.click(within(listRow('SN-2001')).getByRole('button', { name: 'SN-2001' }));
    await settle(100);
    expect(surface()).toBeNull();
    const opens: Array<[string, () => void]> = [
      ['Aç', () => fireEvent.click(bar().querySelector<HTMLElement>('[data-command="open"]')!)],
      ['row Enter', () => {
        listRow('CK-1001').focus();
        fireEvent.keyDown(listRow('CK-1001'), { key: 'Enter' });
      }],
      ['row double click', () => fireEvent.doubleClick(listRow('CK-1001').querySelector('td:nth-child(2)')!)],
      ['number Enter', () => fireEvent.keyDown(within(listRow('CK-1001')).getByRole('button', { name: 'CK-1001' }), { key: 'Enter' })],
      ['number double click', () => fireEvent.doubleClick(within(listRow('CK-1001')).getByRole('button', { name: 'CK-1001' }))],
    ];
    for (const [how, open] of opens) {
      open();
      await settle(100);
      expect(surface(), how).not.toBeNull();
      const expected = how === 'Aç' ? 'SN-2001' : 'CK-1001';
      expect(within(surface()!).getByRole('heading', { level: 1 }).textContent, how).toBe(`${how === 'Aç' ? 'Senet' : 'Çek'} ${expected}`);
      await escape();
      expect(surface(), how).toBeNull();
    }
  });

  it('shows the record and its event history from GET …/events (no other request); the list commands are not active', async () => {
    events = { i1: [
      { id: 'e1', eventType: 'Created', previousStatus: null, newStatus: 'Portfolio', eventDate: '2026-11-02', note: null, financialAccountTransactionId: null, createdAt: '2026-11-02T09:00:00Z' },
      { id: 'e2', eventType: 'Bounced', previousStatus: 'Portfolio', newStatus: 'Bounced', eventDate: '2026-11-10', note: 'Yetersiz bakiye', financialAccountTransactionId: null, createdAt: '2026-11-10T09:00:00Z' },
    ] };
    renderScreen(<PaymentInstrumentsPage token="t" role="TenantAdmin" />);
    await settle(900);
    await selectRow('CK-1001');
    const before = fetchCalls.length;
    fireEvent.click(bar().querySelector<HTMLElement>('[data-command="open"]')!);
    await settle(100);
    openContextPanel();
    const history = within(surface()!).getByRole('region', { name: 'Olay geçmişi' });
    expect(within(history).getByText('Portföye alındı')).toBeTruthy();
    expect(within(history).getByText('Yetersiz bakiye')).toBeTruthy();
    expect(within(surface()!).getAllByText('Akdeniz Market Ltd.', { selector: 'dd' })).toHaveLength(2);
    expect(fetchCalls.slice(before).filter((call) => call.method !== 'GET')).toEqual([]);
    expect(fetchCalls.slice(before).map((call) => call.url)).toEqual(['/api/finance/payment-instruments/i1/events']);
    // The hidden list's Excel / Filtre do not act; Yenile reloads the list (the record's source) and its history.
    expect(barReason('export')).toBe(true);
    expect(barReason('filter')).toBe(true);
    expect(barReason('save')).toBe(true);
    expect(menuItems().some((node) => node.dataset.item === 'export-csv')).toBe(false);
    closeMenu();
    const reloads = mainListUrls().length;
    fireEvent.click(bar().querySelector<HTMLElement>('[data-command="refresh"]')!);
    await settle();
    expect(mainListUrls().length).toBe(reloads + 1);
    expect(fetchCalls.filter((call) => call.url === '/api/finance/payment-instruments/i1/events').length).toBeGreaterThanOrEqual(2);
  });

  it('on the open record İşlemler send the same requests as on the list (collect takes the account chosen on the record)', async () => {
    renderScreen(<PaymentInstrumentsPage token="t" role="TenantAdmin" />);
    await settle(900);
    await openWithAc('CK-1001');
    openContextPanel();
    // Esc in an action prompt closes the prompt only.
    await runAction('Ciro et');
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    await settle(50);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(surface()).not.toBeNull();
    await runAction('Tahsil et');
    expect(posts()).toEqual([]);
    expect(within(surface()!).getByText('Tahsilat/ödeme için finans hesabı seçin.')).toBeTruthy();
    expect(document.activeElement).toBe(within(surface()!).getByLabelText('CS-0001 finans hesabı'));
    chooseAccount('CS-0001', 'f1');
    await runAction('Tahsil et');
    await answerDialog(null, 'Devam');
    await settle();
    await runAction('Ciro et');
    await answerDialog('Ciro notu', 'Devam');
    await answerDialog('Ege Gıda A.Ş.', 'Ciro et');
    await settle();
    await runAction('Karşılıksız');
    await answerDialog('Yetersiz bakiye', 'Karşılıksız işaretle');
    await settle();
    await runAction('İptal');
    await answerDialog('', 'Devam');
    await answerDialog(null, 'İptal et');
    await settle();
    const common = { requestId: expect.any(String), rowVersion: 'rv-i1', eventDate: today };
    expect(posts()).toEqual([
      { url: '/api/finance/payment-instruments/i1/collect', body: { ...common, financialAccountId: 'f1', endorsedTo: null, note: null } },
      { url: '/api/finance/payment-instruments/i1/endorse', body: { ...common, financialAccountId: null, endorsedTo: 'Ege Gıda A.Ş.', note: 'Ciro notu' } },
      { url: '/api/finance/payment-instruments/i1/bounce', body: { ...common, financialAccountId: null, endorsedTo: null, note: 'Yetersiz bakiye' } },
      { url: '/api/finance/payment-instruments/i1/cancel', body: { ...common, financialAccountId: null, endorsedTo: null, note: null } },
    ]);
    expect(surface()).not.toBeNull();
    expect(within(surface()!).getByText('CS-0001: İptal.')).toBeTruthy();
  });

  it('a record that leaves the filtered list after an action stays open with the returned copy (status, row version); without one it closes', async () => {
    renderScreen(<PaymentInstrumentsPage token="t" role="TenantAdmin" />);
    await settle(900);
    await openWithAc('CK-1001');
    leftList = new Set(['i1']);
    actionResult = (id) => ({ ...receivable.find((row) => row.id === id)!, status: 'Bounced', rowVersion: 'rv-i1-2' });
    await runAction('Karşılıksız');
    await answerDialog('Yetersiz bakiye', 'Karşılıksız işaretle');
    await settle();
    expect(surface()).not.toBeNull();
    expect(within(surface()!).getAllByText('Karşılıksız').length).toBeGreaterThan(0);
    expect(actionLabels()).toEqual(['Tahsil et']);
    chooseAccount('CS-0001', 'f1');
    actionResult = null;
    await runAction('Tahsil et');
    await answerDialog(null, 'Devam');
    await settle();
    expect(posts().map((call) => [call.url, (call.body as { rowVersion: string }).rowVersion])).toEqual([
      ['/api/finance/payment-instruments/i1/bounce', 'rv-i1'],
      ['/api/finance/payment-instruments/i1/collect', 'rv-i1-2'],
    ]);
    // No record in the reply and the list no longer has it: the stale copy is not kept.
    expect(surface()).toBeNull();
    expect(screen.getByText('CS-0001: Tahsil/ödeme edildi.')).toBeTruthy();
  });

  it('a company user sees the record without actions', async () => {
    renderScreen(<PaymentInstrumentsPage token="t" role="TenantUser" />);
    await settle(900);
    await openWithAc('CK-1001');
    expect(surface()).not.toBeNull();
    expect(within(surface()!).queryByLabelText('CS-0001 finans hesabı')).toBeNull();
    expect(actionLabels()).toEqual([]);
  });
});
