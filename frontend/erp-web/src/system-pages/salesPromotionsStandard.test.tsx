import { listRowAction } from './listRowMenu';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from './salesPromotionsOperations.fixture.json';
import { T, createHarness, page } from './purchasingStandardHarness';

// "Kampanyalar ve promosyonlar" standart tanımı (sales-promotions.json, v1): liste ve detay paneli, yeni kampanya penceresi,
// onaylı pasifleştirme, taslak teklife uygulama ve performans raporu.

vi.mock('../erpApi', () => ({ api: vi.fn() }));

const C1 = 'aaaaaaaa-3333-0000-0000-000000000001';
const Q1 = 'aaaaaaaa-3333-0000-0000-000000000009';
const today = new Date().toLocaleDateString('sv-SE');
const campaign = {
  id: C1, code: 'KMP-KIS', name: 'Kış sezonu', discountPercent: 10, effectiveFrom: today, effectiveThrough: today,
  isActive: true, applicationCount: 8, state: 'Current', daysLeft: 0, endingSoon: true,
};
const performance = {
  campaignId: C1, code: 'KMP-KIS', name: 'Kış sezonu', discountPercent: 10, applications: 8, appliedQuotes: 8, linkedOrders: 3,
  discountTotalsText: '12.300,00 TRY', linkedOrderTotalsText: '96.500,00 TRY', conversionPercent: 37.5,
};
const quote = { id: Q1, code: 'TKL-0048', customerName: 'Örnek Tekstil', quoteDate: today, lineCount: 2, status: 'Draft', grandTotal: 24000, currencyCode: 'TRY' };

function respond(path: string, method: string): unknown {
  if (method === 'GET') {
    if (path === '/api/sales/promotions') return [campaign];
    if (path === '/api/sales/quotes/campaign-performance') return { ...page([performance]), pageAppliedQuotes: 8, pageLinkedOrders: 3, pageDiscountText: '12.300,00 TRY', method: 'Kayıtlı uygulamalar.' };
    if (path === '/api/sales/quotes') return page([quote]);
  }
  if (method === 'PUT' && path === `/api/sales/promotions/${C1}`) return { ...campaign, isActive: false, state: 'Inactive' };
  if (method === 'DELETE' && path === `/api/sales/promotions/${C1}`) return {};
  if (method === 'POST' && path === `/api/sales/promotions/${C1}/apply`) return { campaignId: C1, quoteId: Q1 };
  return undefined;
}

const h = createHarness('sales-promotions', catalog);
const rowAction = async (name: RegExp) => listRowAction(await h.row('KMP-KIS'), name);
beforeEach(() => h.before());
afterEach(() => h.after([]));

describe('Kampanyalar standart tanımı', { timeout: 60000 }, () => {
  it('uses only operations from the catalog fixture', () => h.usesOnlyCatalog());

  it('lists campaigns with their state and reads the selected campaign performance', async () => {
    h.setup(respond);
    await h.select('KMP-KIS');
    expect((await h.row('KMP-KIS')).textContent).toContain('Geçerli');
    expect(within(screen.getByRole('complementary', { name: 'Filtre paneli' })).getByRole('combobox', { name: 'Durum' })).toBeTruthy();
    await waitFor(() => expect(h.gets('/api/sales/quotes/campaign-performance').some((call) => call.url.includes(`campaignId=${C1}`))).toBe(true), T);
    expect(h.gets('/api/sales/quotes').some((call) => call.url.includes('status=Draft'))).toBe(true);
    expect(h.writes()).toEqual([]);
  });

  it('the command bar Sil asks first and deletes the selected campaign', async () => {
    h.setup((path, method) => (method === 'GET' && path === '/api/sales/promotions' ? [{ ...campaign, applicationCount: 0 }] : respond(path, method)));
    await h.select('KMP-KIS');
    const commandBar = () => document.querySelector<HTMLButtonElement>('button[data-command="delete"]');
    await waitFor(() => expect(commandBar()?.disabled).toBe(false), T);
    fireEvent.click(commandBar()!);
    await h.answer('Sil');
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.writes()[0]).toMatchObject({ method: 'DELETE', url: `/api/sales/promotions/${C1}` });
  });

  it('the command bar offers no Sil for a campaign applied to a quote', async () => {
    h.setup(respond);
    await h.select('KMP-KIS');
    await waitFor(() => expect(h.gets('/api/sales/quotes/campaign-performance').length).toBeGreaterThan(0), T);
    expect(document.querySelector('button[data-command="delete"]')).toBeNull();
  });

  it('Pasifleştir asks first and sends the whole card with isActive false', async () => {
    h.setup(respond);
    await h.select('KMP-KIS');
    fireEvent.click(await rowAction(/^Pasifleştir/));
    await h.answer('Onayla');
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.writes()[0]).toMatchObject({ method: 'PUT', url: `/api/sales/promotions/${C1}` });
    expect(h.bodyOf(h.writes()[0])).toEqual({ code: 'KMP-KIS', name: 'Kış sezonu', discountPercent: 10, effectiveFrom: today, effectiveThrough: today, isActive: false });
  });

  it('Teklife uygula sends the chosen draft quote', async () => {
    h.setup(respond);
    await h.select('KMP-KIS');
    fireEvent.click(await rowAction(/^Teklife uygula/));
    const dialog = await screen.findByRole('dialog', { name: /Teklife uygula · KMP-KIS/ }, T);
    const choice = await waitFor(() => {
      const element = h.input('teklifSecimi');
      expect(element.querySelector(`option[value="${Q1}"]`)).toBeTruthy();
      return element;
    }, T);
    h.type(choice, Q1);
    fireEvent.click(within(dialog).getByRole('button', { name: 'İndirimi uygula' }));
    await waitFor(() => expect(h.writes()).toHaveLength(1), T);
    expect(h.bodyOf(h.writes()[0])).toEqual({ quoteId: Q1 });
  });

  it('a tenant user cannot deactivate', async () => {
    h.setup(respond, { role: 'TenantUser' });
    await h.select('KMP-KIS');
    const button = await rowAction(/^Pasifleştir/);
    expect(button.getAttribute('aria-disabled') ?? String((button as HTMLButtonElement).disabled)).toBe('true');
  });
});
