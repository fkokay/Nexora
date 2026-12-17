import { openListRowMenu } from './listRowMenu';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { CommandProvider } from '../commands/CommandProvider';
import { ConfirmDialogHost } from '../confirmDialog';
import { KeepAliveViews } from '../WorkspaceComponents';
import TenantCustomPage from '../TenantCustomPage';
import { OPEN_PAGE_EVENT, RECORDS_DELETED_EVENT, setPageParams, type RecordsDeletedDetail, type WorkspaceOpenRequest } from '../pageNavigation';
import catalog from './customersOperations.fixture.json';
import { shellCommand } from './shellCommand';

// "Cari Hesaplar" standart tanımı (customers.json) gerçek çalışma zamanıyla çizilir; API sahte yanıtlar döner.

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));

type Definition = { schemaVersion: number; components: { id: string; type: string; props?: Record<string, unknown> }[]; queries: { id: string; operation: string }[] };
const KEY = 'customers';
const standard = JSON.parse(readFileSync(resolve(process.cwd(), `../../src/Hosts/AIERP.Api/SystemPages/Standards/${KEY}.json`), 'utf8')) as { title: string; definition: Definition };

const C1 = '22222222-0000-0000-0000-000000000001';
const C2 = '22222222-0000-0000-0000-000000000002';
const jwt = (role: string, tenantId?: string) => `x.${btoa(JSON.stringify({ sub: 'u1', role, tenant_id: tenantId })).replace(/=+$/, '')}.y`;

const customer = (id: string, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, code, name, type: 'Both', taxNumber: '1234567890', isActive: true, createdAt: '2026-01-01T00:00:00Z', rowVersion: `rv-${code}`,
  groupId: null, groupName: 'Bayiler', currencyCode: 'TRY', riskLimit: 250000, paymentTermDays: 30, identityNumber: null, taxOffice: 'Konya VD',
  parentCompanyId: null, parentCompanyName: null, subsidiaryCount: 0, customFields: {}, isEInvoiceRegistered: true, eInvoiceRecipientAlias: null,
  phone: '0 332 000 00 00', email: 'info@ornek.test', website: null, contactName: 'Ali Veli', contactPhone: null, contactEmail: null,
  priceListCode: null, receivableAccountCode: '120.01', payableAccountCode: null, bankName: null, bankBranchCode: null, iban: null, ...extra,
});
let extraRows: ReturnType<typeof customer>[] = [];
const rows = () => [customer(C1, 'C-1001', 'FATİH KOKAY'), customer(C2, 'C-1002', 'ÖRNEK TEKSTİL', { type: 'Supplier', currencyCode: 'EUR', taxNumber: null }), ...extraRows];

type Call = { url: string; method: string; body?: string };
let calls: Call[] = [];
let pendingListRead: Promise<void> | null = null;
let deleteConflicts = new Set<string>();
let navigations: WorkspaceOpenRequest[] = [];
const onNavigate = (event: Event) => { navigations.push((event as CustomEvent<WorkspaceOpenRequest>).detail); };
// Silinen kayıt olayları: çalışma alanı bu kayıtların kart sekmelerini kapatır.
let deletions: RecordsDeletedDetail[] = [];
const onDeleted = (event: Event) => { deletions.push((event as CustomEvent<RecordsDeletedDetail>).detail); };

function respond(url: string, method: string): unknown {
  const [path] = url.split('?');
  if (method === 'GET') {
    if (path === '/api/customers') return { items: rows(), page: 1, pageSize: 25, totalCount: 2 };
    if (path === '/api/customers/counts') {
      return { totalCount: 128, activeCount: 121, inactiveCount: 7, customerCount: 80, supplierCount: 31, bothCount: 17, dealerCount: 0,
        employeeCount: 0, eInvoiceRegisteredCount: 14, riskLimitDefinedCount: 9 };
    }
    const one = /^\/api\/customers\/([^/]+)$/.exec(path);
    if (one) {
      const row = rows().find((item) => item.id === one[1])!;
      return { ...row, defaultAddressId: 'a1', defaultAddressLabel: 'Merkez', defaultAddressLine: 'Feritpaşa Mah.', defaultAddressCity: 'Konya',
        defaultAddressDistrict: 'Selçuklu', defaultAddressPostalCode: '42000', defaultAddressCountryCode: 'TR', defaultAddressLatitude: null, defaultAddressLongitude: null };
    }
    if (/^\/api\/customers\/[^/]+\/balance$/.test(path)) {
      return { currencyCode: 'TRY', balance: 186242, balanceSide: 'Debit', riskLimit: 250000, balanceAmount: 186242, balanceSideCode: 'B', limitUsagePercent: 74.5 };
    }
  } else if (method === 'PUT' && /^\/api\/customers\/[^/]+$/.test(path)) {
    return rows()[0];
  } else if (method === 'DELETE' && /^\/api\/customers\/[^/]+$/.test(path)) {
    const id = path.split('/').at(-1)!;
    if (deleteConflicts.has(id)) {
      throw Object.assign(new Error('Conflict'), { status: 409, serverError: 'İlişkili kayıt bulunan cari kart silinemez; bunun yerine pasife alın.' });
    }
    return null;
  }
  throw new Error(`unexpected ${method} ${url}`);
}

function setup(role = 'TenantAdmin', operations: unknown = catalog, source: 'standard' | 'override' = 'standard', tenantId?: string) {
  api.mockImplementation(async (endpoint: string, _token: string, init?: RequestInit) => {
    if (endpoint === `/api/system-pages/${KEY}/published`) {
      return { id: 'sp', code: `@${KEY}`, name: standard.title, description: null, revision: 1, forms: [], rights: { view: true, insert: true, update: true, delete: true },
        screenKey: KEY, source, standardVersion: 1, definitionJson: JSON.stringify(standard.definition) };
    }
    if (endpoint === '/api/custom-pages/erp-operations') return operations;
    const method = init?.method ?? 'GET';
    calls.push({ url: endpoint, method, body: typeof init?.body === 'string' ? init.body : undefined });
    if (method === "GET" && endpoint.split("?")[0] === "/api/customers" && pendingListRead) await pendingListRead;
    return respond(endpoint, method);
  });
  return render(
    <CommandProvider>
      <ActionBar locale="tr" />
      <KeepAliveViews activeKey="v" openKeys={['v']}><TenantCustomPage systemScreenKey={KEY} token={jwt(role, tenantId)} onOpenLegacy={() => {}} /></KeepAliveViews>
      <ConfirmDialogHost />
    </CommandProvider>,
  );
}

