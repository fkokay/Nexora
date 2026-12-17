import { EMPLOYEE_LEAVE_DRAFT } from '../human-resources/employeeProfile';
import { openListRowMenu, listRowAction } from './listRowMenu';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from './hrLeaveRequestsOperations.fixture.json';
import { createHarness, T } from './purchasingStandardHarness';
import { isoToDisplay } from '../custom-page/dateInputModel';

// "İzin talepleri" standart tanımı (hr-leave-requests.json): bekleyen talepler varsayılan süzgeçtir; talep penceresi, sabit
// gövdeli onay / ret (rowVersion seçili satırdan) ve talep edenin iptali sınanır.

vi.mock('../erpApi', () => ({ api: vi.fn() }));

const KEY = 'hr-leave-requests';
const L1 = '66666666-0000-0000-0000-000000000001';
const L2 = '66666666-0000-0000-0000-000000000002';
const L3 = '66666666-0000-0000-0000-000000000003';
const E1 = '44444444-0000-0000-0000-000000000001';
const h = createHarness(KEY, catalog);

const leave = (id: string, employee: string, extra: Record<string, unknown> = {}) => ({
  id, employeeId: E1, employee, leaveType: 'Annual', startDate: '2026-12-01', endDate: '2026-12-03', requestedDays: 3, note: 'Aile ziyareti',
  status: 'Requested', requestedByUserId: 'u2', reviewedByUserId: null, createdAt: '2026-11-20T08:00:00Z', reviewedAt: null, reviewNote: null,
  rowVersion: `rv-${id.slice(-1)}`, canCancel: false, department: 'Depo', canReview: true, ...extra,
});
const rows = () => [
  leave(L1, 'Ayşe Yılmaz'),
  leave(L2, 'Mehmet Kaya', { leaveType: 'Health', canReview: false, requestedByUserId: 'u1', canCancel: true }),
  leave(L3, 'Can Öz', { status: 'Approved', canReview: false, leaveType: 'Excuse' }),
];
const employees = [{ id: E1, personnelCode: 'P-0001', fullName: 'Ayşe Yılmaz', department: 'Depo', jobTitle: null, employmentCategory: null,
  workEmail: null, hireDate: '2024-03-01', terminationDate: null, status: 'Active', userId: null, rowVersion: 'e1' }];
const respond = (path: string, method: string) => {
  if (method === 'GET' && path === '/api/hr/leave-requests') return { items: rows(), page: 1, pageSize: 50, totalCount: 3 };
  if (method === 'GET' && path === '/api/hr/employees/' + E1) return employees[0];
  if (method === 'GET' && path === '/api/hr/employees') return { items: employees, page: 1, pageSize: 50, totalCount: 1 };
  if (method === 'POST' && path === '/api/hr/leave-requests') return { id: 'new', status: 'Requested' };
  if (method === 'POST' && /^\/api\/hr\/leave-requests\/[^/]+\/(review|cancel)$/.test(path)) return { id: L1, status: 'Approved' };
  return undefined;
};
const today = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };
const query = (url: string) => new URLSearchParams(url.split('?')[1] ?? '');
const lists = () => h.gets('/api/hr/leave-requests');
const input = (id: string) => document.getElementById(`page-input-${id}`) as HTMLInputElement;
const dialog = () => screen.getByRole('dialog', { name: 'İzin talebi' });
const creates = () => h.writes().filter((call) => call.url === '/api/hr/leave-requests');
// Onayla / Reddet… / İptal et seçili talebin kart grubundaki düğmelerdir (komut çubuğunda yinelenmez).
const selectedRow = () => document.querySelector<HTMLElement>('.tenant-page-data-grid tbody tr.is-selected')!;
const cardButton = async (name: RegExp) => listRowAction(selectedRow(), name);
const isDisabled = (element: HTMLElement) => element.hasAttribute('disabled') || element.getAttribute('aria-disabled') === 'true';
const pick = async (element: HTMLInputElement, option: string) => {
  fireEvent.click(element);
  fireEvent.click(await screen.findByRole('option', { name: new RegExp(`^${option}`) }, T));
};

beforeEach(() => h.before());
afterEach(() => h.after());

