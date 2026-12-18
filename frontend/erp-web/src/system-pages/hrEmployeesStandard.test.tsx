import { chooseListFilter, listRowAction, openListRowMenu } from './listRowMenu';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from './hrEmployeesOperations.fixture.json';
import formCatalog from './hrEmployeeCreateOperations.fixture.json';
import { createHarness, T } from './purchasingStandardHarness';

// "Personel" standart tanımı (hr-employees.json) gerçek çalışma zamanıyla çizilir; API sahte yanıtlar döner.

vi.mock('../erpApi', () => ({ api: vi.fn() }));

const KEY = 'hr-employees';
const E1 = '44444444-0000-0000-0000-000000000001';
const E2 = '44444444-0000-0000-0000-000000000002';
const cardOps = formCatalog.operations.filter(({ name }) => ['ik.personel.getir', 'ik.personel.guncelle'].includes(name));
const runtimeCatalog = { operations: [...catalog.operations, ...cardOps.map((operation) => ({ ...operation }))] };
const h = createHarness(KEY, runtimeCatalog);

const employee = (id: string, code: string, fullName: string, extra: Record<string, unknown> = {}) => ({
  id, personnelCode: code, fullName, department: 'Depo', jobTitle: 'Operatör', employmentCategory: 'Mavi yaka', workEmail: `${code.toLowerCase()}@firma.com.tr`,
  hireDate: '2024-03-01', terminationDate: null, status: 'Active', userId: null, rowVersion: `rv-${code}`, ...extra,
});
let items: Record<string, unknown>[] = [];
const respond = (path: string, method: string) =>
  method === 'GET' && path === '/api/hr/employees' ? { items, page: 1, pageSize: 50, totalCount: items.length } : undefined;
const query = (url: string) => new URLSearchParams(url.split('?')[1] ?? '');
const lists = () => h.gets('/api/hr/employees');

beforeEach(() => {
  h.before();
  runtimeCatalog.operations = [...catalog.operations, ...cardOps.map((operation) => ({ ...operation }))];
  items = [employee(E1, 'P-0001', 'Ayşe Yılmaz'), employee(E2, 'P-0002', 'Mehmet Kaya', { terminationDate: '2026-06-30', status: 'Terminated', department: 'Satış' })];
});
afterEach(() => h.after(['hr-employee-create', 'hr-employee-view', 'hr-leave-requests', 'hr-attendance']));

