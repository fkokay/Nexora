import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { CommandProvider } from '../commands/CommandProvider';
import { KeepAliveViews } from '../WorkspaceComponents';
import { ConfirmDialogHost } from '../confirmDialog';
import { CustomerGroupsPage } from '../CustomerGroupsPage';
import { commandReason } from '../action-bar/commandReason';
import { CUSTOMER_GROUPS_CHANGED_EVENT } from './customerGroupsEvents';

// Cari Grupları uses the full-width group list and a shared editor dialog.

type Group = { id: string; code: string; name: string; isActive: boolean };
let groups: Group[] = [];
let conflicts: Record<string, string> = {};
let allowedUpdate = true;

function respond(url: string, init?: RequestInit): Response {
  const path = url.split('?')[0];
  const method = init?.method ?? 'GET';
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  const json = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
  const conflict = conflicts[`${method} ${path}`];
  if (conflict) return json({ error: conflict }, 409);
  if (path === '/api/custom-pages/erp-operations') return json({ operations: [{ name: 'cari.grup.guncelle', allowed: allowedUpdate }] });
  if (path === '/api/customer-groups/' && method === 'POST') {
    const row = { id: 'g-new', code: String(body.code).toUpperCase(), name: body.name, isActive: true };
    groups = [...groups, row];
    return json(row, 201);
  }
  if (path === '/api/customer-groups/') return json(groups);
  const status = path.match(/^\/api\/customer-groups\/([^/]+)\/status$/);
  if (status && method === 'PATCH') {
    const row = { ...groups.find((g) => g.id === status[1])!, isActive: body.isActive };
    groups = groups.map((g) => g.id === row.id ? row : g);
    return json(row);
  }
  const one = path.match(/^\/api\/customer-groups\/([^/]+)$/);
  if (one && method === 'PUT') {
    const row = { ...groups.find((g) => g.id === one[1])!, code: String(body.code).toUpperCase(), name: body.name,
      ...(typeof body.isActive === 'boolean' ? { isActive: body.isActive } : {}) };
    groups = groups.map((g) => (g.id === row.id ? row : g));
    return json(row);
  }
  if (one && method === 'DELETE') {
    groups = groups.filter((g) => g.id !== one[1]);
    return new Response(null, { status: 204 });
  }
  return json({ items: [], page: 1, pageSize: 50, totalCount: 0 });
}

const fetchMock = vi.hoisted(() => vi.fn());
vi.mock('../authApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../authApi')>()),
  authenticatedFetch: fetchMock,
}));

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  if (!HTMLElement.prototype.scrollTo) HTMLElement.prototype.scrollTo = () => {};
  if (!HTMLElement.prototype.scrollIntoView) HTMLElement.prototype.scrollIntoView = () => {};
});
beforeEach(() => {
  conflicts = {};
  allowedUpdate = true;
  groups = [
    { id: 'g1', code: 'BAY', name: 'Bayiler', isActive: true },
    { id: 'g2', code: 'KUR', name: 'Kurumsal müşteriler', isActive: true },
    { id: 'g3', code: 'ESK', name: 'Eski grup', isActive: false },
  ];
  fetchMock.mockImplementation(async (url: string, _token: string, init?: RequestInit) => respond(url, init));
});
afterAll(() => vi.unstubAllGlobals());
afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  sessionStorage.clear();
});

function renderPage() {
  return render(
    <CommandProvider>
      <ActionBar locale="tr" />
      <KeepAliveViews activeKey="v" openKeys={['v']}>
        <CustomerGroupsPage token="t" />
      </KeepAliveViews>
      <ConfirmDialogHost />
    </CommandProvider>,
  );
}

const bar = () => screen.getByRole('toolbar', { name: 'İşlemler çubuğu' });
const command = (id: string) => bar().querySelector<HTMLElement>(`[data-command="${id}"]`);
const enabled = (id: string) => command(id)!.getAttribute('aria-disabled') !== 'true';
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
const listRegion = () => document.querySelector<HTMLElement>('.customer-groups-page .advanced-grid-scroll')!;
const listRows = () => within(listRegion()).getAllByRole('row').slice(1);
const rowOf = (code: string) => listRows().find((row) => row.textContent?.includes(code))!;
const pane = () => screen.getByRole('dialog');
const localButton = (name: string) => within(pane()).getByRole('button', { name }) as HTMLButtonElement;
const field = (label: RegExp) => within(pane()).getByLabelText(label) as HTMLInputElement;
const calls = (method: string, pattern: RegExp) =>
  fetchMock.mock.calls.filter(([url, , init]) => (init?.method ?? 'GET') === method && pattern.test(String(url).split('?')[0]));
