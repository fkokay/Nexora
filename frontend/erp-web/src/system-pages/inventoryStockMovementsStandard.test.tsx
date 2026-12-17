import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { ActionBarSlotProvider } from '../action-bar/ActionBarSlot';
import { CommandProvider } from '../commands/CommandProvider';
import { ConfirmDialogHost } from '../confirmDialog';
import { setPageParams } from '../pageNavigation';
import { KeepAliveViews } from '../WorkspaceComponents';
import TenantCustomPage from '../TenantCustomPage';
import catalog from './inventoryStockMovementsOperations.fixture.json';
import { showAllGridColumns } from './gridShowAll';

// Stok Hareketleri standart tanımı (inventory-stock-movements.json) gerçek çalışma zamanıyla çizilir; API sahte yanıtlar döner.
// Liste kalıbı: süzgeç alanında stok ve depo seçimi (seçenekler stok.bakiye.sayfa / depo.listele); seçilince göstergeler
// (stok.bakiye.kart), hareketler (stok.hareket.gecmisi) ve satır eylemi Ters kayıt (stok.hareket.tersKayit).
// `inventoryStockMovementsOperations.fixture.json`, ErpOperationCatalog'un bu sayfanın kullandığı işlemlerinin anlık
// görüntüsüdür (allowed: true); InventoryStockMovementsStandardTests.Frontend_fixture_matches_catalog canlı katalogla karşılaştırır.

