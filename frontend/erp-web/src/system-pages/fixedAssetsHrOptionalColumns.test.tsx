import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { read, utils, write, type WorkBook } from 'xlsx';
import { describe, expect, it, vi } from 'vitest';
import assets from './fixedAssetsOperations.fixture.json';
import attendance from './hrAttendanceOperations.fixture.json';
import employees from './hrEmployeesOperations.fixture.json';
import leave from './hrLeaveRequestsOperations.fixture.json';
import { createHarness, page, T, type Responder } from './purchasingStandardHarness';
import { chooseListFilter } from './listRowMenu';

vi.mock('../erpApi', () => ({ api: vi.fn() }));
const { savedWorkbooks } = vi.hoisted(() => ({ savedWorkbooks: [] as WorkBook[] }));
vi.mock('xlsx', async (original) => ({
  ...await original<typeof import('xlsx')>(),
  writeFileXLSX: (book: WorkBook) => savedWorkbooks.push(book),
}));

const id = '51be5132-17e6-4329-9d18-114e12871171';
const fullName = 'Ece Sarı';
const daytime = '2026-12-17T12:35:00+03:00';
const cases = [
  {
    key: 'fixed-assets', catalog: assets, path: '/api/fixed-assets', marker: 'Bağlama tezgâhı',
    defaults: ['assetCode', 'name', 'inServiceDate', 'acquisitionCostBase', 'remainingBookValueBase', 'status'],
    optional: { category: 'Kategori', acquisitionDate: 'Edinim tarihi', usefulLifeMonths: 'Faydalı ömür (ay)', depreciatedMonths: 'Amortismana ayrılan ay' },
    row: { id, assetCode: 'DV-017', name: 'Bağlama tezgâhı', status: 'Active', category: 'Takım makinesi', acquisitionDate: '2026-11-04',
      inServiceDate: '2026-11-10', acquisitionCostBase: 96000, remainingBookValueBase: 94400, usefulLifeMonths: 60, depreciatedMonths: 1 },
    example: 'Takım makinesi',
  },
  {
    key: 'hr-employees', catalog: employees, path: '/api/hr/employees', marker: fullName,
    defaults: ['personnelCode', 'fullName', 'department', 'jobTitle', 'employmentCategory', 'status'],
    optional: { hireDate: 'İşe giriş', terminationDate: 'İşten çıkış' },
    row: { id, personnelCode: 'P-017', fullName, department: 'Üretim', jobTitle: 'Usta', status: 'Terminated',
      hireDate: '2021-11-04', terminationDate: '2026-11-10', workEmail: 'not-in-grid@example.test' },
    example: '04.11.2021',
  },
  {
    key: 'hr-attendance', catalog: attendance, path: '/api/hr/attendance', marker: fullName,
    defaults: ['employee', 'workDate', 'workedMinutes', 'overtimeMinutes', 'approvalStatus'],
    optional: { createdAt: 'Kayıt zamanı', approvedAt: 'Onay zamanı' },
    row: { id, employee: fullName, workDate: '2026-12-16', workedMinutes: 480, overtimeMinutes: 45, approvalStatus: 'Approved',
      createdAt: daytime, approvedAt: daytime, note: 'not-in-grid@example.test' },
    example: /17\.12\.2026/,
  },
  {
    key: 'hr-leave-requests', catalog: leave, path: '/api/hr/leave-requests', marker: fullName,
    defaults: ['employee', 'department', 'leaveType', 'startDate', 'endDate', 'requestedDays', 'status'],
    optional: { createdAt: 'Talep zamanı', reviewedAt: 'Karar zamanı' },
    row: { id, employee: fullName, department: 'Üretim', leaveType: 'Annual', startDate: '2026-12-24', endDate: '2026-12-24',
      requestedDays: 1, status: 'Requested', createdAt: daytime, reviewedAt: null, note: 'not-in-grid@example.test' },
    example: /17\.12\.2026/,
  },
];

describe.each(cases)('$key optional standard columns', ({ key, catalog, path, marker, defaults, optional, row, example }) => {
  const h = createHarness(key, catalog);
  const columns = Object.keys(optional);
  const labels = Object.values(optional);

  it('appends only existing list operation fields without shifting existing data columns', () => {
    const table = h.standard.definition.components.find((item) => item.id === 'liste')!;
    const binding = h.standard.definition.queries.find((item) => item.id === table.props?.query)!;
    const operation = catalog.operations.find((item) => item.name === binding.operation)!;

    expect(table.props?.columns).toEqual([...defaults, ...columns]);
    expect(table.props?.optionalColumns).toEqual(columns);
    expect(operation.method).toBe('GET');
    expect(operation.route).toBe(path);
    expect(operation.result.columns.map((item) => item.code)).toEqual(expect.arrayContaining(columns));
  });

  it('starts hidden and can be shown through the grid chooser without changing queries or rights', async () => {
    h.before();
    try {
      h.setup((apiPath, method) => {
        if (method !== 'GET') return undefined;
        if (apiPath === path) return page([row]);
        if (apiPath === '/api/fixed-assets/summary') return { count: 1 };
        if (apiPath === '/api/hr/employees') return page([]);
        return undefined;
      }, { role: key === 'hr-employees' ? 'TenantUser' : 'TenantAdmin' });
      const result = await h.row(marker);
      for (const label of labels) expect(screen.queryByRole('columnheader', { name: label })).toBeNull();

      const readCount = h.gets(path).length;
      const details = document.querySelector<HTMLDetailsElement>('.list-workspace-pager .list-workspace-settings-menu')!;
      expect(details).toBeTruthy();
      fireEvent.click(details.querySelector('summary')!);
      const chooser = within(details).getByRole('group', { name: 'Görünen sütunlar' });
      for (const label of labels) expect((within(chooser).getByRole('checkbox', { name: label }) as HTMLInputElement).checked).toBe(false);
      fireEvent.click(within(chooser).getByRole('checkbox', { name: labels[0] }));
      expect(screen.getByRole('columnheader', { name: labels[0] })).toBeTruthy();
      expect(within(result).getByText(example)).toBeTruthy();
      expect(within(result).queryByText('not-in-grid@example.test')).toBeNull();
      expect(h.gets(path)).toHaveLength(readCount);
      expect(h.writes()).toEqual([]);
    } finally {
      h.after();
    }
  });
});

