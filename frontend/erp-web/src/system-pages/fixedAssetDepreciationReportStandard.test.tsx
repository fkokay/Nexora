import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { CommandProvider, useViewPageCommands } from '../commands/CommandProvider';
import { KeepAliveViews } from '../WorkspaceComponents';
import TenantCustomPage from '../TenantCustomPage';
import { monthStartDate, reportMonth } from '../page-templates/DepreciationReportInputs';
import { read, utils, type WorkBook } from 'xlsx';
import catalog from './fixedAssetDepreciationReportOperations.fixture.json';

const { api, workbooks } = vi.hoisted(() => ({ api: vi.fn(), workbooks: [] as Array<{ name: string; bytes: ArrayBuffer }> }));
vi.mock('../erpApi', () => ({ api }));
vi.mock('xlsx', async (importOriginal) => {
  const xlsx = await importOriginal<typeof import('xlsx')>();
  return { ...xlsx, writeFileXLSX: (book: WorkBook, name: string) => {
    // Serialize the real workbook at the file-delivery boundary, without asking the browser to download.
    workbooks.push({ name, bytes: xlsx.write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer });
  } };
});


const KEY = 'fixed-asset-depreciation-report';
const standard = JSON.parse(readFileSync(resolve(process.cwd(), `../../src/Hosts/AIERP.Api/SystemPages/Standards/${KEY}.json`), 'utf8')) as any;
const jwt = `x.${btoa(JSON.stringify({ sub: 'u1', role: 'TenantAdmin' })).replace(/=+$/, '')}.y`;
const row = (category: string, costBase: number) => ({ category, costBase, openingAccumulatedBase: 100, periodDepreciationBase: 200,
  closingAccumulatedBase: 300, netBookValueBase: costBase - 300, taxPeriodDepreciationBase: null, differenceBase: null });
const ExportState = () => {
  const command = useViewPageCommands()?.export;
  return <span data-testid="report-export-command">{command?.run && !command.disabledReason ? "ready" : "blocked"}</span>;
};
let urls: string[] = [];
beforeEach(() => { urls = []; workbooks.length = 0; api.mockReset(); localStorage.clear(); });
afterEach(cleanup);

