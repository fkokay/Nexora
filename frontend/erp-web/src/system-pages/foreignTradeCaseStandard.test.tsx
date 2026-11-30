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
import catalog from './foreignTradeCaseOperations.fixture.json';

// "Dış ticaret dosyası" standart tanımı (foreign-trade-case.json): yeni ve düzenleme tek tanım. `{{sayfa.parametre.id}}` boşsa yeni
// dosya (disTicaret.dosya.olustur; yön `direction` parametresinden, yoksa İhracat), doluysa o dosya düzenlenir (getir + guncelle).

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));

type Definition = { schemaVersion: number; components: { id: string; type: string; props?: Record<string, unknown> }[]; queries: { id: string; operation: string }[] };
const KEY = 'foreign-trade-case';
const standard = JSON.parse(readFileSync(resolve(process.cwd(), `../../src/Hosts/AIERP.Api/SystemPages/Standards/${KEY}.json`), 'utf8')) as { title: string; definition: Definition };

const F1 = '44444444-0000-0000-0000-000000000001';
const NEW = '44444444-0000-0000-0000-0000000000aa';
const PO = '66666666-0000-0000-0000-000000000001';
const SO = '77777777-0000-0000-0000-000000000001';
const jwt = (role: string) => `x.${btoa(JSON.stringify({ sub: 'u1', role })).replace(/=+$/, '')}.y`;

let status = 'Draft';
let cardDirection: 'Import' | 'Export' = 'Import';
let canDistribute = true;
let importOrders: unknown[] = [];
let exportOrders: unknown[] = [];
const order = (orderId: string, code: string, counterpartyName: string) =>
  ({ id: orderId, code, counterpartyName, orderDate: '2026-11-10', currencyCode: 'EUR', grandTotal: 125000, status: 'Approved' });
const card = (extra: Record<string, unknown> = {}) => ({
  id: F1, direction: 'Import', status, purchaseOrderId: PO, salesOrderId: null, referenceCode: 'IMP-2026-001', originCountryCode: 'DE',
  destinationCountryCode: 'TR', incotermsCode: 'FOB', harmonizedSystemCode: '844332', transportMode: 'Sea', carrierReference: 'MSKU-1',
  customsReference: null, declaredValue: 125000, currencyCode: 'EUR', plannedShipDate: '2026-12-01', actualShipDate: null,
  plannedArrivalDate: '2026-12-15', actualArrivalDate: null, notes: 'Liman: Mersin', updatedAt: '2026-11-20T00:00:00Z', inventoryPostingRequired: true,
  purchaseReceiptId: null, salesDeliveryId: null, inventoryDocumentLinkedAt: null, orderCode: 'PO-001', counterpartyName: 'Berlin Makine GmbH',
  route: 'DE → TR', shipDate: '2026-12-01', arrivalDate: '2026-12-15', ...extra,
});

type Call = { url: string; method: string; body?: string };
let calls: Call[] = [];
let navigations: WorkspaceOpenRequest[] = [];
const onNavigate = (event: Event) => { navigations.push((event as CustomEvent<WorkspaceOpenRequest>).detail); };

function respond(url: string, method: string): unknown {
  const [path] = url.split('?');
  if (method === 'GET') {
    if (path === '/api/foreign-trade/orders') return new URLSearchParams(url.split('?')[1] ?? '').get('direction') === 'Import' ? importOrders : exportOrders;
    if (path === `/api/foreign-trade/cases/${F1}`) return card({ direction: cardDirection });
    if (path === `/api/foreign-trade/cases/${F1}/costs`) return { ...costsView, canDistribute, distributeBlockedReason: canDistribute ? null : 'Önce stok belgesini bağlayın.' };
    if (path === '/api/foreign-trade/cost-candidates') return costCandidates;
  } else {
    if (path === '/api/foreign-trade/cases' && method === 'POST') return { ...card(), id: NEW };
    if (path === `/api/foreign-trade/cases/${F1}` && method === 'PUT') return card();
    if (path === `/api/foreign-trade/cases/${F1}/cost-links` && method === 'POST') return costsView;
    if (path === `/api/foreign-trade/cases/${F1}/cost-distributions` && method === 'POST') return costsView;
  }
  throw new Error(`unexpected ${method} ${url}`);
}

