import { pageParamsOf, setPageParams } from '../pageNavigation';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { ActionBarSlotProvider } from '../action-bar/ActionBarSlot';
import { CommandProvider } from '../commands/CommandProvider';
import { KeepAliveViews } from '../WorkspaceComponents';
import { ConfirmDialogHost } from '../confirmDialog';
import { loadEnglishDictionaries, localizedUiText } from '../locale';
import ManufacturingOrdersPage from '../ManufacturingOrdersPage';
import ManufacturingRecipesPage from '../ManufacturingRecipesPage';
import ManufacturingWorkCentersPage from '../ManufacturingWorkCentersPage';
import ManufacturingWorkCenterCreatePage from '../ManufacturingWorkCenterCreatePage';
import ManufacturingOrderCreatePage from '../ManufacturingOrderCreatePage';
import ManufacturingRecipeCreatePage from '../ManufacturingRecipeCreatePage';
import ManufacturingPage from '../ManufacturingPage';
import { useState } from 'react';
import ManufacturingMrpPage from '../ManufacturingMrpPage';
import ManufacturingCapacityPage from '../ManufacturingCapacityPage';
import { orderNextStep, orderPageFigures, orderStatusTag } from './orderList';
import type { ManufacturingOrder } from './types';
import { commandReason } from '../action-bar/commandReason';
import { authenticatedFetch } from '../authApi';

const op = (id: string, status: string, scheduled: boolean, extra: Record<string, unknown> = {}) => ({
  id, sequence: 10, workCenterId: 'wc1', workCenterCode: 'WC-01', workCenterName: 'Dolum hattı', setupMinutes: 10, runMinutes: 50,
  minimumWaitDaysAfterPrevious: 0, setupFamilyCode: '', sequenceSetupMinutes: 0, plannedEnergyQuantityKwh: 1, plannedEnergyCostPerKwhBase: 2,
  plannedEnergyCostBase: 2, plannedCostBase: 100, scheduledStartDate: scheduled ? '2026-11-18' : null, scheduledEndDate: scheduled ? '2026-11-18' : null,
  scheduledStartMinuteOfDay: scheduled ? 480 : null, scheduledEndMinuteOfDay: scheduled ? 540 : null, scheduledStartSecondOfDay: null,
  scheduledEndSecondOfDay: null, status, actualSetupMinutes: null, actualRunMinutes: null, actualEnergyQuantityKwh: null,
  actualEnergyCostPerKwhBase: null, actualEnergyCostBase: null, actualCostBase: status === 'Completed' ? 120 : null, performedByEmployeeId: null,
  performedByEmployeeName: null, startedAt: null, completedAt: null, capacityDays: [], ...extra,
});
const order = (id: string, status: string, operations: unknown[], extra: Record<string, unknown> = {}) => ({
  id, code: `UE-${id}`, billOfMaterialId: 'b1', billOfMaterialName: 'RC-014 · Salça reçetesi', warehouseId: 'w1', warehouseName: 'Üretim Deposu',
  plannedQuantity: 1200, sourceSalesOrderId: null, sourceSalesOrderLineNumber: null, sourceSalesOrderCode: null, actualGoodQuantity: null,
  scrapQuantity: null, scrapReason: null, status, plannedDate: '2026-11-18', completedAt: null,
  lines: [{ componentStockItemId: 's1', componentCode: 'HMD-01', componentName: 'Domates', requiredQuantity: 50, standardUnitCostBaseSnapshot: 4, plannedCostBase: 200 }],
  operations, ...extra,
});
const orders = [
  order('o1', 'Planned', [op('p1', 'Planned', false)]),
  order('o2', 'Planned', [op('p2', 'Planned', true)]),
  order('o3', 'Completed', [op('p3', 'Completed', true)], { actualGoodQuantity: 1180, scrapQuantity: 20 }),
  order('o4', 'Cancelled', [op('p4', 'Planned', false)]),
];
const bom = (id: string, code: string, isActive: boolean, orderCount: number) => ({
  id, code, name: `${code} reçetesi`, productStockItemId: 'st1', productName: 'Domates salçası 830 g', productTrackingMode: 'None', outputQuantity: 1,
  isActive, orderCount, rowVersion: 'AA==', lines: [], operations: [],
});
const seedWorkCenters = [
  { id: 'wc1', code: 'WC-01', name: 'Dolum hattı', capacityMinutesPerDay: 480, laborCostPerHourBase: 100, overheadCostPerHourBase: 50, workingDaysMask: 31, isActive: true, shiftStartMinuteOfDay: 480, shiftEndMinuteOfDay: 960 },
  { id: 'wc2', code: 'WC-02', name: 'Yedek dolum', capacityMinutesPerDay: 480, laborCostPerHourBase: 90, overheadCostPerHourBase: 40, workingDaysMask: 31, isActive: true, shiftStartMinuteOfDay: 480, shiftEndMinuteOfDay: 960 },
];
let workCenters = [...seedWorkCenters];
const mrpId = 'm1';
const mrpDate = '2026-12-18';
const mrpLine = { stockItemId: 'st1', stockCode: 'MAM-01', stockName: 'Domates salçası 830 g', unitCode: 'AD', level: 0,
  grossRequirement: 12, onHand: 2, reserved: 0, fromOnHand: 2, fromOpenPurchaseOrders: 4, fromOpenManufacturingOrders: 0,
  netRequirement: 6, recommendation: 'Satın al', issue: null, sources: [], requiredByDate: mrpDate, recommendedOrderDate: '2026-12-17' };
const mockMrpPlan = () => ({ planId: mrpId, warehouseId: 'w1', plannedAt: `${mrpDate}T10:24:00+03:00`, includesOpenSalesOrders: true,
  supplyCaveat: 'Hedef depo ve ihtiyaç tarihi dikkate alınır.', convertedLineIndexes: [] as number[],
  lines: [mrpLine, ...Array.from({ length: 26 }, (_, i) => ({ ...mrpLine, stockItemId: `component-${i}`, stockCode: `HMD-${i + 20}`, stockName: 'Sentetik bileşen', recommendation: 'Karşılandı' }))] });
let mrpPlanWritten = false;
let mrpPlanConverted = false;