const { api, downloadXlsx } = vi.hoisted(() => ({ api: vi.fn(), downloadXlsx: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));
vi.mock('../general-ledger/ledgerReportUtils', async (load) => ({
  ...await load<typeof import('../general-ledger/ledgerReportUtils')>(), downloadXlsx,
}));

type Definition = { schemaVersion: number; components: { id: string; type: string; props?: Record<string, unknown> }[]; queries: { id: string; operation: string }[] };

// Vitest runs from frontend/erp-web.
const standardPath = resolve(process.cwd(), '../../src/Hosts/AIERP.Api/SystemPages/Standards/inventory-stock-movements.json');
const standard = JSON.parse(readFileSync(standardPath, 'utf8')) as { screenKey: string; title: string; definition: Definition };

const KEY = 'inventory-stock-movements';
const W = 'aaaaaaaa-0000-0000-0000-000000000001';
const S1 = '11111111-0000-0000-0000-000000000001';
const S2 = '11111111-0000-0000-0000-000000000002';
const S3 = '11111111-0000-0000-0000-000000000003';
const E1 = 'eeeeeeee-0000-0000-0000-000000000001';
const BALANCES = '/api/warehouses/balances/page';
const WAREHOUSE_BALANCES = `/api/warehouses/${W}/balances/page`;

const jwt = (role: string) => `x.${btoa(JSON.stringify({ sub: 'u1', role, tenant_id: 't1' })).replace(/=+$/, '')}.y`;

const card = (id: string, code: string, name: string) => ({
  id, code, name, barcode: null, unitCode: 'ADET', category: 'Kırtasiye', minimumStock: 0, isActive: true, createdAt: '2026-01-01T00:00:00Z', rowVersion: `rv-${code}`,
});
const balanceItem = (stockItem: ReturnType<typeof card>, quantity: number) => ({
  balance: {
    stockItemId: stockItem.id, code: stockItem.code, name: stockItem.name, unitCode: stockItem.unitCode, minimumStock: 0, quantityOnHand: quantity,
    belowMinimum: false, reservedQuantity: 0, availableQuantity: quantity, valuationAmountBase: quantity * 5, unvaluedQuantity: 0, baseCurrencyCode: 'TRY',
  },
  stockItem, status: 'Yeterli',
});
const balanceItems = [balanceItem(card(S1, 'KLM', 'Kalem'), 1100), balanceItem(card(S2, 'DFT', 'Defter'), 20)];
const searchedItem = balanceItem(card(S3, 'PMP-030', 'Pompa gövdesi'), 17);
const movement = (id: string, extra: Record<string, unknown> = {}) => ({
  id, entryDate: '2026-11-02', direction: 'Receipt', quantity: 24, description: `Hareket ${id.slice(-1)}`, reversalOfId: null, isReversal: false,
  hasReversal: false, unitCostBase: 5, enteredQuantity: 2, enteredUnitCode: 'KOLI', tracking: [{ trackingCode: 'LOT-1', quantity: 24, expiryDate: null }],
  storageLocationId: null, storageLocationCode: null, storageLocationName: null, warehouseId: W, warehouseCode: 'MRK', warehouseName: 'Merkez',
  baseUnitCode: 'ADET', displayQuantity: 2, displayUnitCode: 'KOLI', trackingText: 'LOT-1 (24)', ...extra,
});

type Call = { url: string; method: string; body?: string };
let calls: Call[] = [];
let movementRows: unknown[] = [];

const query = (url: string) => new URLSearchParams(url.split('?')[1] ?? '');

function respond(url: string, method: string): unknown {
  const [path] = url.split('?');
  if (method === 'POST' && /\/transactions\/[^/]+\/reverse$/.test(path)) return movement('eeeeeeee-0000-0000-0000-0000000000fe', { isReversal: true });
  if (method !== 'GET') throw new Error(`unexpected ${method} ${url}`);
  if (path === BALANCES || path === WAREHOUSE_BALANCES) {
    // stok.bakiye.kart: stockItemId süzgeci tek kartı döndürür; stok.bakiye.sayfa: tüm liste.
    const stockItemId = query(url).get('stockItemId');
    const term = query(url).get('q');
    const items = term === 'PMP-030' ? [searchedItem]
      : stockItemId ? [...balanceItems, searchedItem].filter((item) => item.balance.stockItemId === stockItemId) : balanceItems;
    return { items, page: 1, pageSize: 25, totalCount: items.length, belowMinimumCount: 0, pageValuationAmountBase: 0, pageAvailableQuantity: 0,
      pageUnitCode: 'ADET', pageAvailableCount: items.length, pageUnvaluedCount: 0, baseCurrencyCode: 'TRY' };
  }
  if (path === '/api/warehouses') return [{ id: W, code: 'MRK', name: 'Merkez', isActive: true }];
  if (path === `/api/stock/items/${S1}/transactions` || path === `/api/warehouses/${W}/stock/${S1}/transactions`) {
    return { items: movementRows, page: 1, pageSize: 50, totalCount: movementRows.length };
  }
  if (path === `/api/stock/items/${S2}/transactions`) return { items: [], page: 1, pageSize: 50, totalCount: 0 };
  if (path === `/api/stock/items/${S3}/transactions`) return { items: movementRows, page: 1, pageSize: 50, totalCount: movementRows.length };
  throw new Error(`unexpected ${method} ${url}`);
}

function setup(params: Record<string, string> = {}, role = 'TenantAdmin', source = 'standard') {
  setPageParams(KEY, params);
  api.mockImplementation(async (endpoint: string, _token: string, init?: RequestInit) => {
    if (endpoint === '/api/system-pages/inventory-stock-movements/published') {
      return {
        id: 'sp', code: '@inventory-stock-movements', name: standard.title, description: null, revision: 1, forms: [],
        rights: { view: true, insert: true, update: false, delete: false }, screenKey: KEY, source, standardVersion: 2,
        definitionJson: JSON.stringify(standard.definition),
      };
    }
    if (endpoint === '/api/custom-pages/erp-operations') return { operations: catalog.operations };
    const method = init?.method ?? 'GET';
    calls.push({ url: endpoint, method, body: typeof init?.body === 'string' ? init.body : undefined });
    return respond(endpoint, method);
  });
  return render(
    <CommandProvider>
      <ActionBarSlotProvider breadcrumb={<nav aria-label="Konum">Ana Sayfa › Stok Hareketleri</nav>}>
        <ActionBar locale="tr" />
        <KeepAliveViews activeKey="v" openKeys={['v']}><TenantCustomPage systemScreenKey={KEY} token={jwt(role)} onOpenLegacy={() => {}} /></KeepAliveViews>
      </ActionBarSlotProvider>
      <ConfirmDialogHost />
    </CommandProvider>,
  );
}

const T = { timeout: 10000 };
const gets = (path: string) => calls.filter((call) => call.method === 'GET' && call.url.split('?')[0] === path);
const summaryCalls = (path = BALANCES) => gets(path).filter((call) => query(call.url).has('stockItemId'));
const transactionCalls = () => calls.filter((call) => call.url.includes('/transactions'));
const filters = () => screen.getByRole('region', { name: 'Süzgeçler' });
// The stock filter opens a modal; the depot retains its original dropdown.
const filterTrigger = (name: string) => within(filters()).getByRole('button', { name }) as HTMLButtonElement;
const choose = async (name: string, option: RegExp) => {
  const trigger = await waitFor(() => {
    const button = filterTrigger(name);
    expect(button.disabled).toBe(false);
    return button;
  }, T);
  fireEvent.click(trigger);
  const choices = name === 'Stok' ? await screen.findByRole('dialog', { name: 'Stok seç' }, T) : await screen.findByRole('listbox', { name }, T);
  fireEvent.click(await within(choices).findByRole('option', { name: option }, T));
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
};
const grid = () => document.querySelector('.tenant-page-data-grid') as HTMLElement | null;

const HINT = 'Hareketleri görmek için filtreden bir stok seçin.';
const writes = () => calls.filter((call) => call.method !== 'GET');
const CELL = { selector: '.tenant-page-data-grid td, .tenant-page-data-grid td *' };
const readRow = (text: string) => within(grid()!).getByText(text, CELL).closest('tr') as HTMLElement;

showAllGridColumns();
beforeEach(() => {
  calls = []; movementRows = [movement(E1)]; api.mockReset(); downloadXlsx.mockReset();
  localStorage.clear();
});
afterEach(() => { cleanup(); setPageParams(KEY, {}); });

describe('Stok Hareketleri standart tanımı', { timeout: 30000 }, () => {
  it('uses only operations from the catalog fixture; the only write is the reversal', () => {
    const names = new Set(catalog.operations.map((operation) => operation.name));
    expect(standard.definition.queries.filter((item) => !names.has(item.operation))).toEqual([]);
    expect(catalog.operations.filter((operation) => operation.kind !== 'read').map((operation) => operation.name)).toEqual(['stok.hareket.tersKayit']);
  });

  it('mounts the grid with its hint, headers and filters before any stock-specific read', async () => {
    setup();
    expect(await screen.findByText(HINT, {}, T)).toBeTruthy();
    await waitFor(() => expect(filterTrigger('Stok').getAttribute('aria-haspopup')).toBe('dialog'), T);
    expect(filterTrigger('Stok').querySelector('.lucide-ellipsis')).not.toBeNull();
    const panel = screen.getByRole('complementary', { name: 'Filtre paneli' });
    expect(panel.hasAttribute('hidden')).toBe(false);
    expect(screen.getByRole('button', { name: 'Filtre paneli' }).getAttribute('aria-expanded')).toBe('true');
    expect(filterTrigger('Stok').textContent?.trim()).toBe('Stok seçin');
    expect(filterTrigger('Depo').getAttribute('aria-haspopup')).toBe('listbox');
    expect(grid()).toBeTruthy();
    expect(within(grid()!).getByText(HINT).closest('td')).not.toBeNull();
    expect(within(grid()!).getByRole('columnheader', { name: 'Fiş numarası' })).toBeTruthy();
    expect(summaryCalls()).toEqual([]);
    expect(transactionCalls()).toEqual([]);
    expect(screen.queryByText('Mevcut', { selector: '.tenant-metric-label' })).toBeNull();
  });

  it('choosing a stock shows movements without summary cards', async () => {
    setup();
    await screen.findByText(HINT, {}, T);
    await choose('Stok', /Kalem/);
    await waitFor(() => expect(gets(`/api/stock/items/${S1}/transactions`)).toHaveLength(1), T);
    const first = gets(`/api/stock/items/${S1}/transactions`)[0];
    expect(query(first.url).get('page')).toBe('1');
    expect(query(first.url).get('pageSize')).toBe('50');
    await waitFor(() => expect(summaryCalls().map((call) => query(call.url).get('stockItemId'))).toEqual([S1]), T);
    expect(document.querySelector('.list-template-indicators')).toBeNull();
    await screen.findByText('Hareket 1', CELL, T);
    expect(screen.queryByText(HINT)).toBeNull();
    expect(await screen.findByRole('button', { name: /Excel/ }, T)).toBeTruthy();
  });

  it('searches beyond the loaded stock choices and filters by exact stock ID', async () => {
    setup({}, 'TenantUser');
    await screen.findByText(HINT, {}, T);
    await waitFor(() => expect(filterTrigger('Stok').disabled).toBe(false), T);
    fireEvent.click(filterTrigger('Stok'));
    const picker = await screen.findByRole('dialog', { name: 'Stok seç' }, T);
    fireEvent.change(within(picker).getByRole('searchbox'), { target: { value: 'PMP-030' } });
    const option = await within(picker).findByRole('option', { name: /Pompa gövdesi/ }, T);
    expect(gets(BALANCES).some((call) => query(call.url).get('q') === 'PMP-030')).toBe(true);
    expect(transactionCalls()).toEqual([]);
    fireEvent.click(option);
    await waitFor(() => expect(gets(`/api/stock/items/${S3}/transactions`)).toHaveLength(1), T);
    await screen.findByText('Hareket 1', CELL, T);
    expect(filterTrigger('Stok').textContent).toContain('PMP-030');
    expect(writes()).toEqual([]);
  });

  it('resolves the label of a stock seeded outside the first list page', async () => {
    setup({ stockItemId: S3 });
    await screen.findByText('Hareket 1', CELL, T);
    await waitFor(() => expect(filterTrigger('Stok').textContent).toContain('PMP-030'), T);
    expect(summaryCalls().map((call) => query(call.url).get('stockItemId'))).toEqual([S3]);
  });

  it('keeps the published override stock filter unchanged', async () => {
    setup({}, 'TenantAdmin', 'override');
    const stock = await screen.findByRole('button', { name: 'Stok' }, T);
    expect(stock.getAttribute('aria-haspopup')).toBe('listbox');
  });

  it('the depot filter carries over to the summary and the movements', async () => {
    setup();
    await screen.findByText(HINT, {}, T);
    await choose('Depo', /MRK/);
    await choose('Stok', /Kalem/);
    await waitFor(() => expect(gets(`/api/warehouses/${W}/stock/${S1}/transactions`)).toHaveLength(1), T);
    await waitFor(() => expect(summaryCalls(WAREHOUSE_BALANCES)).toHaveLength(1), T);
  });

  it('the date range is sent as from / to, returns to page 1 and Sıfırla clears all filters', async () => {
    setup({ stockItemId: S1 });
    await screen.findByText('Hareket 1', CELL, T);
    const history = () => gets(`/api/stock/items/${S1}/transactions`);
    const last = () => query(history().at(-1)!.url);
    expect(last().has('from')).toBe(false);
    expect(last().has('to')).toBe(false);
    fireEvent.change(within(filters()).getByLabelText('Tarih başlangıç'), { target: { value: '01.11.2026' } });
    await waitFor(() => expect(last().get('from')).toBe('2026-11-01'), T);
    expect(last().has('to')).toBe(false);
    fireEvent.change(within(filters()).getByLabelText('Tarih bitiş'), { target: { value: '30.11.2026' } });
    await waitFor(() => expect(last().get('to')).toBe('2026-11-30'), T);
    expect(last().get('from')).toBe('2026-11-01');
    expect(last().get('page')).toBe('1');
    const beforeReset = transactionCalls().length;
    fireEvent.click(within(screen.getByRole('complementary', { name: 'Filtre paneli' })).getByRole('button', { name: 'Sıfırla' }));
    await screen.findByText(HINT, {}, T);
    expect((within(filters()).getByLabelText('Tarih başlangıç') as HTMLInputElement).value).toBe('');
    expect((within(filters()).getByLabelText('Tarih bitiş') as HTMLInputElement).value).toBe('');
    expect(filterTrigger('Stok').textContent?.trim()).toBe('Stok seçin');
    expect(transactionCalls()).toHaveLength(beforeReset);
    calls = [];
    await choose('Stok', /Kalem/);
    await waitFor(() => expect(history().length).toBeGreaterThan(0), T);
    expect(last().has('from')).toBe(false);
    expect(last().has('to')).toBe(false);
  });

  it('opens straight on the movements with the stockItemId page parameter', async () => {
    setup({ stockItemId: S1 });
    await waitFor(() => expect(gets(`/api/stock/items/${S1}/transactions`)).toHaveLength(1), T);
    await waitFor(() => expect(summaryCalls().map((call) => query(call.url).get('stockItemId'))).toEqual([S1]), T);
    expect(screen.queryByText(HINT)).toBeNull();
    await screen.findByText('Hareket 1', CELL, T);
  });

  it('an empty movement history shows the empty text', async () => {
    setup({ stockItemId: S2 });
    await waitFor(() => expect(gets(`/api/stock/items/${S2}/transactions`)).toHaveLength(1), T);
    await screen.findByText('Seçili stok ve depoda hareket bulunmuyor.', undefined, T);
  });

  it('draws the movement columns: date, direction tag, reversal, entered quantity with unit, warehouse, lot / serial', async () => {
    movementRows = [
      movement(E1, { documentCode: 'TR-QA-00001', documentType: 'InventoryTransfer', documentId: W }),
      movement('eeeeeeee-0000-0000-0000-000000000002', {
        direction: 'Issue', isReversal: true, reversalOfId: E1, enteredQuantity: null, enteredUnitCode: null,
        quantity: 1.5, displayQuantity: 1.5, displayUnitCode: 'ADET', tracking: null, trackingText: null, storageLocationCode: 'A-01', storageLocationName: 'Raf 1',
      }),
    ];
    setup({ stockItemId: S1 });
    await screen.findByText('Hareket 1', CELL, T);
    const headers = within(grid()!).getAllByRole('columnheader').map((cell) => cell.textContent?.trim());
    expect(headers).toEqual(expect.arrayContaining(['Tarih', 'Yön', 'Ters kayıt', 'Miktar', 'Depo', 'Konum', 'Lot / seri', 'Açıklama']));
    expect(headers[headers.indexOf('Tarih') + 1]).toBe('Fiş numarası');
    expect(headers).not.toContain('Birim maliyet');
    const rows = within(grid()!).getAllByRole('row').filter((row) => row.querySelector('td'));
    expect(rows).toHaveLength(2);
    const [receipt, reversal] = rows.map((row) => row.textContent ?? '');
    expect(receipt).toContain('02.11.2026');
    expect(within(rows[0]).getByText('TR-QA-00001').closest('button')).not.toBeNull();
    expect(rows[1].querySelectorAll('td')[headers.indexOf('Fiş numarası')]?.textContent).toBe('—');
    expect(receipt).toContain('Giriş');
    expect(receipt).toContain('2 KOLI');
    expect(receipt).toContain('MRK Merkez');
    expect(receipt).toContain('LOT-1 (24)');
    expect(reversal).toContain('Çıkış');
    expect(reversal).toContain('İade');
    expect(reversal).toContain('1,5 ADET');
    expect(reversal).toContain('A-01 Raf 1');
    expect(within(rows[0]).getByText('Giriş').className).toContain('tone-success');
    expect(within(rows[1]).getByText('Çıkış').className).toContain('tone-info');
  });

  it('exports the real voucher number and keeps unlinked rows blank', async () => {
    movementRows = [
      movement(E1, { documentType: 'InventoryTransfer', documentId: W, documentCode: 'TR-QA-00001' }),
      movement('eeeeeeee-0000-0000-0000-000000000002', { description: 'Aciklama FAKE-001', documentCode: null }),
    ];
    setup({ stockItemId: S1 });
    await screen.findByText('Hareket 1', CELL, T);
    // The grid can keep rows visible while its paged read settles. Excel must be
    // enabled by the page command before clicking, not just present in the DOM.
    await waitFor(() => {
      const excel = screen.getByRole<HTMLButtonElement>('button', { name: /^Excel$/ });
      expect(excel.getAttribute('data-command')).toBe('export');
      expect(excel.disabled).toBe(false);
      expect(excel.getAttribute('aria-disabled')).not.toBe('true');
    }, T);
    fireEvent.click(screen.getByRole('button', { name: /^Excel$/ }));
    await waitFor(() => expect(downloadXlsx).toHaveBeenCalledTimes(1), T);
    const exported = downloadXlsx.mock.calls[0][2] as unknown[][];
    expect(exported[0].slice(0, 2)).toEqual(['Tarih', 'Fiş numarası']);
    expect(exported[1][1]).toBe('TR-QA-00001');
    expect(exported[2][1]).toBeNull();
  });

  it('Ters kayıt asks for a reason and posts the reversal of the picked row; reversed rows are disabled with a reason', async () => {
    movementRows = [movement(E1), movement('eeeeeeee-0000-0000-0000-000000000002', { hasReversal: true })];
    setup({ stockItemId: S1 });
    await screen.findByText('Hareket 1', CELL, T);
    const openRowMenu = (text: string) => {
      fireEvent.click(within(readRow(text)).getByRole('button', { name: 'Satır işlemleri' }));
      return screen.getByRole('menuitem', { name: 'Ters kayıt' });
    };
    const disabled = openRowMenu('Hareket 2');
    expect(disabled.hasAttribute('disabled')).toBe(true);
    expect(disabled.getAttribute('title')).toBe('Bu hareket zaten ters kayıtla düzeltilmiş ya da kendisi bir ters kayıt.');
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    fireEvent.click(openRowMenu('Hareket 1'));
    const prompt = await screen.findByRole('alertdialog');
    expect(within(prompt).getByText('Ters kayıt gerekçesi')).toBeTruthy();
    fireEvent.change(within(prompt).getByRole('textbox'), { target: { value: 'Yanlış miktar' } });
    fireEvent.click(within(prompt).getByRole('button', { name: 'Ters kayıt' }));
    await waitFor(() => expect(writes()).toHaveLength(1), T);
    expect(writes()[0]).toEqual({ url: `/api/warehouses/${W}/stock/${S1}/transactions/${E1}/reverse`, method: 'POST', body: '{"reason":"Yanlış miktar"}' });
    // Ters kayıttan sonra geçmiş yeniden okunur.
    await waitFor(() => expect(gets(`/api/stock/items/${S1}/transactions`).length).toBeGreaterThan(1), T);
  });

  it('the command bar has no new, save or delete', async () => {
    setup({ stockItemId: S1 });
    await screen.findByText('Hareket 1', CELL, T);
    const bar = screen.getByRole('toolbar', { name: 'İşlemler' });
    const enabled = Array.from(bar.querySelectorAll<HTMLElement>('[data-command]'))
      .filter((item) => item.getAttribute('aria-disabled') !== 'true').map((item) => item.dataset.command);
    for (const write of ['new', 'save', 'delete']) expect(enabled).not.toContain(write);
  });
});
