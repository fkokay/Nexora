import { purchaseForms } from "../request-create/purchaseFormNavigation";
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { moduleForPage, moduleMenus, STANDALONE_PAGES, SUBROUTE_PARENTS, subNavRows } from './moduleMenus'
import { workbenchRailItems } from './railItems'
import { PAYMENT_INSTRUMENT_CREATE } from "../payment-instruments/paymentInstrumentCreateNavigation"
import { HR_EMPLOYEE_VIEW_TAB } from '../system-pages/systemPageKeys'
import { requestCreatePages, SALES_REQUEST_EDIT_PAGE, SALES_REQUEST_VIEW_PAGE, PURCHASE_REQUEST_EDIT_PAGE, PURCHASE_REQUEST_VIEW_PAGE } from '../request-create/requestCreateNavigation'

import { settingsCategoryForRoute } from '../workspace-settings/settingsRoutes'

const routerSource = readFileSync(resolve(__dirname, '../WorkspacePageRouter.tsx'), 'utf8')
const readOnlyAliasRoutes = /key === HR_EMPLOYEE_VIEW_TAB\b/.test(routerSource) ? [HR_EMPLOYEE_VIEW_TAB] : []
const fullPageRequestRoutes = /const createKind = requestCreateKind\(key\)/.test(routerSource) ? Object.values(requestCreatePages) : []
const fullPageRequestRecordRoutes = /key === SALES_REQUEST_VIEW_PAGE \|\| key === SALES_REQUEST_EDIT_PAGE/.test(routerSource)
  ? [SALES_REQUEST_VIEW_PAGE, SALES_REQUEST_EDIT_PAGE] : []
const purchaseRequestRecordRoutes = /key === PURCHASE_REQUEST_VIEW_PAGE \|\| key === PURCHASE_REQUEST_EDIT_PAGE/.test(routerSource)
  ? [PURCHASE_REQUEST_VIEW_PAGE, PURCHASE_REQUEST_EDIT_PAGE] : []
const fullPagePurchaseForms = /const purchaseForm = purchaseFormOf\(key\)/.test(routerSource) ? purchaseForms.map(form=>form.page) : []
const paymentInstrumentCreateRoutes = /key === PAYMENT_INSTRUMENT_CREATE\b/.test(routerSource) ? [PAYMENT_INSTRUMENT_CREATE] : []
const settingsDeepLinks = /const settingsCategory = settingsCategoryForRoute\(page\)/.test(routerSource)
  ? STANDALONE_PAGES.filter((page) => settingsCategoryForRoute(page) !== undefined) : []
