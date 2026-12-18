import { listRowAction, openListRowMenu } from './listRowMenu';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { ActionBar } from '../action-bar/ActionBar';
import { ActionBarSlotProvider } from '../action-bar/ActionBarSlot';
import { CommandProvider } from '../commands/CommandProvider';
import { ConfirmDialogHost } from '../confirmDialog';
import { KeepAliveViews } from '../WorkspaceComponents';
import TenantCustomPage from '../TenantCustomPage';
import catalog from './fixedAssetCategoriesOperations.fixture.json';

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));
vi.mock('xlsx', async (original) => ({ ...(await original<typeof import('xlsx')>()), writeFileXLSX: vi.fn() }));

const KEY = 'fixed-asset-categories';
const standard = JSON.parse(readFileSync(resolve(process.cwd(), `../../src/Hosts/AIERP.Api/SystemPages/Standards/${KEY}.json`), 'utf8')) as {
  title: string; stage: string; version: number;
  definition: { components: { id: string; props: Record<string, unknown> }[]; queries: { id: string; operation: string; parameters: { name: string }[] }[] };
};
const LINKED = 'eeeeeeee-0000-0000-0000-000000000001';
const UNUSED = 'eeeeeeee-0000-0000-0000-000000000002';
const ROW_VERSION = 'AQIDBAUGBwg=';
const row = (id: string, code: string, name: string, assetCount: number) =>
  ({ id, code, name, assetCount, isActive: true, defaultUsefulLifeMonths: 60, defaultResidualPercent: 0, rowVersion: ROW_VERSION });
type Row = ReturnType<typeof row>;

let rows: Row[];
const findRow = (name: string) => screen.findByRole('row', { name: new RegExp(name) });
const jwt = (role: string) => `x.${btoa(JSON.stringify({ sub: 'u1', role, tenant_id: 't1' })).replace(/=+$/, '')}.y`;

function setup(role = 'TenantAdmin', title = standard.title, source: 'standard' | 'override' = 'standard') {
  api.mockImplementation(async (endpoint: string, _token: string, init?: RequestInit) => {
    if (endpoint === `/api/system-pages/${KEY}/published`) return {
      id: 'sp', code: `@${KEY}`, name: title, description: null, revision: 2, forms: [],
      rights: { view: true, insert: true, update: true, delete: true }, screenKey: KEY, source,
      standardVersion: standard.version, definitionJson: JSON.stringify(standard.definition),
    };
    if (endpoint === '/api/custom-pages/erp-operations') return {
      operations: catalog.operations.map((operation) => ({ ...operation, allowed: role === 'TenantAdmin' || operation.kind === 'read' })),
    };
    const method = init?.method ?? 'GET';
    if (method === 'GET' && endpoint === '/api/fixed-assets/categories') return rows;
    if (method === 'DELETE' && endpoint.split('?')[0] === `/api/fixed-assets/categories/${UNUSED}`) {
      rows = rows.filter((item) => item.id !== UNUSED);
      return undefined;
    }
    throw new Error(`unexpected ${method} ${endpoint}`);
  });
  return render(
    <CommandProvider>
      <ActionBarSlotProvider breadcrumb={<nav aria-label="Konum">Duran Varlıklar › Kategoriler</nav>}>
        <ActionBar locale="tr" />
        <KeepAliveViews activeKey="v" openKeys={['v']}>
          <TenantCustomPage token={jwt(role)} systemScreenKey={KEY} onOpenLegacy={() => {}} />
        </KeepAliveViews>
      </ActionBarSlotProvider>
      <ConfirmDialogHost />
    </CommandProvider>,
  );
}
const deletions = () => api.mock.calls.filter(([, , init]) => init?.method === 'DELETE');

beforeEach(() => {
  api.mockReset();
  vi.mocked(XLSX.writeFileXLSX).mockClear();
  localStorage.clear();
  rows = [row(LINKED, 'MAK', 'Üretim Makinesi', 1), row(UNUSED, 'BOS', 'Boş kategori', 0)];
});
afterEach(() => {
  const dialog = screen.queryByRole('alertdialog');
  if (dialog) fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));
  cleanup();
});

