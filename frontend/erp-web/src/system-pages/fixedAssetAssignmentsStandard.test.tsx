import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { createHarness, T, page } from './purchasingStandardHarness';
import catalog from './fixedAssetAssignmentsOperations.fixture.json';
const standard = JSON.parse(readFileSync(resolve(process.cwd(), '../../src/Hosts/AIERP.Api/SystemPages/Standards/fixed-asset-assignments.json'), 'utf8')) as any;
vi.mock('../erpApi', () => ({ api: vi.fn() }));
const harness = createHarness('fixed-asset-assignments', catalog);
const employeeId = '81200000-0000-0000-0000-000000000001';
const assignment = { assignmentId: '81200000-0000-0000-0000-000000000002', assetId: '81200000-0000-0000-0000-000000000003',
  employeeId, personnelCode: 'PER-0123', employeeName: 'Esin Karaca', employmentStatus: 'Terminated',
  assetCode: 'DV-MAK-001', assetName: 'Bakım cihazı', category: 'Makineler', department: 'Teknik Servis', assignedDate: '2026-11-09' };
const get = (path: string, method: string, url: string) => {
  if (method !== 'GET') return undefined;
  const params = new URL(url, 'http://localhost').searchParams;
  if (path.endsWith('/assignments/employees')) return page(!params.has('q') || params.get('q')?.includes('PER') ? [{ id: employeeId, fullName: assignment.employeeName, personnelCode: assignment.personnelCode, employmentStatus: assignment.employmentStatus }] : []);
  if (path.endsWith('/assignments/filter-options')) return { categories: ['Makineler', 'Taşıtlar'], departments: ['Teknik Servis', 'Üretim'] };
  if (path.endsWith('/assignments/summary')) return { openCount: 1, distinctEmployeeCount: 1, openNetBookValueBase: 120, activeAssetsWithoutOpenAssignment: 0, terminatedEmployeeOpenAssignmentCount: 1 };
  if (path.endsWith('/assignments')) return page([assignment], params.has('employeeId') ? 1 : 100);
  return undefined;
};
beforeEach(harness.before);
afterEach(() => harness.after());
describe('Zimmet listesi standart tanımı', () => {
  it('filters and summarizes assignments, supports return, and opens the asset card', () => {
    const names = new Set(catalog.operations.map((x) => x.name));
    expect(standard.stage).toBe('preview');
    expect(standard.definition.template.name).toBe('list');
    expect(standard.definition.queries.map((q: any) => q.operation).filter((n: string) => !names.has(n))).toEqual([]);
    const byId = Object.fromEntries(standard.definition.components.map((x: any) => [x.id, x]));
    expect(byId.liste.props.valueLabels).toContain('returnedDate:null=Açık');
    expect(byId.iadeAl.props).toMatchObject({ queryId: 'iade', disabledWhen: 'liste.seciliSatir.returnedDate != null' });
    expect(byId.kiymetKarti.props).toMatchObject({ pageCode: '@fixed-asset-card', params: ['assetId={{liste.seciliSatir.assetId}}'] });
  });
  it('finds inactive staff by code, binds an exact ID with other filters before paging, and resets without writes', async () => {
    harness.setup(get);
    expect(await harness.cell('Bakım cihazı')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Personel seç' }, T));
    const dialog = await screen.findByRole('dialog', { name: 'Personel seç' }, T);
    fireEvent.change(within(dialog).getByPlaceholderText('Personel kodu veya adı'), { target: { value: 'PER-0123' } });
    await waitFor(() => expect(harness.gets('/api/fixed-assets/assignments/employees').some(({ url }) => url.includes('q=PER-0123'))).toBe(true), T);
    fireEvent.click(await within(dialog).findByRole('option', { name: /Esin Karaca.*Ayrıldı/ }, T));
    fireEvent.click(screen.getByRole('combobox', { name: 'Kategori' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Makineler' }, T));
    fireEvent.click(screen.getByRole('combobox', { name: 'İstihdam' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Ayrıldı' }, T));
    const from = screen.getByRole('textbox', { name: 'Teslim başlangıcı' });
    fireEvent.change(from, { target: { value: '01.11.2026' } });
    fireEvent.blur(from);
    await waitFor(() => {
      const list = harness.gets('/api/fixed-assets/assignments').at(-1)!;
      const found = new URL(list.url, 'http://localhost').searchParams;
      expect(Object.fromEntries(found)).toMatchObject({ employeeId, category: 'Makineler', employmentStatus: 'Terminated', assignedFrom: '2026-11-01', page: '1' });
    }, T);
    const reset = [...document.querySelectorAll<HTMLButtonElement>('.list-workspace-filter-reset')].find((button) => !button.disabled);
    expect(reset).toBeDefined();
    fireEvent.click(reset!);
    await waitFor(() => {
      const latest = harness.gets('/api/fixed-assets/assignments').at(-1)!;
      const found = new URL(latest.url, 'http://localhost').searchParams;
      expect(['employeeId', 'category', 'employmentStatus', 'assignedFrom'].map((key) => found.get(key))).toEqual([null, null, null, null]);
    }, T);
    expect(harness.writes()).toEqual([]);
  });
});
