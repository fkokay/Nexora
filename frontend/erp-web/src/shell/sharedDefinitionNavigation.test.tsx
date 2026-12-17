// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WorkspaceSubNav } from './WorkspaceSubNav'
import { moduleForPage, workspaceMenuRailForPage } from './moduleMenus'
import { useWorkspaceTabs } from '../useWorkspaceTabs'
import { buildWorkspaceMenuSearch } from '../workspaceMenuSearch'
import { activeTenantKey, tokenKey, workspaceStorageKey } from '../workspace-storage'

vi.mock('../TenantCustomMenuNavigation', () => ({ TenantCustomMenuNavigation: () => null }))

const TENANT = 'customer-groups-menu-test'
const CUSTOMERS = 'customers'
const STOCK = 'inventory-stock'
const FIXED_ASSETS = 'fixed-assets'
const HR = 'hr-employees'
const PRODUCTION = 'manufacturing-orders'
const DEFINITIONS = 'address-definitions'
const noOp = () => {}

function useTabs() {
  return useWorkspaceTabs({
    standaloneStudio: false, embeddedStudioTool: false, tenantId: TENANT,
    platformSession: false, locale: 'tr', pageResults: [], onSelectModule: noOp,
  })
}

function MenuAndTabs({ definition, rename }: { definition: string; rename?: string }) {
  const workspace = useTabs()
  const labels = buildWorkspaceMenuSearch({
    tenantRole: 'TenantAdmin', locale: 'tr', labels: [],
    standardMenu: rename ? { revision: 1, items: [{ page: definition, label: rename }] } : null,
  })
  return <>
    <WorkspaceSubNav page={workspace.page} locale="tr" token="test-token" pageLabels={labels}
      sourceRail={workspace.sharedDefinitionRail ?? workspace.workCenterRail} onNavigate={workspace.setPage}
      onSelectModule={noOp} activatedModuleMenuItems={[]} />
    <button onClick={() => workspace.setPage(CUSTOMERS)}>Open customers</button>
    <button onClick={() => workspace.setPage(STOCK)}>Open stock</button>
    <button onClick={() => workspace.setPage(FIXED_ASSETS)}>Open fixed assets</button>
    <button onClick={() => workspace.setPage(HR)}>Open human resources</button>
    <button onClick={() => workspace.setPage(PRODUCTION)}>Open production</button>
    <button onClick={() => workspace.setPage(DEFINITIONS)}>Open definitions</button>
    {workspace.moduleTabs.filter(tab => tab.id === definition).map(tab => (
      <button key={tab.id} role="tab" aria-selected={workspace.page === tab.id} onClick={() => workspace.setPage(tab.id)}>{tab.label}</button>
    ))}
    <button onClick={() => workspace.closeModuleTab(definition)}>Close definition</button>
  </>
}

const customersMenu = 'Cari Hesaplar'
const definitionsMenu = 'Tan\u0131mlar'
const menu = (name: string) => within(screen.getByRole('navigation', { name }))
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  localStorage.setItem(tokenKey, 'test-token')
  localStorage.setItem(activeTenantKey, JSON.stringify({ id: TENANT }))
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
  window.history.replaceState({}, '', '/')
})

it.each(["inline", "flyout"] as const)("keeps address definitions but removes Number Series from the company group (%s)", mode => {
  const navigate = vi.fn();
  render(<WorkspaceSubNav page="address-definitions" locale="tr" token="test-token"
    pageLabels={[{ page: "settings-series", label: "Numara Serileri", description: "Tanımlar" }]}
    onNavigate={navigate} onSelectModule={noOp} activatedModuleMenuItems={[]} mode={mode} />);
  const definitions = screen.getByRole('navigation', { name: definitionsMenu });
  let company: HTMLElement;
  if (mode === 'inline') {
    const group = Array.from(definitions.querySelectorAll('details')).find(item => item.querySelector('summary')?.textContent === 'Firma')!;
    group.open = true;
    company = group;
  } else {
    fireEvent.click(within(definitions).getByRole('button', { name: 'Firma' }));
    company = screen.getByRole('navigation', { name: 'Firma' });
  }
  expect(within(company).getByRole('button', { name: 'Adres tanımları' })).toBeTruthy();
  expect(within(company).queryByRole('button', { name: 'Numara Serileri', hidden: true })).toBeNull();
  expect(within(definitions).queryByRole('button', { name: 'Numara Serileri', hidden: true })).toBeNull();
});

