import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { ActionBar } from '../action-bar/ActionBar';
import { ActionBarSlotProvider } from '../action-bar/ActionBarSlot';
import { CommandProvider } from '../commands/CommandProvider';
import { ConfirmDialogHost } from '../confirmDialog';
import { KeepAliveViews } from '../WorkspaceComponents';
import TenantCustomPage from '../TenantCustomPage';
import { OPEN_PAGE_EVENT, openWorkspacePage, type WorkspaceOpenRequest } from '../pageNavigation';
import catalog from './inventoryStockOperations.fixture.json';
import { shellCommand } from './shellCommand';

// Stok Kartları standart tanımı (inventory-stock.json, sürüm 5, Liste kalıbı) gerçek çalışma zamanıyla çizilir; API sahte yanıtlar döner.
// `inventoryStockOperations.fixture.json`, ErpOperationCatalog'un bu sayfanın kullandığı işlemlerinin anlık görüntüsüdür
// (allowed: true); katalog değişirse yeniden üretilmelidir.

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));
vi.mock('xlsx', async (original) => ({ ...(await original<typeof import('xlsx')>()), writeFileXLSX: vi.fn() }));

type Operation = (typeof catalog.operations)[number];
type Definition = { schemaVersion: number; components: { id: string; type: string; props?: Record<string, unknown> }[]; queries: { id: string; operation: string }[] };

// Vitest runs from frontend/erp-web.
const standardPath = resolve(process.cwd(), '../../src/Hosts/AIERP.Api/SystemPages/Standards/inventory-stock.json');
const standard = JSON.parse(readFileSync(standardPath, 'utf8')) as { screenKey: string; title: string; definition: Definition };

const W = 'aaaaaaaa-0000-0000-0000-000000000001';
const S1 = '11111111-0000-0000-0000-000000000001';
const S2 = '11111111-0000-0000-0000-000000000002';
const U1 = 'cccccccc-0000-0000-0000-000000000001';
const NEW = '11111111-0000-0000-0000-0000000000aa';
const E1 = 'eeeeeeee-0000-0000-0000-000000000001';
const E2 = 'eeeeeeee-0000-0000-0000-000000000002';
const E3 = 'eeeeeeee-0000-0000-0000-000000000003';

const jwt = (role: string) => `x.${btoa(JSON.stringify({ sub: 'u1', role, tenant_id: 't1' })).replace(/=+$/, '')}.y`;

const card = (id: string, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, code, name, barcode: `869${code}`, unitCode: 'ADET', category: 'Kırtasiye', minimumStock: 10, isActive: true, createdAt: '2026-01-01T00:00:00Z',
  rowVersion: `rv-${code}`, trackingMode: 'None', procurementLeadTimeDays: 3, manufacturingLeadTimeDays: 0, purchaseListPrice: 5, salesListPrice: 8,
  priceCurrencyCode: 'TRY', purchaseVatPercent: 20, salesVatPercent: 20, exciseTaxPercent: 0, communicationTaxPercent: 0,
  purchaseDiscountPercent: 0, salesDiscountPercent: 0, maximumStock: 100, reorderPoint: 15, safetyStock: 5, netWeight: null, grossWeight: null,
  length: null, width: null, height: null, productImageUrl: null, purchaseAccountCode: null, salesAccountCode: null, costAccountCode: null,
  marketplaceProductId: null, parentStockItemId: null, isVariantParent: false, withholdingTaxPercent: 0, stampTaxPercent: 0, ...extra,
});
const balanceItem = (stockItem: ReturnType<typeof card>, quantity: number, status: string) => ({
  balance: {
    stockItemId: stockItem.id, code: stockItem.code, name: stockItem.name, unitCode: stockItem.unitCode, minimumStock: stockItem.minimumStock,
    quantityOnHand: quantity, belowMinimum: quantity < stockItem.minimumStock, reservedQuantity: 1, availableQuantity: quantity - 1,
    valuationAmountBase: quantity * 5, unvaluedQuantity: 0, baseCurrencyCode: 'TRY',
  },
  stockItem, status,
});
const movement = (id: string, extra: Record<string, unknown> = {}) => ({
  id, entryDate: '2026-11-01', direction: 'Receipt', quantity: 5, description: `Hareket ${id.slice(-1)}`, reversalOfId: null, isReversal: false,
  hasReversal: false, unitCostBase: 5, enteredQuantity: 5, enteredUnitCode: 'ADET', storageLocationId: null, storageLocationCode: null,
  storageLocationName: null, warehouseId: W, warehouseCode: 'MRK', warehouseName: 'Merkez', ...extra,
});

type Call = { url: string; method: string; body?: string };
let calls: Call[] = [];
let operations: Operation[] = catalog.operations;
let categoryRows = [{ id: 'k1', name: 'Kırtasiye' }];
/** Bir sonraki eşleşen isteği hataya çeviren kurallar (yöntem + yol öneki). */
let failures: { method: string; url: string; status: number; error: string; exact?: boolean }[] = [];
/** Verilirse kart özel alan değerleri okuması bu söz çözülene kadar bekler (kaynak okuması yükleniyor durumu). */
let valuesGate: Promise<void> | null = null;
let navigations: WorkspaceOpenRequest[] = [];
const onNavigate = (event: Event) => { navigations.push((event as CustomEvent<WorkspaceOpenRequest>).detail); };