describe('Personel standart tanımı', { timeout: 30000 }, () => {
  it('uses only operations from the catalog fixture', () => createHarness(KEY, catalog).usesOnlyCatalog());

  it('loads the first page of 50 with no status filter; status tags are Aktif / Ayrıldı; the count comes from totalCount', async () => {
    h.setup(respond);
    await h.cell('Ayşe Yılmaz');
    const first = query(lists()[0].url);
    expect(first.get('page')).toBe('1');
    expect(first.get('pageSize')).toBe('50');
    expect(first.get('status')).toBeNull();
    expect(first.get('q')).toBeNull();
    expect(within(await h.row('Ayşe Yılmaz')).getByText('Aktif')).toBeTruthy();
    expect(within(await h.row('Mehmet Kaya')).getByText('Ayrıldı')).toBeTruthy();
    expect(within(await h.row('Ayşe Yılmaz')).getByText('P-0001')).toBeTruthy();
    expect(document.body.textContent).not.toContain('İzinde');
    const headers = [...document.querySelectorAll('.tenant-page-data-grid th')].map((th) => th.textContent?.trim());
    for (const label of ['Personel kodu', 'Ad soyad', 'Departman', 'Görev', 'Kategori', 'Durum']) expect(headers).toContain(label);
  });

  it('the status and department filters and the search are sent to the server', async () => {
    h.setup(respond);
    await h.cell('Ayşe Yılmaz');
    let before = lists().length;
    const filters = screen.getByRole('region', { name: 'Süzgeçler' });
    await chooseListFilter(filters, 'Durum', /Ayrıldı|İşten ayrıldı/);
    await waitFor(() => expect(lists().length).toBeGreaterThan(before), T);
    expect(query(lists().at(-1)!.url).get('status')).toBe('Terminated');
    before = lists().length;
    fireEvent.change(within(filters).getByLabelText('Departman') as HTMLInputElement, { target: { value: 'Satış' } });
    await waitFor(() => expect(query(lists().at(-1)!.url).get('department')).toBe('Satış'), T);
    expect(lists().length).toBeGreaterThan(before);
    expect(query(lists().at(-1)!.url).get('status')).toBe('Terminated');
  });

  it('combines the personnel filters on the server, returns to the first page, and clears search and filters together', async () => {
    const ordinary = Array.from({ length: 50 }, (_, n) => employee(
      `generic-${n}`, `D-${String(n + 1).padStart(3, '0')}`, `Bakım Ekibi ${n + 1}`, { department: 'Bakım' },
    ));
    const filteredEmployee = employee(E1, 'U-051', 'Deniz Mermer', {
      department: 'Talaşlı İmalat', jobTitle: 'CNC Operatörü', employmentCategory: 'Üretim',
    });
    const all = [...ordinary, filteredEmployee];
    h.setup((path, method, url) => {
      if (method !== 'GET' || path !== '/api/hr/employees') return undefined;
      const params = query(url);
      const matches = all.filter((row) => ['department', 'jobTitle', 'employmentCategory', 'status'].every((key) =>
        !params.has(key) || String((row as Record<string, unknown>)[key] ?? '').includes(params.get(key)!))
        && (!params.has('q') || [row.fullName, row.personnelCode, row.jobTitle].some((field) => String(field).includes(params.get('q')!))));
      const page = Number(params.get('page') || 1);
      const pageSize = Number(params.get('pageSize') || 50);
      return { items: matches.slice((page - 1) * pageSize, page * pageSize), page, pageSize, totalCount: matches.length };
    });
    await h.cell('Bakım Ekibi 1');
    const filters = screen.getByRole('region', { name: 'Süzgeçler' });
    expect(filters.closest('[data-personnel-list-filters]')).not.toBeNull();
    expect(screen.queryByText('Deniz Mermer')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sonraki' }));
    await h.cell('Deniz Mermer');
    expect(query(lists().at(-1)!.url).get('page')).toBe('2');

    fireEvent.change(within(filters).getByLabelText('Görev'), { target: { value: 'CNC' } });
    await waitFor(() => {
      const params = query(lists().at(-1)!.url);
      expect(params.get('jobTitle')).toBe('CNC');
      expect(params.get('page')).toBe('1');
    }, T);
    fireEvent.change(within(filters).getByLabelText('Kategori'), { target: { value: 'Üretim' } });
    fireEvent.change(within(filters).getByLabelText('Departman'), { target: { value: 'Talaşlı' } });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Deniz' } });
    await chooseListFilter(filters, 'Durum', /^Aktif$/);
    await waitFor(() => {
      const params = query(lists().at(-1)!.url);
      expect(Object.fromEntries(params)).toMatchObject({
        page: '1', jobTitle: 'CNC', employmentCategory: 'Üretim', department: 'Talaşlı', q: 'Deniz', status: 'Active',
      });
    }, T);
    await h.cell('Deniz Mermer');
    fireEvent.click(within(screen.getByRole('complementary', { name: 'Filtre paneli' })).getByRole('button', { name: 'Sıfırla' }));
    await h.cell('Bakım Ekibi 1');
    const cleared = query(lists().at(-1)!.url);
    for (const key of ['jobTitle', 'employmentCategory', 'department', 'q', 'status']) expect(cleared.has(key)).toBe(false);
    expect(cleared.get('page')).toBe('1');
    expect(h.writes()).toEqual([]);
  });

  it('Aç opens the card with employeeId; Yeni opens an empty card', async () => {
    h.setup(respond);
    await h.select('Ayşe Yılmaz');
    await h.ready('open');
    fireEvent.click(h.command('open'));
    await waitFor(() => expect(h.state.navigations).toHaveLength(1), T);
    expect(h.state.navigations[0]).toMatchObject({ page: 'hr-employee-create', params: { employeeId: E1 } });
    await h.ready('new');
    fireEvent.click(h.command('new'));
    await waitFor(() => expect(h.state.navigations).toHaveLength(2), T);
    expect(h.state.navigations[1]).toMatchObject({ page: 'hr-employee-create', params: {} });
  });

  it('opens the selected personnel card in view mode independently of edit authorization', async () => {
    items = [employee(E1, 'P-0001', 'Ayşe Yılmaz')];
    h.setup(respond, { role: 'TenantUser' });
    await h.cell('Ayşe Yılmaz');
    expect(screen.queryByRole('button', { name: 'Görüntüle' })).toBeNull();
    await h.select('Ayşe Yılmaz');
    await waitFor(() => expect(h.command('open').getAttribute('aria-disabled')).toBe('true'), T);
    fireEvent.doubleClick(await h.row('Ayşe Yılmaz'));
    fireEvent.keyDown(await h.row('Ayşe Yılmaz'), { key: 'Enter' });
    expect(h.state.navigations).toEqual([]);
    fireEvent.click(await screen.findByRole('button', { name: 'Görüntüle' }));
    await waitFor(() => expect(h.state.navigations).toHaveLength(1), T);
    expect(h.state.navigations[0]).toMatchObject({ page: 'hr-employee-view', replace: false, params: { employeeId: E1, mode: 'view' } });
    expect(h.writes()).toEqual([]);
  });

  it('keeps view and edit independent for an administrator', async () => {
    h.setup(respond);
    await h.select('Ayşe Yılmaz');
    await h.ready('open');
    fireEvent.click(await screen.findByRole('button', { name: 'Görüntüle' }));
    fireEvent.click(h.command('open'));
    await waitFor(() => expect(h.state.navigations).toHaveLength(2), T);
    expect(h.state.navigations[0]).toMatchObject({ page: 'hr-employee-view', params: { employeeId: E1, mode: 'view' } });
    expect(h.state.navigations[1].params).toEqual({ employeeId: E1 });
  });

  it('Yeni is disabled for a non-admin, with the reason', async () => {
    h.setup(respond, { role: 'TenantUser' });
    await h.cell('Ayşe Yılmaz');
    await waitFor(() => expect(h.command('new').getAttribute('aria-disabled')).toBe('true'), T);
    fireEvent.mouseEnter(h.command('new'));
    await screen.findByText(/yalnız firma yöneticisi/, {}, T);
  });

  it('a non-admin without a linked record sees the empty-list text', async () => {
    items = [];
    h.setup(respond, { role: 'TenantUser' });
    await waitFor(() => expect(document.body.textContent).toContain('Kullanıcınıza bağlı personel kaydı yok'), T);
  });

  it('record information: key values and links to the leave and attendance pages with employeeId', async () => {
    h.setup(respond);
    await h.select('Ayşe Yılmaz');
    // Kart grubu (Liste kalıbı) seçili satırla kendiliğinden dolar; açma düğmesi yoktur.
    expect(screen.queryByRole('dialog', { name: 'Kayıt bilgileri' })).toBeNull();
    fireEvent.click(listRowAction(await h.row('Ayşe Yılmaz'), 'Kayıt bilgileri'));
    const details = await screen.findByRole('dialog', { name: 'Kayıt bilgileri' }, T);
    expect(await within(details).findByText('İş e-postası', {}, T)).toBeTruthy();
    expect(document.body.textContent).toContain('p-0001@firma.com.tr');
    expect(document.body.textContent).toContain('İşe giriş');
    fireEvent.click(within(details).getByRole('button', { name: 'İzin talepleri' }));
    await waitFor(() => expect(h.state.navigations).toHaveLength(1), T);
    expect(h.state.navigations[0]).toMatchObject({ page: 'hr-leave-requests', params: { employeeId: E1 } });
    fireEvent.click(within(details).getByRole('button', { name: 'Puantaj' }));
    await waitFor(() => expect(h.state.navigations).toHaveLength(2), T);
    expect(h.state.navigations[1]).toMatchObject({ page: 'hr-attendance', params: { employeeId: E1 } });
  });

  it('groups the supported row actions with icons; each operates on the clicked row without writing', async () => {
    h.setup(respond);
    // Keep another row selected to catch accidental use of the outer list selection.
    await h.select('Ayşe Yılmaz');
    const targetRow = await h.row('Mehmet Kaya');
    const menu = openListRowMenu(targetRow);
    const record = within(menu.getByRole('group', { name: 'Personel kartı' }));
    const view = record.getByRole('menuitem', { name: 'Görüntüle' });
    const edit = record.getByRole('menuitem', { name: 'Düzenle' });
    const facts = within(menu.getByRole('group', { name: 'Bilgi' })).getByRole('menuitem', { name: 'Kayıt bilgileri' });
    expect(view.querySelector('svg.lucide-eye')).not.toBeNull();
    expect(edit.querySelector('svg.lucide-square-pen')).not.toBeNull();
    expect(facts.querySelector('svg.lucide-info')).not.toBeNull();
    expect(menu.queryByRole('menuitem', { name: /Sil|Pasife al/ })).toBeNull();
    fireEvent.click(view);
    await waitFor(() => expect(h.state.navigations[0]).toMatchObject({
      page: 'hr-employee-view', params: { employeeId: E2, mode: 'view' },
    }), T);
    fireEvent.click(listRowAction(targetRow, 'Düzenle'));
    await waitFor(() => expect(h.state.navigations[1]).toMatchObject({
      page: 'hr-employee-create', params: { employeeId: E2 },
    }), T);
    expect(h.writes()).toEqual([]);
  });

  it.each(['TenantUser', 'TenantAdmin'])('keeps editing disabled without administrator access and the update operation (%s)', async (role) => {
    items = [employee(E1, 'P-0001', 'Ayşe Yılmaz')];
    if (role === 'TenantAdmin') runtimeCatalog.operations = runtimeCatalog.operations.map((op) =>
      op.name === 'ik.personel.guncelle' ? { ...op, allowed: false } : op);
    h.setup(respond, { role });
    const menu = openListRowMenu(await h.row('Ayşe Yılmaz'));
    const edit = menu.getByRole<HTMLButtonElement>('menuitem', { name: 'Düzenle' });
    expect(edit.disabled).toBe(true);
    expect(edit.title).not.toBe('');
    fireEvent.click(edit);
    expect(h.state.navigations).toEqual([]);
    fireEvent.click(menu.getByRole('menuitem', { name: 'Görüntüle' }));
    await waitFor(() => expect(h.state.navigations[0]).toMatchObject({
      page: 'hr-employee-view', params: { employeeId: E1, mode: 'view' },
    }), T);
    expect(h.writes()).toEqual([]);
  });

  it('İşlemler offers no delete', async () => {
    h.setup(respond);
    await h.select('Ayşe Yılmaz');
    expect(h.command('delete')).toBeNull();
  });
});
