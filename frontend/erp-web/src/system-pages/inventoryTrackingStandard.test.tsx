import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { ActionBarSlotProvider } from '../action-bar/ActionBarSlot';
import { CommandProvider } from '../commands/CommandProvider';
import { ConfirmDialogHost } from '../confirmDialog';
import { KeepAliveViews } from '../WorkspaceComponents';
import TenantCustomPage from '../TenantCustomPage';
import catalog from './inventoryTrackingOperations.fixture.json';
import { showAllGridColumns } from './gridShowAll';

// Lot / Seri İzleme standart tanımı (inventory-tracking.json) gerçek çalışma zamanıyla çizilir; API sahte yanıtlar döner.
// `inventoryTrackingOperations.fixture.json`, ErpOperationCatalog'un bu sayfanın kullandığı işlemlerinin anlık görüntüsüdür
// (allowed: true); katalog değişirse yeniden üretilmelidir.

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));

type Definition = { schemaVersion: number; components: { id: string; type: string; props?: Record<string, unknown> }[]; queries: { id: string; operation: string }[] };

// Vitest runs from frontend/erp-web.
const standardPath = resolve(process.cwd(), '../../src/Hosts/AIERP.Api/SystemPages/Standards/inventory-tracking.json');
const standard = JSON.parse(readFileSync(standardPath, 'utf8')) as { screenKey: string; title: string; definition: Definition };

const W = 'aaaaaaaa-0000-0000-0000-000000000001';
const S1 = '11111111-0000-0000-0000-000000000001';
const S2 = '11111111-0000-0000-0000-000000000002';

const jwt = (role: string) => `x.${btoa(JSON.stringify({ sub: 'u1', role, tenant_id: 't1' })).replace(/=+$/, '')}.y`;

/** Yerel takvimde bugünden `offset` gün sonrası (YYYY-MM-DD); çalışma zamanının `bugun` değeriyle aynı biçim. */
const day = (offset: number) => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const trDate = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

const balance = (trackingCode: string, extra: Record<string, unknown> = {}) => ({
  stockItemId: S1, stockItemCode: 'ILC', stockItemName: 'İlaç', unitCode: 'KUTU', trackingMode: 'Lot', warehouseId: W, warehouseCode: 'MRK',
  warehouseName: 'Merkez', trackingCode, expiryDate: null, quantityOnHand: 12, lastMovementDate: '2026-11-01', ...extra,
});
const rows = () => [
  balance('LOT-ESKI', { expiryDate: day(-1) }),
  balance('LOT-YAKIN', { expiryDate: day(30) }),
  balance('LOT-UZAK', { expiryDate: day(31) }),
  balance('SN-1', { stockItemId: S2, stockItemCode: 'TEL', stockItemName: 'Telefon', unitCode: 'ADET', trackingMode: 'Serial', quantityOnHand: 1 }),
];

type Call = { url: string; method: string };
let calls: Call[] = [];

function respond(url: string, method: string): unknown {
  const [path] = url.split('?');
  if (method === 'GET' && path === '/api/inventory-tracking/balances') return { items: rows(), page: 1, pageSize: 50, totalCount: 4 };
  if (method === 'GET' && path === '/api/warehouses') return [{ id: W, code: 'MRK', name: 'Merkez', isActive: true, rowVersion: 'w' }];
  throw new Error(`unexpected ${method} ${url}`);
}

function setup(role = 'TenantAdmin') {
  api.mockImplementation(async (endpoint: string, _token: string, init?: RequestInit) => {
    if (endpoint === '/api/system-pages/inventory-tracking/published') {
      return {
        id: 'sp', code: '@inventory-tracking', name: standard.title, description: null, revision: 1, forms: [],
        rights: { view: true, insert: true, update: true, delete: true }, screenKey: 'inventory-tracking', source: 'standard', standardVersion: 1,
        definitionJson: JSON.stringify(standard.definition),
      };
    }
    if (endpoint === '/api/custom-pages/erp-operations') return { operations: catalog.operations };
    const method = init?.method ?? 'GET';
    calls.push({ url: endpoint, method });
    return respond(endpoint, method);
  });
  return render(
    <CommandProvider>
      <ActionBarSlotProvider breadcrumb={<nav aria-label="Konum">Ana Sayfa › Lot / Seri İzleme</nav>}>
        <ActionBar locale="tr" />
        <KeepAliveViews activeKey="v" openKeys={['v']}><TenantCustomPage systemScreenKey="inventory-tracking" token={jwt(role)} onOpenLegacy={() => {}} /></KeepAliveViews>
      </ActionBarSlotProvider>
      <ConfirmDialogHost />
    </CommandProvider>,
  );
}

