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
import catalog from './customerCardOperations.fixture.json';

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));

type Definition = { schemaVersion: number; template: { name: string }; components: { id: string; type: string; props?: Record<string, unknown> }[]; queries: { id: string; operation: string; kind: string; parameters: { name: string; binding: string }[] }[] };
const KEY = 'customer-card';
const standard = JSON.parse(readFileSync(resolve(process.cwd(), `../../src/Hosts/AIERP.Api/SystemPages/Standards/${KEY}.json`), 'utf8')) as
  { title: string; version: number; definition: Definition };
const C1 = '22222222-0000-0000-0000-000000000001';
const jwt = `x.${btoa(JSON.stringify({ sub: 'u1', role: 'TenantUser' })).replace(/=+$/, '')}.y`;
const customer = { id: C1, code: 'C-1001', name: 'FATİH KOKAY', type: 'Both', taxNumber: '1234567890', isActive: true,
  groupName: 'Bayiler', currencyCode: 'TRY', paymentTermDays: 30, phone: '555 000 00 00', email: 'info@example.test', contactName: 'Ali Veli',
  taxOffice: 'Konya VD', createdAt: '2026-01-01T00:00:00Z', defaultAddressLine: 'Merkez Mah.', defaultAddressId: 'a1' };
type Call = { url: string; method: string };
let calls: Call[] = [];
let navigations: WorkspaceOpenRequest[] = [];
let invoices = [
  { documentId: 'i1', documentCode: 'SF-001', documentDate: '2026-10-30', dueDate: '2026-11-18', total: 1000, paid: 250, remaining: 750, currency: 'TRY', daysOverdue: 11, isOverdue: true },
  { documentId: 'i2', documentCode: 'SF-002', documentDate: '2026-11-28', dueDate: '2026-12-08', total: 500, paid: 0, remaining: 500, currency: 'TRY', daysOverdue: 0, isOverdue: false },
];
const onNavigate = (event: Event) => { navigations.push((event as CustomEvent<WorkspaceOpenRequest>).detail); };

function respond(url: string): unknown {
  const [path, query] = url.split('?');
  if (path === `/api/customers/${C1}`) return customer;
  if (path === `/api/customers/${C1}/balance`) return { currencyCode: 'TRY', balanceAmount: 186242, balanceSideCode: 'B', riskLimit: 250000, limitUsagePercent: 74.5 };
  if (path === `/api/customers/${C1}/statement`) return { items: [{ id: 'm1', entryDate: '2026-11-24', sourceType: 'SalesInvoice', sourceCode: 'SF-0012', description: 'Mal satışı', direction: 'Debit', debitAmount: 2400, creditAmount: 0, balanceAmount: 186242, balanceSide: 'B', foreignCurrencyCode: 'TRY' }], page: 1, pageSize: 25, totalCount: 1, currencyCode: 'TRY' };
  if (path === `/api/customers/${C1}/addresses`) return [{ id: 'a1', kind: 'General', label: 'Merkez', addressLine: 'Merkez Mah.', city: 'Konya', district: 'Selçuklu', postalCode: '42000', countryCode: 'TR', isDefault: true, isActive: true }];
  if (path === `/api/customers/${C1}/custom-fields`) return [{ definitionId: 'd1', code: 'RENK', label: 'Renk', value: 'Mavi' }];
  if (path === `/api/customers/${C1}/open-invoices`) return new URLSearchParams(query).get('overdueOnly') === 'true' ? invoices.filter((invoice) => invoice.isOverdue) : invoices;
  throw new Error(`unexpected GET ${url}`);
}

function setup() {
  setPageParams(KEY, { id: C1 });
  api.mockImplementation(async (endpoint: string, _token: string, init?: RequestInit) => {
    if (endpoint === `/api/system-pages/${KEY}/published`) return { id: 'sp', code: `@${KEY}`, name: standard.title, description: null, revision: 1, forms: [], rights: { view: true, insert: false, update: false, delete: false }, screenKey: KEY, source: 'standard', standardVersion: standard.version, definitionJson: JSON.stringify(standard.definition) };
    if (endpoint === '/api/custom-pages/erp-operations') return catalog;
    const method = init?.method ?? 'GET';
    calls.push({ url: endpoint, method });
    if (method !== 'GET') throw new Error(`unexpected write ${method} ${endpoint}`);
    return respond(endpoint);
  });
  return render(<CommandProvider><ActionBar locale="tr" /><KeepAliveViews activeKey="v" openKeys={['v']}><TenantCustomPage systemScreenKey={KEY} token={jwt} onOpenLegacy={() => {}} /></KeepAliveViews><ConfirmDialogHost /></CommandProvider>);
}

