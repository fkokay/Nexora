import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CustomerReportsPage } from './CustomerReportsPage';
import { CommandProvider } from './commands/CommandProvider';

const apiMock = vi.hoisted(() => vi.fn());
vi.mock('./erpApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('./erpApi')>()), api: apiMock }));
vi.mock('./list-page/ListPageHeader', () => ({ ListPageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock('./commands/PageCommandsSlot', () => ({ PageCommandsSlot: () => null }));

afterEach(() => { cleanup(); apiMock.mockReset(); });

describe('Cari raporları', () => {
  it('requests and displays a balance report with the selected filters', async () => {
    apiMock.mockResolvedValue({ rows: [{ customerId: '1', code: 'C-01', name: 'Örnek', type: 'Customer', currencyCode: 'TRY', debit: 125, credit: 0, balance: 125, balanceDirection: 'B' }], total: 1, page: 1, pageSize: 50, totals: { debit: { TRY: 125 }, credit: { TRY: 0 }, net: { TRY: 125 } } });
    render(<CustomerReportsPage token="token" report="balances" />, { wrapper: CommandProvider });
    await waitFor(() => expect(screen.getByText(/C-01/)).toBeTruthy());
    expect(screen.getByRole('heading', { name: 'Cari Bakiye Listesi' })).toBeTruthy();
    expect(apiMock.mock.calls[0][0]).toContain('/api/customers/reports/balances?');
    expect(screen.getAllByText(/125,00 TRY/).length).toBeGreaterThan(0);
    expect(screen.getByText(/C-01/).closest('table')).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: /Bakiye \(B\/A\)/ })).toBeTruthy();
    expect(screen.queryAllByRole('checkbox', { name: /satır/i })).toHaveLength(0);
  });

  it('opens the selected customer’s open invoices in the aging report', async () => {
    apiMock.mockResolvedValue({ rows: [{ customerId: '2', code: 'S-02', name: 'Tedarikçi', currencyCode: 'EUR', notDue: 0, days1To30: 70, days31To60: 0, days61To90: 0, over90: 0, total: 70 }], total: 1, page: 1, pageSize: 50, totals: { EUR: { days1To30: 70 } }, invoices: [{ id: 'f', customerId: '2', code: 'AF-2', invoiceDate: '2026-11-01', dueDate: '2026-11-20', currencyCode: 'EUR', remaining: 70 }] });
    render(<CustomerReportsPage token="token" report="aging" />, { wrapper: CommandProvider });
    await waitFor(() => expect(screen.getByText(/S-02/)).toBeTruthy());
    expect(screen.getByRole('columnheader', { name: /Vadesi gelmemiş/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('row', { name: /S-02/ }));
    expect(screen.getByText(/AF-2/)).toBeTruthy();
    expect(apiMock.mock.calls[0][0]).toContain('direction=receivables');
  });
});
