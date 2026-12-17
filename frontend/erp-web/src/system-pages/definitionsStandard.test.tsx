import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import termCatalog from './customerPaymentTermsOperations.fixture.json';
import unitCatalog from './inventoryUnitsOperations.fixture.json';
import vatCatalog from './inventoryVatRatesOperations.fixture.json';
import { T, createHarness } from './purchasingStandardHarness';

// Tanım listeleri (inventory-units, customer-payment-terms, inventory-vat-rates; taslak 32): liste, yeni kayıt penceresi ve
// durum eylemleri; yazma yalnız firma yöneticisinde.

vi.mock('../erpApi', () => ({ api: vi.fn() }));

const unit = { id: 'aaaaaaaa-4444-0000-0000-000000000001', code: 'EA', name: 'Adet', eInvoiceCode: 'C62', decimalPlaces: 0, isActive: true, usageCount: 12 };

describe('Ölçü birimleri standart tanımı', { timeout: 60000 }, () => {
  const h = createHarness('inventory-units', unitCatalog);
  beforeEach(() => h.before());
  afterEach(() => h.after([]));

  const respond = (path: string, method: string): unknown => {
    if (method === 'GET' && path === '/api/stock/units') return [unit];
    if (method === 'POST' && path === '/api/stock/units') return { ...unit, id: 'aaaaaaaa-4444-0000-0000-000000000002', code: 'PKT', name: 'Paket', usageCount: 0 };
    if (method === 'PUT' && path === `/api/stock/units/${unit.id}`) return { ...unit, isActive: false };
    return undefined;
  };

  it('uses only operations from the catalog fixture', () => h.usesOnlyCatalog());

  it('keeps the dialog available on a published override', async () => {
    h.setup(respond, { publishedOverride: h.standard.definition });
    await h.cell('Adet');
    fireEvent.click(h.command('new'));
    await waitFor(() => expect(h.input('yeniCode')).toBeTruthy(), T);
    h.type(h.input('yeniCode'), 'PKT');
    h.type(h.input('yeniName'), 'Paket');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.bodyOf(h.writes()[0])).toMatchObject({ code: 'PKT', name: 'Paket', decimalPlaces: 0 });
  });

  async function unitMenu() {
    const row = await h.row('Adet');
    fireEvent.click(within(row).getByRole('button', { name: 'Satır işlemleri' }));
    return within(await screen.findByRole('menu', {}, T));
  }

  it('keeps applicable record actions in the unit row menu without a preview panel', async () => {
    const { container } = h.setup(respond);
    await h.select('Adet');
    expect(container.querySelector('.list-template-detail')).toBeNull();
    const menu = await unitMenu();
    for (const name of ['Düzenle', 'Stok kartlarını aç', 'Pasifleştir']) expect(menu.getByRole('menuitem', { name })).toBeTruthy();
    expect(menu.queryByRole('menuitem', { name: /^Etkinleştir$/ })).toBeNull();
    expect(menu.queryByRole('menuitem', { name: /^Aç$/ })).toBeNull();
  });

  it('uses the standard status select and resets to all', async () => {
    const spare = { ...unit, id: 'aaaaaaaa-4444-0000-0000-000000000003', code: 'ST', name: 'Pasif birim', isActive: false };
    h.setup((path, method) => path === '/api/stock/units' && method === 'GET' ? [unit, spare] : undefined);
    await h.cell(unit.name);
    await h.cell(spare.name);
    const picker = screen.getByRole('combobox', { name: 'Durum' });
    fireEvent.click(picker);
    fireEvent.click(screen.getByRole('option', { name: 'Etkin' }));
    await waitFor(() => expect(screen.queryByText(spare.name)).toBeNull());
    fireEvent.click(picker);
    fireEvent.click(screen.getByRole('option', { name: 'Pasif' }));
    await h.cell(spare.name);
    expect(screen.queryByText(unit.name)).toBeNull();
    fireEvent.click(within(screen.getByRole('complementary', { name: 'Filtre paneli' })).getByRole('button', { name: 'Sıfırla' }));
    await h.cell(unit.name);
    await h.cell(spare.name);
    expect(h.writes()).toHaveLength(0);
  });

  it('deactivates the selected unit keeping the other fields' , async () => {
    h.setup(respond);
    const menu = await unitMenu();
    fireEvent.click(menu.getByRole('menuitem', { name: 'Pasifleştir' }));
    expect(h.writes()).toEqual([]);
    await h.answer(/Tamam|Evet|Onayla|Pasifleştir/);
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.bodyOf(h.writes()[0])).toMatchObject({ code: 'EA', name: 'Adet', eInvoiceCode: 'C62', decimalPlaces: 0, isActive: false });
  });
});