function respond(url: string): unknown {
  const path = url.split('?')[0];
  if (path === '/api/manufacturing/setup-families') return ['A', 'B', 'C'].map(code => ({ code, name: code, isActive: true }));
  if (path === '/api/manufacturing/orders/') {
    const { searchParams } = new URL(url, 'http://fixture.invalid');
    const status = searchParams.get('status');
    const completed = searchParams.get('completed');
    const items = orders.filter(order => (!status || order.status === status)
      && (completed === null || (order.status === 'Completed') === (completed === 'true')));
    return { items, page: Number(searchParams.get('page') || '1'), pageSize: 25, totalCount: items.length, openOrderCount: 23 };
  }
  if (path === '/api/manufacturing/boms/')
    return [
      bom('b1', 'RC-014', true, 2),
      bom('b2', 'RC-009', true, 0),
      {
        ...bom('b3', 'RC-ED', true, 0),
        lines: [{ componentStockItemId: 's1', componentName: 'Domates', quantity: 2, scrapPercent: 5, standardUnitCostBase: 4 }],
        operations: [
          { sequence: 1, workCenterId: 'wc1', workCenterName: 'Dolum hattı', setupMinutes: 10, runMinutesPerOutputUnit: 2, minimumWaitDaysAfterPrevious: 0,
            setupFamilyCode: 'A', plannedEnergyKwhPerOutput: 0.5, plannedEnergyCostPerKwhBase: 3, eligibleWorkCenterIds: ['wc1', 'wc2'] },
        ],
      },
    ];
  if (path === '/api/manufacturing/work-centers/') return workCenters;
  if (path === '/api/manufacturing/capacity-load') {
    const { searchParams } = new URL(url, 'http://fixture.invalid');
    const from = searchParams.get('from')!;
    const to = searchParams.get('to')!;
    const withinRange = ({ date }: { date: string }) => date >= from && date <= to;
    return {
      from, to, workCenters: [{ id: 'wc1', code: 'WC-01', name: 'Dolum hattı', isActive: true, days: [
        { date: '2026-11-30', availableMinutes: 100, allocatedMinutes: 60, utilizationPercent: 60 },
        { date: '2026-12-01', availableMinutes: 100, allocatedMinutes: 80, utilizationPercent: 80 },
        { date: '2026-12-02', availableMinutes: 100, allocatedMinutes: 100, utilizationPercent: 100 },
      ].filter(withinRange) }], allocations: [{ date: '2026-11-30', workCenterId: 'wc1', minutes: 60, startMinuteOfDay: 480, endMinuteOfDay: 540, orderId: 'o1', orderCode: 'UE-o1', productName: 'Salça', operationSequence: 2, operationStatus: 'Planned' }].filter(withinRange),
    };
  }
  if (path.startsWith('/api/manufacturing/work-centers/') && path.endsWith('/calendar'))
    return { workCenterId: 'wc1', workingDaysMask: 31, shiftStartMinuteOfDay: 480, shiftEndMinuteOfDay: 960, capacityOverrides: [], annualCapacityRules: [], shiftRotations: [] };
  if (path.endsWith('/setup-rules')) return [];
  if (path === '/api/warehouses/') return [{ id: 'w1', code: 'D03', name: 'Üretim Deposu', isActive: true }];
  if (path === '/api/hr/employees/') return [];
  if (path.startsWith('/api/screen-views/')) return { fields: [] };
  if (path === '/api/manufacturing/mrp/plans') return mrpPlanWritten ? [{ id: mrpId, warehouseId: 'w1', planDate: mrpDate,
    createdAt: `${mrpDate}T10:24:00+03:00`, includesOpenSalesOrders: true }] : [];
  if (path === '/api/manufacturing/mrp/plan' || path === `/api/manufacturing/mrp/plans/${mrpId}`) return { ...mockMrpPlan(), convertedLineIndexes: mrpPlanConverted ? [0] : [] };
  if (path === `/api/manufacturing/mrp/plans/${mrpId}/convert`) return { created: [{ resourceType: 'PurchaseRequest', code: 'QA-001' }] };
  if (path.startsWith('/api/stock/items'))
    return {
      items: [
        { id: 'st1', code: 'MAM-01', name: 'Domates salçası 830 g', unitCode: 'AD', trackingMode: 'None', isActive: true },
        { id: 's1', code: 'HMD-01', name: 'Domates', unitCode: 'KG', trackingMode: 'None', isActive: true },
      ],
      pageSize: 100,
      totalCount: 2,
    };
  return [];
}

/** Write requests the page sent (method, path, parsed body). */
const writes: Array<{ method: string; path: string; body: unknown }> = [];

