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
import catalog from './inventoryStockCardOperations.fixture.json';

// "Stok kartı görüntüleme" standart tanımı (inventory-stock-card.json, taslak 25): Stok Kartları'nın Aç'ı `id` ile açar; kart salt
// okunurdur, Düzenle aynı kimlikle düzenleme ekranına gider. Göstergeler kartın toplam bakiyesinden, sekmeler kartın depo, hareket,
// lot / seri, birim ve özel alan okumalarından gelir; tek yazma Hareket gir penceresidir. API sahte yanıtlar döner.

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));
vi.mock('../authApi', async (load) => ({ ...(await load<typeof import('../authApi')>()), authenticatedFetch: async () => new Response('image', { status: 200 }) }));

type Definition = { schemaVersion: number; components: { id: string; type: string; props?: Record<string, unknown> }[]; queries: { id: string; operation: string }[] };
const KEY = 'inventory-stock-card';
const standard = JSON.parse(readFileSync(resolve(process.cwd(), `../../src/Hosts/AIERP.Api/SystemPages/Standards/${KEY}.json`), 'utf8')) as
  { title: string; version: number; stage: string; definition: Definition };

const S1 = '11111111-0000-0000-0000-000000000001';
const W1 = 'aaaaaaaa-0000-0000-0000-000000000001';
const W2 = 'aaaaaaaa-0000-0000-0000-000000000002';
const W3 = 'aaaaaaaa-0000-0000-0000-000000000003';
const jwt = (role: string) => `x.${btoa(JSON.stringify({ sub: 'u1', role, tenant_id: 't1' })).replace(/=+$/, '')}.y`;

let tracking = 'None';
const card = () => ({
  id: S1, code: 'STK-0001', name: 'TEST ÜRÜN 1', barcode: '8690000000017', unitCode: 'EA', category: 'Hammadde', minimumStock: 0, isActive: true,
  createdAt: '2026-11-12T08:30:00Z', rowVersion: 'rv', trackingMode: tracking, procurementLeadTimeDays: 7, manufacturingLeadTimeDays: 0,
  purchaseListPrice: 380, salesListPrice: 450, priceCurrencyCode: 'TRY', purchaseVatPercent: 20, salesVatPercent: 20, exciseTaxPercent: 0,
  communicationTaxPercent: 0, purchaseDiscountPercent: 0, salesDiscountPercent: 5, maximumStock: null, reorderPoint: null, safetyStock: 0,
  netWeight: 1.2, grossWeight: null, length: null, width: null, height: null, productImageUrl: null, purchaseAccountCode: null,
  salesAccountCode: null, costAccountCode: null, marketplaceProductId: null, parentStockItemId: null, isVariantParent: false,
  withholdingTaxPercent: 0, stampTaxPercent: 0,
});
const balance = () => ({
  items: [{
    balance: { stockItemId: S1, code: 'STK-0001', name: 'TEST ÜRÜN 1', unitCode: 'EA', minimumStock: 0, quantityOnHand: 3, belowMinimum: false,
      reservedQuantity: 1, availableQuantity: 2, valuationAmountBase: 1350, unvaluedQuantity: 0, baseCurrencyCode: 'TRY' },
    stockItem: card(), status: 'Yeterli',
  }],
  page: 1, pageSize: 25, totalCount: 1, belowMinimumCount: 0, pageValuationAmountBase: 1350, pageAvailableQuantity: 2, pageUnitCode: 'EA',
  pageAvailableCount: 1, pageUnvaluedCount: 0, baseCurrencyCode: 'TRY',
});
const movement = (id: string, entryDate: string, direction: string, quantity: number, balanceAfter = 0, documentLabel: string | null = null) => ({
  id, entryDate, direction, quantity, description: `Hareket ${id}`, reversalOfId: null, isReversal: false, hasReversal: false, unitCostBase: 450,
  enteredQuantity: null, enteredUnitCode: null, tracking: null, storageLocationId: null, storageLocationCode: null, storageLocationName: null,
  warehouseId: W1, warehouseCode: 'MRK', warehouseName: 'Merkez', baseUnitCode: 'EA', displayQuantity: quantity, displayUnitCode: 'EA', trackingText: null,
  documentType: documentLabel ? 'SalesDelivery' : null, documentId: documentLabel ? 'dddddddd-0000-0000-0000-000000000001' : null,
  documentCode: documentLabel ? documentLabel.split(' ').pop() : null, documentLabel, balanceAfter,
});

