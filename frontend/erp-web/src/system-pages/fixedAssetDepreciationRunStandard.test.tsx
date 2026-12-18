import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { createHarness, T } from './purchasingStandardHarness';
import catalog from './fixedAssetDepreciationRunOperations.fixture.json';
import { depreciationRunReasonLabel } from './depreciationRunReasons';

vi.mock('../erpApi', () => ({ api: vi.fn() }));
const KEY = 'fixed-asset-depreciation-run';
const standard = JSON.parse(readFileSync(resolve(process.cwd(), '../../src/Hosts/AIERP.Api/SystemPages/Standards/fixed-asset-depreciation-run.json'), 'utf8')) as {
  title: string;
  version: number;
  module: string;
  definition: {
    template: { name: string };
    components: { id: string; type: string; props?: Record<string, unknown>; children?: { id: string; type: string; props?: Record<string, unknown> }[] }[];
    queries: { id: string; operation: string }[];
  };
};

const harness = createHarness(KEY, catalog);
async function openParameters() {
  await screen.findByRole('heading', { name: 'Dönem amortismanı' }, T);
  const direct = screen.queryByRole('button', { name: 'Parametreleri düzenle' });
  if (direct) fireEvent.click(direct);
  else {
    const toolbar = screen.getByRole('toolbar', { name: 'İşlemler', exact: true });
    fireEvent.click(within(toolbar).getByRole('button', { name: 'Diğer işlemler' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Parametreleri düzenle' }, T));
  }
  return screen.findByRole('dialog', { name: 'Amortisman parametreleri' }, T);
}

const runId = '77777777-0000-0000-0000-000000000001';
const assetId = '77777777-0000-0000-0000-000000000002';
const blockedReason = 'Önizleme: dönem muhasebe kaydına kapalı.';
const emptyText = 'Bu döneme kadar kaydedilecek amortisman yok.';
const emptyGridText = 'Kaydedilecek amortisman satırı bulunmuyor.';
const respond = (populated: boolean, block = blockedReason) => (path: string, method: string, url: string) => {
  if (method !== 'GET') return undefined;
  if (path === '/api/fixed-assets/depreciation-runs/preview') return {
    canPost: populated, blockingReason: populated ? null : block,
    toPost: populated ? [{ assetId, assetCode: 'DV-01', name: 'Montaj masası', category: 'Makineler',
      periods: ['2026-11-01'], months: 1, amountBase: 125, netBookAfterBase: 1000 }] : [],
    skipped: [{ assetId, assetCode: 'DV-02', name: 'El aleti', reason: 'notStarted', detail: 'Atlama gerekçesi korunuyor.' }],
    alreadyPosted: [], totals: { assetCount: populated ? 1 : 0, amountBase: populated ? 125 : 0 },
  };
  if (path === '/api/fixed-assets/depreciation-runs') {
    const page = Number(new URLSearchParams(url.split('?')[1]).get('page') ?? 1);
    return { items: [{ id: runId, through: '2026-11-01', assetCount: 1, amountBase: 125, postedAt: '2026-11-11', journalEntryCodes: ['FIŞ-1'] }],
      page, pageSize: 25, totalCount: 41 };
  }
  if (path === '/api/fixed-assets/depreciation-runs/' + runId) return { lines: [
    { assetId, assetCode: 'DV-01', name: 'Montaj masası', category: 'Makineler', periodStart: '2026-11-01', amountBase: 125, journalEntryCode: 'FİŞ-1' },
  ] };
  return undefined;
};
beforeEach(harness.before);
afterEach(() => harness.after());

describe('Toplu dönem amortismanı standart tanımı', () => {
  it('uses registered operations and exposes preview, skipped, posted, and history views', () => {
    const operationNames = new Set(catalog.operations.map((operation) => operation.name));
    expect(standard.version).toBe(1);
    expect(standard.module).toBe('Duran Varlık');
    expect(standard.definition.template.name).toBe('free');
    expect(standard.definition.queries.map((query) => query.operation).filter((name) => !operationNames.has(name))).toEqual([]);

    const flatten = (items: typeof standard.definition.components): typeof standard.definition.components => items.flatMap((component) => [component, ...flatten(component.children ?? [])]);
    const components = new Map(flatten(standard.definition.components).map((component) => [component.id, component]));
    expect(components.get('donem')?.props).toMatchObject({ inputType: 'date', required: true });
    expect(components.get('parametreler')?.props).toMatchObject({ slot: 'dialog', inputs: ['donem', 'gerileriAl', 'kategori', 'aciklama', 'islemAnahtari'] });
    expect(components.get('parametreleriAc')?.props).toMatchObject({ actionType: 'openDialog', dialogId: 'parametrePenceresi' });
    expect(components.get('gerileriAl')?.props).toMatchObject({ inputType: 'checkbox', defaultValue: true });
    expect(components.get('kaydedilecekTablo')?.props).toMatchObject({ query: 'onizleme' });
    expect(components.get('atlananTablo')?.props).toMatchObject({ query: 'atlanan' });
    expect(components.get('kayitliTablo')?.props).toMatchObject({ query: 'kayitli' });
    expect(components.get('gecmisTablosu')?.props).toMatchObject({ query: 'gecmis', paging: 'server' });
    expect(components.get('amortismanKaydet')?.props).toMatchObject({
      queryId: 'topluKaydet',
      confirmEnabled: true,
      confirmText: expect.stringContaining('geri alınamayacak'),
    });
    expect(components.get('engeller')?.props).toMatchObject({ variant: 'danger' });
  });
  it('uses a full-width empty grid and an informational notice, with skipped detail and server history paging intact', async () => {
    harness.setup(respond(false, emptyText));
    const empty = await screen.findByText(emptyGridText, {}, T);
    const grid = empty.closest('.advanced-grid')!;
    expect(grid.getAttribute('data-workspace-lines')).toBe('true');
    expect(grid.querySelector('.advanced-grid-footer, .list-workspace-pager')).toBeNull();
    expect(screen.getByText(emptyText).getAttribute('role')).toBe('status');
    expect((screen.getByRole('button', { name: /^Amortismanı kaydet/ }) as HTMLButtonElement).disabled).toBe(true);
    await waitFor(() => expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Kaydedilecek 0', 'Atlanacak 1', 'Zaten kayıtlı 0', 'Çalıştırma geçmişi 41',
    ]), T);
    fireEvent.click(screen.getByRole('tab', { name: /^Atlanacak/ }));
    expect(await screen.findByText('Atlama gerekçesi korunuyor.', {}, T)).toBeTruthy();
    expect(screen.getByText('Amortisman başlangıcı seçilen dönemden sonra')).toBeTruthy();
    expect(screen.queryByText('notStarted')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /^Çalıştırma geçmişi/ }));
    expect(await screen.findByRole('button', { name: 'Sayfa 1' }, T)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sonraki' }));
    await waitFor(() => expect(harness.gets('/api/fixed-assets/depreciation-runs').some(x => x.url.includes('page=2'))).toBe(true), T);
    expect(harness.writes()).toEqual([]);
  });

  it('still presents a real posting block as an error from the standard definition', async () => {
    harness.setup(respond(false));
    expect((await screen.findByText(blockedReason, {}, T)).closest('.is-danger, [role="alert"]')).toBeTruthy();
    expect(harness.writes()).toEqual([]);
  });

  it('retains the populated preview grid pager', async () => {
    harness.setup(respond(true));
    const item = await screen.findByText('Montaj masası', {}, T);
    expect(item.closest('.advanced-grid')?.querySelector('.list-workspace-pager')).toBeTruthy();
  });

  it.each([false, true])('uses one grid frame on all four tabs (published override: %s)', async (override) => {
    harness.setup(respond(false, emptyText), override ? { publishedOverride: structuredClone(harness.standard.definition) } : {});
    const frame = '.tenant-page-data-grid--single-frame';
    for (const [tab, content] of [
      [/^Kaydedilecek/, override ? emptyText : emptyGridText],
      [/^Atlanacak/, 'Atlama gerekçesi korunuyor.'],
      [/^Zaten kayıtlı/, 'Önceden kayıtlı dönem yok.'],
      [/^Çalıştırma geçmişi/, override ? /Sayfa 1 \/ 2/ : /Toplam 41/],
    ] as const) {
      fireEvent.click(await screen.findByRole('tab', { name: tab }, T));
      const panel = screen.getByRole('tabpanel');
      await waitFor(() => expect(panel.querySelector(frame)?.querySelector('.advanced-grid-table')).toBeTruthy(), T);
      expect(panel.querySelectorAll(frame)).toHaveLength(1);
      expect(await within(panel.querySelector<HTMLElement>(frame)!).findByText(content, {}, T)).toBeTruthy();
    }
    expect(harness.writes()).toEqual([]);
  });

  it('keeps the history selection, then opens the selected run in the tool-free shared detail grid', async () => {
    harness.setup(respond(false, emptyText));
    fireEvent.click(await screen.findByRole('tab', { name: /^Çalıştırma geçmişi/ }, T));
    const panel = screen.getByRole('tabpanel');
    const row = await waitFor(() => {
      const item = panel.querySelector<HTMLTableRowElement>('tbody tr[data-grid-row]');
      if (!item) throw new Error('Run history has no loaded row');
      return item;
    }, T);
    fireEvent.click(row);
    const detail = screen.getByRole('button', { name: 'Seçili çalıştırmanın kıymet satırları' });
    await waitFor(() => expect((detail as HTMLButtonElement).disabled).toBe(false), T);
    fireEvent.click(detail);
    const dialog = await screen.findByRole('dialog', { name: 'Çalıştırma ayrıntısı' }, T);
    await within(dialog).findByText('Montaj masası', {}, T);
    expect(dialog.querySelectorAll('[data-workspace-table="detail"] .advanced-grid[data-workspace-lines="true"]')).toHaveLength(1);
    expect(dialog.querySelector('.advanced-grid-footer, .list-workspace-pager')).toBeNull();
    expect(harness.writes()).toEqual([]);
  });

  it.each([
    ['notStarted', 'Amortisman başlangıcı seçilen dönemden sonra'],
    ['fullyDepreciated', 'Amortisman tamamen ayrılmış'],
    ['behind', 'Önceki dönemin amortismanı eksik'],
    ['closedPeriod', 'Bekleyen dönem mali kapanışta'],
    ['newCode', 'Diğer gerekçe'],
    [undefined, 'Neden belirtilmedi'],
  ])('labels skipped reason %s without assuming another accounting condition', (code, label) => {
    expect(depreciationRunReasonLabel(code)).toBe(label);
  });

  it('uses the approved four-field parameter modal without authorizing any write', async () => {
    harness.setup(respond(true));
    const modal = await openParameters();
    expect(modal.classList.contains('tenant-page-dialog--depreciation-parameters')).toBe(true);
    const scope = within(modal);
    const period = scope.getByRole('textbox', { name: 'Hedef dönem' }) as HTMLInputElement;
    const category = scope.getByRole('textbox', { name: 'Kategori (isteğe bağlı)' }) as HTMLInputElement;
    const description = scope.getByRole('textbox', { name: 'Fiş açıklaması (isteğe bağlı)' }) as HTMLInputElement;
    const catchUp = scope.getByRole('switch') as HTMLInputElement;
    expect(period.required && document.activeElement === period).toBe(true);
    expect([period.value, category.value, description.value, catchUp.checked]).toEqual(['', '', '', false]);
    expect(category.maxLength).toBe(80);
    expect(description.maxLength).toBe(200);
    expect(catchUp.getAttribute('aria-describedby')).toBeTruthy();
    expect(scope.queryByRole('button', { name: /kaydet/i })).toBeNull();
    fireEvent.change(period, { target: { value: '01.11.2026' } });
    fireEvent.change(category, { target: { value: 'Makineler' } });
    fireEvent.click(catchUp);
    const url = '/api/fixed-assets/depreciation-runs/preview';
    await waitFor(() => expect(harness.gets(url).some(call => {
      const params = new URLSearchParams(call.url.split('?')[1]);
      return params.get('through') === '2026-11-01' && params.get('category') === 'Makineler' && params.get('catchUp') === 'true';
    })).toBe(true), T);
    const previews = harness.gets(url).length;
    fireEvent.change(description, { target: { value: 'QA fiş açıklaması' } });
    await harness.settle();
    expect(harness.gets(url)).toHaveLength(previews);
    fireEvent.keyDown(description, { key: 's', ctrlKey: true });
    fireEvent.click(within(modal.querySelector('footer')!).getByRole('button', { name: 'Kapat' }));
    expect(screen.queryByRole('dialog', { name: 'Amortisman parametreleri' })).toBeNull();
    expect(harness.writes()).toEqual([]);
  });

  it('does not replace a saved company parameter layout', async () => {
    const custom = structuredClone(harness.standard.definition);
    custom.components.find(component => component.id === 'kategori')!.props!.label = 'Firma grubu';
    harness.setup(respond(true), { publishedOverride: custom });
    const modal = await openParameters();
    expect(modal.classList.contains('tenant-page-dialog--depreciation-parameters')).toBe(false);
    expect(within(modal).getByRole('textbox', { name: 'Firma grubu' })).toBeTruthy();
    expect(harness.writes()).toEqual([]);
  });

  it('leaves a different published preview table as saved', async () => {
    const custom = structuredClone(harness.standard.definition);
    custom.components.find(component => component.id === 'kaydedilecekTablo')!.props!.pageSize = 10;
    harness.setup(respond(false), { publishedOverride: custom });
    const empty = await screen.findByText(emptyText, {}, T);
    expect(empty.closest('.advanced-grid')?.querySelector('.advanced-grid-footer')?.hasAttribute('hidden')).toBe(false);
    expect(harness.writes()).toEqual([]);
  });
});