vi.mock('../authApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../authApi')>()),
  authenticatedFetch: vi.fn(async (url: string, _token: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method === 'POST' && url === '/api/manufacturing/mrp/plan') mrpPlanWritten = true;
    if (method === 'POST' && url.endsWith('/convert')) mrpPlanConverted = true;
    if (method === 'POST' && url.includes('/work-centers/')) {
      const inactive = url.endsWith('/deactivate'); const active = url.endsWith('/activate');
      const id = url.split('/').at(-2);
      if (inactive || active) workCenters = workCenters.map((center) => center.id === id ? { ...center, isActive: active } : center);
    }
    if (method !== 'GET') writes.push({ method, path: url.split('?')[0], body: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(method === 'POST' && url.split('?')[0] === '/api/manufacturing/work-centers/' ? { id: 'wc-new' } : respond(url)), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }),
}));

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  if (!HTMLElement.prototype.scrollTo) HTMLElement.prototype.scrollTo = () => {};
});
afterAll(() => vi.unstubAllGlobals());
afterEach(() => {
  cleanup();
  writes.length = 0;
  workCenters = [...seedWorkCenters];
  mrpPlanWritten = false;
  mrpPlanConverted = false;
  sessionStorage.clear();
  localStorage.clear();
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

const bar = () => screen.getByRole('toolbar', { name: 'İşlemler çubuğu' });
const command = (id: string) => bar().querySelector<HTMLElement>(`[data-command="${id}"]`)!;
const enabled = (id: string) => command(id).getAttribute('aria-disabled') !== 'true';
const reason = (id: string) => commandReason(command(id)) ?? '';
function openMenu() {
  fireEvent.click(command('more'));
  const items = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).map((item) => item.textContent?.trim());
  fireEvent.click(command('more'));
  return items;
}
const row = (text: string) => screen.getByText(text).closest('tr')!;

describe('Üretim emirleri list', () => {
  it('keeps the native actions column last and opens the exact row with the keyboard', async () => {
    renderScreen(<ManufacturingOrdersPage token="t" onNavigate={() => {}} />);
    await screen.findByText('UE-o1');
    const table = screen.getByRole('table', { name: 'Üretim emri kayıtları' });
    expect(within(table).getAllByRole('columnheader').at(-1)?.getAttribute('aria-label')).toBe('İşlemler');
    fireEvent.click(row('UE-o1'));
    const other = within(row('UE-o3')).getByRole('button', { name: 'UE-o3 satır işlemleri' });
    other.focus();
    fireEvent.click(other, { detail: 0 });
    const menu = screen.getByRole('menu', { name: 'UE-o3 satır işlemleri' });
    const view = within(menu).getByRole('menuitem', { name: 'Görüntüle' });
    expect(document.activeElement).toBe(view);
    expect(within(menu).queryByRole('menuitem', { name: 'İptal et' })).toBeNull();
    fireEvent.keyDown(view, { key: 'Escape' });
    expect(screen.queryByRole('menu', { name: 'UE-o3 satır işlemleri' })).toBeNull();
    expect(document.activeElement).toBe(other);
    fireEvent.click(other, { detail: 0 });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Görüntüle' }));
    await waitFor(() => expect(document.querySelector('.mfg-ld')?.textContent).toContain('UE-o3'));
    expect(writes).toEqual([]);
  });

  it('reuses the eligible row cancellation after explicit confirmation, never the previously selected ID', async () => {
    renderScreen(<ManufacturingOrdersPage token="t" onNavigate={() => {}} />);
    await screen.findByText('UE-o1');
    fireEvent.click(row('UE-o1'));
    const trigger = within(row('UE-o2')).getByRole('button', { name: 'UE-o2 satır işlemleri' });
    fireEvent.click(trigger);
    const menu = screen.getByRole('menu', { name: 'UE-o2 satır işlemleri' });
    expect(within(menu).getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Görüntüle', 'İptal et']);
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'İptal et' }));
    let dialog = await screen.findByRole('alertdialog', { name: 'Üretim emri iptal edilsin mi?' });
    expect(dialog.textContent).toContain('UE-o2');
    expect(writes).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(writes).toEqual([]);
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitem', { name: 'İptal et' }));
    dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'İptal et' }));
    await waitFor(() => expect(writes).toEqual([{ method: 'POST', path: '/api/manufacturing/orders/o2/cancel', body: {} }]));
  });

  it('filters completed and non-completed records from the first page and resets to all', async () => {
    renderScreen(<ManufacturingOrdersPage token="t" onNavigate={vi.fn()} />);
    await screen.findByText('UE-o1');
    const completed = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Tamamlanan kayıtlar' });
    expect(Array.from(completed.options).map(option => option.text)).toEqual(['Tümü', 'Evet', 'Hayır']);
    fireEvent.change(completed, { target: { value: 'true' } });
    await waitFor(() => expect(screen.queryByText('UE-o1')).toBeNull());
    expect(screen.getByText('UE-o3')).toBeTruthy();
    fireEvent.change(completed, { target: { value: 'false' } });
    await screen.findByText('UE-o1');
    expect(screen.queryByText('UE-o3')).toBeNull();
    expect(screen.getByText('UE-o4')).toBeTruthy();
    fireEvent.change(completed, { target: { value: '' } });
    await screen.findByText('UE-o3');
    expect(screen.getByText('UE-o1')).toBeTruthy();
    expect(writes).toEqual([]);
  });

  it('shows status tags, summary cards and no current row until the user picks one', async () => {
    const onNavigate = vi.fn();
    renderScreen(<ManufacturingOrdersPage token="t" onNavigate={onNavigate} />);
    await screen.findByText('UE-o1');
    expect(within(row('UE-o1')).getByText('Planlandı').className).toContain('nx-status-tag is-info');
    expect(within(row('UE-o3')).getByText('Tamamlandı').className).toContain('is-ok');
    expect(within(row('UE-o4')).getByText('İptal edildi').className).toContain('is-off');
    // Route summary in the recipe cell: unscheduled warns.
    expect(within(row('UE-o1')).getByText('op · çizelgelenmedi')).toBeTruthy();
    const cards = document.querySelector<HTMLElement>(".nx-summary-row")!;
    expect(within(cards).getByText('23')).toBeTruthy();
    expect(within(cards).getByText('firma geneli · Planlandı + Serbest bırakıldı')).toBeTruthy();
    // Unscheduled: only the planned order with an unscheduled route (the cancelled one is not planned).
    const unscheduled = within(cards).getByText('Çizelgelenmemiş').closest('.nx-summary-item')!;
    expect(within(unscheduled as HTMLElement).getByText('1')).toBeTruthy();
    await waitFor(() => expect(enabled('new')).toBe(true));
    expect(enabled('open')).toBe(false);
    expect(reason('open')).toBe('Önce bir kayıt seçin');
    fireEvent.click(command('new'));
    expect(onNavigate).toHaveBeenCalledWith('manufacturing-order-create');
  });

  it('single click selects; Aç opens the detail panel; workflow steps are in İşlemler; Sil explains', async () => {
    renderScreen(<ManufacturingOrdersPage token="t" onNavigate={vi.fn()} />);
    await screen.findByText('UE-o2');
    fireEvent.click(within(row('UE-o2')).getByText('Üretim Deposu'));
    await waitFor(() => expect(enabled('open')).toBe(true));
    expect(enabled('delete')).toBe(false);
    expect(reason('delete')).toBe("Üretim emri silinemez; İşlemler'den iptal edin.");
    expect(openMenu()).toEqual(['Serbest bırak', 'İptal et', 'CSV olarak dışa aktar']);
    await act(async () => {
      fireEvent.click(command('open'));
    });
    const panel = await screen.findByRole('complementary', { name: 'Üretim emri özeti' });
    expect(within(panel).getByText('UE-o2')).toBeTruthy();
    expect(within(panel).queryByText('Sıradaki adım')).toBeNull();
    expect(within(panel).queryByRole('button', { name: 'Serbest bırak' })).toBeNull();
    fireEvent.click(within(panel).getByRole('tab', { name: 'Bileşenler' }));
    expect(within(panel).getByText('Domates')).toBeTruthy();
    // The planned order with an unscheduled route offers scheduling first.
    fireEvent.click(within(row('UE-o1')).getByText('Üretim Deposu'));
    await waitFor(() => expect(openMenu()).toEqual(['Kapasiteye çizelgele', 'İptal et', 'CSV olarak dışa aktar']));
    // A completed order has no workflow step.
    fireEvent.click(within(row('UE-o3')).getByText('Üretim Deposu'));
    await waitFor(() => expect(openMenu()).toEqual(['CSV olarak dışa aktar']));
  });

  it('double click on a row opens the panel, not on the checkbox cell', async () => {
    renderScreen(<ManufacturingOrdersPage token="t" onNavigate={vi.fn()} />);
    await screen.findByText('UE-o1');
    const checkboxCell = row('UE-o1').querySelector('.advanced-grid-select-cell');
    if (checkboxCell) fireEvent.doubleClick(checkboxCell);
    expect(screen.queryByRole('complementary', { name: 'Üretim emri özeti' })).toBeNull();
    fireEvent.doubleClick(within(row('UE-o1')).getByText('Üretim Deposu'));
    expect(await screen.findByRole('complementary', { name: 'Üretim emri özeti' })).toBeTruthy();
  });
});

describe('Tanımlı reçeteler list', () => {
  it('moves row actions to the action bar with their conditions', async () => {
    renderScreen(<ManufacturingRecipesPage token="t" onNavigate={vi.fn()} />);
    await screen.findByText('RC-014 reçetesi');
    expect(document.querySelector('.manufacturing-recipe-actions')).toBeNull();
    expect(within(row('RC-014 reçetesi')).getByText('Aktif').getAttribute('data-value')).toBe('true');
    fireEvent.click(within(row('RC-014 reçetesi')).getAllByText('Domates salçası 830 g')[0]);
    await waitFor(() => expect(enabled('open')).toBe(true));
    expect(enabled('delete')).toBe(false);
    expect(reason('delete')).toBe('Üretim emri referansı olan reçeteler silinemez.');
    expect(openMenu()).toEqual(['Pasife al', 'CSV olarak dışa aktar']);
    fireEvent.click(within(row('RC-009 reçetesi')).getAllByText('Domates salçası 830 g')[0]);
    await waitFor(() => expect(enabled('delete')).toBe(true));
  });
});

function openWorkCenterSettings(code = "WC-01") {
  const menuLabel = `${code} satır işlemleri`;
  fireEvent.click(screen.getByRole("button", { name: menuLabel }));
  fireEvent.click(within(screen.getByRole("menu", { name: menuLabel })).getByRole("menuitem", { name: "Takvim ve kuralları düzenle" }));
}

