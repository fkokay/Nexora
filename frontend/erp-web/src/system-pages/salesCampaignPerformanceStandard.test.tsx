import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from './salesCampaignPerformanceOperations.fixture.json';
import { T, createHarness, page } from './purchasingStandardHarness';

// "Kampanya performansı" standart tanımı (sales-campaign-performance.json, v1): bu sayfa göstergeleri, sunucu sayfalı
// liste (adın altında kampanya kodu) ve sunucunun hesaplama yöntemi; salt okunur.

vi.mock('../erpApi', () => ({ api: vi.fn() }));

const performance = {
  campaignId: 'aaaaaaaa-3333-0000-0000-000000000001', code: 'KMP-KIS', name: 'Kış sezonu', discountPercent: 10, applications: 8, appliedQuotes: 8,
  linkedOrders: 3, discountTotalsText: '12.300,00 TRY', linkedOrderTotalsText: '96.500,00 TRY', conversionPercent: 37.5,
};

function respond(path: string, method: string): unknown {
  if (method === 'GET' && path === '/api/sales/quotes/campaign-performance') {
    return { ...page([performance]), pageAppliedQuotes: 8, pageLinkedOrders: 3, pageDiscountText: '12.300,00 TRY', method: 'Kayıtlı uygulamalar.' };
  }
  return undefined;
}

const h = createHarness('sales-campaign-performance', catalog);
beforeEach(() => h.before());
afterEach(() => h.after([]));

describe('Kampanya performansı standart tanımı', { timeout: 60000 }, () => {
  it('uses only operations from the catalog fixture', () => h.usesOnlyCatalog());

  it('lists campaign performance with the code under the name and the server method', async () => {
    h.setup(respond);
    expect(await screen.findByText('Kayıtlı uygulamalar.', {}, T)).toBeTruthy();
    expect(screen.getByText('Kış sezonu')).toBeTruthy();
    await waitFor(() => expect(document.querySelector('.tenant-page-cell-two small')?.textContent).toBe('KMP-KIS'), T);
    expect(h.writes()).toEqual([]);
  });
});
