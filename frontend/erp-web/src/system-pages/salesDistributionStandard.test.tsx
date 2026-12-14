import { listRowAction } from './listRowMenu';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from './salesDistributionOperations.fixture.json';
import { T, createHarness, page } from './purchasingStandardHarness';

// "Dağıtım ihtiyaç planı" standart tanımı (sales-distribution.json, v2): ilk etkin depo varsayılan, salt okunur liste,
// "bu sayfa" göstergeleri, detay paneli notu ve sunucunun hesaplama yöntemi.

vi.mock('../erpApi', () => ({ api: vi.fn() }));

const W = 'aaaaaaaa-0000-0000-0000-000000000001';
const need = {
  stockItemId: '11111111-0000-0000-0000-000000000001', stockCode: 'KMS-1', stockName: 'Pamuklu kumaş', unitCode: 'M',
  openDemand: 120, onHand: 80, activeReserved: 10, available: 70, uncovered: 50, openOrderCount: 3,
};

function respond(path: string, method: string): unknown {
  if (method !== 'GET') return undefined;
  if (path === '/api/warehouses') return [{ id: W, code: 'MRK', name: 'Merkez', isActive: true }];
  if (path === '/api/sales/orders/distribution-plan') {
    return { warehouse: { id: W }, ...page([need]), pageOpenDemand: 120, pageUncovered: 50, method: 'Sonuç salt okunurdur.' };
  }
  return undefined;
}

const h = createHarness('sales-distribution', catalog);
beforeEach(() => h.before());
afterEach(() => h.after([]));

describe('Dağıtım ihtiyaç planı standart tanımı', { timeout: 60000 }, () => {
  it('uses only operations from the catalog fixture', () => h.usesOnlyCatalog());

  it('reads the plan for the first active warehouse and shows the row, note and method', async () => {
    h.setup(respond);
    await h.select('Pamuklu kumaş');
    fireEvent.click(listRowAction(await h.row('Pamuklu kumaş'), 'Kayıt bilgileri'));
    expect(await screen.findByText('Bu görünüm ihtiyaç analizidir; rezervasyon veya sipariş değiştirmez.', {}, T)).toBeTruthy();
    expect(screen.getByText('Sonuç salt okunurdur.')).toBeTruthy();
    expect(screen.getByText('Sayfadaki karşılanmamış miktar')).toBeTruthy();
    await waitFor(() => expect(h.gets('/api/sales/orders/distribution-plan').length).toBeGreaterThan(0), T);
    for (const call of h.gets('/api/sales/orders/distribution-plan')) expect(call.url).toContain(`warehouseId=${W}`);
    expect(h.gets('/api/warehouses')[0].url).toContain('activeOnly=true');
    // Stok kodu ayrı sütunda varsayılan gizlidir; adın alt satırında görünür.
    expect(document.querySelector('.tenant-page-cell-two small')?.textContent).toBe('KMS-1');
    expect(h.writes()).toEqual([]);
  });
});
