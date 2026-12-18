import { chooseListFilter, listRowAction, openListRowMenu } from './listRowMenu';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { ActionBarSlotProvider } from '../action-bar/ActionBarSlot';
import { CommandProvider } from '../commands/CommandProvider';
import { ConfirmDialogHost } from '../confirmDialog';
import { KeepAliveViews } from '../WorkspaceComponents';
import TenantCustomPage from '../TenantCustomPage';
import catalog from './inventoryCategoriesOperations.fixture.json';

// Kategoriler standart tanımı (inventory-categories.json, taslak 25 · 2): Yeni kategori penceresi, Pasife al ve Etkinleştir satır
// eylemleri. Kalıcı silme ve pasife alma ayrı işlemlerdir.

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));

type Definition = { schemaVersion: number; components: { id: string; type: string; props?: Record<string, unknown> }[]; queries: { id: string; operation: string }[] };
const KEY = 'inventory-categories';
const standard = JSON.parse(readFileSync(resolve(process.cwd(), `../../src/Hosts/AIERP.Api/SystemPages/Standards/${KEY}.json`), 'utf8')) as
  { title: string; version: number; definition: Definition };

const K1 = 'aaaaaaaa-0000-0000-0000-000000000001';
const K2 = 'aaaaaaaa-0000-0000-0000-000000000002';
const K3 = 'aaaaaaaa-0000-0000-0000-000000000003';
const jwt = (role: string) => `x.${btoa(JSON.stringify({ sub: 'u1', role, tenant_id: 't1' })).replace(/=+$/, '')}.y`;
const category = (id: string, name: string, isActive = true, parentCategoryId: string | null = null) => ({ id, name, isActive, parentCategoryId, createdAt: '2026-11-12T08:00:00Z', canDelete: id !== K1 });

type Call = { url: string; method: string; body?: string };
let calls: Call[] = [];
let rows = [category(K1, 'Hammadde'), category(K2, 'Yarı mamul'), category(K3, 'Ambalaj', false)];
let readFailure = false;

function respond(url: string, method: string, body?: string): unknown {
  const [path] = url.split('?');
  if (method === 'GET' && path === '/api/stock/categories') {
    if (readFailure) throw new Error('Sentetik okuma hatası');
    return rows;
  }
  if (method === 'POST' && path === '/api/stock/categories') {
    const name = String((JSON.parse(body ?? '{}') as { name?: unknown }).name);
    const existing = rows.find((row) => row.name === name);
    return existing ? { ...existing, isActive: true } : category('aaaaaaaa-0000-0000-0000-0000000000aa', name);
  }
  if (method === 'PUT' && /^\/api\/stock\/categories\/[^/]+\/parent$/.test(path)) {
    const id = path.split('/')[4];
    const parentCategoryId = (JSON.parse(body ?? '{}') as { parentCategoryId: string | null }).parentCategoryId;
    rows = rows.map((row) => row.id === id ? { ...row, parentCategoryId } : row);
    return rows.find((row) => row.id === id);
  }
  if (method === 'DELETE' && /^\/api\/stock\/categories\/[^/]+\/permanent$/.test(path)) {
    rows = rows.filter((row) => row.id !== path.split('/')[4]);
    return null;
  }
  if (method === 'DELETE' && /^\/api\/stock\/categories\/[^/]+$/.test(path)) return null;
  throw new Error(`unexpected ${method} ${url}`);
}

function setup(role = 'TenantAdmin', source = 'standard') {
  api.mockImplementation(async (endpoint: string, _token: string, init?: RequestInit) => {
    if (endpoint === `/api/system-pages/${KEY}/published`) {
      return { id: 'sp', code: `@${KEY}`, name: standard.title, description: null, revision: 1, forms: [], rights: { view: true, insert: true, update: true, delete: true },
        screenKey: KEY, source, standardVersion: standard.version, definitionJson: JSON.stringify(standard.definition) };
    }
    if (endpoint === '/api/custom-pages/erp-operations') {
      // The catalog folds the TenantAdmin-only handlers into "allowed".
      return { operations: catalog.operations.map((operation) => ({ ...operation, allowed: role === 'TenantAdmin' || operation.kind === 'read' })) };
    }
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? init.body : undefined;
    calls.push({ url: endpoint, method, body });
    return respond(endpoint, method, body);
  });
  return render(
    <CommandProvider>
      <ActionBarSlotProvider breadcrumb={<nav aria-label="Konum">Ana Sayfa › Kategoriler</nav>}>
        <ActionBar locale="tr" />
        <KeepAliveViews activeKey="v" openKeys={['v']}><TenantCustomPage systemScreenKey={KEY} token={jwt(role)} onOpenLegacy={() => {}} /></KeepAliveViews>
      </ActionBarSlotProvider>
      <ConfirmDialogHost />
    </CommandProvider>,
  );
}

