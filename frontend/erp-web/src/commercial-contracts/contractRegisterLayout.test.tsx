import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ContractRegister from './components/ContractRegister';
import { CommandProvider } from '../commands/CommandProvider';
import { statusLabel, type Contract } from './types';

afterEach(cleanup);

const contract = (id: string, code: string, status: Contract['status']): Contract => ({
  id,
  code,
  type: 'Sales',
  counterpartyId: `c-${id}`,
  counterpartyName: 'Ege Gıda Dağıtım A.Ş.',
  effectiveFrom: '2026-01-01',
  effectiveThrough: '2026-12-31',
  currencyCode: 'TRY',
  status,
  salesQuoteId: null,
  salesOrderId: null,
  purchaseSupplierQuoteId: null,
  purchaseOrderId: null,
  revision: 1,
  createdAt: '2026-01-01T09:00:00Z',
  updatedAt: '2026-01-01T09:00:00Z',
});

const contracts = [contract('k1', 'SZ-2026-001', 'Active'), contract('k2', 'SZ-2026-002', 'Suspended')];

function renderRegister(selected: Contract | null = null, canEdit = true, rows = contracts) {
  const noop = vi.fn();
  const result = render(
    <ContractRegister
      result={{ items: rows, page: 1, pageSize: 25, total: rows.length }}
      page={1}
      pageSize={25}
      sort={{ field: "createdAt", direction: "desc" }}
      onPage={noop}
      onPageSize={noop}
      onSort={noop}
      exporting={false}
      selected={selected}
      detail={selected ? { contract: selected, transitions: [] } : null}
      detailLoading={false}
      loading={false}
      today="2026-11-18"
      tab="summary"
      search=""
      typeFilter=""
      statusFilter=""
      labels={statusLabel}
      en={false}
      canEdit={canEdit}
      busy={false}
      settingsOwner={null}
      onExportXlsx={noop}
      onExportCsv={noop}
      tx={(value) => value}
      onSearchChange={noop}
      onTypeFilterChange={noop}
      onStatusFilterChange={noop}
      onRefresh={noop}
      onSelect={noop}
      onClearSelection={noop}
      onTabChange={noop}
      onTransition={noop}
      onClearFilters={noop}
      onCreate={noop}
    />, { wrapper: CommandProvider },
  );
  return { ...result, noop };
}

describe('Ticari sözleşmeler layout', () => {
  it('uses the standard shared grid, toolbar and docked filter controls', () => {
    const { container } = renderRegister();
    expect(container.querySelector('.native-list-page .list-workspace .advanced-grid')).not.toBeNull();
    expect(screen.getByRole('columnheader', { name: 'Sözleşme' })).toBeTruthy();
    expect(screen.getByRole('searchbox', { name: 'Sözleşme ara' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Tür filtresi' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Durum filtresi' })).toBeTruthy();
    expect(within(screen.getByRole('complementary', { name: 'Filtre' })).getByRole('button', { name: 'Sıfırla' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Excel' })).toHaveProperty('disabled', false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the same list shell when empty and shows no create action to a reader', () => {
    const { container } = renderRegister(null, false, []);
    expect(container.querySelector('.list-workspace .advanced-grid')).not.toBeNull();
    expect(screen.getByText('Henüz sözleşme bulunmuyor.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Yeni sözleşme' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Excel' })).toHaveProperty('disabled', true);
  });

  it('opens a contract only through its code action and keeps the explicit status actions', () => {
    const { noop, rerender } = renderRegister();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'SZ-2026-002' }));
    expect(noop).toHaveBeenCalledWith(contracts[1]);
    // Parent supplies the selected record only after the explicit action.
    rerender(<div />);
    renderRegister(contracts[0]);
    const dialog = screen.getByRole('dialog', { name: 'Sözleşme ayrıntısı' });
    expect(within(dialog).getByRole('button', { name: 'Askıya al' })).toBeTruthy();
    expect(within(dialog).getByRole('tab', { name: /Durum geçmişi/ })).toBeTruthy();
  });
});
