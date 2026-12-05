import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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

  it('creates a unit from the dialog', async () => {
    h.setup(respond);
    await h.cell('Adet');
    fireEvent.click(h.command('new'));
    await waitFor(() => expect(h.input('yeniCode')).toBeTruthy(), T);
    h.type(h.input('yeniCode'), 'PKT');
    h.type(h.input('yeniName'), 'Paket');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.bodyOf(h.writes()[0])).toMatchObject({ code: 'PKT', name: 'Paket', decimalPlaces: 0 });
  });

  it('offers the row actions in the detail panel of the selected unit', async () => {
    h.setup(respond);
    await h.select('Adet');
    const footer = await waitFor(() => {
      const element = document.querySelector<HTMLElement>('.tenant-page-detail .nx-detail-foot');
      expect(element).toBeTruthy();
      return element!;
    }, T);
    for (const name of ['Stok kartlarını aç', 'Pasifleştir']) expect(within(footer).getByRole('button', { name })).toBeTruthy();
    expect(within(footer).queryByRole('button', { name: 'Etkinleştir' })).toBeNull();
    expect(within(footer).queryByRole('button', { name: 'Aç' })).toBeNull();
  });

  it('deactivates the selected unit keeping the other fields', async () => {
    h.setup(respond);
    await h.select('Adet');
    fireEvent.click((await screen.findAllByRole('button', { name: 'Pasifleştir' }, T))[0]);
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

  it('lists terms and keeps writes to the company admin', async () => {
    h.setup((path, method) => method === 'GET' && path === '/api/customers/payment-terms'
      ? [{ id: 'aaaaaaaa-5555-0000-0000-000000000001', code: 'V30', name: '30 gün', days: 30, isActive: true, usageCount: 4 }] : undefined,
    { role: 'TenantUser' });
    await h.cell('30 gün');
    expect(h.command('new').getAttribute('aria-disabled')).toBe('true');
    expect(h.writes()).toEqual([]);
  });
});

describe('KDV oranları standart tanımı', { timeout: 60000 }, () => {
  const h = createHarness('inventory-vat-rates', vatCatalog);
  beforeEach(() => h.before());
  afterEach(() => h.after([]));

  it('uses only operations from the catalog fixture', () => h.usesOnlyCatalog());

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
    h.type(h.input('yeniCode'), 'KDV8');
    h.type(h.input('yeniName'), 'Eski oran');
    h.type(h.input('yeniPercent'), '8');
    fireEvent.click(h.input('yeniIsDefaultSales'));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.bodyOf(h.writes()[0])).toMatchObject({ code: 'KDV8', percent: 8, isDefaultSales: true, isDefaultPurchase: false });
  });
});