const T = { timeout: 10000 };
const command = (id: string) => screen.getByRole('toolbar', { name: 'İşlemler' }).querySelector<HTMLElement>(`[data-command="${id}"]`)!;
const writes = () => calls.filter((call) => call.method !== 'GET');
const gets = () => calls.filter((call) => call.method === 'GET' && call.url.split('?')[0] === '/api/stock/categories');
const input = (id: string) => document.getElementById(`page-input-${id}`) as HTMLInputElement;
const cell = (text: string) => screen.getByText(text, { selector: '.tenant-page-data-grid td' });
const rowOf = (text: string) => cell(text).closest('tr') as HTMLElement;
const openList = async (role = 'TenantAdmin') => {
  setup(role);
  await screen.findByText('Hammadde', { selector: '.tenant-page-data-grid td' }, T);
};
const confirm = async () => fireEvent.click(within(await screen.findByRole('alertdialog', {}, T)).getByRole('button', { name: 'Onayla' }));

beforeEach(() => {
  calls = []; api.mockReset(); localStorage.clear();
  readFailure = false;
  rows = [category(K1, 'Hammadde'), category(K2, 'Yarı mamul'), category(K3, 'Ambalaj', false)];
});
afterEach(() => {
  for (let open = screen.queryByRole('alertdialog'); open; open = screen.queryByRole('alertdialog')) fireEvent.click(within(open).getAllByRole('button')[0]);
  cleanup();
});

