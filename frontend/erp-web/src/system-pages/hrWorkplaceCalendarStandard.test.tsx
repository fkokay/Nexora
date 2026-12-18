import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import catalog from './hrWorkplaceCalendarOperations.fixture.json';
import { createHarness, T } from './purchasingStandardHarness';
import { isoToDisplay } from '../custom-page/dateInputModel';

vi.mock('../erpApi', () => ({ api: vi.fn() }));
const KEY = 'hr-workplace-calendar';
const h = createHarness(KEY, catalog);
const waitForCalendars = () => waitFor(() => expect(h.gets('/api/hr/payroll/workplace-calendars').length).toBeGreaterThan(0), T);
const calendarNew = () => within(screen.getByRole('tabpanel')).getByRole('button', { name: 'Yeni takvim' });
const calendar = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', workplaceCode: 'IST', effectiveFrom: '2026-01-01', version: 2,
  weeklyMinutesJson: '{"Monday":540,"Tuesday":540,"Wednesday":540,"Thursday":540,"Friday":540,"Saturday":0,"Sunday":0}',
  dateOverridesJson: '[{"date":"2026-12-24","expectedMinutes":240,"note":"Yarım gün"}]', policyReference: 'IK-2026', status: 'PendingApproval', statusLabel: 'Onay bekliyor', weeklyTotalMinutes: 2700,
  weeklyTotalLabel: '45 sa', activeCount: 2, pendingCount: 1, missingWorkplaceCodes: 'IZM', createdByUserId: 'dddddddd-dddd-dddd-dddd-dddddddddddd', rowVersion: 'AQID', canApprove: true };
const assignment = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', employeeId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', employee: 'Ayşe Yılmaz', workplaceCode: 'ANK', effectiveFrom: '2026-11-01', version: 1, status: 'PendingApproval', rowVersion: 'AgME', canApprove: true };
const personalOverride = { id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', employeeId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', employee: 'Ayşe Yılmaz', effectiveFrom: '2026-11-01', version: 1,
  weeklyMinutesJson: '{"Monday":480,"Tuesday":480,"Wednesday":480,"Thursday":480,"Friday":480,"Saturday":0,"Sunday":0}', dateOverridesJson: '[]', policyReference: 'K-1', status: 'PendingApproval', rowVersion: 'AwQF', canApprove: true };
