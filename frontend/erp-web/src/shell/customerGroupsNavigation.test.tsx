// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WorkspaceSubNav } from './WorkspaceSubNav'
import { moduleForPage, workspaceMenuRailForPage } from './moduleMenus'
import { useWorkspaceTabs } from '../useWorkspaceTabs'
import { activeTenantKey, tokenKey, workspaceStorageKey } from '../workspace-storage'

vi.mock('../TenantCustomMenuNavigation', () => ({ TenantCustomMenuNavigation: () => null }))

const TENANT = 'customer-groups-menu-test'
const CUSTOMERS = 'customers'
const GROUPS = 'customer-groups'
const DEFINITIONS = 'address-definitions'
const noOp = () => {}

function useTabs() {
  return useWorkspaceTabs({
    standaloneStudio: false, embeddedStudioTool: false, tenantId: TENANT,
    platformSession: false, locale: 'tr', pageResults: [], onSelectModule: noOp,
  })
}

function MenuAndTabs() {
  const workspace = useTabs()
  return <>
    <WorkspaceSubNav page={workspace.page} locale="tr" token="test-token" pageLabels={[{ page: GROUPS, label: 'Cari Gruplar\u0131', description: '' }]}
      sourceRail={workspace.customerGroupsRail ?? workspace.workCenterRail} onNavigate={workspace.setPage}
      onSelectModule={noOp} activatedModuleMenuItems={[]} />
    <button onClick={() => workspace.setPage(CUSTOMERS)}>Open customers</button>
    <button onClick={() => workspace.setPage(DEFINITIONS)}>Open definitions</button>
    {workspace.moduleTabs.filter(tab => tab.id === GROUPS).map(tab => (
      <button key={tab.id} role="tab" aria-selected={workspace.page === tab.id} onClick={() => workspace.setPage(tab.id)}>{tab.label}</button>
    ))}
    <button onClick={() => workspace.closeModuleTab(GROUPS)}>Close groups</button>
  </>
}

const groupLabel = 'Cari Gruplar\u0131'
const customersMenu = 'Cari Hesaplar'
const definitionsMenu = 'Tan\u0131mlar'
const menu = (name: string) => within(screen.getByRole('navigation', { name }))
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('Cari Grupları submenu origin', () => {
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

  it('highlights the entry in the originating menu, keeps one tab and restores its last explicit origin', () => {
    const first = render(<MenuAndTabs />)
    click('Open customers')
    const customersItem = menu(customersMenu).getByRole('button', { name: groupLabel })
    fireEvent.click(customersItem)
    expect(menu(customersMenu).getByRole('button', { name: groupLabel }).getAttribute('aria-current')).toBe('page')

    click('Open definitions')
    // The group is initially collapsed in Definitions; expanding it is how users reach the shared page.
    const definitions = screen.getByRole('navigation', { name: definitionsMenu })
    const customerAccordion = Array.from(definitions.querySelectorAll('details')).find(details => details.querySelector('summary')?.textContent === 'Cari hesaplar')!
    customerAccordion.open = true
    fireEvent.click(menu(definitionsMenu).getByRole('button', { name: groupLabel }))
    expect(menu(definitionsMenu).getByRole('button', { name: groupLabel }).getAttribute('aria-current')).toBe('page')
    expect(screen.getAllByRole('tab', { name: groupLabel })).toHaveLength(1)

    click('Open customers')
    expect(screen.getByRole('navigation', { name: customersMenu })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: groupLabel }))
    expect(menu(definitionsMenu).getByRole('button', { name: groupLabel }).getAttribute('aria-current')).toBe('page')
    click('Close groups')
    expect(screen.getByRole('navigation', { name: definitionsMenu })).toBeTruthy()

    click('Open customers')
    fireEvent.click(menu(customersMenu).getByRole('button', { name: groupLabel }))
    first.unmount()
    render(<MenuAndTabs />)
    expect(menu(customersMenu).getByRole('button', { name: groupLabel }).getAttribute('aria-current')).toBe('page')
  })

  it('keeps the existing direct route and other definitions pages unchanged', () => {
    window.history.replaceState({}, '', '/?page=' + GROUPS)
    const { result } = renderHook(useTabs)
    expect(result.current.page).toBe(GROUPS)
    expect(result.current.customerGroupsRail).toBeUndefined()
    expect(moduleForPage(GROUPS)?.railId).toBe('modules')
    expect(workspaceMenuRailForPage(GROUPS, 'manufacturing')).toBeUndefined()
    act(() => { result.current.setPage('customer-payment-terms', undefined, 'customers') })
    expect(result.current.customerGroupsRail).toBeUndefined()
    expect(moduleForPage(result.current.page)?.railId).toBe('modules')
  })

  it('keeps the Customers origin when the workspace tab limit delays opening groups', () => {
    const tabs = Array.from({length: 11}, (_, i) => ({id: 'manufacturing-other-' + i, label: 'Test ' + i}))
    tabs.push({id: CUSTOMERS, label: customersMenu})
    sessionStorage.setItem(workspaceStorageKey(TENANT), JSON.stringify({tabs, activePage: CUSTOMERS}))
    const { result } = renderHook(useTabs)
    act(() => { expect(result.current.setPage(GROUPS, undefined, 'customers')).toBe(false) })
    act(() => { result.current.closeTabForBlockedOpen(tabs[0].id) })
    expect(result.current.page).toBe(GROUPS)
    expect(result.current.customerGroupsRail).toBe('customers')
  })
})