function respond(url: string, method: string): unknown {
  const [path] = url.split('?');
  if (method === 'GET') {
    if (path === '/api/warehouses/balances/page' || path === `/api/warehouses/${W}/balances/page`) {
      const params = query(url);
      const items = params.get('q') === 'yok'
        ? []
        : [balanceItem(card(S1, 'KLM', 'Kalem'), 5, 'Minimum altı'), balanceItem(card(S2, 'DFT', 'Defter', { trackingMode: 'Lot', category: 'Özel Defterler' }), 20, 'Yeterli')].filter((row) =>
          (!params.has('category') || row.stockItem.category === params.get('category'))
          && (!params.has('trackingMode') || row.stockItem.trackingMode === params.get('trackingMode')));
      return {
        items, page: 1, pageSize: 25, totalCount: items.length, belowMinimumCount: items.length ? 1 : 0, pageValuationAmountBase: items.length ? 1234.5 : 0, pageAvailableQuantity: items.length ? 23 : 0,
        pageUnitCode: 'ADET', pageAvailableCount: 2, pageUnvaluedCount: 0, baseCurrencyCode: 'TRY',
      };
    }
    if (path === '/api/warehouses') return [{ id: W, code: 'MRK', name: 'Merkez', isActive: true }];
    if (path === `/api/warehouses/${W}/locations`) return [];
    if (path === '/api/stock/categories') return categoryRows;
    if (path === '/api/tenant-settings/operations') return { tenantId: 't1', allowNegativeStock: false, updatedByUserId: null, updatedAt: null, rowVersion: 'o1' };
    if (path === '/api/stock/items/custom-fields') {
      return [{ id: 'd1', code: 'RENK', label: 'Renk', dataType: 'Text', maxLength: 40, version: 1, isRequired: false, isActive: true }];
    }
    if (path === `/api/stock/items/${S1}`) return card(S1, 'KLM', 'Kalem');
    if (path === `/api/stock/items/${S2}`) return card(S2, 'DFT', 'Defter');
    if (/^\/api\/stock\/items\/[^/]+\/balances$/.test(path)) return [{ warehouseId: W, warehouseCode: 'MRK', warehouseName: 'Merkez', quantityOnHand: 5, reservedQuantity: 1, availableQuantity: 4, valuationAmountBase: 25, unvaluedQuantity: 0 }];
    if (/^\/api\/stock\/items\/[^/]+\/transactions$/.test(path)) return { items: [movement(E1)], page: 1, pageSize: 25, totalCount: 1 };
    if (/^\/api\/stock\/items\/[^/]+\/units$/.test(path)) return { baseUnitCode: 'ADET', conversions: [{ id: U1, unitCode: 'KOLI', factorToBase: 12 }] };
    if (/^\/api\/stock\/items\/[^/]+\/custom-fields$/.test(path)) {
      return [{ definitionId: 'd1', code: 'RENK', label: 'Renk', dataType: 'Text', maxLength: 40, definitionVersion: 1, isRequired: false, value: 'Mavi' }];
    }
    if (/^\/api\/stock\/items\/[^/]+\/variants$/.test(path)) return [];
    if (path === '/api/manufacturing/boms') return [{ id: 'b1', code: 'RC-1', name: 'Kalem reçetesi', productStockItemId: S1, productName: 'Kalem', productTrackingMode: 'None', outputQuantity: 1, isActive: true, orderCount: 2, rowVersion: 'b' }];
    if (path === `/api/warehouses/${W}/stock/${S1}/transactions`) {
      return { items: [movement(E1), movement(E2), movement(E3, { hasReversal: true })], page: 1, pageSize: 50, totalCount: 3 };
    }
  } else {
    if (path === '/api/stock/items' && method === 'POST') return { ...card(S2, 'YENI', 'Yeni'), id: NEW };
    if (path === `/api/stock/items/${S1}` && method === 'PUT') return card(S1, 'KLM', 'Kalem');
    if (path === `/api/stock/items/${S1}` && method === 'DELETE') return null;
    if (/^\/api\/stock\/items\/[^/]+\/(deactivate|activate)$/.test(path) && method === 'POST') return card(S1, 'KLM', 'Kalem');
    if (/^\/api\/stock\/items\/[^/]+\/units$/.test(path) && method === 'POST') return { id: 'u-new', unitCode: 'PK', factorToBase: 6 };
    if (/^\/api\/stock\/items\/[^/]+\/units\/[^/]+$/.test(path) && method === 'DELETE') return null;
    if (/^\/api\/stock\/items\/[^/]+\/custom-fields$/.test(path) && method === 'PUT') return [];
    if (path === `/api/warehouses/${W}/stock/${S1}/transactions` && method === 'POST') return movement('eeeeeeee-0000-0000-0000-0000000000ff');
    if (/\/transactions\/[^/]+\/reverse$/.test(path) && method === 'POST') return movement('eeeeeeee-0000-0000-0000-0000000000fe', { isReversal: true });
  }
  throw new Error(`unexpected ${method} ${url}`);
}

function setup(role = 'TenantAdmin') {
  api.mockImplementation(async (endpoint: string, _token: string, init?: RequestInit) => {
    if (endpoint === '/api/system-pages/inventory-stock/published') {
      return {
        id: 'sp', code: '@inventory-stock', name: standard.title, description: null, revision: 1, forms: [],
        rights: { view: true, insert: true, update: true, delete: true }, screenKey: 'inventory-stock', source: 'standard', standardVersion: 11,
        definitionJson: JSON.stringify(standard.definition),
      };
    }
    if (endpoint === '/api/custom-pages/erp-operations') return { operations };
    const method = init?.method ?? 'GET';
    calls.push({ url: endpoint, method, body: typeof init?.body === 'string' ? init.body : undefined });
    const failure = failures.find((rule) => rule.method === method && (rule.exact ? endpoint.split('?')[0] === rule.url : endpoint.startsWith(rule.url)));
    if (failure) {
      failures = failures.filter((rule) => rule !== failure);
      throw Object.assign(new Error(failure.error), { status: failure.status, serverError: failure.error });
    }
    if (valuesGate && method === 'GET' && /^\/api\/stock\/items\/[^/]+\/custom-fields$/.test(endpoint)) await valuesGate;
    return respond(endpoint, method);
  });
  return render(
    <CommandProvider>
      <ActionBarSlotProvider breadcrumb={<nav aria-label="Konum">Ana Sayfa › Stok Kartları</nav>}>
        <ActionBar locale="tr" />
        <KeepAliveViews activeKey="v" openKeys={['v']}><TenantCustomPage systemScreenKey="inventory-stock" token={jwt(role)} onOpenLegacy={() => {}} /></KeepAliveViews>
      </ActionBarSlotProvider>
      <ConfirmDialogHost />
    </CommandProvider>,
  );
}