describe('Duran varlık kategorileri standart tanımı', () => {
  it('refreshes the category grid using its existing read without writes', async () => {
    setup();
    await screen.findByText('Üretim Makinesi');
    const reads = () => api.mock.calls.filter(([url]) => url === '/api/fixed-assets/categories');
    const count = reads().length;
    fireEvent.click(screen.getByRole('button', {name: 'Yenile'}));
    await waitFor(() => expect(reads()).toHaveLength(count + 1));
    expect(api.mock.calls.every(([, , init]) => !init?.method || init.method === 'GET')).toBe(true);
  });

  it('keeps category actions in one row menu; codes are immutable and updates bind the row version', () => {
    const names = new Set(catalog.operations.map((x) => x.name));
    expect(standard.stage).toBe('preview');
    expect(standard.title).toBe('Duran Varlık Kategorileri');
    expect(standard.version).toBe(2);
    expect(standard.definition.queries.map((q) => q.operation).filter((n) => !names.has(n))).toEqual([]);
    const byId = Object.fromEntries(standard.definition.components.map((x) => [x.id, x]));
    expect(byId.liste.props).toMatchObject({ rowActions: ['duzenle', 'pasiflestir', 'kategoriSil'], showGridSearch: false });
    expect(byId.duzenleKod.props).toMatchObject({ readOnly: true, defaultValue: '{{liste.seciliSatir.code}}' });
    expect(byId.duzenle.props.disabledReason).toBeTruthy();
    expect(byId.pasiflestir.props).toMatchObject({ confirmEnabled: true, visibleWhen: 'liste.seciliSatir.isActive == true' });
    expect(standard.definition.queries.find((q) => q.id === 'guncelle')?.parameters.map((x) => x.name)).toContain('rowVersion');
  });

  it.each([
    ['standard', 'Duran Varlık Kategorileri', 'Duran Varlık Kategorileri'],
    ['override', 'Duran varlık kategorileri', 'Duran Varlık Kategorileri'],
    ['override', 'Firma Duran Varlık Sınıfları', 'Firma Duran Varlık Sınıfları'],
  ] as const)('renders the expected %s heading without changing intentional titles', async (source, title, expected) => {
    setup('TenantAdmin', title, source);
    expect(await screen.findByRole('heading', { name: expected, level: 1 })).toBeTruthy();
  });

  it('shows one grid Excel action, keeps the plus add button and exports only filtered grid rows', async () => {
    setup();
    await findRow('Üretim Makinesi');
    const toolbar = document.querySelector<HTMLElement>('.list-workspace-results > .list-workspace-commands')!;
    const excel = await within(toolbar).findByRole('button', { name: 'Excel' });
    expect(screen.getAllByRole('button', { name: 'Excel' })).toEqual([excel]);
    const add = within(toolbar).getByRole('button', { name: 'Yeni kategori' });
    expect(add.querySelector('svg.lucide-plus')).not.toBeNull();
    expect(add.compareDocumentPosition(excel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(add);
    const dialog = await screen.findByRole('dialog', { name: 'Yeni kategori' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kapat' }));
    expect(screen.queryByRole('dialog', { name: 'Yeni kategori' })).toBeNull();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Listede ara' }), { target: { value: 'MAK' } });
    await waitFor(() => expect(screen.queryByRole('row', { name: /Boş kategori/ })).toBeNull());
    fireEvent.click(excel);
    await waitFor(() => expect(XLSX.writeFileXLSX).toHaveBeenCalledOnce(), { timeout: 10000 });
    const [book, filename] = vi.mocked(XLSX.writeFileXLSX).mock.calls[0];
    expect(filename).toMatch(/\.xlsx$/);
    const file = XLSX.read(XLSX.write(book, { type: 'array', bookType: 'xlsx' }), { type: 'array' });
    const table = XLSX.utils.sheet_to_json<string[]>(file.Sheets[file.SheetNames[0]], { header: 1 });
    expect(table).toHaveLength(2);
    expect(table[0].slice(0, 2)).toEqual(['Kod', 'Ad']);
    expect(table[1].slice(0, 2)).toEqual(['MAK', 'Üretim Makinesi']);
    expect(api.mock.calls.some(([, , init]) => init?.method && init.method !== 'GET')).toBe(false);

    fireEvent.change(screen.getByRole('searchbox', { name: 'Listede ara' }), { target: { value: 'EŞLEŞME-YOK' } });
    await waitFor(() => expect((excel as HTMLButtonElement).disabled).toBe(true));
    fireEvent.click(excel);
    expect(XLSX.writeFileXLSX).toHaveBeenCalledOnce();
  });

  it('protects linked categories and only deletes the confirmed unused row, then refreshes the list', async () => {
    setup();
    const linked = await findRow('Üretim Makinesi');
    const unused = await findRow('Boş kategori');
    const blocked = listRowAction(linked, /^Sil$/) as HTMLButtonElement;
    expect(blocked.disabled || blocked.getAttribute('aria-disabled') === 'true').toBe(true);
    expect(listRowAction(linked, 'Pasifleştir')).toBeTruthy();
    fireEvent.click(blocked);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(deletions()).toHaveLength(0);

    const remove = listRowAction(unused, /^Sil$/);
    fireEvent.click(remove);
    const firstConfirm = await screen.findByRole('alertdialog');
    expect(firstConfirm.textContent).toContain('“Boş kategori” (BOS)');
    expect(deletions()).toHaveLength(0);
    fireEvent.click(within(firstConfirm).getByRole('button', { name: 'Vazgeç' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(deletions()).toHaveLength(0);

    fireEvent.click(listRowAction(unused, /^Sil$/));
    const confirm = await screen.findByRole('alertdialog');
    fireEvent.click(within(confirm).getByRole('button', { name: /^(Sil|Onayla)$/ }));
    await waitFor(() => expect(screen.queryByRole('row', { name: /Boş kategori/ })).toBeNull());
    expect(await findRow('Üretim Makinesi')).toBeTruthy();
    expect(deletions()).toHaveLength(1);
    const path = new URL(String(deletions()[0][0]), 'https://example.invalid');
    expect(path.pathname).toBe(`/api/fixed-assets/categories/${UNUSED}`);
    expect(path.searchParams.get('rowVersion')).toBe(ROW_VERSION);
  });

  it('does not enable deletion for a regular tenant user', async () => {
    setup('TenantUser');
    const unused = await findRow('Boş kategori');
    expect((screen.getByRole('button', { name: 'Yeni kategori' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: /^Excel$/ }) as HTMLButtonElement).disabled).toBe(false);
    const trigger = within(unused).queryByRole('button', { name: 'Satır işlemleri' });
    const remove = (trigger ? openListRowMenu(unused).queryByRole('menuitem', { name: /^Sil$/ }) : null) as HTMLButtonElement | null;
    expect(!remove || remove.disabled || remove.getAttribute('aria-disabled') === 'true').toBe(true);
    if (remove) fireEvent.click(remove);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(deletions()).toHaveLength(0);
  });
});