describe.each([
  ['customer-groups', 'Cari Gruplar\u0131', 'customers', customersMenu, 'Cari hesaplar', 'Open customers', CUSTOMERS],
  ['customer-payment-terms', '\u00d6deme Vadeleri', 'customers', customersMenu, 'Cari hesaplar', 'Open customers', CUSTOMERS],
  ['inventory-categories', 'Kategoriler', 'inventory', 'Stok', 'Stok', 'Open stock', STOCK],
  ['inventory-units', '\u00d6l\u00e7\u00fc birimleri', 'inventory', 'Stok', 'Stok', 'Open stock', STOCK],
  ['inventory-vat-rates', 'KDV oranlar\u0131', 'inventory', 'Stok', 'Stok', 'Open stock', STOCK],
  ['fixed-asset-categories', 'Kategoriler', 'fixed-assets', 'Duran Varl\u0131klar', 'Duran varl\u0131klar', 'Open fixed assets', FIXED_ASSETS],
  ['hr-workplace-calendar', '\u0130\u015fyeri ve takvim', 'human-resources', '\u0130nsan Kaynaklar\u0131', '\u0130\u015fyeri ve takvim', 'Open human resources', HR],
  ['manufacturing-setup-families', 'Kurulum aileleri', 'manufacturing', '\u00dcretim', '\u00dcretim', 'Open production', PRODUCTION],
] as const)('%s submenu origin', (definition, label, sourceRail, sourceMenu, accordion, openSource, sourcePage) => {
  it('highlights the entry in the originating menu, keeps one tab and restores its last explicit origin', () => {
    const first = render(<MenuAndTabs definition={definition} />)
    click(openSource)
    const customersItem = menu(sourceMenu).getByRole('button', { name: label })
    fireEvent.click(customersItem)
    expect(menu(sourceMenu).getByRole('button', { name: label }).getAttribute('aria-current')).toBe('page')

    click('Open definitions')
    // The group is initially collapsed in Definitions; expanding it is how users reach the shared page.
    const definitionGroup = () => Array.from(screen.getByRole('navigation', { name: definitionsMenu }).querySelectorAll('details'))
      .find(details => details.querySelector('summary')?.textContent === accordion)!
    definitionGroup().open = true
    fireEvent.click(within(definitionGroup()).getByRole('button', { name: label }))
    expect(within(definitionGroup()).getByRole('button', { name: label }).getAttribute('aria-current')).toBe('page')
    expect(screen.getAllByRole('tab', { name: label })).toHaveLength(1)

    click(openSource)
    expect(screen.getByRole('navigation', { name: sourceMenu })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: label }))
    expect(within(definitionGroup()).getByRole('button', { name: label }).getAttribute('aria-current')).toBe('page')
    click('Close definition')
    expect(screen.getByRole('navigation', { name: definitionsMenu })).toBeTruthy()

    click(openSource)
    fireEvent.click(menu(sourceMenu).getByRole('button', { name: label }))
    first.unmount()
    render(<MenuAndTabs definition={definition} />)
    expect(menu(sourceMenu).getByRole('button', { name: label }).getAttribute('aria-current')).toBe('page')
  })

  it('keeps the existing direct route and other definitions pages unchanged', () => {
    window.history.replaceState({}, '', '/?page=' + definition)
    const { result } = renderHook(useTabs)
    expect(result.current.page).toBe(definition)
    expect(result.current.sharedDefinitionRail).toBeUndefined()
    expect(moduleForPage(definition)?.railId).toBe('modules')
    expect(workspaceMenuRailForPage(definition, 'sales')).toBeUndefined()
    act(() => { result.current.setPage('inventory-units', undefined, 'customers') })
    expect(result.current.sharedDefinitionRail).toBeUndefined()
    expect(moduleForPage(result.current.page)?.railId).toBe('modules')
  })

  it('keeps the origin when the workspace tab limit delays opening a shared definition', () => {
    const tabs = Array.from({length: 11}, (_, i) => ({id: 'manufacturing-other-' + i, label: 'Test ' + i}))
    tabs.push({id: sourcePage, label: sourceMenu})
    sessionStorage.setItem(workspaceStorageKey(TENANT), JSON.stringify({tabs, activePage: sourcePage}))
    const { result } = renderHook(useTabs)
    act(() => { expect(result.current.setPage(definition, undefined, sourceRail)).toBe(false) })
    act(() => { result.current.closeTabForBlockedOpen(tabs[0].id) })
    expect(result.current.page).toBe(definition)
    expect(result.current.sharedDefinitionRail).toBe(sourceRail)
  })
})

it('does not overwrite the payment-terms menu label configured by the tenant', () => {
  const tenantLabel = '\u00d6deme vadeleri'
  render(<MenuAndTabs definition="customer-payment-terms" rename={tenantLabel} />)
  click('Open customers')
  fireEvent.click(menu(customersMenu).getByRole('button', { name: tenantLabel }))
  expect(menu(customersMenu).getByRole('button', { name: tenantLabel }).getAttribute('aria-current')).toBe('page')
  click('Open definitions')
  fireEvent.click(screen.getByText('Cari hesaplar', { selector: 'summary' }))
  fireEvent.click(menu(definitionsMenu).getByRole('button', { name: tenantLabel }))
  expect(menu(definitionsMenu).getByRole('button', { name: tenantLabel }).getAttribute('aria-current')).toBe('page')
})

it('restores a legacy customer-group source after the shared tab context migration', () => {
  sessionStorage.setItem(workspaceStorageKey(TENANT), JSON.stringify({
    tabs: [{ id: 'customer-groups', label: 'Groups', customerGroupsRail: 'customers' }],
    activePage: 'customer-groups',
  }))
  const { result } = renderHook(useTabs)
  expect(result.current.sharedDefinitionRail).toBe('customers')
})
