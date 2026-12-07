import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { CommandProvider } from '../commands/CommandProvider';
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
    render(<CommandProvider><ActionBar locale="tr" /><KeepAliveViews activeKey="v" openKeys={['v']}><TenantCustomPage systemScreenKey={KEY} token={jwt} onOpenLegacy={() => {}} /></KeepAliveViews></CommandProvider>);
    fireEvent.click(await screen.findByRole('button', { name: 'Parametreler' }, { timeout: 10000 }));
    // Kaydı olmayan parametre penceresi çubuğa Kaydet koymaz.
    expect(screen.queryByRole('button', { name: /Kaydet/ })).toBeNull();
    for (const [id, iso] of [['donem', '2026-01-01'], ['bitis', '2026-02-01']]) {
      const input = document.getElementById(`page-input-${id}`) as HTMLInputElement;
      fireEvent.change(input, { target: { value: isoToDisplay(iso) } });
      fireEvent.blur(input);
    }
    fireEvent.click(screen.getAllByRole('button', { name: /Kapat/ }).at(-1)!);
    const run = screen.getByRole('button', { name: 'Raporu getir' });
    await waitFor(() => expect((run as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(run);
    await screen.findByText('Makine', {}, { timeout: 10000 });
    expect(urls.at(-1)).toContain('/api/fixed-assets/depreciation-report/rows?');
    expect(document.body.textContent).toContain('1.500');
    expect(document.body.textContent).toContain('Bu ay amortismanı bekleyen kıymet: 3');
    expect(document.body.textContent).not.toContain('{"');
    expect(screen.queryByRole('button', { name: 'Yenile' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Excel' })).toBeTruthy();
  });
});
