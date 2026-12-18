import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { activeTenantKey, getInitialPage, readSystemPreview, readWorkspaceTabs, tokenKey, workspaceStorageKey } from '../workspace-storage';
import { systemPageAliasKeys, systemPageScreenKeys } from './systemPageKeys';

const setQuery = (query: string) => window.history.replaceState(null, '', `/${query}`);

describe('getInitialPage ?page=', () => {
  beforeEach(() => {
    localStorage.setItem(tokenKey, 'tok');
    localStorage.setItem(activeTenantKey, JSON.stringify({ id: 't1', name: 'Firma' }));
    sessionStorage.setItem(workspaceStorageKey('t1'), JSON.stringify({ activePage: 'customers' }));
  });
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    setQuery('');
  });

  it.each(['customer-balance-report', 'customer-aging-report'])('opens and restores native customer report %s', (page) => {
    setQuery('?page=' + page);
    expect(getInitialPage(false)).toBe(page);
    sessionStorage.setItem(workspaceStorageKey('t1'), JSON.stringify({ activePage: page, tabs: [{ id: page, label: 'Cari raporu' }] }));
    setQuery('');
    expect(getInitialPage(false)).toBe(page);
    expect(readWorkspaceTabs('t1')).toEqual([{ id: page, label: 'Cari raporu' }]);
  });

  it.each([
    'inventory-stock-balance-report', 'inventory-stock-movement-report', 'warehouse-location-report', 'warehouse-transfer-report',
    'inventory-stock-count', 'sales-quick-sale', 'ready-reports', 'foreign-trade-reports', 'sales-purchase-invoice-entry',
    'settings-series', 'settings-members', 'settings-e-transactions', 'settings-notifications', 'settings-storage', 'settings-system',
  ])('opens and restores the native route %s', (page) => {
    setQuery('?page=' + page);
    expect(getInitialPage(false)).toBe(page);
    sessionStorage.setItem(workspaceStorageKey('t1'), JSON.stringify({ activePage: page, tabs: [{ id: page, label: page }] }));
    setQuery('');
    expect(getInitialPage(false)).toBe(page);
    expect(readWorkspaceTabs('t1')).toEqual([{ id: page, label: page }]);
  });

  it.each([
    'sales-invoice-create', 'sales-delivery-create', 'sales-purchase-order-create', 'finance-journal-vouchers',
    'sales-customer-request-create', 'purchase-request-create', 'commercial-contract-create',
  ])('opens entry-only route %s without restoring its draft tab', (page) => {
    setQuery('?page=' + page);
    expect(getInitialPage(false)).toBe(page);
    sessionStorage.setItem(workspaceStorageKey('t1'), JSON.stringify({ activePage: page, tabs: [{ id: page, label: page }] }));
    setQuery('');
    expect(getInitialPage(false)).toBe('launcher');
    expect(readWorkspaceTabs('t1')).toEqual([]);
  });

  it('opens a known built-in page key before restoring the session', () => {
    setQuery('?page=inventory-warehouses');
    expect(getInitialPage(false)).toBe('inventory-warehouses');
  });

  it.each([
    ['unknown key', '?page=no-such-page'],
    ['upper case', '?page=Inventory-Warehouses'],
    ['prefixed key', '?page=custom-page:ozel'],
    ['too long', `?page=${'a'.repeat(40)}`],
    ['empty', '?page='],
  ])('ignores %s and restores the session', (_name, query) => {
    setQuery(query);
    expect(getInitialPage(false)).toBe('customers');
  });
});

describe('readSystemPreview', () => {
  const DRAFT = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
  it('reads a built-in screen key with a draft id; the page itself opens on that key', () => {
    expect(readSystemPreview(`?page=inventory-stock&systemPreview=${DRAFT}`)).toEqual({ screenKey: 'inventory-stock', previewId: DRAFT });
    window.history.replaceState(null, '', `/?page=inventory-stock&systemPreview=${DRAFT}`);
    localStorage.setItem(tokenKey, 'tok');
    expect(getInitialPage(false)).toBe('inventory-stock');
    window.history.replaceState(null, '', '/');
    localStorage.clear();
  });
  it('reads every system page key and alias (ör. finance-account-create)', () => {
    for (const key of [...systemPageScreenKeys, ...systemPageAliasKeys]) {
      expect(readSystemPreview(`?page=${key}&systemPreview=${DRAFT}`)).toEqual({ screenKey: key, previewId: DRAFT });
    }
  });
  it.each([
    ['no draft', '?page=inventory-stock'],
    ['bad draft id', '?page=inventory-stock&systemPreview=abc'],
    ['unknown key', `?page=no-such-page&systemPreview=${DRAFT}`],
    ['no key', `?systemPreview=${DRAFT}`],
  ])('ignores %s', (_name, query) => {
    expect(readSystemPreview(query)).toBeNull();
  });
});


describe('payroll rules bookmarks and payroll tab identity', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    setQuery('');
  });
  it.each([
    ['?page=hr-payroll-rule-sets', 'hr-payroll-rule-sets'],
    ['?page=human-resources', 'hr-payroll-rule-sets'],
    ['?page=human-resources&section=rules', 'hr-payroll-rule-sets'],
    ['?page=human-resources&section=runs&draftId=keep-this-context', 'human-resources'],
    ['?page=human-resources&section=compensation', 'human-resources'],
  ])('resolves %s to %s', (search, expected) => {
    window.history.replaceState(null, '', '/' + search);
    expect(getInitialPage(false)).toBe(expected);
  });
  it('does not remap restored payroll tabs', () => {
    window.history.replaceState(null, '', '/');
    localStorage.setItem(tokenKey, 't');
    localStorage.setItem(activeTenantKey, JSON.stringify({ id: 'payroll' }));
    const tabs = [{ id: 'human-resources', label: 'Bordro ve ücret' }, { id: 'hr-payroll-rule-sets', label: 'Bordro Kural Setleri' }];
    sessionStorage.setItem(workspaceStorageKey('payroll'), JSON.stringify({ activePage: 'human-resources', tabs }));
    expect(readWorkspaceTabs('payroll')).toEqual(tabs);
    expect(getInitialPage(false)).toBe('human-resources');
  });
});
