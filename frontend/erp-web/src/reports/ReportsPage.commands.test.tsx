import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { ActionBarSlotProvider } from '../action-bar/ActionBarSlot';
import { commandReason } from '../action-bar/commandReason';
import { CommandProvider } from '../commands/CommandProvider';
import { ConfirmDialogHost } from '../confirmDialog';
import ReportsPage from '../ReportsPage';
import { KeepAliveViews } from '../WorkspaceComponents';

const catalog = [
  {
    code: 'customers',
    label: 'Cari hesaplar',
    columns: [
      { code: 'code', label: 'Cari kodu', dataType: 'text' },
      { code: 'name', label: 'Cari adı', dataType: 'text' },
    ],
    aggregates: [{ code: 'count', label: 'Kayıt sayısı' }],
  },
  { code: 'customSql', label: 'SQL sorgusu', columns: [], aggregates: [] },
];
const savedReport = {
  id: 'r1',
  name: 'Aktif cariler',
  source: 'customers',
  kind: 'Report',
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
  definitionRevision: 1,
  definition: { source: 'customers', columns: ['code', 'name'], filters: [], sortBy: 'code', descending: false, page: 1, pageSize: 50 },
};
const runResult = { source: 'customers', columns: [], rows: [{ code: 'C1', name: 'Ali' }], page: 1, pageSize: 50, totalCount: 1 };

let calls: { url: string; method: string }[] = [];

function respond(body: unknown, status = 200) {
  return Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
}