const T = { timeout: 10000 };
const text = () => document.body.textContent ?? '';
const tab = (name: RegExp) => screen.findByRole('tab', { name }, T);

beforeEach(() => {
  calls = []; navigations = []; invoices = [
    { documentId: 'i1', documentCode: 'SF-001', documentDate: '2026-10-30', dueDate: '2026-11-18', total: 1000, paid: 250, remaining: 750, currency: 'TRY', daysOverdue: 11, isOverdue: true },
    { documentId: 'i2', documentCode: 'SF-002', documentDate: '2026-11-28', dueDate: '2026-12-08', total: 500, paid: 0, remaining: 500, currency: 'TRY', daysOverdue: 0, isOverdue: false },
  ]; api.mockReset(); localStorage.clear();
  window.addEventListener(OPEN_PAGE_EVENT, onNavigate);
});
afterEach(() => {
  cleanup(); window.removeEventListener(OPEN_PAGE_EVENT, onNavigate); setPageParams(KEY, {}); setPageParams('customer-create', {});
});

describe('Cari hesap görüntüleme standart tanımı', { timeout: 30000 }, () => {
  it('is a record view that uses only existing read operations', () => {
    expect(standard.definition.template).toEqual({ name: 'record' });
    const names = new Set(catalog.operations.map((operation) => operation.name));
    expect(standard.definition.queries.filter((query) => !names.has(query.operation))).toEqual([]);
    expect(standard.definition.queries.every((query) => query.kind === 'read')).toBe(true);
  });

  it('opens with id, displays its header and balance, and scopes every read to that id', async () => {
    setup();
    await waitFor(() => expect(text()).toContain('FATİH KOKAY'), T);
    const header = document.querySelector('.tenant-page-record-header') as HTMLElement;
    expect(within(header).getByText('FATİH KOKAY')).toBeTruthy();
    expect(header.textContent).toContain('C-1001');
    expect(text()).toContain('Aktif');
    expect(text()).toContain('186.242,00');
    expect(text()).toContain('B · TRY');
    expect(text()).toContain('Risk limiti kullanımı');
    expect(text()).toContain('74,5');
    for (const call of calls) {
      const path = call.url.split('?')[0];
      expect(path).toMatch(new RegExp(`^/api/customers/${C1}(?:/|$)`));
      if (path.endsWith('/statement')) expect(new URLSearchParams(call.url.split('?')[1]).get('from')).toBe('2000-01-01');
    }
  });

  it('shows open and overdue invoice rows and metrics, and hides the overdue badge when there are no overdue rows', async () => {
    setup();
    await waitFor(() => expect(text()).toContain('FATİH KOKAY'), T);
    await waitFor(() => expect(text()).toContain('1 açık fatura · en uzun 11 gün'), T);
    expect(text()).toContain('750,00');
    expect(text()).toContain('1.500,00');
    expect(text()).toContain('Vadesi geçmiş borç');
    const openTab = await tab(/^Açık faturalar/);
    fireEvent.click(openTab);
    await waitFor(() => expect(text()).toContain('SF-001'), T);
    const openPanel = document.getElementById(openTab.getAttribute('aria-controls')!)!;
    expect(openPanel.textContent).toContain('SF-002');
    const overdueTab = await tab(/^Vadesi geçmiş/);
    fireEvent.click(overdueTab);
    await waitFor(() => expect(text()).toContain('SF-001'), T);
    const overduePanel = document.getElementById(overdueTab.getAttribute('aria-controls')!)!;
    expect(overduePanel.textContent).toContain('SF-001');
    expect(overduePanel.textContent).not.toContain('SF-002');
    expect(text()).toContain('11');
    cleanup();
    invoices = [invoices[1]];
    setup();
    await waitFor(() => expect(text()).toContain('FATİH KOKAY'), T);
    await waitFor(() => expect(text()).toContain('0,00'), T);
    expect(text()).not.toContain('Vadesi geçmiş borç');
  });

  it('Düzenle navigates to customer-create with the form parameter in the same tab', async () => {
    setup();
    await waitFor(() => expect(text()).toContain('FATİH KOKAY'), T);
    const header = document.querySelector('.tenant-page-record-header') as HTMLElement;
    fireEvent.click(within(header).getByRole('button', { name: 'Düzenle' }));
    await waitFor(() => expect(navigations).toHaveLength(1), T);
    expect(navigations[0]).toMatchObject({ page: 'customer-create', params: { customerId: C1 }, replace: true });
    expect(calls.every((call) => call.method === 'GET')).toBe(true);
  });
});