const routedPages = [...new Set([...routerSource.matchAll(/page === "([^"]+)"/g)].map((match) => match[1]).concat(readOnlyAliasRoutes, paymentInstrumentCreateRoutes, fullPageRequestRoutes, fullPageRequestRecordRoutes, purchaseRequestRecordRoutes, fullPagePurchaseForms, settingsDeepLinks))]

describe('module menus', () => {
  it('reads a non-trivial set of routed pages from the router', () => {
    expect(routedPages.length).toBeGreaterThan(60)
    expect(routedPages).toContain('inventory-stock')
  })

  it('every routed page belongs to a module menu or STANDALONE_PAGES; definition links may also appear in their original module', () => {
    const problems = routedPages.flatMap((page) => {
      const owners = moduleMenus.filter((menu) => menu.pages.includes(page)).map((menu) => menu.railId)
      const standalone = STANDALONE_PAGES.includes(page)
      const count = owners.length + (standalone ? 1 : 0)
      const sharedDefinitionLink = owners.includes('modules') && owners.length === 2 && !standalone
      return count >= 1 && (count === 1 || sharedDefinitionLink) ? [] : [`${page}: ${[...owners, ...(standalone ? ['STANDALONE'] : [])].join(', ') || 'none'}`]
    })
    expect(problems).toEqual([])
  })

  it('every module page and standalone page is routed (no stale keys)', () => {
    const listed = [...moduleMenus.flatMap((menu) => menu.pages), ...STANDALONE_PAGES]
    // launcher/dashboard are rendered by App before the router is reached.
    const notRouted = listed.filter((page) => !routedPages.includes(page) && page !== 'launcher' && page !== 'dashboard')
    expect(notRouted).toEqual([])
  })

  it('fixed-asset menu lists its own screens (not hidden as sub-routes)', () => {
    const menu = moduleForPage('fixed-assets')!
    expect(subNavRows(menu)).toEqual(expect.arrayContaining(['fixed-assets', 'fixed-asset-depreciation-run', 'fixed-asset-assignments', 'fixed-asset-depreciation-report', 'fixed-asset-categories']))
  })

  it('every module menu railId exists in the rail items', () => {
    const railIds = workbenchRailItems.map((item) => item.id)
    expect(moduleMenus.map((menu) => menu.railId).filter((id) => !railIds.includes(id))).toEqual([])
    expect(new Set(moduleMenus.map((menu) => menu.railId)).size).toBe(moduleMenus.length)
  })

  it('each rail item opens a page of its own module', () => {
    const mismatched = workbenchRailItems
      .filter((item) => moduleMenus.some((menu) => menu.railId === item.id))
      .filter((item) => !moduleMenus.find((menu) => menu.railId === item.id)!.pages.includes(item.page))
      .map((item) => item.id)
    expect(mismatched.filter((id) => id !== 'customer-create')).toEqual([])
  })

  it('places the stock card shortcut directly after Stock and opens the stock create page', () => {
    const stockIndex = workbenchRailItems.findIndex((item) => item.id === 'inventory')
    const shortcut = workbenchRailItems[stockIndex + 1]
    expect(shortcut).toMatchObject({ id: 'inventory-stock-create', page: 'inventory-stock-create', label: ['Stok Ekle', 'New Stock'] })
    expect(shortcut.icon.displayName).toBe('PackagePlus')
  })

  it('sub-routes sit in the same module as their parent screen', () => {
    const problems = Object.entries(SUBROUTE_PARENTS).filter(([child, parent]) => {
      const menu = moduleForPage(child)
      return !menu || !menu.pages.includes(parent) || parent in SUBROUTE_PARENTS
    })
    expect(problems).toEqual([])
  })

  it('keeps financing institutions under the credit list without adding a duplicate Finance row', () => {
    const institutions = 'finance-credit-institutions'
    const parent = 'finance-credit-facilities'
    const finance = moduleForPage(institutions)!
    expect(finance.railId).toBe('finance')
    expect(finance).toBe(moduleForPage(parent))
    expect(SUBROUTE_PARENTS[institutions]).toBe(parent)
    expect(subNavRows(finance)).toContain(parent)
    expect(subNavRows(finance)).not.toContain(institutions)
  })

  it('moduleForPage maps screens to their rail module', () => {
    expect(moduleForPage('inventory-stock')?.railId).toBe('inventory')
    expect(moduleForPage('inventory-transfers')?.railId).toBe('warehouse')
    expect(moduleForPage('sales-requests')?.railId).toBe('purchasing')
    expect(moduleForPage('sales-order-create')?.railId).toBe('sales')
    expect(moduleForPage('finance-credit-security-create')?.railId).toBe('finance')
    expect(moduleForPage('address-definitions')?.railId).toBe('modules')
    expect(moduleForPage('customer-groups')?.railId).toBe('modules')
    expect(moduleForPage('settings')).toBeUndefined()
    expect(moduleForPage('custom-page:abc')).toBeUndefined()
  })

  it('subNavRows omits sub-routes and pages the tenant hid', () => {
    const inventory = moduleMenus.find((menu) => menu.railId === 'inventory')!
    expect(subNavRows(inventory)).toContain('inventory-stock')
    expect(subNavRows(inventory)).not.toContain('inventory-stock-create')
    const rows = subNavRows(inventory, new Set(['inventory-stock-movements']))
    expect(rows).not.toContain('inventory-stock-movements')
    expect(rows).toContain('inventory-stock')
    // Hiding is presentation only: the page still belongs to its module for routing.
    expect(moduleForPage('inventory-stock-movements')?.railId).toBe('inventory')
    const purchasing = moduleForPage('sales-purchase-invoice-entry')!
    expect(purchasing.railId).toBe('purchasing')
    expect(subNavRows(purchasing)).not.toContain('sales-purchase-invoice-entry')
  })
})