const T = { timeout: 10000 };
const gets = (path: string) => calls.filter((call) => call.method === 'GET' && call.url.split('?')[0] === path);
const query = (url: string) => new URLSearchParams(url.split('?')[1] ?? '');
const input = (id: string) => document.getElementById(`page-input-${id}`) as HTMLInputElement;
const listRow = (code: string) => screen.getByText(code, { selector: '.tenant-page-data-grid td' }).closest('tr') as HTMLElement;
const filters = () => screen.getByRole('region', { name: 'Süzgeçler' });
const pickSerialType = async () => {
  fireEvent.click(within(filters()).getByRole('combobox', { name: 'İz türü' }));
  expect(await screen.findByRole('option', { name: 'Lot' }, T)).toBeTruthy();
  fireEvent.click(await screen.findByRole('option', { name: 'Seri' }, T));
};
const ready = () => screen.findByText('LOT-ESKI', { selector: '.tenant-page-data-grid td' }, T);
const pick = async (code: string) => {
  fireEvent.click(listRow(code).querySelector('td:not(.advanced-grid-select-cell)') as HTMLElement);
  await waitFor(() => expect(listRow(code).classList.contains('is-selected')).toBe(true), T);
};

showAllGridColumns();
beforeEach(() => {
  calls = []; api.mockReset();
  localStorage.clear();
});
afterEach(() => cleanup());

