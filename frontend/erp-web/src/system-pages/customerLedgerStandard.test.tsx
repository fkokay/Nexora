import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { CommandProvider } from '../commands/CommandProvider';
import { ConfirmDialogHost } from '../confirmDialog';
import { KeepAliveViews } from '../WorkspaceComponents';
import TenantCustomPage from '../TenantCustomPage';
import { OPEN_PAGE_EVENT, setPageParams, type WorkspaceOpenRequest } from '../pageNavigation';
import { pageDateScope } from '../custom-page/pageBindings';
import catalog from './customerLedgerOperations.fixture.json';

// "Cari Hesap Hareketleri" standart tanımı (customer-ledger.json, Liste kalıbı): üstte cari seçici ve tarih aralığı; seçilince ekstre görünür.
// Borç / alacak / dönem sonu bakiye göstergeleri ve B-A bakiye sütunu ekstrenin hesaplanan üyelerinden gelir.

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));

type Definition = { schemaVersion: number; components: { id: string; type: string; props?: Record<string, unknown> }[]; queries: { id: string; operation: string }[] };
const KEY = 'customer-ledger';
const standard = JSON.parse(readFileSync(resolve(process.cwd(), `../../src/Hosts/AIERP.Api/SystemPages/Standards/${KEY}.json`), 'utf8')) as { title: string; definition: Definition };

const C1 = '22222222-0000-0000-0000-000000000001';
const jwt = (role: string) => `x.${btoa(JSON.stringify({ sub: 'u1', role })).replace(/=+$/, '')}.y`;
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const line = (id: string, entryDate: string, direction: 'Debit' | 'Credit', amount: number, balance: number, description: string, extra: Record<string, unknown> = {}) => ({
  id, entryDate, direction, amount, currencyCode: 'TRY', description, reversalOfId: null, hasReversal: false, balance, isReversal: false,
  debitAmount: direction === 'Debit' ? amount : null, creditAmount: direction === 'Credit' ? amount : null,
  balanceAmount: Math.abs(balance), balanceSide: balance > 0 ? 'B' : balance < 0 ? 'A' : '', foreignCurrencyCode: null, ...extra,
});
let foreign = false;
let purchaseDocuments = false;
const statement = (from: string, to: string) => ({
  customerId: C1, customerCode: 'C-1001', customerName: 'FATİH KOKAY', currencyCode: 'TRY', from, to,
  openingBalance: 12000, debitTotal: 210000, creditTotal: 35758, closingBalance: 186242, openingAmount: 12000, openingSide: 'B',
  closingAmount: 186242, closingSide: 'B', netMovement: 174242, openingAsOf: '2025-12-31', hasForeignCurrency: foreign,
  items: [
    ...(purchaseDocuments ? [
      line('p1', '2026-03-01', 'Credit', 1100, 10900, 'Sentetik alış faturası', { sourceType: 'PurchaseInvoice', sourceCode: 'QA-APM-0001', sourceOpenId: 'purchase-fixture' }),
      line('p2', '2026-03-02', 'Debit', 400, 11300, 'Sentetik tedarikçi ödemesi', { sourceType: 'SupplierPayment', sourceCode: 'QA-PAY-0001', sourceOpenId: 'purchase-fixture' }),
      line('standalone-1', '2026-03-03', 'Debit', 2500, 8800, 'Serbest ödeme', { sourceType: 'StandaloneSupplierPayment', sourceCode: 'QA-FREE-0001', sourceOpenId: 'free-payment-fixture' }),
      line('standalone-denied', '2026-03-04', 'Debit', 10, 8790, 'Kısıtlı serbest ödeme', { sourceType: 'StandaloneSupplierPayment', sourceCode: 'QA-FREE-DENIED', sourceOpenId: null }),
      line('p3', '2026-03-03', 'Credit', 10, 11290, 'Bağlantısız alış kaydı', { sourceType: 'PurchaseInvoice', sourceCode: 'QA-UNLINKED', sourceOpenId: null }),
    ] : []),
    line('l1', '2026-03-05', 'Debit', 150000, 162000, 'Satış faturası SF-2026-0012',
      { sourceType: 'SalesInvoice', sourceId: 'si1', sourceCode: 'SF-2026-0012', sourceOpenId: 'si1' }),
    line('l2', '2026-04-12', 'Debit', 5000, 167000, 'Elle hareket · avans', { hasReversal: true }),
    line('l3', '2026-04-13', 'Credit', 5000, 162000, 'Ters kayıt', { isReversal: true, reversalOfId: 'l2' }),
    line('l4', '2026-06-20', 'Credit', 30758, 131242, 'Tahsilat TH-2026-0004', { sourceType: 'CustomerCollection', sourceId: 'c9', sourceCode: 'TH-2026-0004',
      sourceOpenId: 'si1', ...(foreign ? { currencyCode: 'EUR', foreignCurrencyCode: 'EUR' } : {}) }),
  ],
});