it('retains saved layout choices and exports only visible columns from the filtered asset page', async () => {
  const assetCase = cases[0];
  const h = createHarness(assetCase.key, assets);
  const storageKey = `nexora.grid.user.v1:${JSON.stringify([JSON.stringify(['t1', 'u1']), 'custom-page.@fixed-assets.liste'])}`;
  const filterStatus = (url: string) => new URLSearchParams(url.split('?')[1]).get('status');
  const another = { ...assetCase.row, id: 'fcb647cf-dc35-46d2-9864-d7dfcd974693', name: 'Eski vakum pompası', status: 'Disposed' };
  const respond: Responder = (path, method, url) => {
    if (method !== 'GET') return undefined;
    if (path === '/api/fixed-assets/summary') return { count: 2 };
    if (path !== assetCase.path) return undefined;
    return page([assetCase.row, another].filter((row) => !filterStatus(url) || filterStatus(url) === row.status));
  };
  const readWorkbook = (book: WorkBook) => {
    const bytes = write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    const decoded = read(bytes, { type: 'array' });
    return utils.sheet_to_json<string[]>(decoded.Sheets[decoded.SheetNames[0]], { header: 1 });
  };
  const settings = () => document.querySelector<HTMLDetailsElement>('.list-workspace-pager .list-workspace-settings-menu')!;
  const chooser = () => within(settings()).getByRole('group', { name: 'Görünen sütunlar' });
  h.before();
  savedWorkbooks.length = 0;
  try {
    // Before the feature, the user hid the code and manually kept Kıymet first.
    localStorage.setItem(storageKey, JSON.stringify({ hiddenSet: true, hidden: [0], order: [1, 0, 2, 3, 4, 5], widths: { 1: 222 } }));
    const view = h.setup(respond);
    await h.cell(assetCase.marker);
    expect(screen.queryByRole('columnheader', { name: 'Kategori' })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Kod' })).toBeNull();
    const dataHeaders = () => Array.from(document.querySelectorAll('.tenant-page-data-grid thead th'))
      .map((heading) => heading.textContent?.trim() ?? '').filter(Boolean);
    expect(dataHeaders()[0]).toBe('Kıymet');

    const filters = screen.getByRole('region', { name: 'Süzgeçler' });
    await chooseListFilter(filters, 'Durum', 'Etkin');
    await waitFor(() => {
      expect(filterStatus(h.gets(assetCase.path).at(-1)!.url)).toBe('Active');
      expect(screen.queryByText(another.name)).toBeNull();
    }, T);
    await h.ready('export');
    fireEvent.click(h.command('export'));
    await waitFor(() => expect(savedWorkbooks).toHaveLength(1), T);
    const initialSheet = readWorkbook(savedWorkbooks[0]);
    expect(initialSheet).toHaveLength(2);
    expect(initialSheet[0]).not.toContain('Kategori');
    expect(initialSheet[0]).not.toContain('Kod');
    expect(initialSheet[1]).toContain(assetCase.marker);

    fireEvent.click(settings().querySelector('summary')!);
    fireEvent.click(within(chooser()).getByRole('checkbox', { name: 'Kategori' }));
    expect(screen.getByRole('columnheader', { name: 'Kategori' })).toBeTruthy();
    fireEvent.click(h.command('export'));
    await waitFor(() => expect(savedWorkbooks).toHaveLength(2), T);
    const expanded = readWorkbook(savedWorkbooks[1]);
    expect(expanded).toHaveLength(2);
    expect(expanded[0]).toContain('Kategori');
    expect(expanded[0]).not.toContain('Edinim tarihi');
    expect(expanded[1]).toContain('Takım makinesi');

    view.unmount();
    h.setup(respond);
    await h.cell(assetCase.marker);
    expect(screen.getByRole('columnheader', { name: 'Kategori' })).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: 'Kod' })).toBeNull();
    expect(h.writes()).toEqual([]);
  } finally {
    h.after();
  }
}, 45000);