describe('Ödeme vadeleri standart tanımı', { timeout: 60000 }, () => {
  const h = createHarness('customer-payment-terms', termCatalog);
  beforeEach(() => h.before());
  afterEach(() => h.after([]));

  it('uses only operations from the catalog fixture', () => h.usesOnlyCatalog());

  const used = { id: 'aaaaaaaa-5555-0000-0000-000000000001', code: 'QA30', name: 'Sentetik kullanılan vade', days: 30, isActive: true, usageCount: 4 };
  const spare = { id: 'aaaaaaaa-5555-0000-0000-000000000002', code: 'QA45', name: 'Sentetik kullanılmayan vade', days: 45, isActive: true, usageCount: 0 };
  const termPath = '/api/customers/payment-terms';

  async function action(name: string, rowName: string) {
    const row = await h.row(rowName);
    expect(within(row).queryByRole('button', { name })).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: 'Satır işlemleri' }));
    return within(screen.getByRole('menu')).getByRole('menuitem', { name });
  }

  it('uses the shared docked status select and resets to both states', async () => {
    const dormant = { ...spare, isActive: false };
    h.setup((path, method) => path === termPath && method === 'GET' ? [used, dormant] : undefined);
    await h.cell(used.name);
    await h.cell(dormant.name);
    const picker = screen.getByRole('combobox', { name: 'Durum' });
    expect(picker.textContent).toContain('Tümü');
    fireEvent.click(picker);
    fireEvent.click(screen.getByRole('option', { name: 'Etkin' }));
    await waitFor(() => expect(screen.queryByText(dormant.name)).toBeNull());
    expect(screen.getByText(used.name)).toBeTruthy();
    fireEvent.click(picker);
    fireEvent.click(screen.getByRole('option', { name: 'Pasif' }));
    await h.cell(dormant.name);
    expect(screen.queryByText(used.name)).toBeNull();
    fireEvent.click(within(screen.getByRole('complementary', { name: 'Filtre paneli' })).getByRole('button', { name: 'Sıfırla' }));
    await h.cell(used.name);
    await h.cell(dormant.name);
    expect(picker.textContent).toContain('Tümü');
    expect(h.writes()).toHaveLength(0);
  });

  it('leaves the published firm filter chips and layout untouched', async () => {
    const { container } = h.setup((path, method) => path === termPath && method === 'GET' ? [used, { ...spare, isActive: false }] : undefined,
      { publishedOverride: h.standard.definition });
    await h.cell(used.name);
    expect(container.querySelector('[data-payment-terms-standard], [data-flat-standard-list]')).toBeNull();
    expect(container.querySelector('.workspace-filter-select')).toBeNull();
    expect(within(screen.getByRole('group', { name: 'Durum' })).getByRole('button', { name: 'Tümü' })).toBeTruthy();
  });

  it('keeps edit available by keyboard and double click beside Düzenle, without an Aç label or a code link', async () => {
    const { container } = h.setup((path, method) => path === termPath && method === 'GET' ? [used, spare] : undefined);
    const row = await h.row(spare.name);
    expect(container.querySelector('[data-command="open"]')).toBe(screen.getByRole('button', { name: /^Düzenle$/ }));
    expect(screen.queryByRole('button', { name: /^Aç$/ })).toBeNull();
    const code = within(row).getByText(spare.code);
    expect(code.closest('button, a, [role="button"], [role="link"]')).toBeNull();
    fireEvent.doubleClick(code);
    let dialog = await screen.findByRole('dialog', { name: /QA45/ }, T);
    expect(h.input('duzenleCode').value).toBe(spare.code);
    expect(screen.getAllByRole('button', { name: /^Kaydet$/ })).toEqual([within(dialog).getByRole('button', { name: /^Kaydet$/ })]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));
    fireEvent.keyDown(row, { key: 'Enter' });
    dialog = await screen.findByRole('dialog', { name: /QA45/ }, T);
    expect(h.input('duzenleCode').value).toBe(spare.code);
    expect(h.writes()).toEqual([]);
  });

  it('binds edit to its own row, saves without changing state, and preserves filters', async () => {
    let rows = [used, spare];
    const { container } = h.setup((path, method, _url, body) => {
      if (path === termPath && method === 'GET') return rows;
      if (path === termPath + '/' + spare.id && method === 'PUT') {
        const saved = { ...spare, ...(body as Partial<typeof spare>) };
        rows = [used, saved];
        return saved;
      }
      return undefined;
    });
    await h.select(used.name);
    const filter = screen.getByPlaceholderText('Kod veya ad ara') as HTMLInputElement;
    fireEvent.change(filter, { target: { value: 'QA45' } });
    expect(container.querySelector('[data-payment-terms-standard][data-flat-standard-list="standard-list"]')).toBeTruthy();
    expect(await screen.findByRole('columnheader', { name: 'İşlemler' })).toBeTruthy();
    fireEvent.click(await action('Düzenle', spare.name));
    const dialog = await screen.findByRole('dialog', { name: /QA45/ }, T);
    expect(h.input('duzenleName').value).toBe(spare.name);
    h.type(h.input('duzenleName'), 'Sentetik güncellenmiş vade');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kaydet' }));
    await h.cell('Sentetik güncellenmiş vade');
    expect(h.writes()).toHaveLength(1);
    expect(h.bodyOf(h.writes()[0])).toEqual({ code: spare.code, name: 'Sentetik güncellenmiş vade', days: spare.days, isActive: true });
    expect((screen.getByPlaceholderText('Kod veya ad ara') as HTMLInputElement).value).toBe('QA45');
  });

  it('blocks used-row deletion, confirms deactivation/reactivation, and deletes only the explicit unused synthetic target', async () => {
    let rows = [used, spare];
    h.setup((path, method, _url, body) => {
      if (path === termPath && method === 'GET') return rows;
      if (path === termPath + '/' + used.id && method === 'PUT') {
        const saved = { ...used, ...(body as Partial<typeof used>) };
        rows = [saved, spare];
        return saved;
      }
      if (path === termPath + '/' + spare.id && method === 'DELETE') {
        rows = rows.filter(row => row.id !== spare.id);
        return null;
      }
      return undefined;
    });
    const blocked = await action('Sil', used.name);
    expect(blocked.matches(':disabled')).toBe(true);
    expect(blocked.getAttribute('title')).toMatch(/Kullanılan/);
    fireEvent.click(blocked);
    expect(h.writes()).toEqual([]);
    if (screen.queryByRole('menu')) fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    fireEvent.click(await action('Pasifleştir', used.name));
    expect((await screen.findByRole('alertdialog', {}, T)).textContent).toContain(used.name);
    expect(h.writes()).toEqual([]);
    await h.answer(/Tamam|Evet|Onayla|Pasifleştir/);
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.bodyOf(h.writes()[0])).toEqual({ code: used.code, name: used.name, days: used.days, isActive: false });
    await waitFor(async () => expect(await action('Etkinleştir', used.name)).toBeTruthy(), T);
    const openMenu = screen.queryByRole('menu');
    fireEvent.click(openMenu ? within(openMenu).getByRole('menuitem', { name: 'Etkinleştir' }) : await action('Etkinleştir', used.name));
    await h.answer(/Tamam|Evet|Onayla|Etkinleştir/);
    await waitFor(() => expect(h.writes()).toHaveLength(2), T);
    expect(h.bodyOf(h.writes()[1]).isActive).toBe(true);
    fireEvent.click(await action('Sil', spare.name));
    expect((await screen.findByRole('alertdialog', {}, T)).textContent).toContain(spare.name);
    expect(h.writes()).toHaveLength(2);
    await h.answer(/Tamam|Evet|Onayla|^Sil$/);
    await waitFor(() => expect(h.writes()).toHaveLength(3), T);
    expect(h.writes()[2]).toMatchObject({ method: 'DELETE', url: termPath + '/' + spare.id });
  });


  it('shows Sil in the toolbar, blocks referenced or mixed rows, and confirms the exact checked unused row', async () => {
    let rows = [used, spare];
    h.setup((path, method) => {
      if (path === termPath && method === 'GET') return rows;
      if (path === termPath + '/' + spare.id && method === 'DELETE') {
        rows = rows.filter(row => row.id !== spare.id);
        return null;
      }
      return undefined;
    });
    const usedRow = await h.row(used.name);
    const spareRow = await h.row(spare.name);
    expect(h.command('delete').getAttribute('aria-disabled')).toBe('true');
    await h.select(used.name);
    expect(h.command('delete').getAttribute('aria-disabled')).toBe('true');
    const checked = (row: HTMLElement) => within(row).getByRole('checkbox');
    fireEvent.click(checked(usedRow));
    fireEvent.click(checked(spareRow));
    await waitFor(() => expect(h.command('delete').getAttribute('aria-disabled')).toBe('true'));
    fireEvent.click(h.command('delete'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(h.writes()).toEqual([]);

    fireEvent.click(checked(usedRow));
    await waitFor(() => expect(h.command('delete').getAttribute('aria-disabled')).not.toBe('true'));
    expect(h.command('delete').getAttribute('aria-label')).toBe('Sil, 1 seçili kayıt');
    fireEvent.click(h.command('delete'));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Seçilen 1 kayıt silinsin mi?');
    expect(h.writes()).toEqual([]);
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' })); });
    expect(h.writes()).toEqual([]);

    fireEvent.click(h.command('delete'));
    await screen.findByRole('alertdialog');
    await h.answer(/^Sil$/);
    await waitFor(() => expect(h.writes()).toHaveLength(1));
    expect(h.writes()[0]).toMatchObject({ method: 'DELETE', url: termPath + '/' + spare.id });
  });

  it('lists terms and keeps writes to the company admin', async () => {
    h.setup((path, method) => method === 'GET' && path === '/api/customers/payment-terms'
      ? [{ id: 'aaaaaaaa-5555-0000-0000-000000000001', code: 'V30', name: '30 gün', days: 30, isActive: true, usageCount: 4 }] : undefined,
    { role: 'TenantUser' });
    await h.cell('30 gün');
    expect(h.command('new').getAttribute('aria-disabled')).toBe('true');
    expect(h.command('delete').getAttribute('aria-disabled')).toBe('true');
    const row = await h.row('30 gün');
    expect(within(row).queryByRole('button', { name: 'Düzenle' })).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: 'Satır işlemleri' }));
    const edit = within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Düzenle' });
    expect(edit.matches(':disabled')).toBe(true);
    fireEvent.click(edit);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.writes()).toEqual([]);
  });
});