type Call = { url: string; method: string; body?: string };
let calls: Call[] = [];
let navigations: WorkspaceOpenRequest[] = [];
const onNavigate = (event: Event) => { navigations.push((event as CustomEvent<WorkspaceOpenRequest>).detail); };

function respond(url: string, method: string): unknown {
  if (method === 'GET' && /^\/api\/stock\/items\/[^/?]+\/images$/.test(url)) return [{ id: 'm1', contentType: 'image/png', isMain: true }];
  const [path] = url.split('?');
  if (method === 'GET') {
    if (path === `/api/stock/items/${S1}`) return card();
    if (path === '/api/warehouses/balances/page') return balance();
    if (path === `/api/stock/items/${S1}/balances`) {
      return [{ warehouseId: W1, warehouseCode: 'MRK', warehouseName: 'Merkez', quantityOnHand: 3, reservedQuantity: 1, availableQuantity: 2, valuationAmountBase: 1350, unvaluedQuantity: 0, baseCurrencyCode: 'TRY' },
        { warehouseId: W2, warehouseCode: 'URT', warehouseName: 'Üretim deposu', quantityOnHand: 0, reservedQuantity: 0, availableQuantity: 0, valuationAmountBase: 0, unvaluedQuantity: 0, baseCurrencyCode: 'TRY' }];
    }
    if (path === `/api/stock/items/${S1}/transactions`) {
      const items = [movement('h1', '2026-11-28', 'Issue', 2, 3, 'Satış irsaliyesi SI-0007'), movement('h2', '2026-11-20', 'Receipt', 5, 5)];
      return { items, page: 1, pageSize: 25, totalCount: items.length };
    }
    if (path === '/api/inventory-tracking/balances') {
      const items = tracking === 'Lot'
        ? [{ stockItemId: S1, stockItemCode: 'STK-0001', stockItemName: 'TEST ÜRÜN 1', unitCode: 'EA', trackingMode: 'Lot', warehouseId: W1, warehouseCode: 'MRK',
          warehouseName: 'Merkez', trackingCode: 'LOT-2611', expiryDate: '2027-06-30', quantityOnHand: 3, lastMovementDate: '2026-11-28' }]
        : [];
      return { items, page: 1, pageSize: 25, totalCount: items.length };
    }
    if (path === `/api/stock/items/${S1}/units`) return { baseUnitCode: 'EA', conversions: [{ id: 'u1', unitCode: 'KOLI', factorToBase: 12, isActive: true }] };
    if (path === `/api/stock/items/${S1}/custom-fields`) {
      return [{ definitionId: 'd1', code: 'RENK', label: 'Renk', dataType: 'Text', maxLength: 40, definitionVersion: 1, isRequired: false, value: 'Mavi' }];
    }
    if (path === '/api/warehouses') {
      return [{ id: W1, code: 'MRK', name: 'Merkez', isActive: true, rowVersion: 'w1' }, { id: W2, code: 'URT', name: 'Üretim deposu', isActive: true, rowVersion: 'w2' },
        { id: W3, code: 'ESK', name: 'Eski depo', isActive: false, rowVersion: 'w3' }];
    }
    if (/^\/api\/warehouses\/[^/]+\/locations$/.test(path)) return [];
  } else if (method === 'POST' && path === `/api/warehouses/${W2}/stock/${S1}/transactions`) {
    return movement('h3', '2026-11-29', 'Receipt', 4);
  }
  throw new Error(`unexpected ${method} ${url}`);
}