const T = { timeout: 10000 };
// Liste kalıbı: komutlar kabuğun "İşlemler" çubuğundadır; "⋯" = "Diğer işlemler".
const command = (id: string) => {
  const shell = screen.getByRole('toolbar', { name: 'İşlemler' });
  return (id === 'more' ? within(shell).getByRole('button', { name: 'Diğer işlemler' }) : shell.querySelector<HTMLElement>(`[data-command="${id}"]`))!;
};
const ready = (id: string) => waitFor(() => expect(command(id).getAttribute('aria-disabled')).not.toBe('true'), T);
const gets = (path: string) => calls.filter((call) => call.method === 'GET' && call.url.split('?')[0] === path);
const writes = () => calls.filter((call) => call.method !== 'GET');
const gridRows = () => Array.from(document.querySelectorAll<HTMLElement>('.tenant-page-data-grid tbody tr'));
const query = (url: string) => new URLSearchParams(url.split('?')[1] ?? '');
const menuItem = async (name: RegExp) => {
  return shellCommand(name, () => fireEvent.click(command('more')));
};
const closeMenu = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
const menuNames = async () => {
  fireEvent.click(command('more'));
  await screen.findAllByRole('menuitem', {}, T);
  const names = screen.queryAllByRole('menuitem').map((item) => item.textContent?.trim() ?? '');
  closeMenu();
  return names;
};
const select = async (name: string, id: string) => {
  fireEvent.click(await screen.findByText(name, { selector: '.tenant-page-data-grid td' }, T));
  await waitFor(() => expect(gets(`/api/customers/${id}`).length).toBeGreaterThan(0), T);
  await ready('open');
};

beforeEach(() => {
  calls = []; navigations = []; deletions = []; pendingListRead = null; extraRows = []; deleteConflicts = new Set(); api.mockReset(); localStorage.clear();
  window.addEventListener(OPEN_PAGE_EVENT, onNavigate);
  window.addEventListener(RECORDS_DELETED_EVENT, onDeleted);
});
afterEach(() => {
  for (let open = screen.queryByRole('alertdialog'); open; open = screen.queryByRole('alertdialog')) fireEvent.click(within(open).getAllByRole('button')[0]);
  cleanup();
  window.removeEventListener(OPEN_PAGE_EVENT, onNavigate);
  window.removeEventListener(RECORDS_DELETED_EVENT, onDeleted);
  for (const page of ['customer-create', 'customer-ledger', 'sales-order-document', 'sales-invoices']) setPageParams(page, {});
});