describe('Amortisman raporu standart tanımı', { timeout: 30000 }, () => {
  it('uses canonical calendar months and rejects invalid periods before generating an API date', () => {
    expect(monthStartDate('2028-02')).toBe('2028-02-01');
    expect(monthStartDate('2026-13')).toBe('');
    expect(monthStartDate('2026-02-02')).toBe('');
    expect(monthStartDate('9999-12')).toBe('');
    expect(reportMonth('2026-02-01')).toBe('2026-02');
  });

  it('offers period, category and book filters through the catalog operation', () => {
    const names = new Set(catalog.operations.map((x) => x.name));
    expect(standard.stage).toBe('preview');
    expect(standard.definition.template.name).toBe('free');
    expect(standard.definition.queries.map((q: any) => q.operation).filter((n: string) => !names.has(n))).toEqual([]);
    const byId = Object.fromEntries(standard.definition.components.map((x: any) => [x.id, x]));
    expect(byId.defter.props.defaultValue).toBe('accounting');
    expect(byId.defter.props.staticOptions).toEqual(['accounting=Muhasebe', 'tax=Vergi', 'both=İkisi']);
    expect(byId.komutlar.props.exportTable).toBe('sonuc');
    expect(standard.definition.queries[0].parameters.map((x: any) => x.name)).toEqual(['from', 'to', 'book', 'category', 'includeDisposed']);
  });

  it('draws category rows with a total and the pending note instead of raw JSON', async () => {
    api.mockImplementation(async (endpoint: string) => {
      if (endpoint === `/api/system-pages/${KEY}/published`) {
        return { id: 'sp', code: `@${KEY}`, name: standard.title, description: null, revision: 1, forms: [], rights: { view: true, insert: true, update: true, delete: true },
          screenKey: KEY, source: 'standard', standardVersion: 2, definitionJson: JSON.stringify(standard.definition) };
      }
      if (endpoint === '/api/custom-pages/erp-operations') return catalog;
      urls.push(endpoint);
      return { from: '2026-01-01', to: '2026-02-01', book: 'accounting', rows: [row('Makine', 1000), row('Taşıt', 500)], pendingCurrentMonthAssetCount: 3 };
    });
    render(<CommandProvider><ActionBar locale="tr" /><KeepAliveViews activeKey="v" openKeys={['v']}><TenantCustomPage systemScreenKey={KEY} token={jwt} onOpenLegacy={() => {}} /><ExportState /></KeepAliveViews></CommandProvider>);
    const title = await screen.findByRole('heading', { name: 'Amortisman raporu', level: 1 }, { timeout: 10000 });
    expect(title.closest('.free-template-page')?.querySelector('.nx-report-template')).toBeTruthy();
    const filters = screen.getByRole('group', { name: 'Rapor parametreleri' });
    const actions = screen.getByRole('group', { name: 'Rapor filtre işlemleri' });
    expect(filters.contains(actions)).toBe(true);
    expect(actions.contains(screen.getByRole('button', { name: 'Sıfırla' }))).toBe(true);
    expect(actions.contains(screen.getByRole('button', { name: 'Raporu getir' }))).toBe(true);
    expect(screen.getByText('Rapor henüz getirilmedi.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Raporu getir' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Excel' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Parametreler' })).toBeNull();
    // Kaydı olmayan parametre penceresi çubuğa Kaydet koymaz.
    expect(screen.queryByRole('button', { name: /Kaydet/ })).toBeNull();
    for (const [id, iso] of [['donem', '2026-01-01'], ['bitis', '2026-02-01']]) {
      const input = document.getElementById(`page-input-${id}`) as HTMLInputElement;
      fireEvent.change(input, { target: { value: iso.slice(0, 7) } });
      fireEvent.blur(input);
    }
    fireEvent.change(screen.getByRole('combobox', { name: 'Defter' }), { target: { value: 'tax' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Kategori' }), { target: { value: 'Makine' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Elden çıkarılanları göster' }));
    const run = screen.getByRole('button', { name: 'Raporu getir' });
    await waitFor(() => expect((run as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(run);
    await screen.findByText('Makine', {}, { timeout: 10000 });
    const results = screen.getByRole('heading', { name: 'Sonuçlar', level: 2 }).closest('.nx-report-results');
    expect(results?.querySelectorAll('.advanced-grid-scroll')).toHaveLength(1);
    expect(results?.querySelector('.nx-report-grid .tenant-page-grid-totals')).toBeTruthy();
    expect(results?.querySelectorAll('.list-workspace-pager')).toHaveLength(1);
    expect(results?.querySelector('.advanced-grid-toolbar')?.contains(screen.getByRole('button', { name: 'Excel' }))).toBe(true);
    expect(screen.getByRole('navigation', { name: 'Sayfalama' }).textContent).toContain('1');
    expect(urls.at(-1)).toContain('/api/fixed-assets/depreciation-report/rows?');
    const params = new URL(urls.at(-1)!, 'http://fixture.invalid').searchParams;
    expect(Object.fromEntries(params)).toMatchObject({ from: '2026-01-01', to: '2026-02-01', book: 'tax', category: 'Makine', includeDisposed: 'true' });
    expect(document.body.textContent).toContain('1.500');
    expect(document.body.textContent).toContain('Bu ay amortismanı bekleyen kıymet: 3');
    expect(document.body.textContent).not.toContain('{"');
    const refresh = screen.getByRole('button', { name: 'Yenile' }) as HTMLButtonElement;
    expect(refresh.disabled).toBe(false);
    expect(results?.querySelector('.list-workspace-pager')?.contains(refresh)).toBe(true);
    expect((screen.getByRole('button', { name: 'Excel' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole('button', { name: 'CSV' })).toBeNull();
    expect(screen.getByTestId('report-export-command').textContent).toBe('ready');
    for (const label of ['Kategori', 'Maliyet', 'Dönem başı birikmiş', 'Dönem amortismanı', 'Dönem sonu birikmiş', 'Net defter', 'Vergi amortismanı', 'Fark']) {
      expect(screen.getByRole('columnheader', { name: new RegExp(label, 'i') })).toBeTruthy();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Excel' }));
    await waitFor(() => expect(workbooks).toHaveLength(1));
    const exported = workbooks[0];
    expect(exported.name).toMatch(/\.xlsx$/i);
    const workbook = read(exported.bytes, { type: 'array' });
    const cells = utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[0]], { header: 1 });
    expect(cells[0]?.slice(0, 2)).toEqual(['Kategori', 'Maliyet']);
    expect(cells.slice(1).map((line) => line.slice(0, 2))).toEqual([['Makine', 1000], ['Taşıt', 500]]);
    const applied = urls.at(-1);
    fireEvent.click(refresh);
    await waitFor(() => expect(urls).toHaveLength(2));
    expect(urls.at(-1)).toBe(applied);
    await waitFor(() => expect(refresh.disabled).toBe(false));
    fireEvent.change(screen.getByRole('combobox', { name: 'Defter' }), { target: { value: 'both' } });
    const pendingRefresh = screen.getByRole('button', { name: 'Yenile' }) as HTMLButtonElement;
    expect(pendingRefresh.disabled).toBe(true);
    fireEvent.click(pendingRefresh);
    expect(urls).toHaveLength(2);
    expect(screen.queryByText('1.500')).toBeNull();
    expect(screen.getByTestId('report-export-command').textContent).toBe('blocked');
    expect((screen.getByRole('button', { name: 'Excel' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Sıfırla' }));
    expect((document.getElementById('page-input-donem') as HTMLInputElement).value).toBe('');
    expect((screen.getByRole('combobox', { name: 'Defter' }) as HTMLSelectElement).value).toBe('accounting');
    expect((screen.getByRole('combobox', { name: 'Kategori' }) as HTMLInputElement).value).toBe('');
    expect((screen.getByRole('checkbox', { name: 'Elden çıkarılanları göster' }) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText('Rapor henüz getirilmedi.')).toBeTruthy();
  });

  it('shows a distinct empty state after running with no rows and does not offer exports', async () => {
    api.mockImplementation(async (endpoint: string) => {
      if (endpoint.endsWith('/published')) return { id: 'sp', code: `@${KEY}`, name: standard.title, revision: 1, forms: [],
        rights: { view: true }, source: 'standard', definitionJson: JSON.stringify(standard.definition) };
      if (endpoint === '/api/custom-pages/erp-operations') return catalog;
      return { rows: [], pendingCurrentMonthAssetCount: 0 };
    });
    render(<CommandProvider><KeepAliveViews activeKey="v" openKeys={['v']}><TenantCustomPage systemScreenKey={KEY} token={jwt} /><ExportState /></KeepAliveViews></CommandProvider>);
    await screen.findByText('Rapor henüz getirilmedi.');
    for (const id of ['donem', 'bitis']) {
      fireEvent.change(document.getElementById(`page-input-${id}`)!, { target: { value: '2026-11' } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Raporu getir' }));
    await screen.findByText('Seçilen filtrelerle kayıt bulunamadı.');
    expect((screen.getByRole('button', { name: 'Excel' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'CSV' })).toBeNull();
    expect(screen.getByTestId('report-export-command').textContent).toBe('blocked');
  });

  it('blocks reversed ranges and ignores an older response after reset', async () => {
    let resolveOld: ((value: unknown) => void) | undefined;
    api.mockImplementation(async (endpoint: string) => {
      if (endpoint.endsWith('/published')) return { id: 'sp', code: '@' + KEY, name: standard.title, revision: 1, forms: [],
        rights: { view: true }, source: 'standard', definitionJson: JSON.stringify(standard.definition) };
      if (endpoint === '/api/custom-pages/erp-operations') return catalog;
      urls.push(endpoint);
      if (urls.length === 1) return new Promise((resolve) => { resolveOld = resolve; });
      return { rows: [row('Yeni makine grubu', 7000)] };
    });
    render(<CommandProvider><KeepAliveViews activeKey="v" openKeys={['v']}><TenantCustomPage systemScreenKey={KEY} token={jwt} /><ExportState /></KeepAliveViews></CommandProvider>);
    await screen.findByText('Rapor henüz getirilmedi.');
    const setMonth = (id: string, value: string) => fireEvent.change(document.getElementById('page-input-' + id)!, { target: { value } });
    setMonth('donem', '2026-12');
    setMonth('bitis', '2026-11');
    expect(screen.getByRole('alert').textContent).toBe('Bitiş dönemi başlangıç döneminden önce olamaz.');
    expect((screen.getByRole('button', { name: 'Raporu getir' }) as HTMLButtonElement).disabled).toBe(true);
    expect(urls).toEqual([]);
    setMonth('bitis', '2026-12');
    fireEvent.click(screen.getByRole('button', { name: 'Raporu getir' }));
    await waitFor(() => expect(resolveOld).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Sıfırla' }));
    expect(screen.getByTestId('report-export-command').textContent).toBe('blocked');
    setMonth('donem', '2027-01'); setMonth('bitis', '2027-02');
    fireEvent.click(screen.getByRole('button', { name: 'Raporu getir' }));
    await screen.findByText('Yeni makine grubu');
    await act(async () => { resolveOld?.({ rows: [row('Eski gecikmiş sonuç', 10000)] }); });
    await waitFor(() => expect(screen.queryByText('Eski gecikmiş sonuç')).toBeNull());
    expect(screen.getByText('Yeni makine grubu')).toBeTruthy();
    expect(screen.getByTestId('report-export-command').textContent).toBe('ready');
  });

  it('leaves catalog-denied reads unavailable and never exports an unauthorized result', async () => {
    api.mockImplementation(async (endpoint: string) => {
      if (endpoint.endsWith('/published')) return { id: 'sp', code: `@${KEY}`, name: standard.title, revision: 1, forms: [],
        rights: { view: true }, source: 'standard', definitionJson: JSON.stringify(standard.definition) };
      if (endpoint === '/api/custom-pages/erp-operations') return { operations: catalog.operations.map((operation) => ({ ...operation, allowed: false })) };
      urls.push(endpoint);
      throw new Error('The denied report cannot make an API request');
    });
    render(<CommandProvider><KeepAliveViews activeKey="v" openKeys={['v']}><TenantCustomPage systemScreenKey={KEY} token={jwt} /><ExportState /></KeepAliveViews></CommandProvider>);
    await screen.findByText('Rapor henüz getirilmedi.');
    for (const id of ['donem', 'bitis']) {
      fireEvent.change(document.getElementById(`page-input-${id}`)!, { target: { value: '2026-11' } });
    }
    const action = screen.getByRole('button', { name: 'Raporu getir' }) as HTMLButtonElement;
    await waitFor(() => expect(action.disabled).toBe(true));
    fireEvent.click(action);
    expect((screen.getByRole('button', { name: 'Excel' }) as HTMLButtonElement).disabled).toBe(true);
    expect(urls).toEqual([]);
  });

  it('leaves company overrides and their existing parameter dialog intact', async () => {
    api.mockImplementation(async (endpoint: string) => {
      if (endpoint.endsWith('/published')) return { id: 'sp', code: `@${KEY}`, name: standard.title, revision: 1, forms: [],
        rights: { view: true }, source: 'override', definitionJson: JSON.stringify(standard.definition) };
      if (endpoint === '/api/custom-pages/erp-operations') return catalog;
      throw new Error(`Unexpected operation: ${endpoint}`);
    });
    render(<CommandProvider><KeepAliveViews activeKey="v" openKeys={['v']}><TenantCustomPage systemScreenKey={KEY} token={jwt} /><ExportState /></KeepAliveViews></CommandProvider>);
    fireEvent.click(await screen.findByRole('button', { name: 'Parametreler' }));
    expect(screen.getByRole('dialog', { name: 'Rapor parametreleri' })).toBeTruthy();
    expect(document.querySelector('.nx-report-template')).toBeNull();
  });
});
