import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { CommandProvider, useViewPageCommands } from '../commands/CommandProvider';
import { KeepAliveViews } from '../WorkspaceComponents';
import TenantCustomPage from '../TenantCustomPage';
import { isoToDisplay } from '../custom-page/dateInputModel';
import catalog from './fixedAssetDepreciationReportOperations.fixture.json';

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));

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
beforeEach(() => { urls = []; api.mockReset(); localStorage.clear(); });
afterEach(cleanup);

describe('Amortisman raporu standart tanımı', { timeout: 30000 }, () => {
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
    expect(screen.getByText('Rapor henüz getirilmedi.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Raporu getir' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Excel' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Parametreler' })).toBeNull();
    // Kaydı olmayan parametre penceresi çubuğa Kaydet koymaz.
    expect(screen.queryByRole('button', { name: /Kaydet/ })).toBeNull();
    for (const [id, iso] of [['donem', '2026-01-01'], ['bitis', '2026-02-01']]) {
      const input = document.getElementById(`page-input-${id}`) as HTMLInputElement;
      fireEvent.change(input, { target: { value: isoToDisplay(iso) } });
      fireEvent.blur(input);
    }
    fireEvent.change(screen.getByRole('combobox', { name: 'Defter' }), { target: { value: 'tax' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Kategori' }), { target: { value: 'Makine' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Elden çıkarılanları göster' }));
    const run = screen.getByRole('button', { name: 'Raporu getir' });
    await waitFor(() => expect((run as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(run);
    await screen.findByText('Makine', {}, { timeout: 10000 });
    expect(urls.at(-1)).toContain('/api/fixed-assets/depreciation-report/rows?');
    const params = new URL(urls.at(-1)!, 'http://fixture.invalid').searchParams;
    expect(Object.fromEntries(params)).toMatchObject({ from: '2026-01-01', to: '2026-02-01', book: 'tax', category: 'Makine', includeDisposed: 'true' });
    expect(document.body.textContent).toContain('1.500');
    expect(document.body.textContent).toContain('Bu ay amortismanı bekleyen kıymet: 3');
    expect(document.body.textContent).not.toContain('{"');
    expect(screen.queryByRole('button', { name: 'Yenile' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Excel' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole('button', { name: 'CSV' })).toBeTruthy();
    expect(screen.getByTestId('report-export-command').textContent).toBe('ready');
    for (const label of ['Kategori', 'Maliyet', 'Dönem başı birikmiş', 'Dönem amortismanı', 'Dönem sonu birikmiş', 'Net defter', 'Vergi amortismanı', 'Fark']) {
      expect(screen.getByRole('columnheader', { name: new RegExp(label, 'i') })).toBeTruthy();
    }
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
      fireEvent.change(document.getElementById(`page-input-${id}`)!, { target: { value: '01.11.2026' } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Raporu getir' }));
    await screen.findByText('Seçilen filtrelerle kayıt bulunamadı.');
    expect((screen.getByRole('button', { name: 'Excel' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'CSV' })).toBeNull();
    expect(screen.getByTestId('report-export-command').textContent).toBe('blocked');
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
      fireEvent.change(document.getElementById(`page-input-${id}`)!, { target: { value: '01.11.2026' } });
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
