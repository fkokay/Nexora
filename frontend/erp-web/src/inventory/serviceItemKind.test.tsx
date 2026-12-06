import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ServiceItemList from './components/ServiceItemList';
import AsyncStockItemPicker from '../sales/AsyncStockItemPicker';
import { stockCardSummary } from './stockCardForm';
import type { StockItem } from '../erp-types';

const apiMock = vi.hoisted(() => vi.fn());
vi.mock('../erpApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('../erpApi')>()), api: apiMock }));

const item = (patch: Partial<StockItem>): StockItem => ({
  id: 'i1', code: 'HZM-1', name: 'Montaj hizmeti', barcode: null, unitCode: 'SAAT', category: null, minimumStock: 0,
  procurementLeadTimeDays: 0, manufacturingLeadTimeDays: 0, isActive: true, createdAt: '2026-12-01T00:00:00Z', rowVersion: 'AA',
  trackingMode: 'None', itemKind: 'Service', salesListPrice: 750, priceCurrencyCode: 'TRY', ...patch,
});

afterEach(() => { cleanup(); apiMock.mockReset(); });

describe('Hizmet kartları', () => {
  it('lists only service cards from the kind filter and opens a row', async () => {
    apiMock.mockResolvedValue({ items: [item({})], page: 1, pageSize: 100, totalCount: 1 });
    const onOpen = vi.fn();
    render(<ServiceItemList token="t" onOpen={onOpen} />);
    expect(await screen.findByText('HZM-1')).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith(expect.stringContaining('kind=Service'), 't');
    fireEvent.click(screen.getByText('Montaj hizmeti'));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ code: 'HZM-1' }));
  });

  it('shows an empty-state hint when there are no service cards', async () => {
    apiMock.mockResolvedValue({ items: [], page: 1, pageSize: 100, totalCount: 0 });
    render(<ServiceItemList token="t" onOpen={() => {}} />);
    expect(await screen.findByText(/Henüz hizmet kartı yok/)).toBeTruthy();
  });

  it('marks service cards in the stock picker results with a Hizmet badge', async () => {
    apiMock.mockResolvedValue({ items: [item({}), item({ id: 'i2', code: 'MAL-1', name: 'Vida', unitCode: 'EA', itemKind: 'Goods' })] });
    render(<AsyncStockItemPicker token="t" selectedId="" initialItems={[]} onSelect={() => {}} />);
    const input = screen.getByLabelText('Stok kodu veya adıyla ara');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'ab' } });
    await waitFor(() => expect(screen.getByText(/HZM-1/)).toBeTruthy(), { timeout: 2000 });
    expect(screen.getAllByText('Hizmet')).toHaveLength(1);
  });

  it('summarises a service card as Hizmet kartı', () => {
    expect(stockCardSummary(item({ category: 'Montaj' }))).toBe('Hizmet kartı · Montaj · SAAT');
    expect(stockCardSummary(item({ itemKind: 'Goods' }))).toBe('SAAT');
  });
});
