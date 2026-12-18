import { describe, expect, it } from 'vitest';
import { knownPageTitle, newStockCardTabTitle, workspacePageLabel } from './workspace-navigation';

describe('knownPageTitle', () => {
  it('names a page that is not an open tab (ör. URL ile açılan sistem sayfası önizlemesi)', () => {
    expect(knownPageTitle('inventory-stock', 'tr')).toBe('Stok Kartları');
    expect(knownPageTitle('inventory-stock-create', 'tr')).toBe('Yeni stok kartı');
    expect(knownPageTitle('inventory-stock', 'en')).toBe('Stock items');
    expect(knownPageTitle('no-such-page', 'tr')).toBeUndefined();
    expect(knownPageTitle('manufacturing-capacity', 'tr')).toBe('Kapasite yükleme');
    expect(knownPageTitle('manufacturing-capacity', 'en')).toBe('Capacity load');
    expect(knownPageTitle('manufacturing-operations', 'tr')).toBe('Operasyon kuyruğu');
    expect(knownPageTitle('manufacturing-operations', 'en')).toBe('Operation queue');
    expect(knownPageTitle('manufacturing-completions', 'tr')).toBe('Üretim bildirimleri');
    expect(knownPageTitle('manufacturing-completions', 'en')).toBe('Production confirmations');
    expect(knownPageTitle('manufacturing-quality', 'tr')).toBe('Kalite kontrol');
    expect(knownPageTitle('manufacturing-quality', 'en')).toBe('Quality control');
    expect(knownPageTitle('customer-balance-report', 'en')).toBe('Customer balance list');
    expect(knownPageTitle('customer-aging-report', 'en')).toBe('Receivables and payables aging');
    expect(knownPageTitle('sales-purchase-invoice-entry', 'tr')).toBe('Mal kabul faturası girişi');
    expect(knownPageTitle('sales-purchase-invoice-entry', 'en')).toBe('Purchase invoice entry');
  });
});

it('uses a service draft title only when opened from the service catalog', () => {
  expect(newStockCardTabTitle('inventory-stock-create', 'tr', undefined, 'inventory-services')).toBe('Yeni Hizmet Kartı');
  expect(newStockCardTabTitle('inventory-stock-create', 'en', undefined, 'inventory-services')).toBe('New Service Item');
  expect(newStockCardTabTitle('inventory-stock-create', 'tr', undefined, 'inventory-stock')).toBeUndefined();
  expect(newStockCardTabTitle('inventory-stock-create', 'tr', 'record-1', 'inventory-services')).toBeUndefined();
});

describe('workspacePageLabel', () => {
  const searchPages = [{ page: 'customers', label: 'Cari Hesaplar', description: 'Cari' }, { page: 'finance-trial-balance', label: 'Mizan', description: 'Finans' }];
  it('falls back to the search index title when the page has no tab or only a raw-key tab', () => {
    expect(workspacePageLabel('customers', 'tr', [], searchPages)).toBe('Cari Hesaplar');
    expect(workspacePageLabel('finance-trial-balance', 'tr', [{ id: 'finance-trial-balance', label: 'finance trial balance' }], searchPages)).toBe('Mizan');
    expect(workspacePageLabel('customers', 'tr', [{ id: 'customers', label: 'Cariler' }], searchPages)).toBe('Cariler');
    expect(workspacePageLabel('inventory-stock', 'tr', [], searchPages)).toBe('Stok Kartları');
    expect(workspacePageLabel('no-such-page', 'tr', [], searchPages)).toBe('no such page');
  });
});