const COST_LINE = '88888888-0000-0000-0000-000000000001';
const COST_DIST = '99999999-0000-0000-0000-000000000001';
const costCandidates = [{ invoiceLineId: COST_LINE, invoiceId: '88888888-0000-0000-0000-000000000002', invoiceNumber: 'AF-2026-031', invoiceDate: '2026-11-10', supplierId: '88888888-0000-0000-0000-000000000003', supplierName: 'ABC Lojistik', lineNumber: 1, description: 'Hamburg–Mersin navlun', currencyCode: 'TRY', amountTransaction: 42500, expenseAccountName: 'Taşıma giderleri' }];
const costsView = { lines: [{ id: COST_LINE, costType: 'Freight', supplierId: costCandidates[0].supplierId, supplierName: 'ABC Lojistik', invoiceId: costCandidates[0].invoiceId, invoiceNumber: 'AF-2026-031', invoiceDate: '2026-11-10', description: 'Hamburg–Mersin navlun', currencyCode: 'TRY', amountTransaction: 42500, exchangeRate: 1, amountBase: 42500, status: 'Pending', distributionId: null }], distributions: [{ id: COST_DIST, code: 'EKM-0012', entryDate: '2026-11-12', allocationMethod: 'Value', totalBase: 42500, capitalizedBase: 42500, consumedBase: 0, reversalOfId: null, isReversed: false, description: 'İthalat masraf dağıtımı' }], totalBase: 42500, distributedBase: 0, pendingBase: 42500, canDistribute: true, distributeBlockedReason: null };