beforeEach(() => {
  calls = [];
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  }
  // The result grid measures its rows.
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({ url, method });
    if (url === '/api/reports/catalog') return respond(catalog);
    if (url.startsWith('/api/reports/?kind=')) return respond(url.endsWith('List') ? [{ ...savedReport, name: 'Aktif cari listesi', kind: 'List' }] : [savedReport]);
    if (url === '/api/reports/companies') return respond([]);
    if (url === '/api/reports/sql-schema') return respond([
      { schema: 'dbo', name: 'CustomerAccounts', columns: [{ name: 'Code', dataType: 'text' }] },
      { schema: 'dbo', name: 'SalesInvoices', columns: [{ name: 'Code', dataType: 'text' }, { name: 'Total]', dataType: 'decimal' }] },
    ]);
    if (url.endsWith('/history')) return respond([{ id: 'rev1', revision: 1, createdAt: savedReport.createdAt }]);
    if (url.endsWith('/run')) return respond(runResult);
    if (url === '/api/reports/' && method === 'POST') return respond({ ...savedReport, id: 'r2', name: 'Yeni rapor' });
    return respond(null, 204);
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(role = 'TenantAdmin', onNavigate = vi.fn(), mode: 'report' | 'list' = 'report') {
  render(
    <CommandProvider>
      <ActionBarSlotProvider breadcrumb={<nav aria-label="crumb">Ana Sayfa</nav>}>
        <ActionBar locale="tr" />
        <KeepAliveViews activeKey="reports" openKeys={['reports']}>
          <ReportsPage token="t" role={role} onNavigate={onNavigate} mode={mode} />
        </KeepAliveViews>
        <ConfirmDialogHost />
      </ActionBarSlotProvider>
    </CommandProvider>,
  );
  return { onNavigate };
}

const bar = () => screen.getByRole('toolbar', { name: 'İşlemler çubuğu' });
const button = (id: string) => bar().querySelector<HTMLElement>(`[data-command="${id}"]`)!;
const isDisabled = (el: HTMLElement) => el.getAttribute('aria-disabled') === 'true';
const loaded = () => waitFor(() => expect(screen.getByText(/1 kayıtlı rapor/)).toBeTruthy());

describe('ReportsPage action bar', () => {
  it('previews an authorized SQL table without insertion or execution, then inserts only the exact field identifier', async () => {
    setup('TenantDeveloper');
    await loaded();
    fireEvent.change(screen.getByLabelText('Veri kaynağı'), { target: { value: 'customSql' } });
    const editor = screen.getByLabelText<HTMLTextAreaElement>('SQL sorgusu (salt okunur SELECT)');
    fireEvent.change(editor, { target: { value: 'SELECT hello FROM x' } });
    editor.setSelectionRange(7, 12);
    const opener = screen.getByRole('button', { name: /Tablo ve alanları görüntüle/ });
    fireEvent.click(opener);
    const modal = screen.getByRole('dialog', { name: 'Tablo ve alanlar' });
    const search = within(modal).getByRole('searchbox', { name: 'Tablo veya alan ara' });
    expect(document.activeElement).toBe(search);
    fireEvent.click(within(modal).getByRole('button', { name: /SalesInvoices/ }));
    expect(editor.value).toBe('SELECT hello FROM x');
    expect(within(modal).getByRole('table', { name: 'SalesInvoices alanları' })).toBeTruthy();
    fireEvent.keyDown(search, { key: 'F9' });
    expect(calls.some(call => call.url.endsWith('/run'))).toBe(false);
    fireEvent.change(search, { target: { value: 'decimal' } });
    expect(within(modal).getByText('Eşleşen tablo veya alan yok.')).toBeTruthy();
    fireEvent.change(search, { target: { value: 'Total]' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Total] alanını ekle' }));
    expect(screen.queryByRole('dialog', { name: 'Tablo ve alanlar' })).toBeNull();
    expect(editor.value).toBe('SELECT [Total]]] FROM x');
    await waitFor(() => expect(document.activeElement).toBe(editor));
    expect(editor.selectionStart).toBe('SELECT [Total]]]'.length);
    expect(calls.every(call => call.method === 'GET')).toBe(true);
  });

  it('returns keyboard focus on dismissal; unauthorized report viewers cannot open the selector', async () => {
    setup();
    await loaded();
    fireEvent.change(screen.getByLabelText('Veri kaynağı'), { target: { value: 'customSql' } });
    const opener = screen.getByRole('button', { name: /Tablo ve alanları görüntüle/ });
    fireEvent.click(opener);
    const modal = screen.getByRole('dialog', { name: 'Tablo ve alanlar' });
    const first = within(modal).getByRole('button', { name: /CustomerAccounts/ });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(within(modal).getByRole('button', { name: /SalesInvoices/ }));
    fireEvent(modal, new Event('cancel', { cancelable: true }));
    expect(document.activeElement).toBe(opener);
    fireEvent.click(opener);
    const reopened = screen.getByRole('dialog', { name: 'Tablo ve alanlar' });
    fireEvent.click(within(reopened).getByRole('button', { name: 'Tabloyu ekle' }));
    expect(screen.getByLabelText<HTMLTextAreaElement>('SQL sorgusu (salt okunur SELECT)').value).toBe('[dbo].[CustomerAccounts]');
    cleanup();
    setup('TenantUser');
    await loaded();
    fireEvent.change(screen.getByLabelText('Veri kaynağı'), { target: { value: 'customSql' } });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Tablo ve alanları görüntüle/ }).disabled).toBe(true);
    expect(screen.queryByRole('dialog', { name: 'Tablo ve alanlar' })).toBeNull();
    expect(calls.every(call => call.method === 'GET')).toBe(true);
  });

  it('sits under the report title and the header no longer repeats the commands', async () => {
    setup();
    await loaded();
    const slot = document.querySelector('[data-nx-action-bar-slot]')!;
    expect(slot.contains(bar())).toBe(true);
    expect(document.querySelector('.report-topbar')!.querySelectorAll('button')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Kayıtlı raporlar' })).toBeTruthy();
    const identity = screen.getByRole('group', { name: 'Rapor tanımı' });
    expect(within(identity).getByLabelText('Rapor adı')).toBeTruthy();
    expect(within(identity).getByLabelText('Veri kaynağı')).toBeTruthy();
    expect(within(identity).getByLabelText('Hazır şablon')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hazır raporlar' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /CSV indir/ })).toBeNull();
  });

  it('Kaydet explains why it is disabled, then saves the report', async () => {
    setup();
    await loaded();
    expect(isDisabled(button('save'))).toBe(true);
    await waitFor(() => expect(commandReason(button('save'))).toBe('Önce rapor adını girin'));
    fireEvent.change(screen.getByPlaceholderText(/Aktif müşteriler/), { target: { value: 'Yeni rapor' } });
    await waitFor(() => expect(isDisabled(button('save'))).toBe(false));
    fireEvent.click(button('save'));
    await waitFor(() => expect(calls.some((c) => c.url === '/api/reports/' && c.method === 'POST')).toBe(true));
  });

  it('uses a single main run button, keeps İşlemler, F5 and F9, and guards export until a result', async () => {
    setup();
    await loaded();
    // The page may still be loading ("Yükleniyor…") right after the saved-report count shows.
    await waitFor(() => expect(commandReason(button('export'))).toBe('Önce raporu çalıştırın'));
    fireEvent.click(screen.getByRole('button', { name: 'Çalıştır' }));
    await waitFor(() => expect(calls.filter((c) => c.url === '/api/reports/run')).toHaveLength(1));
    await waitFor(() => expect(isDisabled(button('export'))).toBe(false));
    fireEvent.click(button('more'));
    fireEvent.click(screen.getByRole('menuitem', { name: /Raporu çalıştır/ }));
    await waitFor(() => expect(calls.filter((c) => c.url === '/api/reports/run')).toHaveLength(2));
    await waitFor(() => expect(isDisabled(button('refresh'))).toBe(false));
    fireEvent.keyDown(document.body, { key: 'F5' });
    await waitFor(() => expect(calls.filter((c) => c.url === '/api/reports/run')).toHaveLength(3));
    await waitFor(() => expect(isDisabled(button('refresh'))).toBe(false));
    act(() => {
      fireEvent.keyDown(window, { key: 'F9' });
    });
    await waitFor(() => expect(calls.filter((c) => c.url === '/api/reports/run')).toHaveLength(4));
  });

  it('Sil works on the opened saved report and stays admin-only', async () => {
    setup();
    await loaded();
    await waitFor(() => expect(commandReason(button('delete'))).toBe('Önce kayıtlı bir rapor açın'));
    fireEvent.click(screen.getByRole('button', { name: 'Kayıtlı raporlar' }));
    const drawer = screen.getByRole('dialog', { name: /Kayıtlı raporlar/ });
    fireEvent.click(within(drawer).getByRole('button', { name: /^Aktif cariler/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(isDisabled(button('delete'))).toBe(false));
    expect(isDisabled(button('print'))).toBe(true);
    expect(isDisabled(button('open'))).toBe(true);
  });

  it('keeps saved reports on demand and returns focus without executing on Escape or F9', async () => {
    setup();
    await loaded();
    const trigger = screen.getByRole('button', { name: 'Kayıtlı raporlar' });
    expect(screen.queryByRole('complementary', { name: /Kayıtlı raporlar/ })).toBeNull();
    expect(screen.queryByText('Aktif cariler')).toBeNull();
    fireEvent.click(trigger);
    const drawer = screen.getByRole('dialog', { name: /Kayıtlı raporlar/ });
    const close = within(drawer).getByRole('button', { name: 'Kapat' });
    expect(document.activeElement).toBe(close);
    expect(within(drawer).getByRole('button', { name: /^Aktif cariler/ })).toBeTruthy();
    fireEvent.keyDown(close, { key: 'F9' });
    expect(calls.every(call => call.method === 'GET')).toBe(true);
    fireEvent(drawer, new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('keeps saved revision access and uses the existing admin confirmation without attaching a second modal', async () => {
    setup();
    await loaded();
    const trigger = screen.getByRole('button', { name: 'Kayıtlı raporlar' });
    fireEvent.click(trigger);
    fireEvent.click(within(screen.getByRole('dialog', { name: /Kayıtlı raporlar/ })).getByRole('button', { name: /^Aktif cariler/ }));
    await waitFor(() => expect(calls.some(call => call.url.endsWith('/r1/run'))).toBe(true));
    await waitFor(() => expect(isDisabled(button('delete'))).toBe(false));
    fireEvent.click(trigger);
    const drawer = screen.getByRole('dialog', { name: /Kayıtlı raporlar/ });
    expect(within(drawer).getByRole('heading', { name: /Tanım geçmişi/ })).toBeTruthy();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Raporu sil: Aktif cariler' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const confirmation = await screen.findByRole('alertdialog');
    expect(calls.some(call => call.method === 'DELETE')).toBe(false);
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Vazgeç' }));
    expect(calls.some(call => call.method === 'DELETE')).toBe(false);
  });

  it('keeps dynamic list controls and the saved-list pane in place', async () => {
    setup('TenantAdmin', vi.fn(), 'list');
    await screen.findByRole('button', { name: /^Aktif cari listesi/ });
    expect(screen.getByRole('complementary', { name: /Kayıtlı listeler/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Kayıtlı raporlar' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Rapor tanımı' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Listeyi görüntüle' })).toBeTruthy();
    expect(isDisabled(button('open'))).toBe(true);
  });

  it('a developer cannot delete; AI ile keşfet is in İşlemler', async () => {
    const { onNavigate } = setup('TenantDeveloper');
    await loaded();
    await waitFor(() => expect(commandReason(button('delete'))).toBe('Silmek için yönetici yetkisi gerekir'));
    fireEvent.click(button('more'));
    fireEvent.click(screen.getByRole('menuitem', { name: /AI ile keşfet/ }));
    expect(onNavigate).toHaveBeenCalledWith('erp-assistant');
  });

  it('a viewer cannot start or save a design', async () => {
    setup('Viewer');
    await loaded();
    await waitFor(() => expect(commandReason(button('new'))).toBe('Rapor tasarlama yetkiniz yok'));
    await waitFor(() => expect(commandReason(button('save'))).toBe('Rapor tasarlama yetkiniz yok'));
  });
});