const bodyOf = (call: unknown[]) => JSON.parse(String((call[2] as RequestInit).body));
async function click(element: HTMLElement) {
  await act(async () => {
    fireEvent.click(element);
  });
  await settle();
}
async function open(code: string) {
  await act(async () => fireEvent.doubleClick(rowOf(code).querySelector('td:nth-child(2)')!));
  await settle();
}
async function ctrlS() {
  await act(async () => {
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 's', ctrlKey: true });
  });
  await settle();
}

it('uses noninteractive status markers and keeps the labels and ascending/descending sort', async () => {
  renderPage();
  await screen.findByText('Bayiler');
  const active = rowOf('BAY').querySelector('.nx-grid-boolean')!;
  const inactive = rowOf('ESK').querySelector('.nx-grid-boolean')!;
  expect(active.getAttribute('data-value')).toBe('true');
  expect(active.textContent).toBe('Aktif');
  expect(inactive.getAttribute('data-value')).toBe('false');
  expect(inactive.textContent).toBe('Pasif');
  expect(inactive.querySelector('input, button, [tabindex]')).toBeNull();
  expect(inactive.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');

  const header = within(listRegion()).getByRole('columnheader', { name: 'Durum' });
  await click(header);
  expect(header.getAttribute('aria-sort')).toBe('ascending');
  expect(listRows().at(-1)?.textContent).toContain('ESK');
  await click(header);
  expect(header.getAttribute('aria-sort')).toBe('descending');
  expect(listRows()[0].textContent).toContain('ESK');
  await click(inactive as HTMLElement);
  expect(rowOf('ESK').querySelector('.nx-grid-boolean')?.getAttribute('data-value')).toBe('false');
  expect(calls('PUT', /customer-groups/)).toHaveLength(0);
  expect(calls('POST', /customer-groups/)).toHaveLength(0);
});

describe('Cari Grupları definition screen', () => {
  it('places Düzenle next to Yeni and opens exactly one selected row', async () => {
    renderPage();
    await screen.findByText('Bayiler');
    expect(command('new')?.nextElementSibling?.querySelector('[data-command="open"]') ?? command('new')?.nextElementSibling)
      .toBe(command('open'));
    expect(enabled('open')).toBe(false);
    await click(within(rowOf('ESK')).getByRole('checkbox'));
    expect(enabled('open')).toBe(true);
    await click(within(rowOf('BAY')).getByRole('checkbox'));
    expect(enabled('open')).toBe(false);
    await click(within(rowOf('BAY')).getByRole('checkbox'));
    await click(command('open')!);
    expect(field(/^Ad/).value).toBe('Eski grup');
  });

  it('does not allow toolbar, row status, or double click updates when the catalog denies update', async () => {
    allowedUpdate = false;
    renderPage();
    await screen.findByText('Bayiler');
    await click(rowOf('BAY'));
    expect(enabled('open')).toBe(false);
    await open('BAY');
    expect(screen.queryByRole('dialog')).toBeNull();
    await click(within(rowOf('BAY')).getByRole('button', { name: 'Satır işlemleri' }));
    expect(screen.getByRole('menuitem', { name: 'Düzenle' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('menuitem', { name: 'Pasife al' }).hasAttribute('disabled')).toBe(true);
    expect(calls('PATCH', /customer-groups/)).toHaveLength(0);
  });

  it('changes status through the row menu without deleting or renaming the group, with an icon for each action', async () => {
    renderPage();
    await screen.findByText('Bayiler');
    const opener = () => within(rowOf('BAY')).getByRole('button', { name: 'Satır işlemleri' });
    await click(opener());
    const menu = screen.getByRole('menu');
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual(['Düzenle', 'Pasife al', 'Sil']);
    expect(items.every((item) => item.querySelector('svg[aria-hidden="true"]'))).toBe(true);
    await click(within(menu).getByRole('menuitem', { name: 'Pasife al' }));
    expect(calls('PATCH', /customer-groups/)).toHaveLength(0);
    await click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /Pasife al/ }));
    expect(bodyOf(calls('PATCH', /g1\/status$/)[0])).toEqual({ isActive: false });
    expect(within(rowOf('BAY')).getByText('Pasif')).toBeTruthy();
    expect(within(rowOf('BAY')).getByText('Bayiler')).toBeTruthy();
    await click(opener());
    await click(screen.getByRole('menuitem', { name: 'Etkinleştir' }));
    const confirm = screen.getByRole('alertdialog');
    expect(confirm.className).toContain('success');
    await click(within(confirm).getByRole('button', { name: /Etkinleştir/ }));
    expect(bodyOf(calls('PATCH', /g1\/status$/)[1])).toEqual({ isActive: true });
    expect(within(rowOf('BAY')).getByText('Aktif')).toBeTruthy();
    expect(calls('DELETE', /customer-groups/)).toHaveLength(0);
  });

  it('allows changing status on the edit dialog and only sends it after saving', async () => {
    renderPage();
    await screen.findByText('Bayiler');
    await open('ESK');
    const status = within(pane()).getByRole('combobox', { name: 'Durum' }) as HTMLSelectElement;
    expect(status.value).toBe('inactive');
    fireEvent.change(status, { target: { value: 'active' } });
    expect(calls('PUT', /customer-groups/)).toHaveLength(0);
    await click(localButton('Kaydet'));
    expect(bodyOf(calls('PUT', /g3$/)[0])).toEqual({ code: 'ESK', name: 'Eski grup', isActive: true });
    expect(within(rowOf('ESK')).getByText('Aktif')).toBeTruthy();
    expect(calls('PATCH', /customer-groups/)).toHaveLength(0);
  });

  it('lists groups with a fixed action column and only opens the editor after an explicit command', async () => {
    renderPage();
    await settle();
    const headers = within(listRegion()).getAllByRole('columnheader').map((cell) => cell.textContent?.trim());
    expect(headers).toEqual(expect.arrayContaining(['Kod', 'Ad', 'Durum']));
    expect(listRows()).toHaveLength(3);
    expect(within(rowOf('BAY')).getByText('Bayiler')).toBeTruthy();
    expect(within(rowOf('BAY')).getByText('Aktif').getAttribute('data-value')).toBe('true');
    expect(within(rowOf('ESK')).getByText('Pasif').getAttribute('data-value')).toBe('false');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Bir grup seçin ya da F2 ile yeni grup ekleyin.')).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Sayfalama' })).toBeTruthy();
    // The bar of the approved mockup: Yeni and Sil (Kaydet comes with the open form).
    expect(command('new')).toBeTruthy();
    expect(enabled('delete')).toBe(false);
    expect(commandReason(command('delete'))).toBe('Önce bir kayıt seçin');
    expect(command('open')?.textContent).toContain('Düzenle');
    expect(enabled('open')).toBe(false);
    expect(within(listRegion()).getByRole('columnheader', { name: 'İşlemler' }).getAttribute('aria-sort')).toBeNull();
    await click(rowOf('KUR'));
    expect(rowOf('KUR').getAttribute('aria-current')).toBe('true');
    expect(enabled('open')).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(enabled('delete')).toBe(true);
    fireEvent.doubleClick(within(rowOf('KUR')).getByRole('checkbox'));
    fireEvent.doubleClick(within(rowOf('KUR')).getByRole('button', { name: 'Satır işlemleri' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await open('KUR');
    expect(within(pane()).getByText('Yalnızca bu firmada kullanılır.')).toBeTruthy();
    expect(field(/^Kod/).value).toBe('KUR');
    expect(field(/^Ad/).value).toBe('Kurumsal müşteriler');
    expect(localButton('Kaydet').disabled).toBe(true);
    expect(localButton('Kaydet').title).toBe('Kaydedilecek değişiklik yok');
    expect(localButton('Sil').disabled).toBe(false);
  });

  it('Yeni opens an empty form and Kaydet POSTs { code, name }', async () => {
    const changed = vi.fn();
    window.addEventListener(CUSTOMER_GROUPS_CHANGED_EVENT, changed);
    renderPage();
    await settle();
    await click(command('new')!);
    expect(field(/^Kod/).value).toBe('');
    fireEvent.change(field(/^Kod/), { target: { value: 'b2b' } });
    fireEvent.change(field(/^Ad/), { target: { value: 'B2B müşteriler' } });
    expect(field(/^Kod/).value).toBe('B2B');
    field(/^Ad/).focus();
    await ctrlS();
    const posts = calls('POST', /^\/api\/customer-groups\/$/);
    expect(posts).toHaveLength(1);
    expect(bodyOf(posts[0])).toEqual({ code: 'B2B', name: 'B2B müşteriler' });
    expect(rowOf('B2B')).toBeTruthy();
    // The form stays open on the saved group.
    expect(rowOf('B2B').getAttribute('aria-current')).toBe('true');
    expect(field(/^Ad/).value).toBe('B2B müşteriler');
    expect(within(pane()).getByRole('status').textContent).toContain('Cari grubu oluşturuldu.');
    expect(changed).toHaveBeenCalledTimes(1);
    window.removeEventListener(CUSTOMER_GROUPS_CHANGED_EVENT, changed);
  });

  it('keeps Kaydet and Ctrl+S in the create and edit dialog, not in the list toolbar', async () => {
    renderPage();
    await settle();
    const opener = command('new')!;
    opener.focus();
    await click(opener);
    expect(command('save')).toBeNull();
    expect(command('export')).toBeTruthy();
    expect(localButton('Kaydet').disabled).toBe(false);
    fireEvent.change(field(/^Kod/), { target: { value: 'NEW' } });
    fireEvent.change(field(/^Ad/), { target: { value: 'Yeni örnek' } });
    field(/^Ad/).focus();
    await ctrlS();
    expect(calls('POST', /customer-groups/)).toHaveLength(1);
    expect(command('save')).toBeNull();
    expect(localButton('Kaydet').disabled).toBe(true);
    await ctrlS();
    expect(calls('PUT', /customer-groups/)).toHaveLength(0);
    await click(localButton('Kapat'));
    expect(document.activeElement).toBe(opener);
    await open('BAY');
    fireEvent.change(field(/^Ad/), { target: { value: 'Bayiler güncellendi' } });
    field(/^Ad/).focus();
    await ctrlS();
    expect(calls('PUT', /^\/api\/customer-groups\/g1$/)).toHaveLength(1);
    expect(command('save')).toBeNull();
    expect(localButton('Kaydet').disabled).toBe(true);
  });

  it('editing a group PUTs { code, name } to its id', async () => {
    renderPage();
    await settle();
    await open('BAY');
    fireEvent.change(field(/^Ad/), { target: { value: 'Bayi ağı' } });
    expect(within(pane()).getByText('Önceki: Bayiler')).toBeTruthy();
    expect(localButton('Kaydet').disabled).toBe(false);
    expect(localButton('Sil').title).toBe('Önce değişiklikleri kaydedin veya vazgeçin');
    await click(localButton('Kaydet'));
    const puts = calls('PUT', /^\/api\/customer-groups\/g1$/);
    expect(puts).toHaveLength(1);
    expect(bodyOf(puts[0])).toEqual({ code: 'BAY', name: 'Bayi ağı' });
    expect(within(rowOf('BAY')).getByText('Bayi ağı')).toBeTruthy();
    expect(localButton('Kaydet').disabled).toBe(true);
  });

  it('a duplicate code (409) is shown in the form and the changes stay', async () => {
    conflicts['PUT /api/customer-groups/g1'] = 'Bu grup kodu bu firmada zaten kullanılıyor.';
    renderPage();
    await settle();
    await open('BAY');
    fireEvent.change(field(/^Kod/), { target: { value: 'KUR' } });
    await click(localButton('Kaydet'));
    expect(within(pane()).getByText('Bu grup kodu bu firmada zaten kullanılıyor.')).toBeTruthy();
    expect(field(/^Kod/).value).toBe('KUR');
    expect(within(rowOf('BAY')).getByText('Bayiler')).toBeTruthy();
  });

  it('Sil asks first and DELETEs the group; a group in use (409) stays with the reason in the form', async () => {
    renderPage();
    await settle();
    await open('ESK');
    await click(localButton('Sil'));
    let dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('"Eski grup" grubu silinsin mi?');
    // Vazgeç keeps the group.
    await click(within(dialog).getByRole('button', { name: /^Vazgeç/ }));
    expect(calls('DELETE', /customer-groups/)).toHaveLength(0);
    expect(listRows()).toHaveLength(3);

    await click(localButton('Sil'));
    dialog = await screen.findByRole('alertdialog');
    await click(within(dialog).getByRole('button', { name: /^Grubu sil/ }));
    expect(calls('DELETE', /^\/api\/customer-groups\/g3$/)).toHaveLength(1);
    expect(listRows()).toHaveLength(2);
    expect(listRows().some((row) => row.textContent?.includes('ESK'))).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();

    const inUse = 'Bu gruba bağlı cari kartları var. Önce bu kartları başka bir gruba taşıyın veya grup alanını boşaltın.';
    conflicts['DELETE /api/customer-groups/g1'] = inUse;
    await open('BAY');
    await click(localButton('Sil'));
    await click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: /^Grubu sil/ }));
    expect(within(pane()).getByText(inUse)).toBeTruthy();
    expect(rowOf('BAY')).toBeTruthy();
    expect(field(/^Kod/).value).toBe('BAY');
  });

  it('the row menu opens its edit popup and returns focus to that row', async () => {
    renderPage();
    await settle();
    const trigger = within(rowOf('ESK')).getByRole('button', { name: 'Satır işlemleri' });
    await click(trigger);
    await click(screen.getByRole('menuitem', { name: 'Düzenle' }));
    expect(field(/^Kod/).value).toBe('ESK');
    await click(localButton('Kapat'));
    expect(document.activeElement).toBe(trigger);
  });

  it('uses checked rows instead of the focused row and surfaces refused deletions on the list', async () => {
    renderPage();
    await settle();
    await click(rowOf('BAY'));
    await click(within(rowOf('KUR')).getByRole('checkbox'));
    await click(within(rowOf('ESK')).getByRole('checkbox'));
    await click(command('delete')!);
    let confirm = await screen.findByRole('alertdialog');
    expect(confirm.textContent).toContain('Seçilen 2 cari grubu');
    expect(calls('DELETE', /customer-groups/)).toHaveLength(0);
    await click(within(confirm).getByRole('button', { name: /^Vazgeç/ }));
    expect(calls('DELETE', /customer-groups/)).toHaveLength(0);
    conflicts['DELETE /api/customer-groups/g2'] = 'Bu gruba bağlı cari kartlar var.';
    await click(command('delete')!);
    confirm = await screen.findByRole('alertdialog');
    await click(within(confirm).getByRole('button', { name: /^Grupları sil/ }));
    expect(calls('DELETE', /customer-groups/).map(([path]) => path).sort()).toEqual(['/api/customer-groups/g2', '/api/customer-groups/g3']);
    expect(screen.getByRole('alert').textContent).toContain('KUR: Bu gruba bağlı cari kartlar var.');
    expect(rowOf('BAY')).toBeTruthy();
    expect(rowOf('ESK')).toBeUndefined();
  });

  it('uses the compact empty row and keeps the toolbar action available without saving', async () => {
    groups = [];
    renderPage();
    await settle();
    expect(screen.getByText('Veri yok').classList.contains('nx-workspace-empty-cell')).toBe(true);
    const add = command('new')!;
    expect(add).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Sayfalama' })).toBeTruthy();
    expect(screen.getByText('Kayıtları göster 0-0 / Toplam 0')).toBeTruthy();
    add.focus();
    await click(add);
    expect(field(/^Kod/).value).toBe('');
    expect(field(/^Ad/).value).toBe('');
    expect(calls('POST', /customer-groups/)).toHaveLength(0);
  });

  it('does not show the first-group action when a search has no matches', async () => {
    renderPage();
    await settle();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Grup ara' }), { target: { value: 'no-such-group' } });
    expect(screen.getByText(/Aramayla/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Grup ekle' })).toBeNull();
  });

  it('F2 opens the popup and dirty Escape/backdrop require confirmation before closing', async () => {
    renderPage();
    await settle();
    const source = command('new')!;
    source.focus();
    fireEvent.keyDown(source, { key: 'F2' });
    await settle();
    expect(screen.getByRole('dialog', { name: 'Yeni grup' })).toBeTruthy();
    expect(document.activeElement).toBe(field(/^Kod/));
    fireEvent.change(field(/^Kod/), { target: { value: 'demo' } });
    fireEvent.keyDown(field(/^Kod/), { key: 'Escape' });
    await settle();
    const confirm = screen.getByRole('alertdialog');
    expect(confirm.textContent).toContain('Kaydedilmemiş değişiklikler');
    await click(within(confirm).getByRole('button', { name: 'Vazgeç' }));
    expect(field(/^Kod/).value).toBe('DEMO');
    expect(document.activeElement).toBe(field(/^Kod/));
    const backdrop = pane().closest('.tenant-page-dialog-backdrop')!;
    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    await click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Devam' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(source);
    expect(calls('POST', /customer-groups/)).toHaveLength(0);
  });

  it('does not submit missing fields; popup close returns to the empty-state button', async () => {
    groups = [];
    renderPage();
    await settle();
    const add = command('new')!;
    add.focus();
    await click(add);
    await click(localButton('Kaydet'));
    expect(calls('POST', /customer-groups/)).toHaveLength(0);
    await click(localButton('Kapat'));
    expect(document.activeElement).toBe(add);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