const costOps = [
  ['disTicaret.masraf.dosyaGetir', 'GET', '/api/foreign-trade/cases/{id}/costs', 'record', null, ['id']],
  ['disTicaret.masraf.satirlari', 'GET', '/api/foreign-trade/cases/{id}/costs', 'list', 'lines', ['id']],
  ['disTicaret.masraf.dagitimlari', 'GET', '/api/foreign-trade/cases/{id}/costs', 'list', 'distributions', ['id']],
  ['disTicaret.masraf.adaylari', 'GET', '/api/foreign-trade/cost-candidates', 'list', null, ['supplierId', 'q']],
  ['disTicaret.masraf.bagla', 'POST', '/api/foreign-trade/cases/{id}/cost-links', 'record', null, ['id', 'lines']],
  ['disTicaret.masraf.bagKaldir', 'POST', '/api/foreign-trade/cases/{id}/cost-links/{costLineId}/unlink', 'record', null, ['id', 'costLineId']],
  ['disTicaret.masraf.dagit', 'POST', '/api/foreign-trade/cases/{id}/cost-distributions', 'record', null, ['id', 'requestId', 'entryDate', 'allocationMethod', 'description']],
  ['disTicaret.masraf.tersKayit', 'POST', '/api/foreign-trade/cases/{id}/cost-distributions/{distributionId}/reverse', 'record', null, ['id', 'distributionId', 'reason']],
].map(([name, method, route, shape, rowsPath, params]) => {
  const columns = name === 'disTicaret.masraf.adaylari' ? [
    ['invoiceLineId', 'Invoice line ID', 'guid'], ['invoiceId', 'Invoice ID', 'guid'], ['invoiceNumber', 'Invoice number', 'text'], ['invoiceDate', 'Invoice date', 'date'],
    ['supplierId', 'Supplier ID', 'guid'], ['supplierName', 'Supplier', 'text'], ['lineNumber', 'Sat\u0131r', 'int'], ['description', 'A\u00e7\u0131klama', 'text'],
    ['currencyCode', 'D\u00f6viz', 'text'], ['amountTransaction', 'Transaction amount', 'decimal'], ['expenseAccountName', 'Expense account', 'text'],
  ] : name === 'disTicaret.masraf.satirlari' ? [
    ['id', 'Kimlik', 'guid'], ['costType', 'Cost type', 'text'], ['supplierId', 'Supplier ID', 'guid'], ['supplierName', 'Supplier', 'text'], ['invoiceId', 'Invoice ID', 'guid'],
    ['invoiceNumber', 'Invoice number', 'text'], ['invoiceDate', 'Invoice date', 'date'], ['description', 'A\u00e7\u0131klama', 'text'], ['currencyCode', 'D\u00f6viz', 'text'],
    ['amountTransaction', 'Transaction amount', 'decimal'], ['exchangeRate', 'Kur', 'decimal'], ['amountBase', 'Tutar', 'decimal'], ['status', 'Durum', 'text'], ['distributionId', 'Distribution ID', 'guid'],
  ] : name === 'disTicaret.masraf.dagitimlari' ? [
    ['id', 'Kimlik', 'guid'], ['code', 'Kod', 'text'], ['entryDate', 'Hareket tarihi', 'date'], ['allocationMethod', 'Da\u011f\u0131t\u0131m y\u00f6ntemi', 'text'],
    ['totalBase', 'Total base amount', 'decimal'], ['capitalizedBase', 'Capitalized amount', 'decimal'], ['consumedBase', 'Consumed amount', 'decimal'],
    ['reversalOfId', 'Reversal of ID', 'guid'], ['isReversed', 'Ters \u00e7evrildi', 'bool'], ['description', 'A\u00e7\u0131klama', 'text'],
  ] : ['totalBase', 'distributedBase', 'pendingBase', 'canDistribute', 'distributeBlockedReason'].map((code) => [code, code, code === 'canDistribute' ? 'bool' : code === 'distributeBlockedReason' ? 'text' : 'decimal']);
  return { name, label: String(name), module: 'D\u0131\u015f Ticaret', kind: method === 'GET' ? 'read' : 'write', pageKind: method === 'GET' ? 'read' : name === 'disTicaret.masraf.dagit' || name === 'disTicaret.masraf.tersKayit' ? 'insert' : 'update', method, route,
    parameters: (params as string[]).map((p) => ({ name: p, in: (route as string).includes(`{${p}}`) ? 'route' : method === 'GET' ? 'query' : 'body', type: p === 'lines' ? 'list' : p === 'id' || p.endsWith('Id') || p === 'requestId' ? 'guid' : p === 'entryDate' ? 'date' : 'text', required: false, items: p === 'lines' ? [{ code: 'invoiceLineId', label: 'Invoice line ID', dataType: 'guid', required: true }, { code: 'costType', label: 'Cost type', dataType: 'text', required: true }] : null })),
    result: { shape, rowsPath, columns: columns.map(([code, label, dataType]) => ({ code, label, dataType })), flatten: [],
      metaPaths: name === 'disTicaret.masraf.dosyaGetir' ? ['totalBase', 'distributedBase', 'pendingBase', 'canDistribute', 'distributeBlockedReason'] : [] },
    sourceOperation: null, fixedBody: null, since: '2026-11-30', deprecated: false, allowed: true, routeVariants: [], bodyMap: null };
});