const respond = (path: string, method: string) => {
  const route = path.split('?')[0].replace(/\/$/, '');
  if (method === 'GET' && route === '/api/hr/payroll/workplace-calendars') return { items: [calendar], totalCount: 1, activeCount: 2, pendingCount: 1, missingWorkplaceCodes: 'IZM' };
  if (method === 'GET' && route === '/api/hr/payroll/workplace-assignments') return [assignment];
  if (method === 'GET' && route === '/api/hr/payroll/employee-calendar-overrides') return [personalOverride];
  if (method === 'GET' && route === '/api/hr/employees') return { items: [{ id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', fullName: 'Ayşe Yılmaz', personnelCode: 'P-01' }], page: 1, pageSize: 500, totalCount: 1 };
  if (method === 'POST') return { id: 'new', status: 'PendingApproval' };
  return undefined;
};
beforeEach(() => h.before());
afterEach(() => h.after());

describe('İşyeri ve takvim standardı', { timeout: 30000 }, () => {
  it('uses only operations from the catalog fixture', () => h.usesOnlyCatalog());

  it('uses the tab as the only displayed heading and keeps one named grid in each panel', async () => {
    h.setup(respond);
    await waitForCalendars();
    for (const [name, create, endpoint] of [
      ['Çalışma takvimleri', 'Yeni takvim', 'workplace-calendars'],
      ['Personel atamaları', 'Yeni atama', 'workplace-assignments'],
      ['Kişisel istisnalar', 'Yeni kişisel istisna', 'employee-calendar-overrides'],
    ]) {
      const tab = screen.getByRole('tab', { name });
      fireEvent.click(tab);
      const panel = screen.getByRole('tabpanel', { name });
      const grid = await within(panel).findByRole('table', { name }, T);
      const gridCell = grid.closest('.free-cell')!;
      expect(panel.querySelector('.free-section--flush-table > h3')).toBeNull();
      expect(gridCell.classList.contains('free-cell--flush-table')).toBe(true);
      expect(gridCell.classList.contains('free-cell--shared-table-heading')).toBe(true);
      expect(panel.querySelectorAll('.advanced-grid')).toHaveLength(1);
      expect(panel.querySelectorAll('.free-cell--flush-table')).toHaveLength(1);
      expect(screen.getAllByRole('button', { name: create })).toHaveLength(1);
      expect(within(panel).getByRole('button', { name: create }).closest('.advanced-grid-toolbar')).toBeTruthy();
      expect(within(panel).getByRole('button', { name: 'Excel' }).closest('.advanced-grid-toolbar')).toBeTruthy();
      expect(panel.querySelectorAll('.list-workspace-settings-menu')).toHaveLength(1);
      const route = `/api/hr/payroll/${endpoint}`;
      const previous = h.gets(route).length;
      fireEvent.click(within(panel).getByRole('button', { name: 'Yenile' }));
      await waitFor(() => expect(h.gets(route).length).toBe(previous + 1), T);
      const summary = within(panel).queryByRole('region', { name: 'Özet kartları' });
      if (name === 'Çalışma takvimleri') {
        expect(summary?.querySelectorAll('.tenant-page-metric')).toHaveLength(3);
        expect(summary?.getAttribute('tabindex')).toBe('0');
        expect(summary?.textContent).toContain('IZM');
      } else {
        expect(summary).toBeNull();
      }
    }
  });

  it('does not apply the standard calendar layout to a published override', async () => {
    h.setup(respond, { publishedOverride: h.standard.definition });
    await h.cell('IST');
    const panel = screen.getByRole('tabpanel');
    expect(panel.querySelector('.free-cell--flush-table')).toBeNull();
    expect(within(panel).getAllByRole('heading', { name: 'Çalışma takvimleri' }).length).toBeGreaterThan(0);
    expect(within(panel).queryByRole('region', { name: 'Özet kartları' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Yeni takvim' }).closest('.advanced-grid-toolbar')).toBeNull();
  });

  it('keeps hidden columns and a delayed refresh isolated to the originating grid', async () => {
    let delayAssignment = false;
    let releaseAssignment!: (rows: unknown[]) => void;
    const pending = new Promise<unknown[]>(resolve => { releaseAssignment = resolve; });
    h.setup((route, method) => delayAssignment && method === 'GET' && route.replace(/\/$/, '').endsWith('/workplace-assignments')
      ? pending : respond(route, method));
    await h.cell('IST');
    fireEvent.click(screen.getByRole('tab', { name: 'Personel atamaları' }));
    const assignmentPanel = screen.getByRole('tabpanel', { name: 'Personel atamaları' });
    let table = await within(assignmentPanel).findByRole('table', { name: 'Personel atamaları' }, T);
    expect(within(table).getByRole('columnheader', { name: /Sürüm/ })).toBeTruthy();
    const menu = assignmentPanel.querySelector('details.list-workspace-settings-menu')!;
    fireEvent.click(menu.querySelector('summary')!);
    fireEvent.click(within(menu as HTMLElement).getByRole('checkbox', { name: 'Sürüm' }));
    expect(within(table).queryByRole('columnheader', { name: /Sürüm/ })).toBeNull();
    delayAssignment = true;
    const endpoint = '/api/hr/payroll/workplace-assignments';
    const before = h.gets(endpoint).length;
    fireEvent.click(within(assignmentPanel).getByRole('button', { name: 'Yenile' }));
    await waitFor(() => expect(h.gets(endpoint)).toHaveLength(before + 1), T);
    fireEvent.click(screen.getByRole('tab', { name: 'Çalışma takvimleri' }));
    const calendarPanel = screen.getByRole('tabpanel', { name: 'Çalışma takvimleri' });
    const calendarReads = h.gets('/api/hr/payroll/workplace-calendars').length;
    fireEvent.click(within(calendarPanel).getByRole('button', { name: 'Yenile' }));
    await waitFor(() => expect(h.gets('/api/hr/payroll/workplace-calendars')).toHaveLength(calendarReads + 1), T);
    await act(async () => releaseAssignment([{ ...assignment, employee: 'Gecikmeli QA Personeli' }]));
    table = within(calendarPanel).getByRole('table', { name: 'Çalışma takvimleri' });
    expect(within(table).getByRole('columnheader', { name: /Sürüm/ })).toBeTruthy();
    expect(within(table).getByText('IST')).toBeTruthy();
    expect(within(table).queryByText('Gecikmeli QA Personeli')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Personel atamaları' }));
    table = await within(assignmentPanel).findByRole('table', { name: 'Personel atamaları' }, T);
    expect(within(table).getByText('Gecikmeli QA Personeli')).toBeTruthy();
    expect(within(table).queryByRole('columnheader', { name: /Sürüm/ })).toBeNull();
    expect(h.writes()).toHaveLength(0);
  });

  it('shows the three tabs, calendar rows, approval state and weekly visual', async () => {
    h.setup(respond);
    await waitForCalendars();
    await h.select('IST');
    for (const tab of ['Çalışma takvimleri', 'Personel atamaları', 'Kişisel istisnalar']) expect(document.body.textContent).toContain(tab);
    expect(document.body.textContent).toContain('Onay bekliyor');
    const weekly = document.querySelector('section.tenant-weekly-schedule[aria-label="Haftalık çalışma saatleri"]');
    expect(weekly?.textContent).toContain('Pzt');
    expect(weekly?.textContent).toContain('9 sa');
    expect(document.body.textContent).not.toContain('{"Monday"');
    expect(document.body.textContent).toContain('Yarım gün');
  });

  it('shows calendar indicators from query metadata when the list has no rows', async () => {
    h.setup((path, method) => method === 'GET' && path.replace(/\/$/, '') === '/api/hr/payroll/workplace-calendars'
      ? { items: [], totalCount: 0, activeCount: 0, pendingCount: 3, missingWorkplaceCodes: 'ANK, IZM' } : respond(path, method));
    await waitForCalendars();
    expect(document.body.textContent).toContain('Onay bekleyen3');
    expect(document.body.textContent).toContain('ANK, IZM');
  });

  it('keeps own records from approval actions', async () => {
    h.setup((path, method) => method === 'GET' && path.replace(/\/$/, '') === '/api/hr/payroll/workplace-calendars'
      ? { items: [{ ...calendar, canApprove: false }], totalCount: 1, activeCount: 2, pendingCount: 1, missingWorkplaceCodes: 'IZM' } : respond(path, method));
    await waitForCalendars();
    await h.select('IST');
    const approve = screen.getByRole('button', { name: 'Onayla' });
    expect(approve.hasAttribute('disabled') || approve.getAttribute('aria-disabled') === 'true').toBe(true);
    expect(document.body.textContent).toContain('Kendi kaydınızı onaylayamazsınız.');
    expect(document.body.textContent).not.toContain('dddddddd-dddd-dddd-dddd-dddddddddddd');
  });

  it('creates a calendar with weekly minutes and serialized date overrides', async () => {
    h.setup(respond);
    await waitForCalendars();
    await h.select('IST');
    fireEvent.click(calendarNew());
    const dialog = await screen.findByRole('dialog', { name: 'Yeni çalışma takvimi' }, T);
    expect(dialog.classList.contains('tenant-page-dialog--workplace-calendar')).toBe(true);
    expect(within(dialog).getByText('Günlük süre (ss:dd)')).toBeTruthy();
    expect(within(dialog).getAllByText('Haftalık toplam 45 sa')).toHaveLength(1);
    expect(within(dialog).getByRole('button', { name: 'Satır ekle' }).closest('.workplace-calendar-exceptions-head')).toBeTruthy();
    fireEvent.change(document.getElementById('page-input-workplaceCode')!, { target: { value: 'ank' } });
    fireEvent.change(document.getElementById('page-input-effectiveFrom')!, { target: { value: isoToDisplay('2026-12-01') } });
    fireEvent.change(document.getElementById('page-input-policyReference')!, { target: { value: 'IK-2026' } });
    fireEvent.change(screen.getByLabelText('Pzt'), { target: { value: '08:30' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kaydet ve onaya gönder' }));
    await waitFor(() => expect(h.sent('/api/hr/payroll/workplace-calendars').filter((call) => call.method === 'POST')).toHaveLength(1), T);
    const body = h.bodyOf(h.sent('/api/hr/payroll/workplace-calendars').find((call) => call.method === 'POST')!);
    expect(body).toMatchObject({ workplaceCode: 'ANK', effectiveFrom: '2026-12-01', policyReference: 'IK-2026', dateOverridesJson: '[]' });
    expect(JSON.parse(body.weeklyMinutesJson as string)).toMatchObject({ Monday: 510, Tuesday: 540, Sunday: 0 });
  });

  it('adds an exception row with an explanation note and serializes it on calendar create', async () => {
    h.setup(respond);
    await waitForCalendars();
    await h.select('IST');
    fireEvent.click(calendarNew());
    const dialog = await screen.findByRole('dialog', { name: 'Yeni çalışma takvimi' }, T);
    fireEvent.change(document.getElementById('page-input-workplaceCode')!, { target: { value: 'IST' } });
    fireEvent.change(document.getElementById('page-input-effectiveFrom')!, { target: { value: isoToDisplay('2026-12-01') } });
    fireEvent.change(document.getElementById('page-input-policyReference')!, { target: { value: 'IK-2026' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Satır ekle' }));
    fireEvent.change(within(dialog).getByLabelText('Tarih (satır 1)'), { target: { value: '2026-12-24' } });
    fireEvent.change(within(dialog).getByLabelText('Açıklama (satır 1)'), { target: { value: 'Yarım gün' } });
    fireEvent.change(within(dialog).getByLabelText('Süre (satır 1)'), { target: { value: '04:00' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kaydet ve onaya gönder' }));
    await waitFor(() => expect(h.sent('/api/hr/payroll/workplace-calendars').filter((call) => call.method === 'POST')).toHaveLength(1), T);
    const body = h.bodyOf(h.sent('/api/hr/payroll/workplace-calendars').find((call) => call.method === 'POST')!);
    expect(JSON.parse(body.dateOverridesJson as string)).toEqual([{ date: '2026-12-24', expectedMinutes: 240, note: 'Yarım gün' }]);
  });

  it('prefills a new calendar from the selected row and offers the weekday shortcut', async () => {
    h.setup(respond);
    await waitForCalendars();
    await h.select('IST');
    fireEvent.click(screen.getByRole('button', { name: 'Sürümden kopyala' }));
    const dialog = await screen.findByRole('dialog', { name: 'Yeni çalışma takvimi' }, T);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Önceki sürümden al' }));
    expect((document.getElementById('page-input-workplaceCode') as HTMLInputElement).value).toBe('IST');
    expect((document.getElementById('page-input-policyReference') as HTMLInputElement).value).toBe('IK-2026');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hafta içi 09:00 doldur' }));
    expect((screen.getByLabelText('Pzt') as HTMLInputElement).value).toBe('09:00');
    expect(within(dialog).getAllByText('Haftalık toplam 45 sa')).toHaveLength(1);
    expect(within(dialog).getByText('1 istisna')).toBeTruthy();
  });

  it('creates a workplace assignment from an employee lookup', async () => {
    h.setup(respond);
    await waitForCalendars();
    expect(screen.queryByRole('button', { name: 'Yeni atama' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Personel atamaları' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yeni atama' }));
    const dialog = await screen.findByRole('dialog', { name: 'Yeni personel ataması' }, T);
    expect(h.gets('/api/hr/employees').length).toBeGreaterThan(0);
    const employee = within(dialog).getByLabelText('Personel');
    fireEvent.click(employee);
    fireEvent.click(await screen.findByRole('option', { name: /Ayşe Yılmaz/ }, T));
    fireEvent.change(document.getElementById('page-input-assignmentWorkplace')!, { target: { value: 'ank' } });
    fireEvent.change(document.getElementById('page-input-assignmentEffectiveFrom')!, { target: { value: '2026-12-01' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kaydet ve onaya gönder' }));
    await waitFor(() => expect(h.sent('/api/hr/payroll/workplace-assignments').filter((call) => call.method === 'POST')).toHaveLength(1), T);
    expect(h.bodyOf(h.sent('/api/hr/payroll/workplace-assignments').find((call) => call.method === 'POST')!)).toMatchObject({
      employeeId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', workplaceCode: 'ANK', effectiveFrom: '2026-12-01',
    });
  });

  it('creates a personal exception with weekly schedule and note-bearing date exceptions', async () => {
    h.setup(respond);
    await waitForCalendars();
    expect(screen.queryByRole('button', { name: 'Yeni kişisel istisna' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Kişisel istisnalar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yeni kişisel istisna' }));
    const dialog = await screen.findByRole('dialog', { name: 'Yeni kişisel istisna' }, T);
    fireEvent.click(within(dialog).getByLabelText('Personel'));
    fireEvent.click(await screen.findByRole('option', { name: /Ayşe Yılmaz/ }, T));
    fireEvent.change(document.getElementById('page-input-overrideEffectiveFrom')!, { target: { value: '2026-12-01' } });
    fireEvent.change(document.getElementById('page-input-overridePolicyReference')!, { target: { value: 'POL-9' } });
    fireEvent.change(within(dialog).getByLabelText('Pzt'), { target: { value: '08:00' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Satır ekle' }));
    fireEvent.change(within(dialog).getByLabelText('Tarih (satır 1)'), { target: { value: '2026-12-24' } });
    fireEvent.change(within(dialog).getByLabelText('Açıklama (satır 1)'), { target: { value: 'Yarım gün' } });
    fireEvent.change(within(dialog).getByLabelText('Süre (satır 1)'), { target: { value: '04:00' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kaydet ve onaya gönder' }));
    await waitFor(() => expect(h.sent('/api/hr/payroll/employee-calendar-overrides').filter((call) => call.method === 'POST')).toHaveLength(1), T);
    const body = h.bodyOf(h.sent('/api/hr/payroll/employee-calendar-overrides').find((call) => call.method === 'POST')!);
    expect(body).toMatchObject({ employeeId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', effectiveFrom: '2026-12-01', policyReference: 'POL-9' });
    expect(JSON.parse(body.weeklyMinutesJson as string).Monday).toBe(480);
    expect(JSON.parse(body.dateOverridesJson as string)).toEqual([{ date: '2026-12-24', expectedMinutes: 240, note: 'Yarım gün' }]);
  });

  it('approves and rejects assignments with RowVersion and blocks own records', async () => {
    h.setup(respond);
    await waitForCalendars();
    fireEvent.click(screen.getByRole('tab', { name: 'Personel atamaları' }));
    await h.select('Ayşe Yılmaz');
    const approve = screen.getAllByRole('button', { name: 'Onayla' }).find((button) => !button.hasAttribute('disabled'))!;
    fireEvent.click(approve);
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.bodyOf(h.writes()[0])).toEqual({ rowVersion: 'AgME' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Reddet' }).find((button) => !button.hasAttribute('disabled'))!);
    await waitFor(() => expect(h.writes()).toHaveLength(2), T);
    expect(h.bodyOf(h.writes()[1])).toEqual({ rowVersion: 'AgME' });

    h.after();
    h.before();
    h.setup((path, method) => method === 'GET' && path.replace(/\/$/, '') === '/api/hr/payroll/workplace-assignments'
      ? [{ ...assignment, canApprove: false }] : respond(path, method));
    await waitForCalendars();
    fireEvent.click(screen.getByRole('tab', { name: 'Personel atamaları' }));
    await h.select('Ayşe Yılmaz');
    const ownApprove = screen.getAllByRole('button', { name: 'Onayla' }).at(-1)!;
    expect(ownApprove.hasAttribute('disabled') || ownApprove.getAttribute('aria-disabled') === 'true').toBe(true);
  });

  it('approves and rejects personal exceptions with RowVersion and blocks own records', async () => {
    h.setup((path, method) => method === 'GET' && path.replace(/\/$/, '') === '/api/hr/payroll/workplace-assignments'
      ? [] : respond(path, method));
    await waitForCalendars();
    fireEvent.click(screen.getByRole('tab', { name: 'Kişisel istisnalar' }));
    await h.select('Ayşe Yılmaz');
    fireEvent.click(screen.getAllByRole('button', { name: 'Onayla' }).at(-1)!);
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.bodyOf(h.writes()[0])).toEqual({ rowVersion: 'AwQF' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Reddet' }).at(-1)!);
    await waitFor(() => expect(h.writes()).toHaveLength(2), T);
    expect(h.bodyOf(h.writes()[1])).toEqual({ rowVersion: 'AwQF' });
  });

  it('sends the selected row version for approval and rejection', async () => {
    h.setup(respond);
    await waitForCalendars();
    await h.select('IST');
    fireEvent.click(screen.getByRole('button', { name: 'Onayla' }));
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    const approval = h.writes()[0];
    expect(approval.url).toContain('/api/hr/payroll/workplace-calendars/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1/approve');
    expect(h.bodyOf(approval)).toEqual({ rowVersion: 'AQID' });
    fireEvent.click(screen.getByRole('button', { name: 'Reddet' }));
    await waitFor(() => expect(h.writes()).toHaveLength(2), T);
    const rejection = h.writes()[1];
    expect(rejection.url).toContain('/api/hr/payroll/workplace-calendars/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1/reject');
    expect(h.bodyOf(rejection)).toEqual({ rowVersion: 'AQID' });
  });
});