const T = { timeout: 10000 };
const command = (id: string) => screen.getByRole('toolbar', { name: 'İşlemler' }).querySelector<HTMLElement>(`[data-command="${id}"]`)!;
const ready = (id: string) => waitFor(() => expect(command(id).getAttribute('aria-disabled')).not.toBe('true'), T);
const writes = () => calls.filter((call) => call.method !== 'GET');
const gets = (path: string) => calls.filter((call) => call.method === 'GET' && call.url.split('?')[0] === path);
const input = (id: string) => document.getElementById(`page-input-${id}`) as HTMLInputElement;
const type = (id: string, value: string) => fireEvent.change(input(id), { target: { value } });
const settle = (ms = 30) => new Promise((done) => setTimeout(done, ms));
const listRow = (name: string) => screen.getByRole('cell', { name }).closest('tr') as HTMLElement;
const rowMenuItem = (row: string, name: string) => {
  fireEvent.click(within(listRow(row)).getByRole('button', { name: 'Satır işlemleri' }));
  return screen.getByRole('menuitem', { name });
};
/** Kabuğun "⋯" menüsündeki (Diğer) öğe. */
const menuItem = async (name: RegExp) => {
  return shellCommand(name, () => fireEvent.click(screen.getByRole('button', { name: 'Diğer işlemler' })), { timeout: 1000 });
};
/** Pasif komutun nedeni: üzerine gelince görünen ipucu metni. */
const commandReason = async (button: HTMLElement) => {
  fireEvent.mouseEnter(button);
  return (await screen.findByRole('tooltip', {}, T)).textContent ?? '';
};
const query = (url: string) => new URLSearchParams(url.split('?')[1] ?? '');
const selectCard = async (name = 'Kalem', id = S1) => {
  fireEvent.click(await screen.findByRole('cell', { name }, T));
  await waitFor(() => expect(gets(`/api/stock/items/${id}`).length).toBeGreaterThan(0), T);
  await ready('open');
};
/** Süzgeç alanının (suzgec) Depo seçimi: depolar sorgusunun seçenekleri gelince Merkez seçilir. */
const warehouseSelect = () => within(screen.getByRole('region', { name: 'Süzgeçler' })).getByRole('combobox', { name: 'Depo' });
type StockToggle = 'Pasifler' | 'Minimum altı';
const stockToggle = (name: StockToggle) => screen.getByRole('combobox', { name });
const chooseStockToggle = async (name: StockToggle, choice: 'Evet' | 'Hayır') => {
  fireEvent.click(stockToggle(name));
  const options = within(await screen.findByRole('listbox', { name }, T));
  expect(options.getAllByRole('option').map((option) => option.textContent)).toEqual(['Evet', 'Hayır']);
  fireEvent.click(options.getByRole('option', { name: choice }));
};
// Hareket penceresinin kendi depo seçicisi (süzgeç deposundan bağımsız).
const pickDialogDepot = async (name: string) => {
  const depot = document.getElementById('page-input-hareketDeposu') as HTMLInputElement;
  fireEvent.focus(depot);
  fireEvent.change(depot, { target: { value: name.slice(0, 2) } });
  const listbox = await waitFor(() => { const box = document.getElementById('page-input-hareketDeposu-listbox'); expect(box).toBeTruthy(); return box!; }, T);
  fireEvent.click(await within(listbox).findByRole('option', { name: new RegExp(name) }, T));
};

const chooseWarehouse = async () => {
  fireEvent.click(warehouseSelect());
  const options = await screen.findByRole('listbox', { name: 'Depo' }, T);
  fireEvent.click(await within(options).findByRole('option', { name: 'Merkez' }, T));
};

beforeEach(() => {
  calls = []; failures = []; valuesGate = null; operations = catalog.operations; categoryRows = [{ id: 'k1', name: 'Kırtasiye' }]; navigations = []; api.mockReset();
  // Süzgeç alanı değerlerini sayfa başına tarayıcıda saklar; testler birbirine taşımasın.
  localStorage.clear();
  window.addEventListener(OPEN_PAGE_EVENT, onNavigate);
});
afterEach(() => {
  for (let open = screen.queryByRole('alertdialog'); open; open = screen.queryByRole('alertdialog')) fireEvent.click(within(open).getAllByRole('button')[0]);
  cleanup();
  window.removeEventListener(OPEN_PAGE_EVENT, onNavigate);
});

