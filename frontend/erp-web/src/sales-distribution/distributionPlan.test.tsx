import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { CommandProvider } from '../commands/CommandProvider';
import { KeepAliveViews } from '../WorkspaceComponents';
import SalesDistributionPage from '../SalesDistributionPage';

const need = (n: number, uncovered: number) => ({
  stockItemId: `s${n}`, stockCode: `MAM-100${n}`, stockName: `Ürün ${n}`, unitCode: 'ADET',
  openDemand: 800, onHand: 500, activeReserved: 100, available: 400, uncovered, openOrderCount: 3, orders: [],
});
function respond(url: string): unknown {
  const path = url.split('?')[0];
  if (path === '/api/warehouses/') return [{ id: 'w1', code: 'MRK', name: 'Merkez Depo', isActive: true, rowVersion: 'AA' }];
  if (path === '/api/sales/orders/distribution-plan')
    return { items: [need(1, 400), need(2, 0)], page: 1, pageSize: 25, totalCount: 2, method: 'Açık satış siparişleri' };
  return { fields: [] };
}
vi.mock('../authApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../authApi')>()),
  authenticatedFetch: vi.fn(async (url: string) =>
    new Response(JSON.stringify(respond(url)), { status: 200, headers: { 'Content-Type': 'application/json' } })),
}));

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  if (!HTMLElement.prototype.scrollTo) HTMLElement.prototype.scrollTo = () => {};
});
afterAll(() => vi.unstubAllGlobals());
afterEach(() => cleanup());

async function renderPage() {
  render(
    <CommandProvider>
      <ActionBar locale="tr" />
      <KeepAliveViews activeKey="v" openKeys={['v']}>
        <SalesDistributionPage token="t" />
      </KeepAliveViews>
    </CommandProvider>,
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
}

describe('Dağıtım planı görünümü', () => {
  it('keeps the required default warehouse when resetting search and selection', async () => {
    await renderPage();
    const reset = screen.getByRole<HTMLButtonElement>('button', { name: 'Sıfırla' });
    expect(reset.disabled).toBe(true);
    expect(screen.getByText('MRK · Merkez Depo')).toBeTruthy();
    const panel = screen.getByRole('region', { name: 'Stok ihtiyaçları' });
    fireEvent.click(panel.querySelector('tbody tr')!);
    const search = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Stok kodu veya adı' });
    fireEvent.change(search, { target: { value: 'MAM' } });
    fireEvent.click(reset);
    expect(search.value).toBe('');
    expect(screen.getByText('MRK · Merkez Depo')).toBeTruthy();
    expect(document.querySelector('.sales-distribution-grid-card')?.classList.contains('has-selection')).toBe(false);
    expect(reset.disabled).toBe(true);
  });

  it('gridi tam genişlikte tutar ve satır seçilene kadar detay panelini gizler', async () => {
    await renderPage();
    const panel = screen.getByRole('region', { name: 'Stok ihtiyaçları' });
    const workspace = panel.querySelector('.sales-distribution-workspace')!;
    expect(workspace.querySelector('.sales-distribution-table-wrap')).toBeTruthy();
    // With no selection the card drops its detail column, and the CSS hides its empty aside.
    expect(document.querySelector('.sales-distribution-grid-card')?.classList.contains('has-selection')).toBe(false);
    expect(document.querySelector('.sales-distribution-detail')).toBeTruthy();
    fireEvent.click(panel.querySelector('tbody tr')!);
    expect(document.querySelector('.sales-distribution-grid-card')?.classList.contains('has-selection')).toBe(true);
    expect(within(workspace as HTMLElement).getByRole('complementary', { name: 'Seçili stok özeti' }).textContent).toContain('Ürün 1');
  });

  it('toplamları filtrelerin üstünde gösterge kartı olarak gösterir', async () => {
    await renderPage();
    const page = document.querySelector('.sales-distribution-page')!;
    const cards = page.querySelectorAll(':scope > .sales-lv2-facts > div');
    expect(cards).toHaveLength(2);
    expect(cards[0].textContent).toContain('Sayfadaki açık talep');
    expect(cards[0].textContent).toContain('1.600');
    expect(cards[0].querySelector('dt')).toBeTruthy();
    expect(cards[0].querySelector('dd')).toBeTruthy();
    expect(cards[0].querySelector('small')?.textContent).toContain('açık sipariş satırlarının toplamı');
    expect(cards[1].textContent).toContain('Sayfadaki karşılanmamış miktar');
    expect(cards[1].textContent).toContain('400');
    expect(cards[1].querySelector('small')?.textContent).toContain('karşılanamayan miktar');
    expect(page.querySelector('.sales-lv2-facts')!.compareDocumentPosition(page.querySelector('.list-v2-toolbar')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('ızgara araçlarını arama ve depo filtreleriyle aynı araç satırında sunar', async () => {
    await renderPage();
    const toolbar = document.querySelector('.sales-distribution-page .list-v2-toolbar')!;
    expect(toolbar.querySelector('.list-v2-search')).toBeTruthy();
    expect(toolbar.querySelector('.sales-lv2-picker')).toBeTruthy();
    expect(toolbar.querySelector('.list-v2-grid-tools .advanced-grid-toolbar')).toBeTruthy();
    expect(document.querySelector('.sales-distribution-grid-toolbar')).toBeNull();
  });

  it('quantity columns are numeric cells (right-aligned, tabular); a shortfall is marked by its class (warning colour + weight), not a <b>', async () => {
    await renderPage();
    const table = document.querySelector<HTMLElement>('.sales-distribution-table-wrap table')!;
    const headers = Array.from(table.querySelectorAll('thead th')).filter((th) => th.classList.contains('nx-num')).map((th) => th.textContent);
    expect(headers).toEqual(['Açık talep', 'Depo mevcudu', 'Rezervasyon', 'Kullanılabilir', 'Açıkta kalan', 'Sipariş']);
    const first = Array.from(table.querySelectorAll('tbody tr'))[0];
    expect(first.querySelectorAll('td.nx-num')).toHaveLength(6);
    const short = first.querySelector('.sales-distribution-short');
    expect(short?.textContent).toBe('400 ADET');
    expect(first.querySelector('td.nx-num b')).toBeNull();
    const second = Array.from(table.querySelectorAll('tbody tr'))[1];
    expect(second.querySelector('.sales-distribution-short')).toBeNull();
  });
});