describe('KDV oranları standart tanımı', { timeout: 60000 }, () => {
  const h = createHarness('inventory-vat-rates', vatCatalog);
  beforeEach(() => h.before());
  afterEach(() => h.after([]));

  it('uses only operations from the catalog fixture', () => h.usesOnlyCatalog());

  it('filters VAT rates with the common Durum select and resets to all', async () => {
    const active = { id: 'aaaaaaaa-6666-0000-0000-000000000081', code: 'QA20', name: 'Sentetik etkin oran', percent: 20, isActive: true };
    const inactive = { ...active, id: 'aaaaaaaa-6666-0000-0000-000000000082', code: 'QA10', name: 'Sentetik pasif oran', isActive: false };
    const { container } = h.setup((path, method) => path === '/api/stock/vat-rates' && method === 'GET' ? [active, inactive] : undefined);
    await h.cell(active.name);
    await h.cell(inactive.name);
    expect(container.querySelector('[data-vat-rates-standard]')).not.toBeNull();
    const picker = screen.getByRole('combobox', { name: 'Durum' });
    expect(picker.textContent).toContain('Tümü');
    fireEvent.click(picker);
    fireEvent.click(screen.getByRole('option', { name: 'Pasif' }));
    expect(screen.queryByText(active.name)).toBeNull();
    await h.cell(inactive.name);
    fireEvent.click(within(screen.getByRole('complementary', { name: 'Filtre paneli' })).getByRole('button', { name: 'Sıfırla' }));
    await h.cell(active.name);
    expect(h.writes()).toHaveLength(0);
  });

  it('creates a rate with its default flags', async () => {
    h.setup((path, method) => {
      if (method === 'GET' && path === '/api/stock/vat-rates') {
        return [{ id: 'aaaaaaaa-6666-0000-0000-000000000001', code: 'KDV20', name: 'Genel oran', percent: 20, isDefaultSales: true, isDefaultPurchase: true, defaultText: 'Satış · Alış', isActive: true, usageCount: 3 }];
      }
      if (method === 'POST' && path === '/api/stock/vat-rates') return {};
      return undefined;
    });
    await h.cell('Genel oran');
    expect(screen.getAllByText('Satış · Alış').length).toBeGreaterThan(0);
    fireEvent.click(h.command('new'));
    await waitFor(() => expect(h.input('yeniCode')).toBeTruthy(), T);
    const box = screen.getByRole('dialog');
    expect(box.classList.contains('tenant-page-dialog--flat-fields')).toBe(true);
    expect(box.closest('.tenant-custom-page')?.querySelector('[data-command="save"]')).toBeNull();
    expect(within(box).getByRole('button', { name: 'Kaydet' })).toBeTruthy();
    h.type(h.input('yeniCode'), 'KDV8');
    h.type(h.input('yeniName'), 'Eski oran');
    h.type(h.input('yeniPercent'), '8');
    fireEvent.click(h.input('yeniIsDefaultSales'));
    fireEvent.keyDown(h.input('yeniName'), { key: 's', ctrlKey: true });
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.bodyOf(h.writes()[0])).toMatchObject({ code: 'KDV8', percent: 8, isDefaultSales: true, isDefaultPurchase: false });
  });
});