describe('Cari Hesaplar standart tanımı', { timeout: 30000 }, () => {
  it.each([undefined, 'customer-ledger-totals-v10'])('retains the balance column privacy preference for a saved %s profile', async (marker) => {
    const gridKey = 'nexora.grid.user.v1:' + JSON.stringify([JSON.stringify(['tenant-cari', 'u1']), 'custom-page.@customers.liste']);
    localStorage.setItem(gridKey, JSON.stringify({ hiddenSet: true, hidden: [2, 6], hiddenDefaultsKey: marker }));
    setup('TenantAdmin', catalog, 'standard', 'tenant-cari');
    await screen.findByText('FATİH KOKAY', { selector: '.tenant-page-data-grid td' }, T);
    fireEvent.click(screen.getByLabelText('Görünüm ayarları', { selector: 'summary' }));
    const checked = (label: string) => (screen.getByRole('checkbox', { name: label }) as HTMLInputElement).checked;
    expect(checked('Cari Bakiye')).toBe(Boolean(marker));
    expect(checked('Cari Borç')).toBe(Boolean(marker));
    expect(checked('Cari Alacak')).toBe(Boolean(marker));
    expect(checked('Ana firma')).toBe(false);
    expect(checked('Oluşturulma tarihi')).toBe(false);
    expect(writes()).toEqual([]);
  });

  it('uses only operations from the catalog fixture', () => {
    const names = new Set(catalog.operations.map((operation) => operation.name));
    expect(standard.definition.queries.filter((item) => !names.has(item.operation))).toEqual([]);
  });

  it.each(['standard', 'override'] as const)('uses flat heading and filter styling only for standard customer lists (%s)', async (source) => {
    setup('TenantAdmin', catalog, source);
    await screen.findByRole('heading', { name: /^Cari Hesaplar$/ }, T);
    const page = document.querySelector('main.tenant-custom-page');
    expect(page?.getAttribute('data-flat-standard-list')).toBe(source === 'standard' ? KEY : null);
    expect(page?.querySelector('.list-template-filters > .tenant-page-filter-bar')).toBeTruthy();
    expect(page?.querySelectorAll('.list-template-indicators > article')).toHaveLength(source === 'standard' ? 0 : 4);
  });

  it('routes all five supplier documents and keeps sales actions exclusive to the appropriate parties', async () => {
    const retail = '22222222-0000-0000-0000-000000000003';
    extraRows = [customer(retail, 'C-1003', 'Ada Perakende', { type: 'Customer' })];
    setup();
    await screen.findByText('Ada Perakende', { selector: '.tenant-page-data-grid td' }, T);
    expect(await menuNames()).not.toContain('Sat\u0131nalma teklifi');
    await select('\u00d6RNEK TEKST\u0130L', C2);
    const supplier = await menuNames();
    const purchaseActions = [
      ['Satınalma talebi', 'purchase-request-create', {}],
      ['Satınalma teklifi', 'sales-purchase-quotes', { quoteSupplierId: C2 }],
      ['Satınalma siparişi', 'purchase-order-document', { createSupplierId: C2 }],
      ['Satınalma irsaliyesi', 'sales-purchase-delivery-notes', { deliverySupplierId: C2 }],
      ['Satınalma faturası', 'purchase-invoice-document', { createSupplierId: C2 }],
    ] as const;
    expect(supplier).toEqual(expect.arrayContaining(purchaseActions.map(([label]) => label)));
    expect(supplier).not.toContain('Sat\u0131\u015f teklifi');
    expect(supplier).not.toContain('Yeni sipari\u015f');
    for (const [label, page, params] of purchaseActions) {
      fireEvent.click(await menuItem(new RegExp('^' + label + '$')));
      await waitFor(() => expect(navigations.at(-1)).toMatchObject({ page, params }), T);
    }
    await select('Ada Perakende', retail);
    const buyer = await menuNames();
    expect(buyer).toContain('Sat\u0131\u015f teklifi');
    expect(buyer.filter((label) => label.startsWith('Satınalma'))).toEqual([]);
    fireEvent.click(await menuItem(/^Sat\u0131\u015f teklifi$/));
    await waitFor(() => expect(navigations.at(-1)).toMatchObject({ page: 'sales-quote-create', params: { customerId: retail } }), T);
    await select('FAT\u0130H KOKAY', C1);
    expect(await menuNames()).toEqual(expect.arrayContaining([...purchaseActions.map(([label]) => label), 'Satış teklifi']));
    expect(writes()).toEqual([]);
  });

  it('offers the proper quote from the row menu even when a different account is selected', async () => {
    setup();
    await select('FAT\u0130H KOKAY', C1);
    const row = (await screen.findByText('\u00d6RNEK TEKST\u0130L', { selector: '.tenant-page-data-grid td' }, T)).closest('tr')!;
    const menu = openListRowMenu(row);
    expect(menu.queryByRole('menuitem', { name: 'Satış' })).toBeNull();
    const purchase = menu.getByRole('menuitem', { name: 'Satınalma' });
    expect(purchase.getAttribute('aria-expanded')).toBe('false');
    expect(menu.queryByRole('menuitem', { name: 'Satınalma talebi' })).toBeNull();
    fireEvent.click(purchase);
    expect(within(menu.getByRole('menu', { name: 'Satınalma' })).getAllByRole('menuitem').map(item => item.textContent))
      .toEqual(['Satınalma talebi', 'Satınalma teklifi', 'Satınalma siparişi', 'Satınalma irsaliyesi', 'Satınalma faturası']);
    expect(menu.getByRole('menuitem', { name: 'Satınalma talebi' })).toBeTruthy();
    expect(menu.getByRole('menuitem', { name: 'Satınalma siparişi' })).toBeTruthy();
    expect(menu.getByRole('menuitem', { name: 'Satınalma faturası' })).toBeTruthy();
    fireEvent.click(menu.getByRole('menuitem', { name: 'Satınalma irsaliyesi' }));
    await waitFor(() => expect(navigations.at(-1)).toMatchObject({ page: 'sales-purchase-delivery-notes', params: { deliverySupplierId: C2 } }), T);
    expect(writes()).toEqual([]);
  });

  it('groups row actions and passes the clicked sales account to all five destinations', async () => {
    const buyer = '22222222-0000-0000-0000-000000000003';
    extraRows = [customer(buyer, 'C-1003', 'Ada Perakende', { type: 'Customer' })];
    setup();
    await select('ÖRNEK TEKSTİL', C2);
    const row = (await screen.findByText('Ada Perakende', { selector: '.tenant-page-data-grid td' }, T)).closest('tr')!;
    const routes = [
      ['Satış talebi', 'sales-customer-request-create'],
      ['Satış teklifi', 'sales-quote-create'],
      ['Satış siparişi', 'sales-order-document'],
      ['Satış irsaliyesi', 'sales-delivery-create'],
      ['Satış faturası', 'sales-invoice-document'],
    ] as const;
    for (const [name, page] of routes) {
      const menu = openListRowMenu(row);
      expect(menu.queryByText('Cari kart', { exact: true })).toBeNull();
      expect(menu.getByRole('menuitem', { name: 'Cari Hesap Hareketleri' })).toBeTruthy();
      expect(menu.queryByRole('group', { name: 'Satınalma' })).toBeNull();
      expect(menu.getByRole('group', { name: 'Silme' })).toBeTruthy();
      const salesTrigger = menu.getByRole('menuitem', { name: 'Satış' });
      expect(salesTrigger.getAttribute('aria-expanded')).toBe('false');
      expect(menu.queryByRole('menuitem', { name })).toBeNull();
      fireEvent.click(salesTrigger);
      const sales = within(menu.getByRole('menu', { name: 'Satış' }));
      expect(sales.getAllByRole('menuitem').map(item => item.textContent)).toEqual(routes.map(([label]) => label));
      fireEvent.click(sales.getByRole('menuitem', { name }));
      await waitFor(() => expect(navigations.at(-1)).toMatchObject({ page, params: { customerId: buyer } }), T);
    }
    const buyerMenu = openListRowMenu(row);
    fireEvent.click(buyerMenu.getByRole('menuitem', { name: 'Tahsilat' }));
    fireEvent.click(within(buyerMenu.getByRole('menu', { name: 'Tahsilat' })).getByRole('menuitem', { name: 'Serbest Tahsilat' }));
    await waitFor(() => expect(navigations.at(-1)).toMatchObject({ page: 'customer-free-receipt', params: { customerId: buyer } }), T);
    fireEvent.click(openListRowMenu(row).getByRole('menuitem', { name: 'Cari Hesap Hareketleri' }));
    await waitFor(() => expect(navigations.at(-1)).toMatchObject({ page: 'customer-ledger', params: { customerId: buyer } }), T);
    const supplier = (await screen.findByText('ÖRNEK TEKSTİL', { selector: '.tenant-page-data-grid td' }, T)).closest('tr')!;
    const supplierMenu = openListRowMenu(supplier);
    expect(supplierMenu.getByRole('group', { name: 'Tahsilat' })).toBeTruthy();
    expect(supplierMenu.getByRole('group', { name: 'Satınalma' })).toBeTruthy();
    expect(supplierMenu.queryByRole('group', { name: 'Satış' })).toBeNull();
    expect(writes()).toEqual([]);
  });

  it('opens standalone payment for any active clicked customer, supplier or mixed party', async () => {
    const buyer = '22222222-0000-0000-0000-000000000003';
    const inactive = '22222222-0000-0000-0000-000000000004';
    extraRows = [customer(buyer, 'C-1003', 'Ada Perakende', { type: 'Customer' }),
      customer(inactive, 'C-1004', 'Pasif Tedarik', { type: 'Supplier', isActive: false })];
    setup();
    await select('Ada Perakende', buyer);
    for (const [label, id] of [['ÖRNEK TEKSTİL', C2], ['FATİH KOKAY', C1], ['Ada Perakende', buyer]] as const) {
      const row = (await screen.findByText(label, { selector: '.tenant-page-data-grid td' }, T)).closest('tr')!;
      const menu = openListRowMenu(row);
      fireEvent.click(menu.getByRole('menuitem', { name: 'Ödeme' }));
      fireEvent.click(within(menu.getByRole('menu', { name: 'Ödeme' })).getByRole('menuitem', { name: 'Serbest Ödeme' }));
      await waitFor(() => expect(navigations.at(-1)).toMatchObject({ page: 'supplier-free-payment', params: { supplierId: id } }), T);
    }
    for (const label of ['Pasif Tedarik']) {
      const row = (await screen.findByText(label, { selector: '.tenant-page-data-grid td' }, T)).closest('tr')!;
      const menu = openListRowMenu(row);
      expect(menu.queryByRole('group', { name: 'Ödeme' })).toBeNull();
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    }
    expect(writes()).toEqual([]);
  });

  it('combines the separate sidebar code/title and header search, then resets both with type and status', async () => {
    setup();
    await waitFor(() => expect(gets('/api/customers')).not.toHaveLength(0), T);
    const panel = screen.getByRole('complementary', { name: 'Filtre paneli' });
    const toggle = screen.getByRole('button', { name: 'Filtre paneli' });
    expect(toggle.querySelector('.nx-filter-count-badge')).toBeNull();
    expect(within(screen.getByRole('group', { name: 'Kayıt işlemleri' })).getByRole('button', { name: 'Yeni' })).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Diğer araçlar' })).getByRole('button', { name: 'Excel' })).toBeTruthy();
    const scoped = within(panel).getByRole('textbox', { name: 'Cari kodu veya ünvan' });
    const heading = screen.getByPlaceholderText('Cari kodu, unvanı veya vergi no ile ara');
    expect(panel.contains(heading)).toBe(false);
    expect(scoped.compareDocumentPosition(within(panel).getByRole('combobox', { name: 'Cari türü' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.change(scoped, { target: { value: '  İleri  ' } });
    fireEvent.change(heading, { target: { value: '1200100022' } });
    fireEvent.click(within(panel).getByRole('combobox', { name: 'Cari türü' }));
    fireEvent.click(screen.getByRole('option', { name: 'Tedarikçi' }));
    fireEvent.click(within(panel).getByRole('combobox', { name: 'Durum' }));
    fireEvent.click(screen.getByRole('option', { name: 'Aktif' }));
    await waitFor(() => {
      const params = query(gets('/api/customers').at(-1)!.url);
      expect(Object.fromEntries(params)).toMatchObject({ q: '1200100022', codeOrName: 'İleri', type: 'Supplier', status: 'Active', page: '1' });
    }, T);
    expect(toggle.querySelector('.nx-filter-count-badge')?.textContent).toBe('3');
    expect(toggle.getAttribute('aria-description')).toBe('3 etkin filtre');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.querySelector('.nx-filter-count-badge')?.textContent).toBe('3');
    fireEvent.click(toggle);
    fireEvent.click(within(panel).getByRole('button', { name: 'Sıfırla' }));
    await waitFor(() => {
      const params = query(gets('/api/customers').at(-1)!.url);
      expect(Object.fromEntries(params)).toEqual({ page: '1', pageSize: '25', includeLedgerTotals: 'true' });
    }, T);
    expect((scoped as HTMLInputElement).value).toBe('');
    expect((heading as HTMLInputElement).value).toBe('');
    expect(toggle.querySelector('.nx-filter-count-badge')).toBeNull();
    expect(writes()).toHaveLength(0);
  });

  it('docks the filters next to the standard grid and keeps the heading search bound to the server', async () => {
    setup();
    const search = await screen.findByRole('searchbox', { name: 'Cari ara' }, T);
    expect(search.closest('header')).toBeTruthy();
    const panel = screen.getByRole('complementary', { name: 'Filtre paneli' });
    const toggle = screen.getByRole('button', { name: 'Filtre paneli' });
    expect(within(panel).queryByRole('button', { name: 'Filtre panelini kapat' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Filtre paneli' })).toHaveLength(1);
    expect(panel.closest('.list-workspace')?.querySelector('[role="toolbar"]')).toBeTruthy();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(panel.hidden).toBe(true);
    fireEvent.click(toggle);
    const status = within(panel).getByRole('combobox', { name: 'Durum' });
    expect(status.getAttribute('data-placeholder')).toBe('true');
    expect(status.textContent).toBe('Tümü');
    fireEvent.keyDown(status, { key: 'ArrowDown' });
    const options = screen.getByRole('listbox', { name: 'Durum' });
    expect(within(options).queryByRole('option', { name: 'Tümü' })).toBeNull();
    expect(within(options).getByRole('option', { name: 'Aktif' })).toBeTruthy();
    expect(within(options).getByRole('option', { name: 'Pasif' })).toBeTruthy();
    fireEvent.keyDown(status, { key: 'Escape' });
    expect(status.getAttribute('aria-expanded')).toBe('false');
    expect(status.textContent).toBe('Tümü');
    fireEvent.click(status);
    fireEvent.click(within(screen.getByRole('listbox', { name: 'Durum' })).getByRole('option', { name: 'Aktif' }));
    expect(status.getAttribute('data-placeholder')).toBeNull();
    expect(status.textContent).toBe('Aktif');
    expect(within(panel).queryByRole('button', { name: 'Temizle' })).toBeNull();
    expect(within(panel).queryByRole('group', { name: 'Etkin süzgeçler' })).toBeNull();
    await waitFor(() => expect(gets('/api/customers').some(({ url }) => query(url).get('status') === 'Active')).toBe(true), T);
    fireEvent.click(within(panel).getByRole('button', { name: 'Durum seçimini temizle' }));
    expect(status.getAttribute('data-placeholder')).toBe('true');
    fireEvent.change(search, { target: { value: 'tekstil' } });
    await waitFor(() => expect(gets('/api/customers').some(({ url }) => query(url).get('q') === 'tekstil')).toBe(true), T);
    fireEvent.change(search, { target: { value: '' } });
    expect((search as HTMLInputElement).value).toBe('');
    expect(writes()).toHaveLength(0);
  });

  it('keeps the same grid surface while the initial and refresh requests load', async () => {
    let finishInitial!: () => void;
    pendingListRead = new Promise<void>((resolve) => { finishInitial = resolve; });
    setup();
    const surface = () => document.querySelector('.list-workspace-data-surface');
    try {
      await waitFor(() => expect(surface()?.getAttribute('aria-busy')).toBe('true'), T);
      expect(surface()?.querySelector('.list-workspace-grid-blocker')?.getAttribute('data-initial')).toBe('true');
      expect(surface()?.querySelector('.list-workspace-grid-spinner')).toBeTruthy();
    } finally {
      finishInitial();
      pendingListRead = null;
    }
    await screen.findByText('FATİH KOKAY', { selector: '.tenant-page-data-grid td' }, T);
    const existing = surface();
    const pager = screen.getByRole('navigation', { name: 'Sayfalama' });
    const refresh = within(pager).getByRole('button', { name: 'Yenile' });
    let finishRefresh!: () => void;
    pendingListRead = new Promise<void>((resolve) => { finishRefresh = resolve; });
    try {
      fireEvent.click(refresh);
      await waitFor(() => expect(surface()?.getAttribute('aria-busy')).toBe('true'), T);
      expect(surface()).toBe(existing);
      expect(surface()?.textContent).toContain('FATİH KOKAY');
      expect(surface()?.querySelector('.tenant-page-data-grid-wrap')?.hasAttribute('inert')).toBe(true);
      expect(surface()?.querySelector('.list-workspace-grid-spinner')).toBeNull();
      expect(refresh.querySelector('.list-workspace-refresh-spinning')).toBeTruthy();
      expect((refresh as HTMLButtonElement).disabled).toBe(true);
    } finally {
      finishRefresh();
      pendingListRead = null;
    }
    await waitFor(() => expect(surface()?.getAttribute('aria-busy')).toBe('false'), T);
    expect(surface()?.querySelector('.list-workspace-grid-blocker')).toBeNull();
    expect(writes()).toHaveLength(0);
  });

  it('changes page size, opens footer settings, and toggles grid presentation without a write', async () => {
    setup();
    await screen.findByText('FATİH KOKAY', { selector: '.tenant-page-data-grid td' }, T);
    expect(document.querySelector('.list-workspace-results .advanced-grid > .advanced-grid-toolbar')).toBeNull();
    expect(document.querySelector('header .list-v2-count')).toBeNull();
    const commands = screen.getByRole('toolbar', { name: 'İşlemler' });
    expect(within(commands).getByRole('button', { name: 'Görüntüle' }).querySelector('svg.lucide-eye')).toBeTruthy();
    const actionsHeader = screen.getByRole('columnheader', { name: 'İşlemler' });
    expect(actionsHeader.textContent).toBe('');
    expect(within(actionsHeader).queryByRole('button')).toBeNull();
    expect(gridRows()[0].querySelector('.tenant-page-row-actions button')).toBeTruthy();
    const paging = screen.getByRole('navigation', { name: 'Sayfalama' });
    const refresh = within(paging).getByRole('button', { name: 'Yenile' });
    expect(within(screen.getByRole('toolbar', { name: 'İşlemler' })).queryByRole('button', { name: 'Yenile' })).toBeNull();
    const callsBeforeRefresh = gets('/api/customers').length;
    fireEvent.click(refresh);
    await waitFor(() => expect(gets('/api/customers').length).toBeGreaterThan(callsBeforeRefresh), T);
    expect(screen.getByText('Kayıtları göster 1–2 / Toplam 2')).toBeTruthy();
    const size = screen.getByRole('combobox', { name: 'Sayfa başına' });
    fireEvent.change(size, { target: { value: '50' } });
    await waitFor(() => expect(gets('/api/customers').some(({ url }) => query(url).get('pageSize') === '50' && query(url).get('page') === '1')).toBe(true), T);
    const details = document.querySelector<HTMLDetailsElement>('.list-workspace-pager .list-workspace-settings-menu')!;
    expect(details).toBeTruthy();
    fireEvent.click(details.querySelector('summary')!);
    expect(details.open).toBe(true);
    expect(within(details).getByRole('group', { name: 'Görünen sütunlar' })).toBeTruthy();
    expect(within(details).queryByRole('spinbutton', { name: /Döviz sütun genişliği/ })).toBeNull();
    expect(within(details).getByRole('button', { name: 'Sütunları ayarla' })).toBeTruthy();
    fireEvent.click(within(details).getByRole('button', { name: 'Elle düzenle' }));
    expect(within(details).getByRole('spinbutton', { name: /Döviz sütun genişliği/ })).toBeTruthy();
    fireEvent.change(within(details).getByRole('combobox', { name: 'Ünvan pin' }), { target: { value: 'left' } });
    const pinned = gridRows()[0].querySelector<HTMLElement>('td.advanced-grid-pinned')!;
    expect(pinned.style.position).toBe('sticky');
    // No inline solid surface may mask the workspace stripe or hover tint, even in a pinned column.
    expect(pinned.style.background).toBe('');
    expect(within(details).queryByText('Tablo araçları')).toBeNull();
    expect(within(details).queryByRole('button', { name: 'CSV' })).toBeNull();
    expect(within(details).queryByRole('button', { name: 'Pivot görünümü' })).toBeNull();
    expect(within(screen.getByRole('toolbar', { name: 'İşlemler' })).getByRole('button', { name: /^Excel$/ })).toBeTruthy();
    fireEvent.click(within(details).getByRole('button', { name: 'Görünüme dön' }));
    const stripes = within(details).getByRole('switch', { name: 'Çizgili satırlar' });
    const grid = document.querySelector('.advanced-grid');
    expect(grid?.getAttribute('data-workspace-stripes')).toBe('false');
    fireEvent.click(stripes);
    expect(grid?.getAttribute('data-workspace-stripes')).toBe('true');
    fireEvent.click(stripes);
    expect(grid?.getAttribute('data-workspace-stripes')).toBe('false');
    for (const [name, attribute, value] of [
      ['Izgara çizgileri', 'lines', 'false'],
      ['Dönüşümlü sütunlar', 'columns', 'true'],
      ['Fare üzerine geldiğinde', 'hover', 'false'],
    ]) {
      fireEvent.click(within(details).getByRole('switch', { name }));
      expect(grid?.getAttribute('data-workspace-' + attribute)).toBe(value);
    }
    fireEvent.keyDown(stripes, { key: 'Escape' });
    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(details.querySelector('summary'));
    expect(writes()).toHaveLength(0);
  });

  it('opens the specific row read-only and confirms before deleting the same row', async () => {
    setup();
    await screen.findByText('FATİH KOKAY', { selector: '.tenant-page-data-grid td' }, T);
    const row = gridRows()[1];
    const trigger = within(row).getByRole('button', { name: 'Satır işlemleri' });
    fireEvent.click(trigger);
    const menu = await screen.findByRole('menu', {}, T);
    expect(within(menu).getByRole('menuitem', { name: 'Düzenle' })).toBeTruthy();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Görüntüle' }));
    await waitFor(() => expect(navigations.at(-1)).toMatchObject({ page: 'customer-create', params: { customerId: C2, mode: 'view' } }), T);
    fireEvent.click(trigger);
    fireEvent.click(within(await screen.findByRole('menu', {}, T)).getByRole('menuitem', { name: 'Sil' }));
    const confirmation = await screen.findByRole('alertdialog', {}, T);
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Vazgeç' }));
    expect(writes()).toHaveLength(0);
  });

  it('loads the first page of 25 without summary cards on the standard workspace', async () => {
    setup();
    await screen.findByText('FATİH KOKAY', { selector: '.tenant-page-data-grid td' }, T);
    const list = gets('/api/customers');
    expect(list.length).toBeGreaterThan(0);
    expect(query(list[0].url).get('page')).toBe('1');
    expect(query(list[0].url).get('pageSize')).toBe('25');
    await waitFor(() => expect(gets('/api/customers/counts')).toHaveLength(1), T);
    expect(document.querySelector('.list-template-indicators')).toBeNull();
    // Satır görünümleri: tür ve durum etiketleri.
    expect(screen.getAllByText('Müşteri & Tedarikçi').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Aktif').length).toBeGreaterThan(0);
  });

  it('Aç opens the card standard with customerId; Yeni opens an empty card', async () => {
    setup();
    await select('FATİH KOKAY', C1);
    expect(document.querySelector('.list-workspace-results .list-template-detail')).toBeNull();
    expect(document.querySelector('.list-workspace-results .list-template-list.is-full-width')).toBeTruthy();
    fireEvent.click(command('open'));
    await waitFor(() => expect(navigations).toHaveLength(1), T);
    expect(navigations[0]).toEqual({ page: 'customer-create', params: { customerId: C1 }, replace: false, from: KEY });
    fireEvent.click(command('new'));
    await waitFor(() => expect(navigations).toHaveLength(2), T);
    expect(navigations[1]).toMatchObject({ page: 'customer-create', params: {}, replace: false });
  });

  it('the bar reads Düzenle and Görüntüle; Görüntüle opens the same card read-only (mode=view)', async () => {
    setup();
    await select('FATİH KOKAY', C1);
    expect(command('open').textContent).toBe('Düzenle');
    await ready('view');
    expect(command('view').textContent).toBe('Görüntüle');
    fireEvent.click(command('view'));
    await waitFor(() => expect(navigations).toHaveLength(1), T);
    expect(navigations[0]).toEqual({ page: 'customer-create', params: { customerId: C1, mode: 'view' }, replace: false, from: KEY });
  });

  it('İşlemler opens the sales order and ledger with the selected account', async () => {
    setup();
    await select('FATİH KOKAY', C1);
    fireEvent.click(await menuItem(/Satış siparişi/));
    await waitFor(() => expect(navigations).toHaveLength(1), T);
    expect(navigations[0]).toEqual({ page: 'sales-order-document', params: { customerId: C1 }, replace: false, from: KEY });
    // "Satış faturaları" ve "Adresler" düğmeleri kalktı (faturalar fatura listesinde cari süzgeciyle, adresler kartın Adresler sekmesinde).
    const names = await menuNames();
    expect(names.some((name) => /^Satış faturaları/.test(name))).toBe(false);
    expect(names).not.toContain('Adresler');
    fireEvent.click(await menuItem(/Hesap hareketleri/));
    await waitFor(() => expect(navigations).toHaveLength(2), T);
    expect(navigations[1]).toEqual({ page: 'customer-ledger', params: { customerId: C1 }, replace: false, from: KEY });
  });

  it('does not offer purchase quote creation to non-admin users', async () => {
    setup('TenantUser');
    await select('\u00d6RNEK TEKST\u0130L', C2);
    expect(document.querySelector('.list-workspace-results .list-template-detail')).toBeNull();
    const entries = await menuNames();
    expect(entries).not.toContain('Sat\u0131nalma teklifi');
    expect(entries).not.toContain('Sat\u0131\u015f teklifi');
    expect(entries).toContain('Hesap hareketleri');
  });

  it('confirms an inactive card in the positive tone without writing on cancel', async () => {
    const inactive = '22222222-0000-0000-0000-000000000009';
    extraRows = [customer(inactive, 'C-1009', 'Pasif Tedarikçi', { type: 'Supplier', isActive: false })];
    setup();
    await select('Pasif Tedarikçi', inactive);
    fireEvent.click(await menuItem(/^Etkinleştir$/));
    const dialog = await screen.findByRole('alertdialog', { name: 'Kayıt etkinleştirilsin mi?' }, T);
    expect(dialog.classList.contains('is-success')).toBe(true);
    expect(within(dialog).getByRole('button', { name: 'Etkinleştir' })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));
    expect(writes()).toEqual([]);
  });

  it('Pasife al asks first, then PUTs the source card with isActive false and no address', async () => {
    setup();
    await select('FATİH KOKAY', C1);
    fireEvent.click(await menuItem(/Pasife al/));
    const dialog = await screen.findByRole('alertdialog', {}, T);
    expect(dialog.textContent).toContain('FATİH KOKAY');
    expect(writes()).toEqual([]);
    fireEvent.click(within(dialog).getAllByRole('button').at(-1)!);
    await waitFor(() => expect(writes()).toHaveLength(1), T);
    expect(writes()[0]).toMatchObject({ method: 'PUT', url: `/api/customers/${C1}` });
    const body = JSON.parse(writes()[0].body!);
    expect(body).toMatchObject({ id: C1, code: 'C-1001', name: 'FATİH KOKAY', isActive: false, rowVersion: 'rv-C-1001' });
    expect(body.address).toBeUndefined();
    expect(Object.keys(body).filter((key) => key.includes('.'))).toEqual([]);
  });

  it('preserves the shared sidebar for published overrides', async () => {
    setup('TenantAdmin', catalog, 'override');
    await screen.findByText('FATİH KOKAY', { selector: '.tenant-page-data-grid td' }, T);
    // Liste kalıbı: seçim yokken detay çizilmez; panel düğmesi yok.
    expect(screen.queryByRole('button', { name: 'Detay paneli' })).toBeNull();
    expect(document.querySelector('.list-template-detail')).toBeNull();
    await select('FATİH KOKAY', C1);
    await waitFor(() => expect(gets(`/api/customers/${C1}/balance`).length).toBeGreaterThan(0), T);
    const info = () => document.querySelector('.list-template-detail')?.textContent ?? '';
    await waitFor(() => expect(info()).toContain('1234567890'), T);
    expect(info()).toContain('Vade');
    expect(info()).toContain('0 332 000 00 00');
    const metrics = () => [...document.querySelectorAll('.tenant-page-detail .nx-detail-metric')];
    await waitFor(() => expect(metrics().map((metric) => metric.querySelector('small')?.textContent)).toEqual(['Bakiye']), T);
    expect(metrics()[0].querySelector('b')?.textContent).toBe('186.242,00 TRY');
    expect(metrics()[0].querySelector('.nx-detail-subline')?.textContent).toBe('Borç');
    expect(document.querySelector('.tenant-page-detail .nx-detail-metrics')?.classList.contains('nx-detail-metrics-one')).toBe(true);
    expect(document.querySelector('.tenant-page-detail .nx-detail-subtitle')?.textContent).toBe('C-1001 · Müşteri & Tedarikçi · Bayiler');
    expect(document.querySelector('.tenant-page-detail .tenant-page-button.primary, .tenant-page-detail .tenant-page-button.is-primary')).toBeNull();
    await waitFor(() => expect(document.body.textContent).toContain('Merkez · Feritpaşa Mah. · Selçuklu / Konya'), T);
    const facts = document.querySelector('.tenant-page-detail .nx-detail-facts') as HTMLElement;
    expect(Array.from(facts.querySelectorAll('dt')).map((item) => item.textContent)).toEqual(['Vergi no', 'Vade (gün)', 'Risk limiti', 'Telefon', 'Adres']);
    expect(facts.querySelectorAll(':scope > div')).toHaveLength(5);
    expect(within(facts).getByText('Vade (gün)').nextElementSibling?.textContent).toBe('30');
    expect(document.querySelector('.tenant-page-detail .nx-detail-foot')?.textContent).toContain('Yeni teklif');
    expect(document.querySelector('.tenant-page-detail .nx-detail-foot')?.textContent).toContain('Hesap hareketleri');
    expect(document.querySelector('.tenant-page-detail .nx-detail-foot')?.textContent).toContain('Pasife al');
    // Komutlar `actionIds` sırasındadır: “Pasife al” gezinme düğmelerinden sonra gelir.
    expect([...document.querySelectorAll('.tenant-page-detail .nx-detail-foot button')].map((button) => button.textContent))
      .toEqual(['Yeni teklif', 'Yeni sipariş', 'Yeni irsaliye', 'Yeni fatura', 'Hesap hareketleri', 'Pasife al']);
    fireEvent.click(within(document.querySelector('.tenant-page-detail') as HTMLElement).getByRole('button', { name: 'Detay panelini kapat' }));
    await waitFor(() => expect(document.querySelector('.list-template-detail')).toBeNull(), T);
    await select('FATİH KOKAY', C1);
    await waitFor(() => expect(document.querySelector('.list-template-detail')).not.toBeNull(), T);
    fireEvent.click(within(document.querySelector('.tenant-page-detail') as HTMLElement).getByRole('button', { name: 'Detay panelini kapat' }));
    await waitFor(() => expect(document.querySelector('.list-template-detail')).toBeNull(), T);
    await select('ÖRNEK TEKSTİL', C2);
    const secondFacts = document.querySelector('.tenant-page-detail .nx-detail-facts') as HTMLElement;
    expect(within(secondFacts).getByText('Vergi no').nextElementSibling?.textContent).toBe('—');
  });

  it('sidebar Aç still opens the selected customer card for published overrides', async () => {
    setup('TenantAdmin', catalog, 'override');
    await select('FATİH KOKAY', C1);
    fireEvent.click(within(document.querySelector('.tenant-page-detail') as HTMLElement).getByRole('button', { name: /Aç/ }));
    await waitFor(() => expect(navigations).toHaveLength(1), T);
    expect(navigations[0]).toMatchObject({ page: 'customer-card', params: { id: C1 } });
    fireEvent.keyDown(document.querySelector('.tenant-page-detail') as HTMLElement, { key: 'Enter' });
    await waitFor(() => expect(navigations).toHaveLength(2), T);
    expect(navigations[1]).toMatchObject({ page: 'customer-card', params: { id: C1 } });
  });

  it('Sil asks first, then DELETEs the selected card', async () => {
    setup();
    await select('FATİH KOKAY', C1);
    await ready('delete');
    fireEvent.click(command('delete'));
    const dialog = await screen.findByRole('alertdialog', {}, T);
    // Onay silinecek kartı adlandırır (deleteConfirmText).
    expect(within(dialog).getByRole('heading').textContent).toBe('C-1001 · FATİH KOKAY cari kartı silinsin mi?');
    expect(writes()).toEqual([]);
    fireEvent.click(within(dialog).getAllByRole('button').at(-1)!);
    await waitFor(() => expect(writes()).toEqual([{ url: `/api/customers/${C1}`, method: 'DELETE', body: undefined }]), T);
    // Silinen carinin açık kart sekmesi kapanır (İşlem Çubuğu "Sil": kaydın kendi silmesi; liste sekmesi onu göstermez).
    await waitFor(() => expect(deletions).toEqual([{ ids: [C1], from: KEY, closeSource: true }]), T);
  });

  it('toolbar Sil follows checkbox selection without focusing a record and cancels without writes', async () => {
    setup();
    await screen.findByText('FATİH KOKAY', { selector: '.tenant-page-data-grid td' }, T);
    expect(command('delete').getAttribute('aria-disabled')).toBe('true');
    expect(command('delete').querySelector('.page-shell-selection-count')).toBeNull();
    const all = within(document.querySelector<HTMLElement>('.tenant-page-data-grid thead')!).getByRole('checkbox');
    fireEvent.click(all);
    await ready('delete');
    const count = () => command('delete').querySelector('.page-shell-selection-count')?.textContent;
    expect(count()).toBe('2');
    expect(command('delete').getAttribute('aria-label')).toBe('Sil, 2 seçili kayıt');
    const first = screen.getByText('FATİH KOKAY', { selector: '.tenant-page-data-grid td' }).closest('tr')!;
    fireEvent.click(within(first).getByRole('checkbox'));
    await waitFor(() => expect(count()).toBe('1'), T);
    fireEvent.click(within(first).getByRole('checkbox'));
    await waitFor(() => expect(count()).toBe('2'), T);
    fireEvent.click(command('delete'));
    const dialog = await screen.findByRole('alertdialog', {}, T);
    expect(within(dialog).getByRole('heading').textContent).toBe('Seçilen 2 kayıt silinsin mi?');
    expect(writes()).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));
    expect(writes()).toEqual([]);
    await ready('delete');
    fireEvent.click(all);
    await waitFor(() => expect(command('delete').getAttribute('aria-disabled')).toBe('true'), T);
    expect(count()).toBeUndefined();
  });

  it('toolbar Sil deletes only the checked rows rather than a different focused card', async () => {
    setup();
    await select('ÖRNEK TEKSTİL', C2);
    const checked = screen.getByText('FATİH KOKAY', { selector: '.tenant-page-data-grid td' }).closest('tr')!;
    fireEvent.click(within(checked).getByRole('checkbox'));
    await ready('delete');
    fireEvent.click(command('delete'));
    const dialog = await screen.findByRole('alertdialog', {}, T);
    expect(within(dialog).getByRole('heading').textContent).toBe('Seçilen 1 kayıt silinsin mi?');
    expect(writes()).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sil' }));
    await waitFor(() => expect(writes()).toEqual([{ url: `/api/customers/${C1}`, method: 'DELETE', body: undefined }]), T);
    await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Toplu işlemler' })).toBeNull(), T);
  });

  it('Sil and Seçilenleri sil are disabled when the catalog does not allow cari.sil (not a TenantAdmin)', async () => {
    const denied = { operations: catalog.operations.map((operation) => operation.name === 'cari.sil' ? { ...operation, allowed: false } : operation) };
    setup('TenantUser', denied);
    await select('FATİH KOKAY', C1);
    expect(command('delete').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(within(gridRows()[1]).getByRole('checkbox'));
    expect(command('delete').getAttribute('aria-disabled')).toBe('true');
    const bulk = screen.getByRole('button', { name: 'Seçilenleri sil' }) as HTMLButtonElement;
    expect(bulk.disabled || bulk.getAttribute('aria-disabled') === 'true').toBe(true);
  });

  it('Seçilenleri sil confirms once, deletes each ticked row in turn and reloads the list', async () => {
    setup();
    await screen.findByText('FATİH KOKAY', { selector: '.tenant-page-data-grid td' }, T);
    const listReads = gets('/api/customers').length;
    fireEvent.click(within(gridRows()[0]).getByRole('checkbox'));
    fireEvent.click(within(gridRows()[1]).getByRole('checkbox'));
    fireEvent.click(within(screen.getByRole('toolbar', { name: 'Toplu işlemler' })).getByRole('button', { name: 'Seçilenleri sil' }));
    const dialog = await screen.findByRole('alertdialog', {}, T);
    expect(within(dialog).getByRole('heading').textContent).toBe('Seçilen 2 kayıt silinsin mi?');
    expect(writes()).toEqual([]);
    fireEvent.click(within(dialog).getAllByRole('button').at(-1)!);
    await waitFor(() => expect(document.body.textContent).toContain('2 kayıt silindi.'), T);
    expect(writes().map((call) => `${call.method} ${call.url}`)).toEqual([`DELETE /api/customers/${C1}`, `DELETE /api/customers/${C2}`]);
    expect(deletions).toEqual([{ ids: [C1], from: KEY, closeSource: false }, { ids: [C2], from: KEY, closeSource: false }]);
    await waitFor(() => expect(gets('/api/customers').length).toBeGreaterThan(listReads), T);
    // İşaretler kalkar: yenilenen listede aynı anahtarlar başka kayıtları gösterebilir.
    await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Toplu işlemler' })).toBeNull(), T);
  });

  it('Seçilenleri sil reports the rows that could not be deleted with the server reason', async () => {
    deleteConflicts = new Set([C2]);
    setup();
    await screen.findByText('FATİH KOKAY', { selector: '.tenant-page-data-grid td' }, T);
    fireEvent.click(within(gridRows()[0]).getByRole('checkbox'));
    fireEvent.click(within(gridRows()[1]).getByRole('checkbox'));
    fireEvent.click(within(screen.getByRole('toolbar', { name: 'Toplu işlemler' })).getByRole('button', { name: 'Seçilenleri sil' }));
    const dialog = await screen.findByRole('alertdialog', {}, T);
    fireEvent.click(within(dialog).getAllByRole('button').at(-1)!);
    await waitFor(() => expect(document.body.textContent)
      .toContain('1 silindi, 1 silinemedi: İlişkili kayıt bulunan cari kart silinemez; bunun yerine pasife alın.'), T);
    expect(writes()).toHaveLength(2);
    // Silinemeyen carinin kartı açık kalır.
    expect(deletions).toEqual([{ ids: [C1], from: KEY, closeSource: false }]);
  });

  it('Seçilenleri sil sends nothing when the confirmation is cancelled and keeps the ticks', async () => {
    setup();
    await screen.findByText('FATİH KOKAY', { selector: '.tenant-page-data-grid td' }, T);
    fireEvent.click(within(gridRows()[1]).getByRole('checkbox'));
    fireEvent.click(within(screen.getByRole('toolbar', { name: 'Toplu işlemler' })).getByRole('button', { name: 'Seçilenleri sil' }));
    const dialog = await screen.findByRole('alertdialog', {}, T);
    expect(within(dialog).getByRole('heading').textContent).toBe('Seçilen 1 kayıt silinsin mi?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull(), T);
    expect(writes()).toEqual([]);
    expect(screen.getByRole('toolbar', { name: 'Toplu işlemler' })).toBeTruthy();
  });

  it('Cari türü and Durum remain operable without a duplicate Pasif card', async () => {
    setup();
    await screen.findByText('FATİH KOKAY', { selector: '.tenant-page-data-grid td' }, T);
    const bar = document.querySelector<HTMLElement>('.tenant-page-filter-bar')!;
    const filterSelect = (label: string) => within(bar).getByRole('combobox', { name: label });
    expect(filterSelect('Cari türü').textContent).toBe('Tümü');
    expect(filterSelect('Durum').textContent).toBe('Tümü');
    fireEvent.click(filterSelect('Durum'));
    expect(within(screen.getByRole('listbox', { name: 'Durum' })).getAllByRole('option').map(option => option.textContent)).toEqual(['Aktif', 'Pasif']);
    fireEvent.keyDown(filterSelect('Durum'), { key: 'Escape' });
    fireEvent.click(filterSelect('Cari türü'));
    const choices = within(screen.getByRole('listbox', { name: 'Cari türü' }));
    expect(choices.getAllByRole('option').map(option => option.textContent))
      .toEqual(['Müşteri', 'Tedarikçi', 'Müşteri & Tedarikçi', 'Bayi', 'Personel']);
    expect(document.querySelector('.tenant-page-form-card:not(.tenant-page-filter-bar)')).toBeNull();
    fireEvent.click(choices.getByRole('option', { name: /^Tedarikçi$/ }));
    await waitFor(() => expect(query(gets('/api/customers').at(-1)!.url).get('type')).toBe('Supplier'), T);
    expect(screen.queryByRole('button', { name: /^Pasif/ })).toBeNull();
    fireEvent.click(filterSelect('Durum'));
    fireEvent.click(within(screen.getByRole('listbox', { name: 'Durum' })).getByRole('option', { name: 'Pasif' }));
    await waitFor(() => expect(query(gets('/api/customers').at(-1)!.url).get('status')).toBe('Inactive'), T);
    expect(filterSelect('Durum').textContent).toBe('Pasif');
    fireEvent.click(within(bar).getByRole('button', { name: 'Durum seçimini temizle' }));
    await waitFor(() => expect(filterSelect('Durum').getAttribute('data-placeholder')).toBe('true'), T);
    await waitFor(() => expect(query(gets('/api/customers').at(-1)!.url).get('status')).toBeNull(), T);
    const search = screen.getByRole('searchbox', { name: 'Cari ara' });
    fireEvent.change(search, { target: { value: 'kal' } });
    const reset = within(screen.getByRole('complementary', { name: 'Filtre paneli' })).getByRole('button', { name: 'Sıfırla' });
    expect((reset as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(reset);
    await waitFor(() => {
      expect((search as HTMLInputElement).value).toBe('');
      expect(filterSelect('Cari türü').getAttribute('data-placeholder')).toBe('true');
      expect((reset as HTMLButtonElement).disabled).toBe(true);
      const latest = query(gets('/api/customers').at(-1)!.url);
      expect(latest.get('type')).toBeNull();
      expect(latest.get('q')).toBeNull();
    }, T);
  });

  it('the row open button (Aç, rowOpenAction) is not drawn as a loose button under the list', async () => {
    setup();
    await screen.findByText('FATİH KOKAY', { selector: '.tenant-page-data-grid td' }, T);
    const looseOpen = [...document.querySelectorAll('button')].filter((button) => button.textContent?.trim() === 'Aç'
      && !button.closest('.tenant-page-detail') && !button.closest('[role="toolbar"]'));
    expect(looseOpen).toEqual([]);
  });
});