type Call = { url: string; method: string };
let calls: Call[] = [];

function respond(url: string, method: string): unknown {
  const [path, search] = url.split('?');
  const params = new URLSearchParams(search ?? '');
  if (method === 'GET') {
    if (path === '/api/customers') {
      return { items: [{ id: C1, code: 'C-1001', name: 'FATİH KOKAY', type: 'Both', currencyCode: 'TRY', isActive: true, taxNumber: null, createdAt: '2026-01-01', rowVersion: 'r' }], page: 1, pageSize: 25, totalCount: 1 };
    }
    if (path === `/api/customers/${C1}/statement`) return statement(params.get('from') ?? '', params.get('to') ?? '');
  }
  throw new Error(`unexpected ${method} ${url}`);
}

function setup(customerId?: string, source: 'standard' | 'override' = 'standard') {
  setPageParams(KEY, customerId ? { customerId } : {});
  api.mockImplementation(async (endpoint: string, _token: string, init?: RequestInit) => {
    if (endpoint === `/api/system-pages/${KEY}/published`) {
      return { id: 'sp', code: `@${KEY}`, name: standard.title, description: null, revision: 1, forms: [], rights: { view: true, insert: true, update: true, delete: true },
        screenKey: KEY, source, standardVersion: 1, definitionJson: JSON.stringify(standard.definition) };
    }
    if (endpoint === '/api/custom-pages/erp-operations') return catalog;
    const method = init?.method ?? 'GET';
    calls.push({ url: endpoint, method });
    return respond(endpoint, method);
  });
  return render(
    <CommandProvider>
      <ActionBar locale="tr" />
      <KeepAliveViews activeKey="v" openKeys={['v']}><TenantCustomPage systemScreenKey={KEY} token={jwt('TenantAdmin')} onOpenLegacy={() => {}} /></KeepAliveViews>
      <ConfirmDialogHost />
    </CommandProvider>,
  );
}

const T = { timeout: 10000 };
const statements = () => calls.filter((call) => call.url.split('?')[0] === `/api/customers/${C1}/statement`);
const range = (url: string) => { const params = new URLSearchParams(url.split('?')[1] ?? ''); return [params.get('from'), params.get('to')]; };
const input = (id: string) => document.getElementById(`page-input-${id}`) as HTMLInputElement;
const grid = () => document.querySelector('.tenant-page-data-grid') as HTMLElement;

beforeEach(() => { calls = []; foreign = false; purchaseDocuments = false; api.mockReset(); localStorage.clear(); });
afterEach(() => {
  for (let open = screen.queryByRole('alertdialog'); open; open = screen.queryByRole('alertdialog')) fireEvent.click(within(open).getAllByRole('button')[0]);
  cleanup();
  setPageParams(KEY, {});
});

