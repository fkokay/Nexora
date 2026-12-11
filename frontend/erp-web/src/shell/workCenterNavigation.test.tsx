// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { moduleForPage, subNavRowForPage } from './moduleMenus'
import { useWorkspaceTabs } from '../useWorkspaceTabs'
import { activeTenantKey, tokenKey, workspaceStorageKey } from '../workspace-storage'

const TENANT = 'work-center-menu-test'
const LIST = 'manufacturing-work-centers'
const CREATE = 'manufacturing-work-center-create'
const PRODUCTION = 'manufacturing-orders'
const DEFINITIONS = 'address-definitions'

function setup() {
  return renderHook(() => useWorkspaceTabs({
    standaloneStudio: false, embeddedStudioTool: false, tenantId: TENANT, platformSession: false,
    locale: 'tr', pageResults: [], onSelectModule: () => {},
  }))
}

describe('Work centers module context', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    localStorage.setItem(tokenKey, 'test-token')
    localStorage.setItem(activeTenantKey, JSON.stringify({ id: TENANT }))
  })
  afterEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    window.history.replaceState({}, '', '/')
  })

  it('keeps one list tab and applies the last standard menu used to open it', () => {
    const { result, unmount } = setup()
    const navigate = (page: string, rail?: 'manufacturing' | 'modules') => act(() => { result.current.setPage(page, undefined, rail) })
    navigate(PRODUCTION)
    navigate(LIST, 'manufacturing')
    expect(moduleForPage(result.current.page, result.current.workCenterRail)?.railId).toBe('manufacturing')
    navigate(DEFINITIONS)
    navigate(LIST, 'modules')
    expect(moduleForPage(result.current.page, result.current.workCenterRail)?.railId).toBe('modules')
    expect(result.current.moduleTabs.filter(tab => tab.id === LIST)).toHaveLength(1)
    navigate(PRODUCTION)
    navigate(LIST) // select the open workspace tab, not a new menu origin
    expect(result.current.workCenterRail).toBe('modules')
    unmount()
    const restored = setup()
    expect(restored.result.current.page).toBe(LIST)
    expect(restored.result.current.workCenterRail).toBe('modules')
  })

  it('keeps the active Work centers row for the form and returns to the opener on close', () => {
    const { result } = setup()
    const navigate = (page: string, rail?: 'modules') => act(() => { result.current.setPage(page, undefined, rail) })
    navigate(DEFINITIONS)
    navigate(LIST, 'modules')
    navigate(CREATE, 'modules')
    expect(subNavRowForPage(result.current.page)).toBe(LIST)
    expect(moduleForPage(result.current.page, result.current.workCenterRail)?.railId).toBe('modules')
    navigate(PRODUCTION)
    navigate(CREATE)
    act(() => result.current.closeModuleTab(CREATE))
    expect(result.current.page).toBe(LIST)
    expect(result.current.workCenterRail).toBe('modules')
    act(() => result.current.closeModuleTab(LIST))
    expect(result.current.page).toBe(DEFINITIONS)
  })

  it('opens a direct route in Production and ignores a context on any unrelated screen', () => {
    window.history.replaceState({}, '', '/?page=' + LIST)
    const { result } = setup()
    expect(result.current.page).toBe(LIST)
    expect(result.current.workCenterRail).toBeUndefined()
    expect(moduleForPage(result.current.page)?.railId).toBe('manufacturing')
    act(() => { result.current.setPage('customer-groups', undefined, 'manufacturing') })
    expect(moduleForPage(result.current.page, result.current.workCenterRail)?.railId).toBe('modules')
    expect(result.current.workCenterRail).toBeUndefined()
  })

  it('keeps the selected context when the tab limit delays opening the screen', () => {
    const tabs = Array.from({ length: 11 }, (_, i) => ({ id: 'manufacturing-other-' + i, label: 'Test ' + i }))
    tabs.push({ id: DEFINITIONS, label: 'Tanımlar' })
    sessionStorage.setItem(workspaceStorageKey(TENANT), JSON.stringify({ tabs, activePage: DEFINITIONS }))
    const { result } = setup()
    act(() => { expect(result.current.setPage(LIST, undefined, 'modules')).toBe(false) })
    act(() => result.current.closeTabForBlockedOpen(tabs[0].id))
    expect(result.current.page).toBe(LIST)
    expect(result.current.workCenterRail).toBe('modules')
  })
})