describe('Stok Kartları standart tanımı', { timeout: 30000 }, () => {
  it('uses only operations from the catalog fixture; history and reversal moved to the movements screen', () => {
    const names = new Set(catalog.operations.map((operation) => operation.name));
    expect(standard.definition.queries.filter((item) => !names.has(item.operation))).toEqual([]);
    expect(standard.definition.queries.some((item) => item.operation === 'stok.hareket.tersKayit' || item.operation === 'stok.hareket.listele')).toBe(false);
  });

  it('list requests balances page with filters and paging', async () => {
    setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    const first = gets('/api/warehouses/balances/page')[0];
    expect(query(first.url).get('page')).toBe('1');
    expect(query(first.url).get('pageSize')).toBe('25');
    expect(query(first.url).get('q')).toBeNull();
    await chooseWarehouse();
    await waitFor(() => expect(gets(`/api/warehouses/${W}/balances/page`)).toHaveLength(1), T);
    await chooseStockToggle('Pasifler', 'Evet');
    await waitFor(() => expect(query(gets(`/api/warehouses/${W}/balances/page`).at(-1)!.url).get('includeInactive')).toBe('true'), T);
    await chooseStockToggle('Minimum altı', 'Evet');
    await waitFor(() => expect(query(gets(`/api/warehouses/${W}/balances/page`).at(-1)!.url).get('belowMinimumOnly')).toBe('true'), T);
    fireEvent.change(input('suzgec'), { target: { value: 'kal' } });
    await waitFor(() => expect(calls.some((call) => call.url.startsWith(`/api/warehouses/${W}/balances/page`) && query(call.url).get('q') === 'kal')).toBe(true), T);
    const searched = calls.filter((call) => call.url.startsWith(`/api/warehouses/${W}/balances/page`) && query(call.url).get('q') === 'kal');
    expect(searched.every((call) => query(call.url).get('page') === '1' && query(call.url).get('includeInactive') === 'true')).toBe(true);
    await chooseStockToggle('Minimum altı', 'Hayır');
    await waitFor(() => {
      const latest = query(gets(`/api/warehouses/${W}/balances/page`).at(-1)!.url);
      expect(latest.get('belowMinimumOnly')).toBe('false');
      expect(latest.get('includeInactive')).toBe('true');
    }, T);
    await chooseStockToggle('Pasifler', 'Hayır');
    await waitFor(() => expect(query(gets(`/api/warehouses/${W}/balances/page`).at(-1)!.url).get('includeInactive')).toBe('false'), T);
    expect(writes()).toEqual([]);
    // "Tümü" depo süzgecini kaldırır: tüm depoların bakiyesi okunur.
    const before = gets('/api/warehouses/balances/page').length;
    fireEvent.click(screen.getByRole('button', { name: 'Depo seçimini temizle' }));
    await waitFor(() => expect(gets('/api/warehouses/balances/page').length).toBeGreaterThan(before), T);
  });

  it('searches the full permitted category catalog and submits both filters on the selected warehouse route', async () => {
    categoryRows = [...Array.from({ length: 204 }, (_, i) => ({ id: String(i), name: `Arşiv ${i}` })), { id: 'new', name: 'Özel Defterler' }];
    setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    await chooseWarehouse();
    const filters = within(screen.getByRole('region', { name: 'Süzgeçler' }));
    fireEvent.click(filters.getByRole('button', { name: 'Kategori' }));
    fireEvent.change(await screen.findByRole('combobox', { name: 'Kategori ara' }, T), { target: { value: 'Özel' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Özel Defterler' }, T));
    fireEvent.click(filters.getByRole('combobox', { name: 'Takip türü' }));
    fireEvent.click(within(await screen.findByRole('listbox', { name: 'Takip türü' }, T)).getByRole('option', { name: 'Lot' }));
    await waitFor(() => {
      const latest = query(gets(`/api/warehouses/${W}/balances/page`).at(-1)!.url);
      expect(latest.get('category')).toBe('Özel Defterler');
      expect(latest.get('trackingMode')).toBe('Lot');
      expect(latest.get('page')).toBe('1');
    }, T);
    expect(await screen.findByRole('cell', { name: 'Defter' }, T)).toBeTruthy();
    expect(screen.queryByRole('cell', { name: 'Kalem' })).toBeNull();
    fireEvent.click(within(screen.getByRole('complementary', { name: 'Filtre paneli' })).getByRole('button', { name: 'Sıfırla' }));
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    const reset = query(gets('/api/warehouses/balances/page').at(-1)!.url);
    expect(reset.get('category')).toBeNull();
    expect(reset.get('trackingMode')).toBeNull();
    expect(reset.get('page')).toBe('1');
    expect(writes()).toEqual([]);
  });

  it('hides category without catalog permission but keeps the authorized tracking filter', async () => {
    operations = catalog.operations.map((operation) => operation.name === 'stok.kategoriler' ? { ...operation, allowed: false } : operation) as Operation[];
    setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    const filters = within(screen.getByRole('region', { name: 'Süzgeçler' }));
    expect(filters.queryByRole('button', { name: 'Kategori' })).toBeNull();
    expect(filters.getByRole('combobox', { name: 'Takip türü' })).toBeTruthy();
    expect(gets('/api/stock/categories')).toEqual([]);
  });

  const optionalLabels = ['Ana Birim', 'Ana Barkod', 'Takip Türü', 'Rezerve Miktar', 'Maksimum Stok', 'Emniyet Stoku', 'Yeniden Sipariş Noktası', 'Tedarik Süresi'];
  const stockHeaders = () => [...document.querySelectorAll('.tenant-page-data-grid th:not([data-grid-utility]):not(.advanced-grid-select-cell)')]
    .map((header) => header.textContent ?? '');
  const columnBox = (name: string) =>
    screen.getByLabelText(name, { selector: 'input[type="checkbox"]' }) as HTMLInputElement;

  it('adds only the approved eight columns, hidden by default, and remembers individual choices including re-hide', async () => {
    const gridId = 'custom-page.@inventory-stock.liste';
    const key = 'nexora.grid.user.v1:' + JSON.stringify([JSON.stringify(['t1', 'u1']), gridId]);
    localStorage.setItem(key, JSON.stringify({ hiddenSet: true, hidden: [2], order: [7, 1, 0], widths: { 0: 199, 7: 43 }, pinned: { 7: 'right' } }));
    const first = setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    expect(stockHeaders().slice(0, 2)).toEqual(['Stok adı', 'Kod']);
    expect(stockHeaders()).not.toContain('Kategori');
    for (const label of optionalLabels) {
      expect(stockHeaders()).not.toContain(label);
      expect(columnBox(label).checked).toBe(false);
    }
    fireEvent.click(columnBox('Ana Birim'));
    fireEvent.click(columnBox('Ana Barkod'));
    expect(stockHeaders()).toEqual(expect.arrayContaining(['Ana Birim', 'Ana Barkod']));
    expect(await screen.findAllByRole('cell', { name: 'ADET' }, T)).toHaveLength(2);
    expect(screen.getByRole('cell', { name: '869KLM' })).toBeTruthy();
    expect(stockHeaders()).not.toContain('Takip Türü');
    fireEvent.click(columnBox('Ana Barkod'));
    const saved = JSON.parse(localStorage.getItem(key)!);
    expect(saved.widths[0]).toBe(199);
    expect(saved.widths[7]).toBeUndefined();
    expect(saved.pinned[7]).toBeUndefined();
    expect(saved.hidden).toContain(2);
    first.unmount();
    setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    expect(stockHeaders()).toContain('Ana Birim');
    expect(stockHeaders()).not.toContain('Ana Barkod');
    expect(stockHeaders()).not.toContain('Kategori');
  });

  it('exports visible list columns using configured labels and never exports a hidden optional field', async () => {
    vi.mocked(XLSX.writeFileXLSX).mockClear();
    setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    const workbookRows = async (count: number) => {
      await waitFor(() => expect(XLSX.writeFileXLSX).toHaveBeenCalledTimes(count), T);
      const book = vi.mocked(XLSX.writeFileXLSX).mock.calls[count - 1][0];
      const bytes = XLSX.write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
      const parsed = XLSX.read(bytes, { type: 'array' });
      return XLSX.utils.sheet_to_json<unknown[]>(parsed.Sheets[parsed.SheetNames[0]], { header: 1 });
    };
    const exportExcel = () => fireEvent.click(command('export'));
    exportExcel();
    const initially = await workbookRows(1);
    expect(initially[0]).toEqual(['Kod', 'Stok adı', 'Kategori', 'Depo bakiyesi', 'Kullanılabilir', 'Minimum', 'Durum']);
    expect(initially).toHaveLength(3);
    fireEvent.click(columnBox('Ana Barkod'));
    exportExcel();
    const shown = await workbookRows(2);
    expect(shown[0]).toContain('Ana Barkod');
    expect(shown[1]).toContain('869KLM');
    expect(shown[0]).not.toContain('Takip Türü');
    fireEvent.click(columnBox('Ana Barkod'));
    exportExcel();
    expect((await workbookRows(3))[0]).not.toContain('Ana Barkod');
    expect(writes()).toEqual([]);
  });

  it('shell CSV uses the same visible-only columns as Excel', async () => {
    const clips: Blob[] = [];
    const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => { clips.push(blob as Blob); return 'blob:stock-csv'; });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      setup();
      await screen.findByRole('cell', { name: 'Kalem' }, T);
      const runCsv = async () => { fireEvent.click(await menuItem(/CSV/)); };
      await runCsv();
      expect(await clips[0].text()).not.toContain('"Ana Barkod"');
      fireEvent.click(columnBox('Ana Barkod'));
      await runCsv();
      expect(await clips[1].text()).toContain('"Ana Barkod"');
      expect(await clips[1].text()).toContain('"869KLM"');
      fireEvent.click(columnBox('Ana Barkod'));
      await runCsv();
      expect(await clips[2].text()).not.toContain('"Ana Barkod"');
    } finally { create.mockRestore(); click.mockRestore(); }
  });

  it('Sıfırla arama ve süzgeçleri varsayılana döndürür', async () => {
    setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    await chooseWarehouse();
    await chooseStockToggle('Pasifler', 'Evet');
    await chooseStockToggle('Minimum altı', 'Evet');
    fireEvent.change(input('suzgec'), { target: { value: 'kal' } });
    const clear = within(screen.getByRole('complementary', { name: 'Filtre paneli' })).getByRole('button', { name: 'Sıfırla' });
    await waitFor(() => expect((clear as HTMLButtonElement).disabled).toBe(false), T);
    fireEvent.click(clear);
    await waitFor(() => {
      expect(warehouseSelect().getAttribute('data-placeholder')).toBe('true');
      expect(stockToggle('Pasifler').textContent).toBe('Hayır');
      expect(stockToggle('Minimum altı').textContent).toBe('Hayır');
      expect(input('suzgec').value).toBe('');
      expect((clear as HTMLButtonElement).disabled).toBe(true);
    }, T);
    await waitFor(() => expect(gets('/api/warehouses/balances/page').length).toBeGreaterThan(1), T);
  });

  it('saklanan süzgeç yalnız aynı firmada geri gelir (seçili depo başka firmaya taşınmaz)', async () => {
    const stored = JSON.stringify({ search: '', values: { warehouseId: W, includeInactive: true, belowMinimumOnly: true } });
    localStorage.setItem('nexora.filterBar.t2.@inventory-stock.suzgec', stored);
    localStorage.setItem('nexora.filterBar.@inventory-stock.suzgec', stored);
    setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    expect(gets(`/api/warehouses/${W}/balances/page`)).toEqual([]);
    expect(warehouseSelect().getAttribute('data-placeholder')).toBe('true');
    cleanup();
    calls = [];
    localStorage.setItem('nexora.filterBar.t1.@inventory-stock.suzgec', stored);
    setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    // Açılışta tek istek, doğrudan seçili depoyla.
    expect(gets('/api/warehouses/balances/page')).toEqual([]);
    const restored = query(gets(`/api/warehouses/${W}/balances/page`)[0].url);
    expect(restored.get('includeInactive')).toBe('true');
    expect(restored.get('belowMinimumOnly')).toBe('true');
    expect(stockToggle('Pasifler').textContent).toBe('Evet');
    expect(stockToggle('Minimum altı').textContent).toBe('Evet');
  });

  it('Filtre komutu (Ctrl+F) süzgeç alanının arama kutusuna odaklanır', async () => {
    setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    expect(command('filter')).toBeNull();
    expect(screen.getByRole('button', { name: 'Filtre paneli' })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'f', code: 'KeyF', ctrlKey: true });
    await waitFor(() => expect(document.activeElement).toBe(input('suzgec')), T);
    expect(input('suzgec').placeholder).toBe('Kod veya stok adıyla ara');
  });

  it('does not render the four summary cards or their wrapper on the standard stock list', async () => {
    const { container } = setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    expect(container.querySelector('.list-template-indicators')).toBeNull();
    expect(container.querySelector('.tenant-page-metric')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Minimum altı' }).textContent).toBe('Hayır');
    expect(screen.getByRole('columnheader', { name: 'Kullanılabilir' })).toBeTruthy();
  });

  it('keeps the negative stock badge in the heading and the count in the footer', async () => {
    setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    const heading = screen.getByRole('heading', { level: 1, name: 'Stok Kartları' }).closest('.list-v2-heading') as HTMLElement;
    expect(heading.querySelector('.list-v2-count')).toBeNull();
    expect(await screen.findByText('Kayıtları göster 1–2 / Toplam 2', {}, T)).toBeTruthy();
    const badge = within(heading).getByText('Negatif stok: Kapalı');
    expect(badge.getAttribute('title')).toContain('hareketler sıralı kaydedilir');
    expect(heading.querySelector('.list-template-title-badges')?.contains(badge)).toBe(true);
    expect(screen.queryByText('Negatif stok kuralı')).toBeNull();
    expect(screen.queryByText('Negatif stok koruması açık')).toBeNull();
    expect(screen.queryByText('Negatif stoka izin veriliyor')).toBeNull();
  });

  it('keeps the list full width when a stock card is selected', async () => {
    const { container } = setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    const toolbar = screen.getByRole('region', { name: 'Süzgeçler' });
    expect(container.querySelector('.list-workspace[data-filters-open="true"]')).toBeTruthy();
    expect(screen.getByRole('searchbox', { name: 'Stok ara' }).getAttribute('placeholder')).toBe('Kod veya stok adıyla ara');
    expect(within(toolbar).queryByPlaceholderText('Kod veya stok adıyla ara')).toBeNull();
    expect(warehouseSelect().tagName).toBe('BUTTON');
    expect(within(toolbar).getByRole('combobox', { name: 'Pasifler' }).textContent).toBe('Hayır');
    expect((screen.getByRole('complementary', { name: 'Filtre paneli' }).querySelector('.list-workspace-filter-reset') as HTMLButtonElement).disabled).toBe(true);
    expect(within(toolbar).getByRole('combobox', { name: 'Minimum altı' }).textContent).toBe('Hayır');
    const list = container.querySelector('.tenant-page-data-grid') as HTMLElement;
    expect(list.closest('.list-template-list')).not.toBeNull();
    expect(within(list).queryByRole('button', { name: 'Detay paneli' })).toBeNull();
    expect(Array.from(list.querySelectorAll('th:not(.advanced-grid-select-cell, .tenant-page-row-actions)')).map((th) => th.textContent)).toEqual([
      'Kod', 'Stok adı', 'Kategori', 'Depo bakiyesi', 'Kullanılabilir', 'Minimum', 'Durum',
    ]);
    const actionHead = screen.getByRole('columnheader', { name: 'İşlemler' });
    expect(actionHead.textContent).toBe('');
    expect(actionHead.getAttribute('draggable')).toBe('false');
    expect(actionHead.getAttribute('aria-sort')).toBeNull();
    const cells = Array.from(listRow('Kalem').querySelectorAll('td:not(.advanced-grid-select-cell, .tenant-page-row-actions)')).map((td) => td.textContent);
    expect(cells).toEqual(['KLM', 'Kalem', 'Kırtasiye', '5 ADET', '4 ADET', '10 ADET', 'Minimum altı']);

    expect(container.querySelector('.list-template-detail')).toBeNull();
    await selectCard();
    expect(listRow('Kalem').getAttribute('aria-current')).toBe('true');
    expect(container.querySelector('.list-template-detail')).toBeNull();
    expect(container.querySelector('.list-template-list')!.classList.contains('is-full-width')).toBe(true);
    expect(gets(`/api/stock/items/${S1}/balances`)).toEqual([]);
    expect(calls.some((call) => call.url.includes('/transactions'))).toBe(false);
  });

  it('keeps the scrolling row menu outside the data column settings', async () => {
    const { container } = setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    const header = screen.getByRole('columnheader', { name: 'İşlemler' });
    expect(header.textContent).toBe('');
    expect(header.style.top).toBe('auto');
    expect(header.style.right).toBe('0px');
    const menu = container.querySelector<HTMLDetailsElement>('.list-workspace-pager .list-workspace-settings-menu')!;
    fireEvent.click(menu.querySelector('summary')!);
    const overview = within(menu).getByRole('group', { name: 'Görünen sütunlar' });
    expect(within(overview).getByRole('checkbox', { name: 'Kod' })).toBeTruthy();
    expect(within(overview).queryByRole('checkbox', { name: 'İşlemler' })).toBeNull();
    fireEvent.click(within(menu).getByRole('button', { name: 'Elle düzenle' }));
    const manual = within(menu).getByRole('group', { name: 'Sütun genişliği ve sabitleme' });
    expect(within(manual).getByRole('spinbutton', { name: 'Kod sütun genişliği piksel' })).toBeTruthy();
    expect(within(manual).queryByText('İşlemler')).toBeNull();
    const row = listRow('Kalem');
    const rowMenu = within(row).getByRole('button', { name: 'Satır işlemleri' });
    fireEvent.doubleClick(rowMenu);
    fireEvent.doubleClick(rowMenu.closest('td')!);
    expect(navigations).toEqual([]);
    fireEvent.doubleClick(within(row).getByText('Kalem'));
    await waitFor(() => expect(navigations).toHaveLength(1), T);
    expect(navigations[0]).toMatchObject({ page: 'inventory-stock-create', params: { id: S1 } });
  });

  it('Kartı aç opens the selected card on the read-only card view in a new tab', async () => {
    setup();
    await selectCard();
    fireEvent.click(rowMenuItem('Kalem', 'Görüntüle'));
    await waitFor(() => expect(navigations).toHaveLength(1), T);
    expect(navigations[0]).toMatchObject({ page: 'inventory-stock-card', params: { id: S1 } });
    expect(writes()).toEqual([]);
  });

  it('keeps Hareketler on the toolbar, then opens movements for the selected card without writing', async () => {
    setup();
    const toolbar = await screen.findByRole('toolbar', { name: 'İşlemler' }, T);
    const button = await within(toolbar).findByRole<HTMLButtonElement>('button', { name: 'Hareketler' }, T);
    expect(button.disabled || button.getAttribute('aria-disabled') === 'true').toBe(true);
    fireEvent.click(button);
    expect(navigations).toEqual([]);
    await selectCard();
    await waitFor(() => expect(button.disabled || button.getAttribute('aria-disabled') === 'true').toBe(false), T);
    fireEvent.click(button);
    await waitFor(() => expect(navigations).toHaveLength(1), T);
    expect(navigations[0]).toMatchObject({ page: 'inventory-stock-movements', params: { stockItemId: S1 }, replace: false });
    expect(writes()).toEqual([]);
  });

  it('Hareketler › opens the movements screen with the card as page parameter', async () => {
    setup();
    await selectCard();
    fireEvent.click(rowMenuItem('Kalem', 'Hareketler'));
    await waitFor(() => expect(navigations).toHaveLength(1), T);
    expect(navigations[0]).toMatchObject({ page: 'inventory-stock-movements', params: { stockItemId: S1 }, replace: false });
  });

  it('keeps Sil discoverable but disabled before a stock row is selected', async () => {
    setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    fireEvent.click(screen.getByRole('button', { name: 'Diğer işlemler' }));
    const menu = await screen.findByRole('menu', {}, T);
    const item = within(menu).getByRole('menuitem', { name: /^Sil/ }) as HTMLButtonElement;
    expect(item.disabled).toBe(true);
    fireEvent.click(item);
    expect(writes()).toEqual([]);
  });

  it('Sil names the selected stock card in the confirmation', async () => {
    setup();
    await selectCard();
    expect(screen.queryByRole('button', { name: /^Sil$/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Diğer işlemler' }));
    const menu = await screen.findByRole('menu', {}, T);
    expect(within(menu).getByRole('group', { name: 'Stok hareketleri' })).toBeTruthy();
    const deleteItem = within(within(menu).getByRole('group', { name: 'Silme' })).getByRole('menuitem', { name: /^Sil/ });
    expect(deleteItem.querySelector('svg')).toBeTruthy();
    expect(writes()).toEqual([]);
    fireEvent.click(deleteItem);
    const dialog = await screen.findByRole('alertdialog', {}, T);
    expect(within(dialog).getByRole('heading').textContent).toMatch(/^\S+ · Kalem stok kartı silinsin mi\?$/);
  });

  it('tenant user gating', async () => {
    operations = catalog.operations.map((operation) => ['stok.kart.sil', 'stok.kart.birimEkle', 'stok.kart.birimSil'].includes(operation.name)
      ? { ...operation, allowed: false } : operation);
    setup('TenantUser');
    await selectCard();
    fireEvent.click(screen.getByRole('button', { name: 'Diğer işlemler' }));
    const menu = await screen.findByRole('menu', {}, T);
    const deleteItem = within(menu).getByRole('menuitem', { name: /^Sil/ }) as HTMLButtonElement;
    expect(deleteItem.disabled).toBe(true);
    expect(deleteItem.title).toContain('Bu işlem için yetkiniz yok');
    fireEvent.click(deleteItem);
    expect(writes()).toEqual([]);
    // Kart formu ayrı ekrandadır (inventory-stock-create); birim kuralı orada sınanır.
    expect(command('open').getAttribute('aria-disabled')).not.toBe('true');
  });

  it('yeni opens the card screen in its own tab', async () => {
    setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    await ready('new');
    fireEvent.keyDown(document.body, { key: 'F2' });
    await waitFor(() => expect(navigations).toHaveLength(1), T);
    expect(navigations[0]).toEqual({ page: 'inventory-stock-create', params: { stockList: 'inventory-stock' }, replace: false, from: 'inventory-stock' });
    // Liste kart formu taşımaz: pencere açılmaz, form kaynakları okunmaz.
    expect(screen.queryByRole('dialog', { name: /^Stok kartı/ })).toBeNull();
    expect(document.getElementById('page-input-kod')).toBeNull();
    for (const path of ['/api/stock/items/custom-fields', '/api/manufacturing/boms']) expect(gets(path)).toEqual([]);
    expect(writes()).toEqual([]);
  });

  it('Düzenle (aç) opens the selected card on the edit form; Enter and double click too', async () => {
    setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    expect(await commandReason(command('open'))).toContain('Önce bir kayıt seçin');
    expect(command('open').getAttribute('aria-disabled')).toBe('true');
    await selectCard();
    fireEvent.click(command('open'));
    await waitFor(() => expect(navigations).toHaveLength(1), T);
    expect(navigations[0]).toEqual({ page: 'inventory-stock-create', params: { id: S1, stockList: 'inventory-stock' }, replace: false, from: 'inventory-stock' });
    // Seçili satırda Enter aynı Aç komutudur.
    listRow('Kalem').focus();
    fireEvent.keyDown(listRow('Kalem'), { key: 'Enter' });
    await waitFor(() => expect(navigations).toHaveLength(2), T);
    expect(navigations[1].params).toEqual({ id: S1, stockList: 'inventory-stock' });
    // Başka bir satıra çift tıklama o satırı seçer ve onu açar.
    fireEvent.doubleClick(listRow('Defter'));
    await waitFor(() => expect(navigations).toHaveLength(3), T);
    expect(navigations[2]).toEqual({ page: 'inventory-stock-create', params: { id: S2, stockList: 'inventory-stock' }, replace: false, from: 'inventory-stock' });
    expect(listRow('Defter').getAttribute('aria-current')).toBe('true');
    expect(writes()).toEqual([]);
  });

  it('a save on the card screen refreshes the open list', async () => {
    setup();
    await screen.findByRole('cell', { name: 'Kalem' }, T);
    await settle(100);
    const before = gets('/api/warehouses/balances/page').length;
    // Kart ekranının afterSaveButton gezinmesi (listeye dön + yenile).
    act(() => { openWorkspacePage({ page: 'inventory-stock', params: {}, replace: true, from: 'inventory-stock-create', refresh: true }); });
    await waitFor(() => expect(gets('/api/warehouses/balances/page').length).toBeGreaterThan(before), T);
    // Yenilemesiz gezinme listeyi yeniden okumaz.
    await settle(400);
    const after = gets('/api/warehouses/balances/page').length;
    act(() => { openWorkspacePage({ page: 'inventory-stock', params: {}, replace: true, from: 'inventory-stock-create' }); });
    await settle(400);
    expect(gets('/api/warehouses/balances/page').length).toBe(after);
  });

  it('Hareket gir does not depend on the filter depot: the depot is chosen in the window, then one movement posts', async () => {
    setup();
    await selectCard();
    const item = await menuItem(/Manuel stok girişi \/ çıkışı/);
    expect(item.hasAttribute('disabled')).toBe(false);
    fireEvent.click(item);
    const dialog = await screen.findByRole('dialog', { name: 'Manuel stok girişi / çıkışı — KLM · Kalem' }, T);
    // Pencere yalnız giriş yapar: geçmiş tablosu, ters kayıt ve lot / seri ızgarası yok.
    expect(within(dialog).queryByText('Hareket 3')).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Ters kayıt' })).toBeNull();
    expect(within(dialog).queryByText('Lot / seri takipli kart')).toBeNull();
    await pickDialogDepot('Merkez');
    type('hareketMiktari', '3');
    type('hareketAciklamasi', 'Sayım farkı');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(writes()).toHaveLength(1), T);
    expect(writes()[0].url).toBe(`/api/warehouses/${W}/stock/${S1}/transactions`);
    const body = JSON.parse(writes()[0].body!) as Record<string, unknown>;
    expect(body).toMatchObject({ direction: 'Receipt', quantity: 3, description: 'Sayım farkı' });
    expect(body.tracking ?? []).toEqual([]);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /^Manuel stok/ })).toBeNull(), T);
    expect(calls.some((call) => call.url.includes('/reverse'))).toBe(false);
  });

  it('a lot-tracked card captures allocation rows in the movement window', async () => {
    setup();
    await selectCard('Defter', S2);
    fireEvent.click(await menuItem(/Manuel stok girişi \/ çıkışı/));
    const dialog = await screen.findByRole('dialog', { name: 'Manuel stok girişi / çıkışı — DFT · Defter' }, T);
    await pickDialogDepot('Merkez');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Satır ekle' }));
    fireEvent.change(document.getElementById('page-grid-hareketTakipIzgarasi-yeni-1-trackingCode')!, { target: { value: 'LOT-01' } });
    fireEvent.change(document.getElementById('page-grid-hareketTakipIzgarasi-yeni-1-quantity')!, { target: { value: '2' } });
    type('hareketMiktari', '2');
    type('hareketAciklamasi', 'Lot girişi');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(writes()).toHaveLength(1), T);
    expect(JSON.parse(writes()[0].body!)).toMatchObject({ direction: 'Receipt', tracking: [{ trackingCode: 'LOT-01', quantity: 2 }] });
  });

  it('deactivate confirms and shows server conflict text', async () => {
    failures = [{ method: 'POST', url: `/api/stock/items/${S1}/deactivate`, status: 409, error: 'Bakiyesi sıfır olmayan stok kartı devre dışı bırakılamaz.' }];
    setup();
    await selectCard();
    fireEvent.click(await menuItem(/Devre dışı bırak/));
    const confirm = await screen.findByRole('alertdialog');
    expect(confirm.textContent).toContain('“Kalem” devre dışı bırakılsın mı?');
    fireEvent.click(within(confirm).getByRole('button', { name: /Onayla|Devre dışı bırak/ }));
    await waitFor(() => expect(writes()).toHaveLength(1), T);
    // Kaynak satır (stok.kart.getir) gövdeye taşınır; sunucu yalnız rowVersion ve confirmation alanlarını okur.
    expect(writes()[0].url).toBe(`/api/stock/items/${S1}/deactivate`);
    expect(JSON.parse(writes()[0].body!)).toMatchObject({ rowVersion: 'rv-KLM', confirmation: true });
    await waitFor(() => expect(document.body.textContent).toContain('Bakiyesi sıfır olmayan stok kartı devre dışı bırakılamaz.'), T);
  });
});