describe('Cari Hesap Hareketleri standart tanımı', { timeout: 30000 }, () => {
  it('resets the standalone account and date filters to their defaults without reopening the statement', async () => {
    setup();
    const panel = await screen.findByRole('complementary', { name: 'Filtre paneli' }, T);
    const reset = within(panel).getByRole<HTMLButtonElement>('button', { name: 'Sıfırla' });
    expect(reset.disabled).toBe(true);
    const defaultFrom = input('baslangic').value;
    const defaultTo = input('bitis').value;
    fireEvent.click(within(panel).getByRole('button', { name: /^Cari$/ }));
    const popup = screen.getByRole('dialog', { name: 'Cari hesap seç' });
    fireEvent.click(await within(popup).findByRole('option', { name: /FATİH KOKAY/ }, T));
    await waitFor(() => expect(statements()).toHaveLength(1), T);
    fireEvent.change(input('baslangic'), { target: { value: '2026-02-01' } });
    await waitFor(() => expect(range(statements().at(-1)!.url)[0]).toBe('2026-02-01'), T);
    expect(reset.disabled).toBe(false);
    const readCount = statements().length;
    fireEvent.click(reset);
    expect(input('baslangic').value).toBe(defaultFrom);
    expect(input('bitis').value).toBe(defaultTo);
    expect(reset.disabled).toBe(true);
    await screen.findByText('Bir cari hesap seçin', {}, T);
    expect(statements()).toHaveLength(readCount);
  });

  it('uses only operations from the catalog fixture', () => {
    const names = new Set(catalog.operations.map((operation) => operation.name));
    expect(standard.definition.queries.filter((item) => !names.has(item.operation))).toEqual([]);
  });

  it('shows a quiet empty state; its action opens the popup and selecting a customer loads the statement', async () => {
    setup();
    expect(await screen.findByText('Bir cari hesap seçin', {}, T)).toBeTruthy();
    const controls = screen.getByRole('complementary', { name: 'Filtre paneli' });
    const hint = document.querySelector('.customer-ledger-empty')!;
    expect(within(hint as HTMLElement).getByRole('status').textContent).toContain('Bir cari hesap seçin');
    const emptyTable = screen.getByRole('table', { name: 'Hesap hareketleri' });
    expect(emptyTable.querySelectorAll('tbody tr')).toHaveLength(0);
    expect(within(emptyTable).getAllByRole('columnheader').map((head) => head.getAttribute("aria-label") ?? head.textContent)).toEqual([
      'Tarih', 'Belge türü', 'Belge no', 'Açıklama', 'Yön', 'Borç', 'Alacak', 'Bakiye', 'İşlemler',
    ]);
    expect(controls.hasAttribute('hidden')).toBe(false);
    const toggle = screen.getByRole('button', { name: 'Filtre paneli' });
    const frame = controls.closest('.list-workspace')!;
    const toolbar = frame.querySelector(".list-workspace-results > .list-workspace-commands");
    expect(toolbar?.firstElementChild?.firstElementChild).toBe(toggle);
    expect(screen.queryByRole("heading", { name: "Hesap hareketleri" })).toBeNull();
    fireEvent.click(toggle);
    expect(controls.hasAttribute('hidden')).toBe(true);
    expect(toolbar?.firstElementChild?.firstElementChild).toBe(toggle);
    fireEvent.click(toggle);
    expect(controls.hasAttribute('hidden')).toBe(false);
    expect(screen.getAllByRole('button', { name: 'Filtre paneli' })).toHaveLength(1);
    expect(document.querySelector('.list-template-indicators')).toBeNull();
    expect(document.querySelector('.tenant-page-alert')).toBeNull();
    expect(controls.contains(input('cariSecimi'))).toBe(true);
    expect(controls.closest('[data-ledger-standard]')).toBeTruthy();
    expect(controls.contains(input('baslangic'))).toBe(true);
    expect(controls.contains(input('bitis'))).toBe(true);
    expect(controls.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Adım göstergesi, cari listesi ve satır düğmesi yok; ekstre okunmaz.
    expect(screen.queryByRole('list', { name: 'Adımlar' })).toBeNull();
    expect(document.querySelector('.tenant-page-data-grid')).toBeNull();
    expect(document.querySelector(".list-workspace-report-totals")).toBeNull();
    expect(screen.queryByRole('button', { name: /Ekstreyi gör/ })).toBeNull();
    expect(statements()).toEqual([]);
    fireEvent.click(within(hint as HTMLElement).getByRole('button', { name: 'Cari seç' }));
    const popup = screen.getByRole('dialog', { name: 'Cari hesap seç' });
    const pickerOption = await within(popup).findByRole('option', { name: /FATİH KOKAY/ }, T);
    expect(pickerOption.textContent).toContain('C-1001');
    fireEvent.click(pickerOption);
    await waitFor(() => expect(statements()).toHaveLength(1), T);
    expect(range(statements()[0].url)).toEqual([pageDateScope().yilBasi, today()]);
    await screen.findByText('Satış faturası SF-2026-0012', {}, T);
    expect(screen.queryByText('Bir cari hesap seçin')).toBeNull();
    expect(document.querySelector('.customer-ledger-empty-list')).toBeNull();
    expect(grid()).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Cari değiştir/ })).toBeNull();
    // Cari araması sunucuda yapılır (cari.listele q).
    expect(calls.some((call) => call.url.split('?')[0] === '/api/customers')).toBe(true);
  });

  it('searches by code in the popup, restores focus on Escape and clears the selected account without issuing writes', async () => {
    setup();
    const cari = await screen.findByRole('button', { name: /^Cari$/ }, T);
    expect(cari.closest('[data-system-screen="customer-ledger"]')).toBeTruthy();
    expect(cari.closest('.tenant-page-form-card-cell')).toBeTruthy();
    expect(cari.classList.contains('searchable-record-trigger--ellipsis')).toBe(true);
    expect(cari.getAttribute('aria-haspopup')).toBe('dialog');
    expect(input('baslangic').required).toBe(true);
    expect(input('bitis').required).toBe(true);
    fireEvent.click(cari);
    const popup = screen.getByRole('dialog', { name: 'Cari hesap seç' });
    const search = within(popup).getByRole('searchbox', { name: 'Cari kodu veya unvanıyla ara' });
    fireEvent.change(search, { target: { value: 'C-1001' } });
    await waitFor(() => expect(calls.some(({url}) => new URLSearchParams(url.split('?')[1]).get('q') === 'C-1001')).toBe(true), T);
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Cari hesap seç' })).toBeNull();
    expect(document.activeElement).toBe(cari);
    expect(statements()).toHaveLength(0);
    fireEvent.click(cari);
    const reopened = screen.getByRole('dialog', { name: 'Cari hesap seç' });
    const option = await within(reopened).findByRole('option', { name: /FATİH KOKAY/ }, T);
    fireEvent.keyDown(within(reopened).getByRole('searchbox'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(option);
    fireEvent.click(option);
    await waitFor(() => expect(statements()).toHaveLength(1), T);
    expect(cari.textContent).toContain('FATİH KOKAY');
    expect(range(statements()[0].url)).toEqual([pageDateScope().yilBasi, today()]);
    fireEvent.click(cari);
    fireEvent.click(screen.getByRole('option', { name: /Cari seçimini kaldır/ }));
    expect(await screen.findByText('Bir cari hesap seçin', {}, T)).toBeTruthy();
    expect(grid()).toBeNull();
    expect(document.querySelector('.list-template-indicators')).toBeNull();
    expect(document.querySelector(".list-workspace-report-totals")).toBeNull();
    expect(statements()).toHaveLength(1);
    expect(calls.every((call) => call.method === 'GET')).toBe(true);
  });

  it('keeps a separately published company design and its original inline picker unchanged', async () => {
    setup(undefined, 'override');
    expect(await screen.findByRole('combobox', { name: 'Cari' }, T)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Cari$/ })).toBeNull();
    expect(screen.getByText('Ekstreyi görmek için yukarıdan bir cari hesap seçin.')).toBeTruthy();
    expect(document.querySelector('[data-ledger-standard]')).toBeNull();
    expect(document.querySelector('.customer-ledger-empty-list')).toBeNull();
    expect(statements()).toEqual([]);
  });

  it('shows the B/A columns and keeps reversal movements without dedicated status columns', async () => {
    setup(C1);
    await waitFor(() => expect(statements()).toHaveLength(1), T);
    await screen.findByText('Satış faturası SF-2026-0012', {}, T);
    expect(document.querySelector('.list-template-indicators')).toBeNull();
    const table = grid();
    for (const label of ['Borç', 'Alacak', 'Bakiye']) expect(within(table).getAllByText(label).length).toBeGreaterThan(0);
    expect(within(table).queryByRole('columnheader', { name: 'Ters kayıt' })).toBeNull();
    expect(within(table).queryByRole('columnheader', { name: 'Ters çevrildi' })).toBeNull();
    expect(within(table).getByText('Ters kayıt')).toBeTruthy();
    const summary = screen.getByRole('region', { name: 'Dönem toplamları' });
    expect(summary.previousElementSibling).toBe(grid().querySelector('table'));
    expect([...summary.querySelectorAll('dd')].map((node) => node.textContent)).toEqual(['210.000,00 TRY', '35.758,00 TRY', '186.242,00 B TRY']);
    expect(document.querySelector('.tenant-page-grid-totals, .list-workspace-report-totals')).toBeNull();
    // Bakiye B/A birimiyle çizilir (balanceSide).
    expect(table.textContent).toMatch(/162\.000,00\s*B/);
    expect(document.querySelector('.list-v2-count')).toBeNull();
    expect(screen.getByText('Kayıtları göster 1–4 / Toplam 4')).toBeTruthy();
  });

  it('a line with a document draws one Belgeye git › that opens modern invoice detail in a new tab; a manual line draws none', async () => {
    const opened: WorkspaceOpenRequest[] = [];
    const listen = (event: Event) => opened.push((event as CustomEvent<WorkspaceOpenRequest>).detail);
    window.addEventListener(OPEN_PAGE_EVENT, listen);
    try {
      setup(C1);
      const invoiceCell = await screen.findByText('Satış faturası SF-2026-0012', {}, T);
      const row = (node: HTMLElement) => node.closest('tr') as HTMLElement;
      const invoice = row(invoiceCell);
      const collection = row(screen.getByText('Tahsilat TH-2026-0004'));
      const manual = row(screen.getByText('Elle hareket · avans'));
      expect(within(invoice).getByRole('button', { name: 'Satır işlemleri' })).toBeTruthy();
      expect(within(manual).queryByRole('button', { name: 'Satır işlemleri' })).toBeNull();
      expect(within(collection).getByText('Tahsilat')).toBeTruthy();
      fireEvent.click(within(collection).getByRole('button', { name: 'Satır işlemleri' }));
      fireEvent.click(screen.getByRole('menuitem', { name: /^Belgeye git\s*[>\u203a\u00bb]$/ }));
      await waitFor(() => expect(opened).toHaveLength(1), T);
      expect(opened[0]).toMatchObject({ page: 'sales-invoice-view', params: { id: 'si1', tab: 'transactions' }, replace: false });
    } finally {
      window.removeEventListener(OPEN_PAGE_EVENT, listen);
    }
  });

  it('opens the same document from a purchase invoice or supplier payment number and leaves unlinked numbers as plain text', async () => {
    purchaseDocuments = true;
    const opened: WorkspaceOpenRequest[] = [];
    const listen = (event: Event) => opened.push((event as CustomEvent<WorkspaceOpenRequest>).detail);
    window.addEventListener(OPEN_PAGE_EVENT, listen);
    try {
      setup(C1);
      const invoice = await screen.findByRole('button', { name: 'Belgeye git: QA-APM-0001' }, T);
      const payment = screen.getByRole('button', { name: 'Belgeye git: QA-PAY-0001' });
      const missing = screen.getByText('QA-UNLINKED');
      expect(missing.closest('button')).toBeNull();
      fireEvent.click(within(missing.closest('tr') as HTMLElement).getByRole('button', { name: 'Satır işlemleri' }));
      expect(screen.getByRole('menuitem', { name: /^Belgeye git\s*[>\u203a\u00bb]$/ }).hasAttribute('disabled')).toBe(true);
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
      fireEvent.click(invoice);
      fireEvent.click(payment);
      const standalone = screen.getByRole('button', { name: 'Belgeye git: QA-FREE-0001' });
      expect(screen.getByText('QA-FREE-DENIED').closest('button')).toBeNull();
      fireEvent.click(standalone);
      await waitFor(() => expect(opened).toHaveLength(3), T);
      expect(opened[2]).toMatchObject({ page: 'supplier-payment-view', params: { id: 'free-payment-fixture' }, replace: false });
      for (const request of opened.slice(0, 2)) expect(request).toMatchObject({
        page: 'purchase-invoice-view', params: { id: 'purchase-fixture' }, replace: false,
      });
      expect(calls.every(({method}) => method === 'GET')).toBe(true);
    } finally {
      window.removeEventListener(OPEN_PAGE_EVENT, listen);
    }
  });

  it('the period is the two date inputs only (no Bu ay / Son 3 ay chips); changing one re-runs the statement', async () => {
    setup(C1);
    await waitFor(() => expect(statements()).toHaveLength(1), T);
    await screen.findByText('Satış faturası SF-2026-0012', {}, T);
    for (const name of ['Bu ay', 'Son 3 ay', 'Yıl başından']) expect(screen.queryByRole('button', { name })).toBeNull();
    const dates = pageDateScope();
    fireEvent.change(input('baslangic'), { target: { value: dates.ayBasi } });
    await waitFor(() => expect(statements().map((call) => range(call.url))).toContainEqual([dates.ayBasi, today()]), T);
    expect(input('baslangic').value).toBe(dates.ayBasi);
  });

  it('warns when the end date is before the start date and when a foreign currency movement exists', async () => {
    foreign = true;
    setup(C1);
    await screen.findByText('Farklı dövizli hareket var', {}, T);
    expect(screen.queryByText('Tarih aralığı geçersiz')).toBeNull();
    fireEvent.change(input('baslangic'), { target: { value: '2026-05-01' } });
    fireEvent.change(input('bitis'), { target: { value: '2026-04-01' } });
    expect(await screen.findByText('Tarih aralığı geçersiz', {}, T)).toBeTruthy();
  });
});