describe('İzin talepleri standart tanımı', { timeout: 30000 }, () => {
  it('prefills the native dialogue through the employee profile and writes only on Talep et', async () => {
    h.setup(respond, { params: { [EMPLOYEE_LEAVE_DRAFT]: E1 } });
    await screen.findByRole('dialog', { name: 'İzin talebi' }, T);
    expect(input('talepPersoneli').value).toContain('Ayşe Yılmaz');
    expect(creates()).toEqual([]);
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Talep et' }));
    await waitFor(() => expect(creates()).toHaveLength(1), T);
    expect(h.bodyOf(creates()[0]).employeeId).toBe(E1);
  });

  it('uses only operations from the catalog fixture', () => h.usesOnlyCatalog());

  it('opens with the Bekliyor status filter in the list request; leave types and statuses have Turkish labels', async () => {
    h.setup(respond);
    await h.cell('Ayşe Yılmaz');
    const first = query(lists()[0].url);
    expect(first.get('status')).toBe('Requested');
    expect(first.get('page')).toBe('1');
    expect(first.get('pageSize')).toBe('50');
    expect(within(await h.row('Ayşe Yılmaz')).getByText('Yıllık')).toBeTruthy();
    expect(within(await h.row('Ayşe Yılmaz')).getByText('Bekliyor')).toBeTruthy();
    expect(within(await h.row('Mehmet Kaya')).getByText('Sağlık')).toBeTruthy();
    expect(within(await h.row('Can Öz')).getByText('Onaylandı')).toBeTruthy();
    // Not sütunu listede varsayılan gizli.
    const headers = [...document.querySelectorAll('.tenant-page-data-grid th')].map((th) => th.textContent?.trim());
    expect(headers).not.toContain('Not');
    expect(headers).toContain('Departman');
  });


  it('selects a permitted employee from the searchable filter and re-queries from page 1; reset restores defaults', async () => {
    h.setup((path, method, url) => {
      const params = query(url);
      if (method === 'GET' && path === '/api/hr/leave-requests') {
        const employee = params.get('employeeId');
        const items = employee ? rows().slice(0, 1) : rows();
        return { items, page: Number(params.get('page') || 1), pageSize: 50, totalCount: employee ? 1 : 100 };
      }
      if (method === 'GET' && path === '/api/hr/employees') {
        const term = params.get('q') || '';
        const items = employees.filter((record) => (record.personnelCode + ' ' + record.fullName).includes(term));
        return { items, page: 1, pageSize: 50, totalCount: items.length };
      }
      return respond(path, method);
    });
    await h.cell('Ayşe Yılmaz');
    const filter = screen.getByRole('complementary', { name: 'Filtre paneli' });
    const trigger = within(filter).getByRole('button', { name: 'Personel' });
    expect(trigger.classList.contains('searchable-record-trigger--ellipsis')).toBe(true);
    expect(trigger.textContent).toBe('Tümü');
    const next = document.querySelector<HTMLButtonElement>('.tenant-page-pager button[aria-label="Sonraki"]');
    expect(next).not.toBeNull();
    fireEvent.click(next!);
    await waitFor(() => expect(query(lists().at(-1)!.url).get('page')).toBe('2'), T);
    fireEvent.click(trigger);
    const picker = await screen.findByRole('dialog', { name: 'Personel seç' }, T);
    expect(within(picker).queryByRole('option', { name: 'Tümü' })).toBeNull();
    const search = within(picker).getByRole('searchbox', { name: 'Personel adı veya koduyla ara' });
    fireEvent.change(search, { target: { value: 'P-0001' } });
    await waitFor(() => expect(h.gets('/api/hr/employees').some(({ url }) => query(url).get('q') === 'P-0001')).toBe(true), T);
    fireEvent.click(await within(picker).findByRole('option', { name: /Ayşe Yılmaz/ }, T));
    await waitFor(() => {
      const filtered = query(lists().at(-1)!.url);
      expect(filtered.get('employeeId')).toBe(E1);
      expect(filtered.get('page')).toBe('1');
      expect(filtered.get('status')).toBe('Requested');
    }, T);
    expect(trigger.textContent).toBe('Ayşe Yılmaz');
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(within(filter).getByRole('button', { name: /Sıfırla/ }));
    await waitFor(() => expect(query(lists().at(-1)!.url).has('employeeId')).toBe(false), T);
    expect(trigger.textContent).toBe('Tümü');
    expect(h.writes()).toEqual([]);
  });

  it('the employee reader gives the popup only the signed-in non-admin employee; no custom query or extra fields', async () => {
    h.setup((path, method, url) => {
      if (method === 'GET' && path === '/api/hr/employees') {
        const items = query(url).get('q') ? [] : [{ ...employees[0], workEmail: 'private@example.test' }];
        return { items, page: 1, pageSize: 50, totalCount: items.length };
      }
      return respond(path, method);
    }, { role: 'Viewer' });
    await h.cell('Ayşe Yılmaz');
    fireEvent.click(within(screen.getByRole('complementary', { name: 'Filtre paneli' })).getByRole('button', { name: 'Personel' }));
    const picker = await screen.findByRole('dialog', { name: 'Personel seç' }, T);
    expect(await within(picker).findAllByRole('option', {}, T)).toHaveLength(1);
    expect(picker.textContent).not.toContain('private@example.test');
    fireEvent.change(within(picker).getByRole('searchbox'), { target: { value: 'Diğer çalışan' } });
    await within(picker).findByText('Eşleşen personel bulunamadı.', {}, T);
    expect(within(picker).queryAllByRole('option')).toHaveLength(0);
    expect(h.writes()).toEqual([]);
  });


  it('keeps the published customized filter presentation untouched', async () => {
    h.setup(respond, { publishedOverride: h.standard.definition });
    await h.cell('Ayşe Yılmaz');
    expect(document.querySelector('[data-hr-leave-filters]')).toBeNull();
    expect(input('personelSecimi').getAttribute('role')).toBe('combobox');
  });

  it('İzin talebi: dialog defaults, active personnel lookup, body without requestedDays when empty', async () => {
    h.setup(respond);
    await h.cell('Ayşe Yılmaz');
    await h.ready('new');
    fireEvent.click(h.command('new'));
    await screen.findByRole('dialog', { name: 'İzin talebi' }, T);
    expect(input('talepTuru').value).toBe('Annual');
    expect(input('talepBaslangic').value).toBe(isoToDisplay(today()));
    expect(input('talepBitis').value).toBe(isoToDisplay(today()));
    expect(input('talepGun').value).toBe('');
    expect(input('talepGun').placeholder).toBe('Boşsa takvim günü');
    expect(input('talepPersoneli').value).toBe('');
    await pick(input('talepPersoneli'), 'Ayşe Yılmaz');
    const lookups = h.gets('/api/hr/employees').map((call) => query(call.url));
    expect(lookups.some((params) => params.get('status') === 'Active')).toBe(true);
    fireEvent.change(input('talepBitis'), { target: { value: '2099-01-02' } });
    fireEvent.change(input('talepBaslangic'), { target: { value: '2099-01-01' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Talep et' }));
    await waitFor(() => expect(creates()).toHaveLength(1), T);
    const body = h.bodyOf(creates()[0]);
    expect(body).toMatchObject({ employeeId: E1, leaveType: 'Annual', startDate: '2099-01-01', endDate: '2099-01-02' });
    expect(body.requestedDays ?? null).toBeNull();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'İzin talebi' })).toBeNull(), T);
  });

  it('Onayla posts {approve:true, rowVersion} for the selected row', async () => {
    h.setup(respond);
    await h.select('Ayşe Yılmaz');
    fireEvent.click(await cardButton(/^Onayla/));
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.writes()[0]).toMatchObject({ method: 'POST', url: `/api/hr/leave-requests/${L1}/review` });
    expect(h.bodyOf(h.writes()[0])).toEqual({ approve: true, rowVersion: 'rv-1' });
  });

  it('Reddet asks for an optional note, then posts {approve:false, note, rowVersion}', async () => {
    h.setup(respond);
    await h.select('Ayşe Yılmaz');
    fireEvent.click(await cardButton(/^Reddet/));
    const prompt = await screen.findByRole('alertdialog', {}, T);
    expect(prompt.textContent).toContain('Ret notu');
    expect(h.writes()).toEqual([]);
    fireEvent.change(within(prompt).getByRole('textbox'), { target: { value: 'Yoğun dönem' } });
    fireEvent.click(within(prompt).getAllByRole('button').at(-1)!);
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.writes()[0]).toMatchObject({ method: 'POST', url: `/api/hr/leave-requests/${L1}/review` });
    expect(h.bodyOf(h.writes()[0])).toEqual({ approve: false, note: 'Yoğun dönem', rowVersion: 'rv-1' });
  });

  it('Onayla / Reddet are disabled with the reason when canReview is false; İptal et shows only for canCancel', async () => {
    h.setup(respond);
    await h.select('Mehmet Kaya');
    const approve = await cardButton(/^Onayla/);
    expect(isDisabled(approve)).toBe(true);
    expect(approve.outerHTML).toContain('Başka bir yönetici onaylamalı');
    expect(isDisabled(await cardButton(/^Reddet/))).toBe(true);
    fireEvent.click(await cardButton(/^İptal et/));
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.writes()[0]).toMatchObject({ method: 'POST', url: `/api/hr/leave-requests/${L2}/cancel` });
    expect(h.bodyOf(h.writes()[0])).toEqual({ rowVersion: 'rv-2' });
  });

  it('the action menu contains exactly one Onayla and one Reddet; the command bar has no duplicates', async () => {
    h.setup(respond);
    await h.select('Ayşe Yılmaz');
    await cardButton(/^Onayla/);
    expect(openListRowMenu(selectedRow()).getAllByRole('menuitem', { name: /^Onayla/ })).toHaveLength(1);
    expect(openListRowMenu(selectedRow()).getAllByRole('menuitem', { name: /^Reddet/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Eski ekranda aç/ })).toBeNull();
  });

  it('an approved request offers neither Onayla nor İptal et', async () => {
    h.setup(respond);
    await h.select('Can Öz');
    await waitFor(() => expect(document.body.textContent).toContain('Onaylandı'), T);
    const row = selectedRow();
    if (within(row).queryByRole('button', { name: 'Satır işlemleri' })) {
      const menu = openListRowMenu(row);
      expect(menu.queryByRole('menuitem', { name: /^Onayla/ })).toBeNull();
      expect(menu.queryByRole('menuitem', { name: /^İptal et/ })).toBeNull();
    }
  });
});