function setup(params: Record<string, string> = {}) {
  setPageParams(KEY, params);
  api.mockImplementation(async (endpoint: string, _token: string, init?: RequestInit) => {
    if (endpoint === `/api/system-pages/${KEY}/published`) {
      return { id: 'sp', code: `@${KEY}`, name: standard.title, description: null, revision: 1, forms: [], rights: { view: true, insert: true, update: true, delete: true },
        screenKey: KEY, source: 'standard', standardVersion: 1, definitionJson: JSON.stringify(standard.definition) };
    }
    if (endpoint === '/api/custom-pages/erp-operations') return { ...catalog, operations: [...catalog.operations, ...costOps] };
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
const bar = () => screen.getByRole('toolbar', { name: /^İşlemler/ });
const command = (name: string) => bar().querySelector<HTMLElement>(`[data-command="${name}"]`);
const ready = (name: string) => waitFor(() => expect(command(name)?.getAttribute('aria-disabled')).not.toBe('true'), T);
const writes = () => calls.filter((call) => call.method !== 'GET');
const posts = () => writes().filter((call) => call.method === 'POST' && call.url === '/api/foreign-trade/cases');
const puts = () => writes().filter((call) => call.method === 'PUT');
const orderReads = () => calls.filter((call) => call.method === 'GET' && call.url.split('?')[0] === '/api/foreign-trade/orders');
const input = (name: string) => document.getElementById(`page-input-${name}`) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(input(name), { target: { value } });
const text = () => document.body.textContent ?? '';
const pickOrder = async (label: RegExp, option: RegExp) => {
  fireEvent.click(await screen.findByRole('combobox', { name: label }, T));
  fireEvent.click(await screen.findByRole('option', { name: option }, T));
};
const openNew = async (params: Record<string, string> = {}) => {
  setup(params);
  await waitFor(() => expect(input('referans')).toBeTruthy(), T);
  await ready('save');
};
const openCard = async () => {
  setup({ id: F1 });
  await waitFor(() => expect(input('referans').value).toBe('IMP-2026-001'), T);
};
// Dosya kimliği sekmelerin üstündedir; sekmeler: Güzergâh ve teslim (varsayılan), Değer ve planlama, Referanslar ve not; yalnız seçili sekmenin alanları çizilir.
const goTo = (name: string) => fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`) }));
const fillRoute = () => {
  type('cikisUlkesi', 'de');
  type('varisUlkesi', 'tr');
};

beforeEach(() => {
  calls = []; navigations = []; status = 'Draft'; cardDirection = 'Import'; canDistribute = true; api.mockReset(); localStorage.clear();
  importOrders = [order(PO, 'PO-001', 'Berlin Makine GmbH')];
  exportOrders = [order(SO, 'SO-001', 'Hamburg Handel')];
  window.addEventListener(OPEN_PAGE_EVENT, onNavigate);
});
afterEach(() => {
  for (let open = screen.queryByRole('alertdialog'); open; open = screen.queryByRole('alertdialog')) fireEvent.click(within(open).getAllByRole('button')[0]);
  cleanup();
  window.removeEventListener(OPEN_PAGE_EVENT, onNavigate);
  setPageParams(KEY, {});
});

describe('Dış ticaret dosyası standart tanımı', { timeout: 30000 }, () => {
  it('uses only operations from the catalog fixture', () => {
    const names = new Set([...catalog.operations.map((operation) => operation.name), ...costOps.map((operation) => operation.name)]);
    expect(standard.definition.queries.filter((item) => !names.has(item.operation))).toEqual([]);
  });

  it('order options use one fixed-direction operation each', async () => {
    await openNew();
    await waitFor(() => expect(orderReads().length).toBeGreaterThanOrEqual(2), T);
    const directions = orderReads().map((call) => new URLSearchParams(call.url.split('?')[1] ?? '').get('direction'));
    expect(directions).toContain('Import');
    expect(directions).toContain('Export');
  });

  it('new without a direction parameter is an export with the sales order lookup; no card read', async () => {
    await openNew();
    expect(input('yon').value).toBe('Export');
    await waitFor(() => expect(text()).toContain('Dış ticaret dosyası'), T);
    expect(calls.filter((call) => call.url.startsWith(`/api/foreign-trade/cases/`))).toEqual([]);
    expect(screen.queryByRole('combobox', { name: /Bağlı satın alma siparişi/ })).toBeNull();
    expect(await screen.findByRole('combobox', { name: /Bağlı satış siparişi/ }, T)).toBeTruthy();
    expect(input('tasima').value).toBe('Road');
  });

  it('new import: direction param, purchase order lookup, empty declared value and dotted HS code; back to the list', async () => {
    await openNew({ direction: 'Import' });
    expect(input('yon').value).toBe('Import');
    await pickOrder(/Bağlı satın alma siparişi/, /^PO-001 · Berlin Makine GmbH/);
    type('referans', 'imp-2026-001');
    fillRoute();
    fireEvent.change(input('incoterms'), { target: { value: 'FOB' } });
    type('hsKodu', '8443.32');
    type('tasima', 'Sea');
    goTo('Değer ve planlama');
    type('planlananSevk', '2026-12-01');
    fireEvent.click(command('save')!);
    await waitFor(() => expect(posts()).toHaveLength(1), T);
    const body = JSON.parse(posts()[0].body!);
    expect(body).toMatchObject({ direction: 'Import', purchaseOrderId: PO, referenceCode: 'IMP-2026-001', originCountryCode: 'DE', destinationCountryCode: 'TR',
      incotermsCode: 'FOB', harmonizedSystemCode: '8443.32', transportMode: 'Sea', plannedShipDate: '2026-12-01' });
    expect(body.salesOrderId ?? null).toBeNull();
    expect(body.declaredValue ?? null).toBeNull();
    expect(puts()).toEqual([]);
    await waitFor(() => expect(navigations).toHaveLength(1), T);
    expect(navigations[0]).toMatchObject({ page: 'foreign-trade', replace: true, refresh: true });
  });

  it('new export sends the sales order and clears the order when the direction changes', async () => {
    await openNew({ direction: 'Export' });
    await pickOrder(/Bağlı satış siparişi/, /^SO-001 · Hamburg Handel/);
    fireEvent.change(input('yon'), { target: { value: 'Import' } });
    expect(await screen.findByRole('combobox', { name: /Bağlı satın alma siparişi/ }, T)).toBeTruthy();
    fireEvent.change(input('yon'), { target: { value: 'Export' } });
    await pickOrder(/Bağlı satış siparişi/, /^SO-001 · Hamburg Handel/);
    type('referans', 'EXP-1');
    type('cikisUlkesi', 'TR');
    type('varisUlkesi', 'DE');
    goTo('Değer ve planlama');
    type('beyanDegeri', '99000');
    fireEvent.click(command('save')!);
    await waitFor(() => expect(posts()).toHaveLength(1), T);
    const body = JSON.parse(posts()[0].body!);
    expect(body).toMatchObject({ direction: 'Export', salesOrderId: SO, referenceCode: 'EXP-1', declaredValue: 99000, transportMode: 'Road' });
    expect(body.purchaseOrderId ?? null).toBeNull();
  });

  it('new: the order is required', async () => {
    await openNew({ direction: 'Import' });
    type('referans', 'IMP-1');
    fillRoute();
    fireEvent.click(command('save')!);
    await new Promise((done) => setTimeout(done, 150));
    expect(posts()).toEqual([]);
  });

  it('new: an empty option list of the active direction shows the single order hint', async () => {
    importOrders = [];
    await openNew({ direction: 'Import' });
    await waitFor(() => expect(text()).toContain('Seçilebilir sipariş bulunamadı.'), T);
    fireEvent.change(input('yon'), { target: { value: 'Export' } });
    await waitFor(() => expect(text()).not.toContain('Seçilebilir sipariş bulunamadı.'), T);
  });

  it('edit: loads via getir, keeps direction and order read-only and PUTs the source-backed body', async () => {
    await openCard();
    await waitFor(() => expect(text()).toContain('PO-001 · Berlin Makine GmbH (değiştirilemez)'), T);
    expect(screen.getAllByText('Taslak').length).toBeGreaterThan(0);
    expect(input('yon').disabled).toBe(true);
    expect(screen.queryByRole('combobox', { name: /Bağlı satın alma siparişi/ })).toBeNull();
    expect(input('cikisUlkesi').value).toBe('DE');
    expect(input('tasima').value).toBe('Sea');
    goTo('Değer ve planlama');
    expect(input('beyanDegeri').value).toBe('125000');
    await ready('save');
    goTo('Referanslar ve not');
    type('tasiyiciReferansi', 'MSKU-9');
    fireEvent.click(command('save')!);
    await waitFor(() => expect(puts()).toHaveLength(1), T);
    expect(puts()[0].url).toBe(`/api/foreign-trade/cases/${F1}`);
    expect(JSON.parse(puts()[0].body!)).toMatchObject({ direction: 'Import', purchaseOrderId: PO, referenceCode: 'IMP-2026-001', originCountryCode: 'DE',
      destinationCountryCode: 'TR', incotermsCode: 'FOB', harmonizedSystemCode: '844332', transportMode: 'Sea', carrierReference: 'MSKU-9',
      declaredValue: 125000, plannedShipDate: '2026-12-01', plannedArrivalDate: '2026-12-15', notes: 'Liman: Mersin' });
    expect(posts()).toEqual([]);
    await waitFor(() => expect(navigations).toHaveLength(1), T);
    expect(navigations[0]).toMatchObject({ page: 'foreign-trade' });
  });

  it('edit of a shipped case: warning shown and no save', async () => {
    status = 'Shipped';
    await openCard();
    await waitFor(() => expect(text()).toContain('Sevkiyat başladıktan sonra temel dosya bilgileri değiştirilemez.'), T);
    expect(screen.getAllByText('Sevkte').length).toBeGreaterThan(0);
    const save = command('save');
    expect(save === null || save.getAttribute('aria-disabled') === 'true').toBe(true);
    fireEvent.keyDown(window, { key: 'F2' });
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    await new Promise((done) => setTimeout(done, 100));
    expect(writes()).toEqual([]);
  });

  it('shows Masraflar only for a saved import case', async () => {
    await openCard();
    expect(screen.getByRole('tab', { name: 'Masraflar' })).toBeTruthy();
    cardDirection = 'Export';
    cleanup();
    await openCard();
    expect(screen.queryByRole('tab', { name: 'Masraflar' })).toBeNull();
    cleanup();
    await openNew({ direction: 'Import' });
    expect(screen.queryByRole('tab', { name: 'Masraflar' })).toBeNull();
  });

  it('links checked invoice rows with their expense type', async () => {
    await openCard();
    goTo('Masraflar');
    fireEvent.click(await screen.findByRole('button', { name: 'Fatura satırı bağla' }, T));
    await waitFor(() => expect(calls.some((call) => call.url.startsWith('/api/foreign-trade/cost-candidates'))).toBe(true), T);
    const dialog = await screen.findByRole('dialog', {}, T);
    await within(dialog).findByText('AF-2026-031', {}, T);
    const row = within(dialog).getByText('AF-2026-031').closest('tr')!;
    fireEvent.click(within(row).getByRole('checkbox'));
    fireEvent.change(input('masrafTuru'), { target: { value: 'Insurance' } });
    fireEvent.click(screen.getByRole('button', { name: 'Bağla' }));
    await waitFor(() => expect(writes().some((call) => call.url.includes('/cost-links') && call.url.endsWith('/cost-links'))).toBe(true), T);
    const request = writes().find((call) => call.url.endsWith('/cost-links'))!;
    expect(JSON.parse(request.body!)).toMatchObject({ lines: [{ invoiceLineId: COST_LINE, costType: 'Insurance' }] });
  });

  it('sends requestId, entry date and allocation method, and explains a blocked distribution', async () => {
    await openCard();
    goTo('Masraflar');
    fireEvent.click(await screen.findByRole('button', { name: 'Maliyete dağıt' }, T));
    fireEvent.change(input('dagitimTarihi'), { target: { value: '2026-11-30' } });
    fireEvent.change(input('dagitimYontemi'), { target: { value: 'Quantity' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dağıt' }));
    await waitFor(() => expect(writes().some((call) => call.url.endsWith('/cost-distributions'))).toBe(true), T);
    const request = writes().find((call) => call.url.endsWith('/cost-distributions'))!;
    const body = JSON.parse(request.body!);
    expect(body).toMatchObject({ requestId: expect.any(String), entryDate: '2026-11-30', allocationMethod: 'Quantity' });
    expect(body.requestId).toMatch(/^[0-9a-f-]{36}$/i);

    cleanup();
    canDistribute = false;
    await openCard();
    goTo('Masraflar');
    const button = screen.getByRole('button', { name: 'Maliyete dağıt' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.getAttribute('title')).toContain('Önce stok belgesini bağlayın.');
  });
});