function setup(id: string | null = S1) {
  setPageParams(KEY, id ? { id } : {});
  api.mockImplementation(async (endpoint: string, _token: string, init?: RequestInit) => {
    if (endpoint === `/api/system-pages/${KEY}/published`) {
      return { id: 'sp', code: `@${KEY}`, name: standard.title, description: null, revision: 1, forms: [], rights: { view: true, insert: true, update: true, delete: true },
        screenKey: KEY, source: 'standard', standardVersion: standard.version, definitionJson: JSON.stringify(standard.definition) };
    }
    if (endpoint === '/api/custom-pages/erp-operations') return catalog;
    const method = init?.method ?? 'GET';
    calls.push({ url: endpoint, method, body: typeof init?.body === 'string' ? init.body : undefined });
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
const gets = (path: string) => calls.filter((call) => call.method === 'GET' && call.url.split('?')[0] === path);
const writes = () => calls.filter((call) => call.method !== 'GET');
const input = (id: string) => document.getElementById(`page-input-${id}`) as HTMLInputElement;
// Görüntüleme kartındaki salt okunur alanın gösterilen değeri (kutu değil düz metin).
const shown = (id: string) => document.querySelector(`[data-input-id="${id}"] b`)?.textContent ?? null;
const text = () => document.body.textContent ?? '';
const tab = (name: RegExp) => screen.findByRole('tab', { name }, T);
const header = () => document.querySelector('.tenant-page-record-header') as HTMLElement;
const openCard = async () => {
  setup();
  await waitFor(() => expect(text()).toContain('Depo bakiyesi'), T);
};

beforeEach(() => {
  calls = []; navigations = []; tracking = 'None'; api.mockReset(); localStorage.clear();
  window.addEventListener(OPEN_PAGE_EVENT, onNavigate);
});
afterEach(() => {
  cleanup();
  window.removeEventListener(OPEN_PAGE_EVENT, onNavigate);
  for (const page of [KEY, 'inventory-stock-create']) setPageParams(page, {});
});

describe('Stok kartı görüntüleme standart tanımı', { timeout: 30000 }, () => {
  it('is a version 2 record-template preview and uses only operations from the catalog fixture', () => {
    expect(standard.stage).toBe('preview');
    expect(standard.version).toBe(5);
    const names = new Set(catalog.operations.map((operation) => operation.name));
    expect(standard.definition.queries.filter((item) => !names.has(item.operation))).toEqual([]);
  });

  it('without id: no card data is read and a note points to the list', async () => {
    setup(null);
    await waitFor(() => expect(text()).toContain('Stok kartı seçilmedi ya da bulunamadı.'), T);
    await new Promise((done) => setTimeout(done, 100));
    expect(calls.filter((call) => call.url.startsWith('/api/stock') || call.url.startsWith('/api/inventory-tracking') || call.url.includes('/balances/page'))).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Düzenle' })).toBeNull();
  });

  it('header, badges and four indicators come from the card and its total balance; every read is filtered by the card', async () => {
    await openCard();
    expect(within(header()).getByText('TEST ÜRÜN 1')).toBeTruthy();
    expect(header().textContent).toContain('STK-0001');
    expect(header().textContent).toContain('Hammadde');
    expect(screen.getByText('Etkin')).toBeTruthy();
    expect(screen.queryByText('Lot takipli')).toBeNull();
    // Indicators sit side by side in one grid after the badges, each with the card unit or the base currency.
    const grid = document.querySelector('.record-template-indicators') as HTMLElement;
    const tiles = [...grid.querySelectorAll('.tenant-page-metric')].map((tile) => tile.textContent ?? '');
    expect(tiles).toHaveLength(4);
    expect(tiles[0]).toContain('Depo bakiyesi'); expect(tiles[0]).toContain('3 EA');
    expect(tiles[1]).toContain('Kullanılabilir'); expect(tiles[1]).toContain('2 EA');
    expect(tiles[2]).toContain('Rezerve'); expect(tiles[2]).toContain('1 EA');
    expect(tiles[3]).toContain('Stok değeri'); expect(tiles[3]).toContain('1.350,00 TRY');
    // The total balance is read for this card only (all warehouses), never the unfiltered list.
    const [balanceRead] = gets('/api/warehouses/balances/page');
    expect(new URLSearchParams(balanceRead.url.split('?')[1]).get('stockItemId')).toBe(S1);
    await waitFor(() => expect(gets('/api/inventory-tracking/balances').length).toBeGreaterThan(0), T);
    for (const call of gets('/api/inventory-tracking/balances')) expect(new URLSearchParams(call.url.split('?')[1]).get('stockItemId')).toBe(S1);
    expect(writes()).toEqual([]);
  });

  it('Belge hücresi ilgili kaynak belgeyi açar', async () => {
    await openCard();
    fireEvent.click(await tab(/^Hareketler/));
    fireEvent.click(await screen.findByRole('button', { name: /Satış irsaliyesi SI-0007/ }, T));
    expect(navigations.at(-1)).toMatchObject({ page: 'sales-delivery-document', params: { id: 'dddddddd-0000-0000-0000-000000000001' } });
  });

  it('Özet shows read-only card facts, the depot bars and the last five movements from their own read', async () => {
    await openCard();
    await waitFor(() => expect(shown('ozSatisFiyati')).toBe('450'), T);
    // Salt okunur alanlar düzenlenebilir kutu olarak çizilmez, düz değerdir.
    for (const id of ['ozMinimum', 'ozSatisFiyati', 'ozTedarik', 'ozNetAgirlik']) { expect(input(id)).toBeNull(); expect(shown(id)).not.toBeNull(); }
    expect(shown('ozTedarik')).toBe('7');
    expect(shown('ozOlusturulma')).toBe('12.11.2026');
    await waitFor(() => expect(text()).toContain('Üretim deposu'), T);
    await waitFor(() => expect(text()).toContain('28.11.2026'), T);
    // Özet's own movement read asks for five rows; the Hareketler tab pages separately.
    const pageSizes = gets(`/api/stock/items/${S1}/transactions`).map((call) => new URLSearchParams(call.url.split('?')[1]).get('pageSize'));
    expect(pageSizes).toContain('5');
    expect(pageSizes.some((size) => size !== '5')).toBe(true);
  });

  it('Hareketler and Son hareketler show the source document and the balance after each movement in the base unit', async () => {
    await openCard();
    // Özet: the last movements carry Belge and Bakiye too.
    const recentRow = await waitFor(() => {
      const row = [...document.querySelectorAll('tr')].find((tr) => tr.textContent?.includes('28.11.2026'));
      expect(row).toBeTruthy();
      return row!;
    }, T);
    expect(recentRow.textContent).toContain('Satış irsaliyesi SI-0007');
    fireEvent.click(await tab(/^Hareketler/));
    await waitFor(() => expect(screen.getAllByRole('columnheader', { name: /^Belge/ }).length).toBeGreaterThan(0), T);
    expect(screen.getAllByRole('columnheader', { name: /^Bakiye/ }).length).toBeGreaterThan(0);
    const rows = [...document.querySelectorAll('tr')].filter((tr) => tr.textContent?.includes('Hareket h1'));
    expect(rows).toHaveLength(1);
    const cells = [...rows[0].querySelectorAll('td')].map((cell) => cell.textContent?.trim() ?? '');
    expect(cells).toContain('Satış irsaliyesi SI-0007');
    // Bakiye: 3 in the card's base unit, next to the issued quantity (2 EA).
    expect(cells.some((cell) => /^3\s*EA$/.test(cell))).toBe(true);
    expect(cells.some((cell) => /^2\s*EA$/.test(cell))).toBe(true);
    const manual = [...document.querySelectorAll('tr')].find((tr) => tr.textContent?.includes('Hareket h2'))!;
    expect([...manual.querySelectorAll('td')].some((cell) => /^5\s*EA$/.test(cell.textContent?.trim() ?? ''))).toBe(true);
  });

  it('Düzenle opens the card form with the same id in this tab', async () => {
    await openCard();
    fireEvent.click(within(header()).getByRole('button', { name: 'Düzenle' }));
    await waitFor(() => expect(navigations).toHaveLength(1), T);
    expect(navigations[0]).toMatchObject({ page: 'inventory-stock-create', params: { id: S1 }, replace: true });
  });

  it('Lot / seri: a lot-tracked card lists its lots; an untracked one says so', async () => {
    await openCard();
    fireEvent.click(await tab(/Lot \/ seri/));
    await waitFor(() => expect(text()).toContain('Bu kart lot / seri takipli değil.'), T);
    cleanup(); calls = [];
    tracking = 'Lot';
    await openCard();
    expect(screen.getByText('Lot takipli')).toBeTruthy();
    fireEvent.click(await tab(/Lot \/ seri/));
    expect(await screen.findByText('LOT-2611', {}, T)).toBeTruthy();
    expect(text()).not.toContain('Bu kart lot / seri takipli değil.');
  });

  it('Birimler ve fiyatlar and Özel alanlar show the units, prices and custom field values', async () => {
    await openCard();
    fireEvent.click(await tab(/Birimler ve fiyatlar/));
    expect(await screen.findByText('KOLI', {}, T)).toBeTruthy();
    expect(shown('bfSatisIskonto')).toBe('%5');
    fireEvent.click(await tab(/Özel alanlar/));
    expect(await screen.findByText('Mavi', {}, T)).toBeTruthy();
  });

  it('Hareket gir posts one movement to the warehouse chosen in the window (active ones only) and refreshes the card', async () => {
    await openCard();
    await waitFor(() => expect(gets('/api/warehouses').length).toBeGreaterThan(0), T);
    const before = gets('/api/warehouses/balances/page').length;
    fireEvent.click(within(header()).getByRole('button', { name: /Hareket gir/ }));
    const dialog = await screen.findByRole('dialog', { name: /Stok hareketi · STK-0001/ }, T);
    const depot = input('hareketDeposu');
    fireEvent.focus(depot);
    fireEvent.change(depot, { target: { value: 'de' } });
    expect(await screen.findByRole('option', { name: /Üretim deposu/ }, T)).toBeTruthy();
    expect(screen.queryByRole('option', { name: /Eski depo/ })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: /Üretim deposu/ }));
    fireEvent.change(input('hareketMiktari'), { target: { value: '4' } });
    fireEvent.change(input('hareketAciklamasi'), { target: { value: 'Sayım farkı' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(writes()).toHaveLength(1), T);
    expect(writes()[0].url).toBe(`/api/warehouses/${W2}/stock/${S1}/transactions`);
    expect(JSON.parse(writes()[0].body!)).toMatchObject({ direction: 'Receipt', quantity: 4, description: 'Sayım farkı' });
    await waitFor(() => expect(gets('/api/warehouses/balances/page').length).toBeGreaterThan(before), T);
  });
});

describe('Stok kartı görüntüleme: Resimler sekmesi', { timeout: 30000 }, () => {
  it('shows the main image in the tab and the header, without write controls', async () => {
    URL.createObjectURL = () => 'blob:main'; URL.revokeObjectURL = () => {};
    await openCard();
    fireEvent.click(await tab(/^Resimler/));
    expect(await screen.findByRole('img', { name: 'Stok kartı ana resmi' }, T)).toBeTruthy();
    await waitFor(() => expect(header().querySelector('.stock-image-header')).toBeTruthy(), T);
    expect(screen.queryByLabelText('Resim ekle')).toBeNull();
    expect(text()).toContain('Resimler Düzenle ekranından eklenir.');
    expect(writes()).toEqual([]);
  });
});