describe('Kategoriler standart tanımı', { timeout: 30000 }, () => {
  it('keeps one working read-only refresh on the empty, failed, populated and tree list', async () => {
    rows = [];
    setup();
    await waitFor(() => expect(gets()).toHaveLength(1), T);
    const refresh = () => screen.getByRole('button', { name: 'Yenile' });
    await screen.findByText('Henüz kategori tanımlanmamış.', {}, T);
    expect(refresh()).toBeTruthy();
    readFailure = true;
    fireEvent.click(refresh());
    await screen.findByText('Sentetik okuma hatası', {}, T);
    expect(refresh().closest('.list-workspace-recovery-refresh')).toBeTruthy();
    readFailure = false;
    rows = [category(K1, 'Hammadde')];
    fireEvent.click(refresh());
    await screen.findByText('Hammadde', { selector: '.tenant-page-data-grid td' }, T);
    expect(refresh().closest('.list-workspace-pager-refresh')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ağaç görünümü' }));
    await screen.findByRole('tree', { name: 'Kategori ağacı' }, T);
    expect(refresh().closest('.nx-category-tree-tools')).toBeTruthy();
    fireEvent.click(refresh());
    await waitFor(() => expect(gets()).toHaveLength(4), T);
    expect(writes()).toEqual([]);
  });

  it('uses only the category operations of the catalog fixture', () => {
    const names = new Set(catalog.operations.map((operation) => operation.name));
    expect(standard.definition.queries.filter((item) => !names.has(item.operation))).toEqual([]);
    expect(standard.version).toBe(3);
  });

  it('lists categories with Etkin / Pasif and filters by Durum', async () => {
    await openList();
    expect(screen.getAllByText('Pasif', { selector: '.tenant-page-data-grid td *' })).toHaveLength(1);
    expect(document.body.textContent).toContain('Yalnızca kullanılmayan');
    expect(command('delete')?.getAttribute('aria-disabled')).toBe('true');
    await chooseListFilter(screen.getByRole('region', { name: 'Süzgeçler' }), 'Durum', 'Pasif');
    await waitFor(() => expect(screen.queryByText('Hammadde', { selector: '.tenant-page-data-grid td' })).toBeNull(), T);
    expect(cell('Ambalaj')).toBeTruthy();
    expect(gets()).toHaveLength(1);
  });

  it('deletes a checked eligible category after confirming its count, not the focused row', async () => {
    await openList();
    fireEvent.click(cell('Hammadde'));
    fireEvent.click(within(rowOf('Yarı mamul')).getByRole('checkbox'));
    fireEvent.click(command('delete'));
    const dialog = await screen.findByRole('alertdialog', {}, T);
    expect(dialog.textContent).toMatch(/Seçilen 1 kayıt/);
    expect(writes()).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sil' }));
    await waitFor(() => expect(writes()).toEqual([{ method: 'DELETE', url: '/api/stock/categories/' + K2 + '/permanent', body: undefined }]), T);
    expect(cell('Hammadde')).toBeTruthy();
  });

  it('blocks deletion if a checked category is in use even when an eligible row is focused', async () => {
    await openList();
    fireEvent.click(cell('Yarı mamul'));
    fireEvent.click(within(rowOf('Hammadde')).getByRole('checkbox'));
    expect(command('delete')?.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(command('delete'));
    expect(writes()).toEqual([]);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('Yeni kategori posts the name from the window and refreshes the list', async () => {
    await openList();
    fireEvent.click(command('new'));
    const dialog = await screen.findByRole('dialog', { name: 'Yeni kategori' }, T);
    fireEvent.change(input('yeniKategoriAdi'), { target: { value: 'Yedek parça' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(writes()).toHaveLength(1), T);
    expect(writes()[0]).toEqual({ method: 'POST', url: '/api/stock/categories', body: '{"name":"Yedek parça","parentCategoryId":null}' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Yeni kategori' })).toBeNull(), T);
    await waitFor(() => expect(gets().length).toBeGreaterThan(1), T);
  });

  it('Pasife al sends the deactivating DELETE for the active row after confirmation; a passive row is re-added by name with Etkinleştir', async () => {
    await openList();
    fireEvent.click(cell('Hammadde'));
    expect(openListRowMenu(rowOf('Hammadde')).queryByRole('menuitem', { name: 'Etkinleştir' })).toBeNull();
    fireEvent.click(listRowAction(rowOf('Hammadde'), 'Pasife al'));
    const dialog = await screen.findByRole('alertdialog', {}, T);
    expect(dialog.textContent).toContain('“Hammadde” pasife alınsın mı?');
    await confirm();
    await waitFor(() => expect(writes()).toHaveLength(1), T);
    expect(writes()[0]).toMatchObject({ method: 'DELETE', url: `/api/stock/categories/${K1}` });

    fireEvent.click(cell('Ambalaj'));
    expect(openListRowMenu(rowOf('Ambalaj')).queryByRole('menuitem', { name: 'Pasife al' })).toBeNull();
    fireEvent.click(listRowAction(rowOf('Ambalaj'), 'Etkinleştir'));
    await confirm();
    await waitFor(() => expect(writes()).toHaveLength(2), T);
    expect(writes()[1]).toEqual({ method: 'POST', url: '/api/stock/categories', body: '{"name":"Ambalaj"}' });
  });

  it('a tenant user sees the list but cannot add, deactivate or reactivate', async () => {
    await openList('TenantUser');
    const add = command('new');
    expect(add === null || add.getAttribute('aria-disabled') === 'true' || (add as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(cell('Hammadde'));
    const row = rowOf('Hammadde');
    const deactivate = within(row).queryByRole('button', { name: 'Satır işlemleri' }) ? openListRowMenu(row).queryByRole('menuitem', { name: 'Pasife al' }) : null;
    if (deactivate) {
      expect(deactivate.getAttribute('aria-disabled') === 'true' || (deactivate as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(deactivate);
    }
    await new Promise((done) => setTimeout(done, 100));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(writes()).toEqual([]);
  });
  it('unmounts the grid and applies the same search to real child categories with their ancestors', async () => {
    rows = [category(K1, 'Hammadde'), category(K2, 'Yarı mamul', true, K1), category(K3, 'Ambalaj')];
    await openList();
    expect(cell('Hammadde')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ağaç görünümü' }));
    const tree = await screen.findByRole('tree', { name: 'Kategori ağacı' });
    expect(screen.queryByRole('button', { name: 'Excel' })).toBeNull();
    expect(document.querySelector('[role="grid"], table, .list-workspace, .list-template-list, .advanced-grid')).toBeNull();
    expect(tree.closest('.nx-category-tree-workspace')).not.toBeNull();
    const actions = screen.getByRole('toolbar', { name: 'İşlemler' });
    expect(actions.closest('.nx-category-tree-tools')).not.toBeNull();
    expect(within(actions).getByRole('button', { name: 'Yeni kategori' })).toBeTruthy();
    const parent = within(tree).getByRole('treeitem', { name: /^Hammadde/ });
    expect(parent.getAttribute('aria-expanded')).toBe('false');
    expect(within(tree).queryByRole('treeitem', { name: 'Yarı mamul' })).toBeNull();
    parent.focus();
    fireEvent.keyDown(parent, { key: 'ArrowRight' });
    expect(parent.getAttribute('aria-expanded')).toBe('true');
    const child = within(tree).getByRole('treeitem', { name: 'Yarı mamul' });
    expect(child.getAttribute('aria-level')).toBe('2');
    fireEvent.keyDown(parent, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(child);
    fireEvent.keyDown(child, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(parent);
    const search = screen.getByRole('searchbox', { name: 'Listede ara' });
    fireEvent.change(search, { target: { value: 'yarı' } });
    expect(within(tree).getByRole('treeitem', { name: /^Hammadde/ }).classList.contains('is-filter-context')).toBe(true);
    expect(within(tree).queryByRole('treeitem', { name: 'Ambalaj' })).toBeNull();
    fireEvent.change(search, { target: { value: '' } });
    fireEvent.keyDown(child, { key: ' ' });
    fireEvent.click(screen.getByRole('button', { name: 'Liste görünümü' }));
    expect(cell('Hammadde')).toBeTruthy();
    expect(document.querySelector('.list-workspace table')).not.toBeNull();
    expect(screen.queryByRole('tree')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ağaç görünümü' }));
    const restored = screen.getByRole('tree');
    expect(within(restored).getByRole('treeitem', { name: /^Hammadde/ }).getAttribute('aria-expanded')).toBe('true');
    expect(within(restored).getByRole('treeitem', { name: 'Yarı mamul' }).getAttribute('aria-selected')).toBe('true');
    expect(gets()).toHaveLength(1);
    expect(writes()).toEqual([]);
  });

  it('edits the parent from an authorized tree row and can move it to the root', async () => {
    rows = [category(K1, 'Hammadde'), category(K2, 'Yarı mamul', true, K1), category(K3, 'Ambalaj')];
    await openList();
    fireEvent.click(screen.getByRole('button', { name: 'Ağaç görünümü' }));
    const parent = screen.getByRole('treeitem', { name: /^Hammadde/ });
    fireEvent.keyDown(parent, { key: 'ArrowRight' });
    const child = screen.getByRole('treeitem', { name: 'Yarı mamul' });
    fireEvent.keyDown(child, { key: ' ' });
    fireEvent.click(screen.getByRole('button', { name: 'Seçili kategori işlemleri' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Üst kategoriyi değiştir' }));
    const dialog = await screen.findByRole('dialog', { name: /Üst kategoriyi değiştir/ }, T);
    const select = within(dialog).getByRole('combobox', { name: 'Üst kategori' }) as HTMLSelectElement;
    expect(select.value).toBe(K1);
    expect(within(select).queryByRole('option', { name: 'Yarı mamul' })).toBeNull();
    fireEvent.change(select, { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(writes()[0]).toEqual({ method: 'PUT', url: `/api/stock/categories/${K2}/parent`, body: '{"parentCategoryId":null}' }), T);
    await waitFor(() => expect(screen.getByRole('treeitem', { name: 'Yarı mamul' }).getAttribute('aria-level')).toBe('1'), T);
  });

  it('does not replace a customized category page with the built-in tree', async () => {
    setup('TenantAdmin', 'override');
    await screen.findByText('Hammadde', { selector: '.tenant-page-data-grid td' }, T);
    expect(screen.queryByRole('button', { name: 'Ağaç görünümü' })).toBeNull();
  });

});