describe('İş merkezleri and Malzeme planlama frames', () => {
  it('work center edit sends PUT fields and state command follows the selected record', async () => {
    renderScreen(<ManufacturingWorkCentersPage token="t" onNavigate={vi.fn()} />);
    const [cell] = await screen.findAllByText('Dolum hattı'); fireEvent.click(cell);
    await waitFor(() => expect(enabled('open')).toBe(true));
    fireEvent.click(command('open'));
    const formTitle = await screen.findByRole('heading', { name: 'İş Merkezini Düzenle' });
    const form = formTitle.closest('section')!;
    fireEvent.change(within(form).getByDisplayValue('Dolum hattı'), { target: { value: 'Yeni dolum hattı' } });
    const nums = Array.from(form.querySelectorAll<HTMLInputElement>('input[type="number"]'));
    fireEvent.change(nums[0], { target: { value: '420' } }); fireEvent.change(nums[1], { target: { value: '120' } }); fireEvent.change(nums[2], { target: { value: '35' } });
    await act(async () => fireEvent.submit(form.querySelector('form')!));
    await waitFor(() => expect(writes[0]).toEqual({ method: 'PUT', path: '/api/manufacturing/work-centers/wc1', body: { code: 'WC-01', name: 'Yeni dolum hattı', capacityMinutesPerDay: 420, laborCostPerHourBase: 120, overheadCostPerHourBase: 35 } }));
    expect(openMenu()).toContain('Pasife al');
    fireEvent.click(command('more')); fireEvent.click(screen.getByRole('menuitem', { name: 'Pasife al' }));
    const confirm = await screen.findByRole('alertdialog'); fireEvent.click(within(confirm).getByRole('button', { name: 'Pasife al' }));
    await waitFor(() => expect(writes[1]).toEqual({ method: 'POST', path: '/api/manufacturing/work-centers/wc1/deactivate', body: null }));
    await waitFor(() => expect(openMenu()).toContain('Etkinleştir'));
  });

  it('capacity load fetches, selects a day for detail and maps load bands to cell content', async () => {
    const onNavigate = vi.fn(); renderScreen(<ManufacturingCapacityPage token="t" onNavigate={onNavigate}/>);
    // The fixture dates must fall inside the requested range, regardless of the CI runner's clock.
    fireEvent.change(screen.getByLabelText('Başlangıç tarihi'), { target: { value: '2026-11-30' } });
    const first = await screen.findByRole('button', { name: /WC-01 2026-11-30/, pressed: false });
    expect(first.textContent).toContain('60 / 100 dk'); expect(first.className).toContain('is-neutral');
    const warning = screen.getByRole('button', { name: /WC-01 2026-12-01/ }); expect(warning.textContent).toContain('%80'); expect(warning.className).toContain('is-warning');
    const danger = screen.getByRole('button', { name: /WC-01 2026-12-02/ }); expect(danger.textContent).toContain('%100'); expect(danger.className).toContain('is-danger');
    fireEvent.click(first);
    expect(screen.getByRole('button', { name: /WC-01 2026-11-30/, pressed: true })).toBe(first);
    const detail = within(await screen.findByRole('table', { name: 'Günlük tahsis kayıtları' }));
    expect(detail.getByText('Salça')).toBeTruthy(); expect(detail.getByText('08:00–09:00')).toBeTruthy();
    fireEvent.click(detail.getByRole('button', { name: 'UE-o1' })); expect(onNavigate).toHaveBeenCalledWith('manufacturing-orders');
  });
  it('preserves daily capacity in the heading without showing the work-center record count there', async () => {
    renderScreen(<ManufacturingWorkCentersPage token='t' onNavigate={vi.fn()} />);
    const title = await screen.findByRole('heading', { name: 'İş merkezleri' });
    const header = title.closest('.nx-page-heading') as HTMLElement;
    expect(await within(header).findByText('Günlük kapasite: 960 dk')).toBeTruthy();
    expect(header.querySelector('.list-v2-count')).toBeNull();
  });

  it('uses one workspace toolbar and keeps the applied work-center filters when the shared rail is closed', async () => {
    render(<CommandProvider><ActionBarSlotProvider><ActionBar locale="tr" /><KeepAliveViews activeKey="v" openKeys={['v']}>
      <ManufacturingWorkCentersPage token="token" onNavigate={vi.fn()} />
    </KeepAliveViews><ConfirmDialogHost /></ActionBarSlotProvider></CommandProvider>);
    const table = await screen.findByRole('table', { name: 'İş merkezi kayıtları' });
    await within(table).findByText('Dolum hattı');
    const rail = screen.getByRole('complementary', { name: 'Filtreler' });
    const toggle = screen.getByRole('button', { name: 'Filtre paneli' });
    const workspaceCommands = toggle.closest<HTMLElement>('.list-workspace-commands')!;
    expect(workspaceCommands).toBeTruthy();
    expect(within(workspaceCommands).getByRole('toolbar', { name: 'İşlemler çubuğu' })).toBe(bar());
    expect(document.querySelectorAll('.work-center-workspace .advanced-grid')).toHaveLength(1);
    const search = within(workspaceCommands).getByRole('searchbox', { name: 'İş merkezi ara' }) as HTMLInputElement;
    expect(within(rail).queryByRole('searchbox')).toBeNull();
    fireEvent.change(search, { target: { value: 'WC-01' } });
    await waitFor(() => expect(within(table).queryByText('Yedek dolum')).toBeNull());
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(rail.hidden).toBe(true);
    expect(within(table).getByText('Dolum hattı')).toBeTruthy();
    fireEvent.click(toggle);
    expect(search.value).toBe('WC-01');
  });

  it('İş merkezleri: selecting a row has no preview; Görüntüle routes the exact selected ID', async () => {
    const onNavigate = vi.fn();
    const id = '55555555-0000-4000-8000-000000000041';
    workCenters = workCenters.map(center => center.code === 'WC-01' ? { ...center, id } : center);
    try {
      renderScreen(<ManufacturingWorkCentersPage token="t" onNavigate={onNavigate} />);
      const cell = await screen.findByText('Dolum hattı');
      expect(within(cell.closest('tr')!).getByText('Aktif').getAttribute('data-value')).toBe('true');
      expect(document.querySelector('.nx-def.work-center-def')).toBeTruthy();
      await waitFor(() => expect(document.querySelector('.nx-def-pane')?.childElementCount ?? 0).toBe(0));
      expect(reason('open')).toBe('Önce bir kayıt seçin');
      fireEvent.click(cell);
      await waitFor(() => expect(enabled('open')).toBe(true));
      expect(screen.queryByRole('complementary', { name: 'İş merkezi takvim ve kurallar düzenleme' })).toBeNull();
      const label = 'WC-01 satır işlemleri';
      fireEvent.click(screen.getByRole('button', { name: label }));
      fireEvent.click(within(screen.getByRole('menu', { name: label })).getByRole('menuitem', { name: 'Görüntüle' }));
      expect(onNavigate).toHaveBeenCalledWith('manufacturing-work-center-view', 'İş Merkezi Görüntüleme');
      expect(pageParamsOf('manufacturing-work-center-view')).toEqual({ id });
      expect(writes).toEqual([]);
    } finally {
      setPageParams('manufacturing-work-center-view', {});
    }
  });

  it('İş merkezleri: only an explicit maintenance action opens the existing edit pane', async () => {
    renderScreen(<ManufacturingWorkCentersPage token="t" onNavigate={vi.fn()} />);
    await screen.findByText('Dolum hattı');
    openWorkCenterSettings();
    const pane = await screen.findByRole('complementary', { name: 'İş merkezi takvim ve kurallar düzenleme' });
    expect(within(pane).getByRole('tab', { name: 'Kurulum kuralları' })).toBeTruthy();
    const shiftInput = await within(pane).findByLabelText('Vardiya başlangıcı');
    fireEvent.keyDown(shiftInput, { key: 'Escape' });
    expect(screen.getByRole('complementary', { name: 'İş merkezi takvim ve kurallar düzenleme' })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(document.querySelector('.nx-def-pane')?.childElementCount ?? 0).toBe(0));
    openWorkCenterSettings();
    const reopened = await screen.findByRole('complementary', { name: 'İş merkezi takvim ve kurallar düzenleme' });
    fireEvent.click(within(reopened).getByRole('button', { name: 'Detay panelini kapat' }));
    await waitFor(() => expect(document.querySelector('.nx-def-pane')?.childElementCount ?? 0).toBe(0));
  });
  it('İş merkezleri empty list: adds from the empty state and filters with Durum', async () => {
    workCenters = [];
    renderScreen(<ManufacturingWorkCentersPage token="t" onNavigate={vi.fn()} />);
    await screen.findByText('Henüz iş merkezi tanımlanmamış');
    await waitFor(() => expect(document.querySelector('.nx-def-pane')?.childElementCount ?? 0).toBe(0));
    expect(screen.getByRole('button', { name: 'İş merkezi ekle' })).toBeTruthy();
    fireEvent.change(document.querySelector<HTMLSelectElement>('.work-center-status-filter select')!, { target: { value: 'Inactive' } });
    fireEvent.click(screen.getByRole('button', { name: 'İş merkezi ekle' }));
    await waitFor(() => expect(document.getElementById('mfg-wc-create')).toBeTruthy());
  });

  it('work-center reset cannot discard an edited form without confirmation', async () => {
    renderScreen(<ManufacturingWorkCentersPage token="t" onNavigate={vi.fn()} />);
    await screen.findByText('Dolum hattı');
    fireEvent.change(document.querySelector<HTMLSelectElement>('.work-center-status-filter select')!, { target: { value: 'Active' } });
    fireEvent.click(command('new'));
    const form = await waitFor(() => {
      const element = document.getElementById('mfg-wc-create');
      expect(element).toBeTruthy();
      return element!;
    });
    const name = within(form).getByPlaceholderText('Montaj hattı');
    fireEvent.change(name, { target: { value: 'Paketleme taslağı' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sıfırla' }));
    let prompt = await screen.findByRole('alertdialog');
    fireEvent.click(within(prompt).getByRole('button', { name: 'Vazgeç' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect((name as HTMLInputElement).value).toBe('Paketleme taslağı');
    fireEvent.click(screen.getByRole('button', { name: 'Sıfırla' }));
    prompt = await screen.findByRole('alertdialog');
    fireEvent.click(within(prompt).getByRole('button', { name: 'Devam' }));
    await waitFor(() => expect(document.getElementById('mfg-wc-create')).toBeNull());
    expect(document.querySelector<HTMLSelectElement>('.work-center-status-filter select')?.value).toBe('');
    expect(writes).toHaveLength(0);
  });

  it('İş merkezleri status filter limits visible rows', async () => {
    renderScreen(<ManufacturingWorkCentersPage token="t" onNavigate={vi.fn()} />);
    await screen.findByText('Dolum hattı');
    fireEvent.change(document.querySelector<HTMLSelectElement>('.work-center-status-filter select')!, { target: { value: 'Inactive' } });
    expect(await screen.findByText('Filtreyle eşleşen iş merkezi yok')).toBeTruthy();
    fireEvent.change(document.querySelector<HTMLSelectElement>('.work-center-status-filter select')!, { target: { value: 'Active' } });
    expect(await screen.findByText('Dolum hattı')).toBeTruthy();
  });

  it("docks the filters and advanced grid tools, and exposes the current row actions", async () => {
    renderScreen(<ManufacturingWorkCentersPage token="t" onNavigate={vi.fn()} />);
    const title = await screen.findByRole("heading", { name: "İş merkezleri" });
    const rail = screen.getByRole("complementary", { name: "Filtreler" });
    const search = screen.getByRole("searchbox", { name: "İş merkezi ara" });
    expect(await screen.findByText("Dolum hattı")).toBeTruthy();
    expect(command("export")?.textContent).toContain("Excel");
    expect(command("filter")).toBeNull();
    expect(command("print")).toBeNull();
    fireEvent.change(search, { target: { value: "wc-01" } });
    await waitFor(() => expect(within(title.closest("header") ?? document.body).getByText("Günlük kapasite: 480 dk")).toBeTruthy());
    expect(screen.getByText("Dolum hattı")).toBeTruthy();
    fireEvent.change(within(rail).getByRole("combobox", { name: "Durum" }), { target: { value: "Inactive" } });
    expect(await screen.findByText("Filtreyle eşleşen iş merkezi yok")).toBeTruthy();
    fireEvent.click(within(rail).getByRole("button", { name: "Sıfırla" }));
    await waitFor(() => expect((search as HTMLInputElement).value).toBe(""));
    expect(await screen.findByText("Günlük kapasite: 960 dk")).toBeTruthy();
    const trigger = screen.getByRole("button", { name: "WC-01 satır işlemleri" });
    fireEvent.click(trigger);
    const menu = screen.getByRole("menu", { name: "WC-01 satır işlemleri" });
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Görüntüle", "Düzenle", "Takvim ve kuralları düzenle", "Pasife al"]);
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(document.activeElement).toBe(trigger);
    expect(openMenu()).toEqual(expect.arrayContaining(["Sütun filtreleri", "Sütun görünürlüğü", "Pivot görünümü", "Yazdır"]));
  });

  it('İş merkezleri: Yeni (F2) opens the form in the pane with the same POST body; a draft asks before a row opens', async () => {
    renderScreen(<ManufacturingWorkCentersPage token="t" onNavigate={vi.fn()} />);
    const [cell] = await screen.findAllByText('Dolum hattı');
    await waitFor(() => expect(enabled('new')).toBe(true));
    fireEvent.click(command('new'));
    const form = await waitFor(() => {
      const element = document.getElementById('mfg-wc-create');
      expect(element).toBeTruthy();
      return element!;
    });
    const name = within(form).getByPlaceholderText('Montaj hattı');
    fireEvent.change(name, { target: { value: 'Paketleme' } });
    // A typed draft: picking a row asks first; Vazgeç keeps the form.
    fireEvent.click(cell);
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Kaydedilmemiş değişiklikler kaybolacak. Devam edilsin mi?')).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));
    });
    expect(document.getElementById('mfg-wc-create')).toBeTruthy();
    fireEvent.change(within(form).getByPlaceholderText('WC-MONTAJ'), { target: { value: 'WC-PKT' } });
    const numbers = Array.from(form.querySelectorAll<HTMLInputElement>('input[type="number"]'));
    fireEvent.change(numbers[0], { target: { value: '450' } });
    fireEvent.change(numbers[1], { target: { value: '120.5' } });
    fireEvent.change(numbers[2], { target: { value: '30' } });
    await act(async () => {
      fireEvent.submit(name.closest('form')!);
    });
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toEqual({
      method: 'POST',
      path: '/api/manufacturing/work-centers/',
      body: { code: 'WC-PKT', name: 'Paketleme', capacityMinutesPerDay: 450, laborCostPerHourBase: 120.5, overheadCostPerHourBase: 30 },
    });
    await waitFor(() => expect(document.getElementById('mfg-wc-create')).toBeNull());
    expect(screen.getByText('İş merkezi oluşturuldu.')).toBeTruthy();
  });

  it('İş merkezleri: the calendar and setup-rule PUT bodies', async () => {
    renderScreen(<ManufacturingWorkCentersPage token="t" onNavigate={vi.fn()} />);
    await screen.findByText('Dolum hattı');
    openWorkCenterSettings();
    const pane = await screen.findByRole('complementary', { name: 'İş merkezi takvim ve kurallar düzenleme' });
    fireEvent.click(within(pane).getByRole('tab', { name: 'Çalışma takvimi' }));
    const start = await within(pane).findByLabelText('Vardiya başlangıcı');
    await waitFor(() => expect((start as HTMLInputElement).disabled).toBe(false));
    fireEvent.change(start, { target: { value: '07:30' } });
    fireEvent.change(within(pane).getByLabelText('Vardiya bitişi'), { target: { value: '16:00' } });
    await act(async () => {
      fireEvent.click(within(pane).getByRole('button', { name: 'Takvimi kaydet' }));
    });
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toEqual({
      method: 'PUT',
      path: '/api/manufacturing/work-centers/wc1/calendar',
      body: { workingDaysMask: 31, shiftStartMinuteOfDay: 450, shiftEndMinuteOfDay: 960, capacityOverrides: [], annualCapacityRules: [], shiftRotations: [] },
    });
    // Setup rules: one transition A → B, 15 minutes.
    let add: HTMLElement | null = null;
    for (const tab of ['Kurulum kuralları', 'İstisnalar', 'Çalışma takvimi']) {
      fireEvent.click(within(pane).getByRole('tab', { name: tab }));
      add = within(pane).queryByRole('button', { name: 'Geçiş ekle' });
      if (add) break;
    }
    fireEvent.click(add!);
    // The row is keyed by its family codes, so it is looked up again after each change.
    const ruleInput = (index: number) => {
      const ruleRows = pane.querySelectorAll<HTMLElement>('.calendar-override-row');
      return index < 2
        ? ruleRows[ruleRows.length - 1].querySelectorAll<HTMLSelectElement>('select')[index]
        : ruleRows[ruleRows.length - 1].querySelectorAll<HTMLInputElement>('input')[0];
    };
    fireEvent.change(ruleInput(0), { target: { value: 'A' } });
    fireEvent.change(ruleInput(1), { target: { value: 'B' } });
    fireEvent.change(ruleInput(2), { target: { value: '15' } });
    await act(async () => {
      fireEvent.click(within(pane).getByRole('button', { name: 'Kuralları kaydet' }));
    });
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1]).toEqual({
      method: 'PUT',
      path: '/api/manufacturing/work-centers/wc1/setup-rules',
      body: { rules: [{ fromSetupFamilyCode: 'A', toSetupFamilyCode: 'B', setupMinutes: 15, isTransitionAllowed: true }] },
    });
  });

  it('İş merkezi tanımla (create page): the POST body', async () => {
    renderScreen(<ManufacturingWorkCenterCreatePage token="t" onNavigate={vi.fn()} />);
    const name = await screen.findByPlaceholderText('Montaj hattı');
    fireEvent.change(name, { target: { value: 'Paketleme' } });
    fireEvent.change(screen.getByPlaceholderText('WC-MONTAJ'), { target: { value: 'WC-PKT' } });
    const numbers = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="number"]'));
    fireEvent.change(numbers[0], { target: { value: '450' } });
    fireEvent.change(numbers[1], { target: { value: '120.5' } });
    fireEvent.change(numbers[2], { target: { value: '30' } });
    await act(async () => {
      fireEvent.submit(name.closest('form')!);
    });
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toEqual({
      method: 'POST',
      path: '/api/manufacturing/work-centers/',
      body: { code: 'WC-PKT', name: 'Paketleme', capacityMinutesPerDay: 450, laborCostPerHourBase: 120.5, overheadCostPerHourBase: 30 },
    });
  });

  it('Malzeme planlama: plan history is in the result toolbar, not the page actions', async () => {
    renderScreen(<ManufacturingMrpPage token="t" onNavigate={vi.fn()} />);
    await screen.findByRole('heading', { name: 'Malzeme planlama' });
    const toolbar = document.querySelector('.mrp-grid-controls')! as HTMLElement;
    fireEvent.click(within(toolbar).getByText('İşlemler', { selector: 'summary' }));
    fireEvent.click(within(toolbar).getByRole('button', { name: 'Plan geçmişi' }));
    expect(writes).toEqual([]);
    expect(command('refresh')).toBeTruthy();
  }, 30000);

  it('Malzeme planlama guides missing inputs and blocks duplicate requests without writing', async () => {
    renderScreen(<ManufacturingMrpPage token="t" onNavigate={vi.fn()} />);
    const inputs = screen.getByRole('region', { name: 'Plan girdileri' });
    const [scope, demands, action] = within(inputs).getAllByRole('heading', { level: 3 });
    expect([scope, demands, action].map(heading => heading.textContent?.trim())).toEqual([
      '1 Depo ve plan tarihi', '2 Planlanacak stok talepleri', '3 Planı oluştur',
    ]);
    const run = within(inputs).getByRole('button', { name: 'Planı hesapla ve kaydet' });
    const hint = () => within(inputs).getByRole('status').textContent;
    const fillStock = async (name: string) => {
      fireEvent.click(within(screen.getByRole('group', { name })).getByRole('button', { name: 'Stok kartı' }));
      fireEvent.click(await screen.findByRole('option', { name: /MAM-01.*Domates salçası/ }));
    };
    expect(hint()).toBe('Önce planlama deposunu seçin.');
    expect(run.hasAttribute('disabled')).toBe(true);
    fireEvent.click(within(inputs).getByRole('button', { name: 'Planlama deposu' }));
    fireEvent.click(await screen.findByRole('option', { name: /D03.*Üretim Deposu/ }));
    expect(hint()).toBe('Talep 1: stok kartını seçin.');
    expect(run.hasAttribute('disabled')).toBe(true);
    await fillStock('Talep 1');
    fireEvent.change(within(inputs).getByLabelText('Plan tarihi'), { target: { value: mrpDate } });
    fireEvent.change(within(inputs).getByLabelText('İhtiyaç tarihi'), { target: { value: mrpDate } });
    fireEvent.click(within(inputs).getByRole('button', { name: '+ Talep ekle (1/100)' }));
    expect(hint()).toBe('Talep 2: stok kartını seçin.');
    await fillStock('Talep 2');
    expect(within(inputs).getByRole('alert').textContent).toBe('Aynı stok kartı ve ihtiyaç tarihi bir kez eklenebilir.');
    expect(run.hasAttribute('disabled')).toBe(true);
    fireEvent.click(within(screen.getByRole('group', { name: 'Talep 2' })).getByRole('button', { name: 'Talebi kaldır' }));
    expect(run.hasAttribute('disabled')).toBe(false);
    expect(hint()).toMatch(/Plan sonucu/);
    expect(writes).toEqual([]);
  }, 30000);

  it('Malzeme planlama keeps the plan payload, all grid rows, history and separated conversion', async () => {
    renderScreen(<ManufacturingMrpPage token="t" onNavigate={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Planlama deposu' }));
    fireEvent.click(await screen.findByRole('option', { name: /D03.*Üretim Deposu/ }));
    const stock = await within(screen.getByRole('group', { name: 'Talep 1' })).findByRole('button', { name: 'Stok kartı' });
    fireEvent.click(stock);
    const item = await screen.findByRole('option', { name: /MAM-01.*Domates salçası/ });
    fireEvent.click(item);
    const qty = screen.getByRole('spinbutton', { name: 'Miktar' });
    fireEvent.change(qty, { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Plan tarihi'), { target: { value: mrpDate } });
    fireEvent.change(screen.getByLabelText('İhtiyaç tarihi'), { target: { value: mrpDate } });
    const compute = screen.getByRole('button', { name: 'Planı hesapla ve kaydet' });
    await waitFor(() => expect(compute.hasAttribute('disabled')).toBe(false));
    fireEvent.submit(compute.closest('form')!);
    expect(await screen.findByText('HMD-45')).toBeTruthy();
    expect(writes).toEqual([{ method: 'POST', path: '/api/manufacturing/mrp/plan', body: {
      warehouseId: 'w1', planDate: mrpDate, demand: [{ stockItemId: 'st1', quantity: 12, requiredByDate: mrpDate }], includeOpenSalesOrders: true,
    } }]);
    expect((screen.getByRole('combobox', { name: 'Kaydedilmiş planlar' }) as HTMLSelectElement).value).toBe(mrpId);
    const result = within(screen.getByRole('region', { name: 'Plan sonucu' }));
    const reload = result.getByRole('button', { name: 'Yenile' });
    const savedReads = () => vi.mocked(authenticatedFetch).mock.calls.filter(([url, , init]) =>
      url === `/api/manufacturing/mrp/plans/${mrpId}` && (!init?.method || init.method === 'GET')).length;
    const beforeReload = savedReads();
    await waitFor(() => expect(reload.hasAttribute('disabled')).toBe(false));
    fireEvent.click(reload);
    await waitFor(() => expect(savedReads()).toBe(beforeReload + 1));
    await waitFor(() => expect(reload.hasAttribute('disabled')).toBe(false));
    expect(writes).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Seçili önerileri dönüştür' })).toBeNull();
    const prepare = result.getByRole('button', { name: 'Hazırla' });
    fireEvent.click(prepare);
    const modal = within(await screen.findByRole('dialog', { name: 'Önerileri uygulamaya hazırla' }));
    fireEvent.click(modal.getByRole('checkbox', { name: /MAM-01/ }));
    expect(modal.getByRole('button', { name: 'Seçili önerileri dönüştür' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(modal.getByRole('button', { name: 'Vazgeç' }));
    expect(screen.queryByRole('dialog', { name: 'Önerileri uygulamaya hazırla' })).toBeNull();
    expect(document.activeElement).toBe(prepare);
    expect(writes).toHaveLength(1);
    fireEvent.click(prepare);
    const reopened = within(await screen.findByRole('dialog', { name: 'Önerileri uygulamaya hazırla' }));
    expect((reopened.getByRole('checkbox', { name: /MAM-01/ }) as HTMLInputElement).checked).toBe(true);
    const convert = reopened.getByRole('button', { name: 'Seçili önerileri dönüştür' });
    expect(convert.hasAttribute('disabled')).toBe(false);
    expect(writes).toHaveLength(1);
    fireEvent.click(convert);
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1]).toMatchObject({ method: 'POST', path: `/api/manufacturing/mrp/plans/${mrpId}/convert`, body: { confirm: true, lines: [{ lineIndex: 0, billOfMaterialId: null }] } });
    await waitFor(() => expect(result.queryByRole('button', { name: 'Hazırla' })).toBeNull());
  }, 30000);
});

describe('Create / edit forms: request bodies', () => {
  function RecipeHarness() {
    const [section, setSection] = useState<'manufacturing-recipes' | 'manufacturing-recipe-create'>('manufacturing-recipes');
    return <ManufacturingPage token="t" section={section} onNavigate={(key) => setSection(key as typeof section)} />;
  }

  it('Reçete düzenle: the PUT body (lines, operations, rowVersion)', async () => {
    renderScreen(<RecipeHarness />);
    await screen.findByText('RC-ED reçetesi');
    fireEvent.click(within(row('RC-ED reçetesi')).getAllByText('Domates salçası 830 g')[0]);
    await waitFor(() => expect(enabled('open')).toBe(true));
    await act(async () => {
      fireEvent.click(command('open'));
    });
    const quantity = await screen.findByLabelText('Bileşen miktarı');
    fireEvent.change(quantity, { target: { value: '2.5' } });
    await act(async () => {
      fireEvent.submit(quantity.closest('form')!);
    });
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toEqual({
      method: 'PUT',
      path: '/api/manufacturing/boms/b3',
      body: {
        code: 'RC-ED',
        name: 'RC-ED reçetesi',
        productStockItemId: 'st1',
        outputQuantity: 1,
        lines: [{ componentStockItemId: 's1', quantity: 2.5, scrapPercent: 5, standardUnitCostBase: 4 }],
        operations: [
          {
            sequence: 1, workCenterId: 'wc1', setupMinutes: 10, runMinutesPerOutputUnit: 2, minimumWaitDaysAfterPrevious: 0,
            setupFamilyCode: 'A', plannedEnergyKwhPerOutput: 0.5, plannedEnergyCostPerKwhBase: 3, eligibleWorkCenterIds: ['wc1', 'wc2'],
          },
        ],
        rowVersion: 'AA==',
      },
    });
  });

  it('Reçete düzenle: the route is a kit line table and its edits reach the PUT body; the navigator holds the checklist', async () => {
    renderScreen(<RecipeHarness />);
    await screen.findByText('RC-ED reçetesi');
    fireEvent.click(within(row('RC-ED reçetesi')).getAllByText('Domates salçası 830 g')[0]);
    await waitFor(() => expect(enabled('open')).toBe(true));
    await act(async () => {
      fireEvent.click(command('open'));
    });
    const navigator = await screen.findByRole('tablist', { name: 'Reçete bölümleri' });
    for (const name of [/Kimlik/, /Bileşenler/, /Rota/]) expect(within(navigator).getByRole('tab', { name })).toBeTruthy();
    expect(screen.queryByText('Kaydetmeden önce')).toBeNull();
    fireEvent.click(within(navigator).getByRole('tab', { name: /Rota/ }));
    const route = screen.getByRole('region', { name: 'Rota' }).querySelector('table.dd-lines')!;
    fireEvent.change(within(route as HTMLElement).getByLabelText('Kurulum (dk)'), { target: { value: '12' } });
    await act(async () => {
      fireEvent.submit(route.closest('form')!);
    });
    await waitFor(() => expect(writes).toHaveLength(1));
    expect((writes[0].body as { operations: unknown[] }).operations).toEqual([
      {
        sequence: 1, workCenterId: 'wc1', setupMinutes: 12, runMinutesPerOutputUnit: 2, minimumWaitDaysAfterPrevious: 0,
        setupFamilyCode: 'A', plannedEnergyKwhPerOutput: 0.5, plannedEnergyCostPerKwhBase: 3, eligibleWorkCenterIds: ['wc1', 'wc2'],
      },
    ]);
  });

  it('Reçete oluştur: an invalid field in a hidden section opens that section', async () => {
    renderScreen(<ManufacturingRecipeCreatePage token="t" onNavigate={vi.fn()} />);
    const navigator = await screen.findByRole('tablist', { name: 'Reçete bölümleri' });
    expect(within(navigator).getByRole('tab', { selected: true }).textContent).toContain('Kimlik');
    // The empty component picker's required input sits in the hidden Bileşenler section.
    const components = document.querySelector<HTMLElement>('[data-rf-section="components"]')!;
    expect(components.hidden).toBe(true);
    const required = components.querySelector<HTMLElement>('input[required], select[required]')!;
    fireEvent.invalid(required);
    await waitFor(() => expect(within(navigator).getByRole('tab', { selected: true }).textContent).toContain('Bileşenler'));
    expect(components.hidden).toBe(false);
  });

  it('Yeni üretim emri: the POST body', async () => {
    renderScreen(<ManufacturingOrderCreatePage token="t" onNavigate={vi.fn()} />);
    const recipe = await screen.findByRole('combobox', { name: /Reçete/ });
    await waitFor(() => expect(within(recipe).queryByText('RC-ED · RC-ED reçetesi')).toBeTruthy());
    fireEvent.change(recipe, { target: { value: 'b3' } });
    fireEvent.change(screen.getByPlaceholderText('URE-2026-001'), { target: { value: 'URE-77' } });
    const quantity = document.querySelector<HTMLInputElement>('#manufacturing-order-create-form input[type="number"]')!;
    fireEvent.change(quantity, { target: { value: '40' } });
    fireEvent.change(document.querySelector<HTMLInputElement>('#manufacturing-order-create-form input[type="date"]')!, { target: { value: '2026-12-01' } });
    fireEvent.click(screen.getByText('Depo seçin'));
    fireEvent.click(await screen.findByRole('option', { name: /Üretim Deposu/ }));
    await act(async () => {
      fireEvent.submit(document.getElementById('manufacturing-order-create-form')!);
    });
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toEqual({
      method: 'POST',
      path: '/api/manufacturing/orders/',
      body: {
        code: 'URE-77', billOfMaterialId: 'b3', warehouseId: 'w1', plannedQuantity: 40, plannedDate: '2026-12-01',
        sourceSalesOrderId: null, sourceSalesOrderLineNumber: null,
      },
    });
  });
});

describe('order helpers', () => {
  const typed = orders as unknown as ManufacturingOrder[];
  it('status tags and next steps follow the workflow', () => {
    expect(orderStatusTag('Released')).toEqual({ tone: 'warn', label: 'Serbest bırakıldı' });
    expect(orderNextStep(typed[0])).toBe('schedule');
    expect(orderNextStep(typed[1])).toBe('release');
    expect(orderNextStep(typed[2])).toBeNull();
  });
  it('page figures leave cancelled orders out of the planned cost', () => {
    // Each order: 200 material + 100 operation; three are not cancelled.
    expect(orderPageFigures(typed)).toEqual({ plannedCost: 900, costedCount: 3, unscheduled: 1, completed: 1 });
  });
});

describe('English locale', () => {
  it('translates the new Üretim texts', async () => {
    localStorage.setItem('aierp.locale', 'en');
    await loadEnglishDictionaries();
    const missing: string[] = [];
    for (const text of [
      'Açık emir', 'firma geneli · Planlandı + Serbest bırakıldı', 'Planlanan maliyet', 'emir · iptal hariç', 'Çizelgelenmemiş',
      'bu sayfa · rotası takvimsiz', 'Tamamlanan', 'op · çizelgelenmedi', 'op · çizelgelendi', 'tamamlandı', 'rota yok', 'op',
      'Üretim emri özeti', 'Sıradaki adım', 'İyi / fire', 'Fiili işlem maliyeti', 'Fire nedeni', 'Tamamlanma', 'Üretim türü',
      'Tutarlar firma baz para birimindedir.', 'Planlanan malzeme', 'Siparişe özel', 'Stoka üretim', 'Rota',
      "Üretim emri silinemez; İşlemler'den iptal edin.", 'Özetini görmek için listeden bir üretim emri seçin.',
      'Üretim emri kayıtları', 'Üretim emirleri yükleniyor…', 'Filtreyle eşleşen üretim emri yok',
      'Henüz üretim emri yok. Bir reçete oluşturduktan sonra ilk emri planlayabilirsiniz.', 'bileşen', 'operasyon', 'üretim emri',
      'Henüz ürün reçetesi yok. Yeni (F2) ile ilk reçeteyi oluşturun.', '↑↓ gez · Boşluk işaretle · Enter aç · Çift tık aç',
      'İş merkezi silinemez; durumu Genel sekmesinden değiştirilir.', 'İş merkezi kayıtları', 'Plan geçmişi', 'reçete', 'iş merkezi', 'depo',
      'Henüz iş merkezi tanımlanmamış', 'Üretim kapasitesini planlamak için önce bir iş merkezi tanımlayın.',
      'Filtreyle eşleşen iş merkezi yok', 'Arama veya durum seçimini değiştirip yeniden deneyin.', 'İş merkezi ekle',
      'Günlük kapasite 480 dk', 'Bu emirde bileşen satırı yok.', 'Operasyon rotası tanımlı değil.',
      'Ürün reçetesi', 'Üretim emri', 'Sıra', 'Stok kartı', 'Miktar', 'Fire %', 'Birim maliyet', 'Satır işlemleri', 'Bileşen ekle',
      'Bileşeni kaldır', 'Bileşenler', 'reçeteden, salt okunur', 'Gereken miktar', 'Planlanan maliyet', 'Kurulum dk', 'Çalışma dk',
      'Miktar reçete çıktısı başınadır; birim maliyet baz para birimindedir.',
      'İş merkezi kaydı', 'İş merkezi oluşturuldu.', 'Bir iş merkezi seçin ya da F2 ile yeni iş merkezi ekleyin.',
      'Çekirdek alanlar kayıttan sonra değiştirilemez; çalışma takvimi ve kurulum kuralları bu ekrandan ayarlanır.',
      'Reçete bölümleri', 'Kimlik', 'Rota / operasyonlar', '/ 50 operasyon · isteğe bağlı', 'Gelişmiş', 'Kurulum (dk)',
      'Rota isteğe bağlıdır; henüz operasyon yok.', 'Operasyon ekle (2/50)',
    ])
      if (localizedUiText(text) === text) missing.push(text);
    expect(missing).toEqual([]);
  }, 30000);
});
