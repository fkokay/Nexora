import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrderListPanel } from './SalesListPanels';

const row = {
  id: 'order-1', code: 'SIP-1', quoteId: null, quoteCode: 'Bağımsız', customerId: 'customer-1', customerName: 'Acme',
  orderDate: '2026-11-01', requestedDeliveryDate: null, currencyCode: 'TRY', status: 'Open' as const,
  grandTotal: 100, lineCount: 1, createdAt: '2026-11-01',
};
const detail = { ...row, subtotal: 100, discountTotal: 0, taxTotal: 0, lines: [], customFields: [] };
const controls = { detail, error: '', onOpen: vi.fn(), onClose: vi.fn(), takeFocus: () => false };

afterEach(cleanup);

describe('OrderListPanel delivery link', () => {
  it('opens the related delivery document when its id is available', () => {
    const onOpenDelivery = vi.fn();
    render(<OrderListPanel {...controls} row={row} deliveries={[{ id: "delivery-1", code: "IRS-1" } as never]} onOpenDelivery={onOpenDelivery} />);

    fireEvent.click(screen.getByRole('button', { name: /IRS-1/ }));
    expect(onOpenDelivery).toHaveBeenCalledWith('delivery-1');
  });

  it('lists every delivery note linked to the order', () => {
    const onOpenDelivery = vi.fn();
    render(<OrderListPanel {...controls} row={row} deliveries={[{ id: 'd1', code: 'IRS-1' }, { id: 'd2', code: 'IRS-2' }] as never} onOpenDelivery={onOpenDelivery} />);

    fireEvent.click(screen.getByRole('button', { name: /IRS-2/ }));
    expect(screen.getByRole('button', { name: /IRS-1/ })).toBeTruthy();
    expect(onOpenDelivery).toHaveBeenCalledWith('d2');
  });

  it('keeps the delivery code unclickable when its id is missing', () => {
    render(<OrderListPanel {...controls} row={row} deliveries={[{ code: "IRS-1" } as never]} onOpenDelivery={vi.fn()} />);

    expect(screen.queryByRole('button', { name: /IRS-1/ })).toBeNull();
    expect(screen.getByText('IRS-1')).toBeTruthy();
  });
});