describe('Lot / Seri İzleme standart tanımı', { timeout: 30000 }, () => {
  it('uses only operations from the catalog fixture and never writes', () => {
    const names = new Set(catalog.operations.map((operation) => operation.name));
    expect(standard.definition.queries.filter((item) => !names.has(item.operation))).toEqual([]);
    expect(catalog.operations.every((operation) => operation.kind === 'read' && operation.method === 'GET')).toBe(true);
  });

  it('list requests tracking balances with paging and the filter bar sends q, trackingMode and warehouseId', async () => {
    setup();
    await ready();
    const first = gets('/api/inventory-tracking/balances')[0];
    expect(query(first.url).get('page')).toBe('1');
    expect(query(first.url).get('pageSize')).toBe('50');
    expect(query(first.url).get('q')).toBeNull();
    expect(query(first.url).get('trackingMode')).toBeNull();
    expect(query(first.url).get('warehouseId')).toBeNull();

    // İz türü seçenekleri listenin değer etiketlerinden gelir: Lot / Seri (ham değer sunucuya gider).
    await pickSerialType();
    await waitFor(() => expect(gets('/api/inventory-tracking/balances').some((call) => query(call.url).get('trackingMode') === 'Serial')).toBe(true), T);

    // Depo süzgeci aranabilir: "kod · ad" seçenekleri yazarak süzülür.
    const warehouse = within(filters()).getByRole('button', { name: 'Depo' });
    fireEvent.click(warehouse);
    fireEvent.change(await screen.findByRole('combobox', { name: 'Depo ara' }, T), { target: { value: 'MRK' } });
    fireEvent.click(await screen.findByRole('option', { name: 'MRK · Merkez' }, T));
    await waitFor(() => expect(gets('/api/inventory-tracking/balances').some((call) =>
      query(call.url).get('warehouseId') === W && query(call.url).get('trackingMode') === 'Serial')).toBe(true), T);

    expect(input('suzgec').placeholder).toBe('Lot/seri kodu, stok veya depo ara');
    fireEvent.change(input('suzgec'), { target: { value: 'LOT' } });
    await waitFor(() => expect(gets('/api/inventory-tracking/balances').some((call) => query(call.url).get('q') === 'LOT')).toBe(true), T);
    expect(calls.every((call) => call.method === 'GET')).toBe(true);
  });

  it('legacy columns: lot / seri code, type label, stock, warehouse, quantity with unit and dates', async () => {
    const { container } = setup();
    await ready();
    const list = container.querySelector('.tenant-page-data-grid') as HTMLElement;
    // The same data columns remain available without a right-hand preview.
    expect(list.closest('.list-template-list')).not.toBeNull();
    expect(Array.from(list.querySelectorAll('th:not(.advanced-grid-select-cell)')).map((th) => th.textContent)).toEqual([
      'Lot / seri', 'İz türü', 'Stok', 'Stok kodu', 'Depo kodu', 'Depo', 'Mevcut miktar', 'Son kullanma', 'Son hareket',
    ]);
    const cells = (code: string) => Array.from(listRow(code).querySelectorAll('td:not(.advanced-grid-select-cell)')).map((td) => td.textContent);
    expect(cells('LOT-ESKI')).toEqual(['LOT-ESKI', 'Lot', 'İlaç', 'ILC', 'MRK', 'Merkez', '12 KUTU', trDate(day(-1)), '01.11.2026']);
    expect(cells('SN-1')).toEqual(['SN-1', 'Seri', 'Telefon', 'TEL', 'MRK', 'Merkez', '1 ADET', '—', '01.11.2026']);
    const heading = screen.getByRole('heading', { level: 1 }).closest('.list-v2-heading') as HTMLElement;
    expect(heading.querySelector('.list-v2-count')).toBeNull();
    expect(screen.getByText('Kayıtları göster 1–4 / Toplam 4')).toBeTruthy();
    // Alt not (bakiye hesabı) şerit olarak görünür.
    expect(screen.getByText('Bakiye yalnız iz kodu bulunan stok hareketlerinden hesaplanır.')).toBeTruthy();
  });

  it('keeps the selected serial record readable in the grid without opening a panel', async () => {
    setup();
    await ready();
    await pick('SN-1');
    expect(document.querySelector('.list-template-detail')).toBeNull();
    const row = within(listRow('SN-1'));
    for (const text of ['Seri', 'TEL', 'Telefon', 'Merkez', '1 ADET']) expect(row.getByText(text)).toBeTruthy();
    expect(calls.every((call) => call.method === 'GET')).toBe(true);
  });

  it('marks expired and soon-to-expire lots directly in the grid at the 30-day boundary', async () => {
    setup();
    await ready();
    expect(within(listRow('LOT-ESKI')).getByRole('img', { name: 'Süresi geçti' })).toBeTruthy();
    expect(within(listRow('LOT-YAKIN')).getByRole('img', { name: 'Süresi yaklaşıyor' })).toBeTruthy();
    expect(within(listRow('LOT-UZAK')).queryByRole('img', { name: /Süresi/ })).toBeNull();
    expect(within(listRow('SN-1')).queryByRole('img', { name: /Süresi/ })).toBeNull();
  });

  it('action bar offers only read commands: no new, save or delete', async () => {
    setup();
    await ready();
    // Kalıplı sayfada komutlar kabuğun "İşlemler" çubuğundadır (ortak çubuk çizilmez).
    const bar = screen.getByRole('toolbar', { name: 'İşlemler' });
    await waitFor(() => expect(bar.querySelector('[data-command="export"]')?.getAttribute('aria-disabled')).not.toBe('true'), T);
    const enabled = Array.from(bar.querySelectorAll<HTMLElement>('[data-command]'))
      .filter((item) => item.getAttribute('aria-disabled') !== 'true').map((item) => item.dataset.command);
    for (const write of ['new', 'save', 'delete']) expect(enabled).not.toContain(write);
  });

  it('filtering a selected lot replaces it without a stale selection panel', async () => {
    setup();
    await ready();
    await pick('LOT-YAKIN');
    // The next response no longer has the selected row (rows have no id; the selection follows the row key).
    api.mockImplementation(async (endpoint: string, _token: string, init?: RequestInit) => {
      if (endpoint === '/api/custom-pages/erp-operations') return { operations: catalog.operations };
      const method = init?.method ?? 'GET';
      calls.push({ url: endpoint, method });
      if (endpoint.startsWith('/api/inventory-tracking/balances')) return { items: rows().filter((row) => row.trackingMode === 'Serial'), page: 1, pageSize: 50, totalCount: 1 };
      return respond(endpoint, method);
    });
    await pickSerialType();
    await waitFor(() => expect(screen.queryByText('LOT-YAKIN', { selector: '.tenant-page-data-grid td' })).toBeNull(), T);
    await waitFor(() => expect(document.querySelector('.list-template-detail')).toBeNull(), T);
    expect(screen.getByText('Kayıtları göster 1–1 / Toplam 1')).toBeTruthy();
  });

  it('the list still loads when the warehouse options are forbidden (no erp.warehouses.read rule)', async () => {
    setup('TenantUser');
    const allowed = api.getMockImplementation()!;
    api.mockImplementation(async (endpoint: string, token: string, init?: RequestInit) => {
      if (endpoint === '/api/warehouses') {
        calls.push({ url: endpoint, method: 'GET' });
        throw Object.assign(new Error('Bu işlem için yetkiniz yok.'), { status: 403, serverError: 'Bu işlem için yetkiniz yok.' });
      }
      return allowed(endpoint, token, init);
    });
    cleanup();
    calls = [];
    render(
      <CommandProvider>
        <ActionBarSlotProvider breadcrumb={<nav aria-label="Konum">Ana Sayfa › Lot / Seri İzleme</nav>}>
          <ActionBar locale="tr" />
          <KeepAliveViews activeKey="v" openKeys={['v']}><TenantCustomPage systemScreenKey="inventory-tracking" token={jwt('TenantUser')} onOpenLegacy={() => {}} /></KeepAliveViews>
        </ActionBarSlotProvider>
      </CommandProvider>,
    );
    await ready();
    expect(gets('/api/warehouses').length).toBeGreaterThan(0);
    await pick('SN-1');
    expect(within(listRow('SN-1')).getByText('Seri')).toBeTruthy();
  });

  it('TenantUser sees the same read-only page', async () => {
    setup('TenantUser');
    await ready();
    await pick('LOT-YAKIN');
    expect(within(listRow('LOT-YAKIN')).getByRole('img', { name: 'Süresi yaklaşıyor' })).toBeTruthy();
    expect(calls.every((call) => call.method === 'GET')).toBe(true);
  });
});
