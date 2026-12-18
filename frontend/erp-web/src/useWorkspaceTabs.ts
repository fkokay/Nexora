import { PRINT_DESIGN_PAGE } from "./commerce-print/printDesignRoute";
import { useCallback, useEffect, useRef, useState } from 'react'
import type { GlobalSearchResult, Locale } from './WorkspaceComponents'
import type { ModuleMenuSelection } from './ModuleMarketplacePage'
import { getInitialPage, isPersistablePage, readWorkspacePreferences, readWorkspaceTabs, workspaceStorageKey, workspaceDirectPage } from './workspace-storage'
import { knownPageTitle, newSalesTabTitle, newStockCardTabTitle } from './workspace-navigation'
import { sharedDefinitionRailForPage, isWorkCenterPage, workCenterRailForPage, type SharedDefinitionRail, type WorkCenterRail, type WorkspaceMenuRail } from './shell/moduleMenus'
import { projectIdFromPage } from './operational-projects/projectWorkspace'
import { STOCK_CARD_ORIGIN_PARAM } from './inventory/stockCardKind'
import { CLOSE_PAGE_EVENT, forgetOpener, OPEN_PAGE_EVENT, RECORDS_DELETED_EVENT, pageParamsOf, setPageParams, tabRecordIds, usePageParams, type RecordsDeletedDetail, type WorkspaceOpenRequest } from './pageNavigation'

type Tab = { id: string; label: string; workCenterRail?: WorkCenterRail; sharedDefinitionRail?: SharedDefinitionRail; customerGroupsRail?: "customers" | "modules" }
type PendingOpen = { page: string; label?: string; sourceRail?: WorkspaceMenuRail }
type Props = {
  standaloneStudio: boolean
  embeddedStudioTool: boolean
  tenantId?: string
  platformSession: boolean
  locale: Locale
  pageResults: GlobalSearchResult[]
  onSelectModule: (selection: ModuleMenuSelection) => void
}

const tabLimitNotice = (locale: Locale) =>
  locale === 'en' ? 'Close a workspace tab before opening another screen.' : 'Yeni ekran açmak için önce bir çalışma sekmesini kapatın.'
export const isTabLimitNotice = (text: string) => text === tabLimitNotice('en') || text === tabLimitNotice('tr')
const tabCleanupNotice = (locale: Locale) =>
  locale === 'en' ? 'You can keep closing tabs.' : 'Sekmeleri kapatmaya devam edebilirsiniz.'
export const isTabCleanupNotice = (text: string) => text === tabCleanupNotice('en') || text === tabCleanupNotice('tr')
export const TAB_LIMIT = 12

export function useWorkspaceTabs({ standaloneStudio, embeddedStudioTool, tenantId, platformSession, locale, pageResults, onSelectModule }: Props) {
  const [page, setActivePage] = useState<string>(() => getInitialPage(standaloneStudio, embeddedStudioTool))
  const [moduleTabs, setModuleTabs] = useState<Tab[]>(() => {
    const saved = readWorkspaceTabs(tenantId)
    const direct = new URLSearchParams(window.location.search)
    // A normal direct link is an open tab, not an ephemeral view that disappears on the first navigation.
    if (!tenantId || platformSession || standaloneStudio || embeddedStudioTool || direct.has('platformTool') || direct.has('systemPreview') ||
        workspaceDirectPage(direct) !== page || !isPersistablePage(page) || saved.length >= TAB_LIMIT || saved.some(tab => tab.id === page)) return saved
    const label = pageResults.find(item => item.page === page)?.label || knownPageTitle(page, locale) || page.replace(/[-_]/g, ' ')
    return [...saved, { id: page, label }]
  })
  const [dirtyTabs, setDirtyTabs] = useState<Set<string>>(() => new Set())
  const [notice, setNotice] = useState('')
  const [pendingCloseTab, setPendingCloseTab] = useState<string | null>(null)
  // The tab that opened each tab through a page action (list → card): closing a deleted record's card returns there.
  const openers = useRef(new Map<string, string>())
  // Several deletes may land before the next render (bulk delete): the handler reads and advances these, not the render's values.
  const latestTabs = useRef({ moduleTabs, page })
  latestTabs.current = { moduleTabs, page }
  // The screen the tab limit refused, and when each tab was last in front: the limit notice lists the least recently used
  // tabs, and closing one from there opens the refused screen.
  const blockedOpen = useRef<PendingOpen | null>(null)
  // Ordinary navigation clears a blocked-open warning, not the follow-up cleanup panel.
  const clearTabLimitNotice = useCallback(() => {
    blockedOpen.current = null
    setNotice(current => isTabLimitNotice(current) ? '' : current)
  }, [])
  const openAfterClose = useRef<PendingOpen | null>(null)
  const tabLastUsed = useRef<Record<string, number>>({})
  /** Opens (or switches to) a tab; false when the tab limit refused it. */
  const setPage = useCallback((nextPage: string, labelOverride?: string, sourceRail?: WorkspaceMenuRail): boolean => {
    if (nextPage === 'launcher' || nextPage === 'dashboard') {
      clearTabLimitNotice()
      setActivePage('launcher')
      return true
    }
    const result = pageResults.find(item => item.page === nextPage)
    if (result?.selection) onSelectModule(result.selection)
    const pageLabel = nextPage === 'erp-assistant' ? (locale === 'en' ? 'AI ERP Assistant' : 'AI ERP Asistanı') : nextPage === 'sales-order-create' ? (locale === 'en' ? 'New sales order' : 'Yeni Sipariş') : nextPage === 'sales-quote-create' ? (locale === 'en' ? 'New quote' : 'Yeni Teklif') : nextPage === 'customer-edit' ? (locale === 'en' ? 'Edit Customer' : 'Cari Düzenle') : undefined
    const designerLabel = nextPage === PRINT_DESIGN_PAGE ? (locale === 'en' ? 'Print Designer' : 'Baskı Tasarımcısı') : undefined
    const projectLabel = projectIdFromPage(nextPage) ? pageParamsOf(nextPage).code || (locale === 'en' ? 'Project' : 'Proje') : undefined
    const params = pageParamsOf(nextPage)
    const knownLabel = labelOverride || designerLabel || projectLabel || newStockCardTabTitle(nextPage, locale, params.id, params[STOCK_CARD_ORIGIN_PARAM]) || newSalesTabTitle(nextPage, locale, params.id) || pageLabel || result?.label || knownPageTitle(nextPage, locale) || (nextPage.startsWith('module:') ? nextPage.split(':').at(-1) || 'Modül' : undefined)
    // Başlığı bilinmeyen ekranda ham anahtar yalnızca yeni sekmede kullanılır; var olan sekmenin başlığı ezilmez.
    const label = knownLabel || nextPage.replace(/[-_]/g, ' ')
    let pendingCustomerAction = false
    try {
      const action = JSON.parse(sessionStorage.getItem('nexora.customer-sales-action') || 'null') as { page?: string; customerId?: string } | null
      pendingCustomerAction = action?.page === nextPage && Boolean(action.customerId)
    } catch { /* Session storage is optional; keep the normal tab limit if unavailable. */ }
    // The latest tabs, not the render's: a tab closed by an event just before this open (CLOSE_PAGE_EVENT) no longer counts.
    const { moduleTabs: openTabs, page: sourcePage } = latestTabs.current
    const workCenterRail = workCenterRailForPage(nextPage, sourceRail)
    const sharedDefinitionRail = sharedDefinitionRailForPage(nextPage, sourceRail)
    if (!pendingCustomerAction && !openTabs.some(tab => tab.id === nextPage) && openTabs.length >= TAB_LIMIT) {
      blockedOpen.current = { page: nextPage, label: labelOverride, sourceRail: workCenterRail ?? sharedDefinitionRail }
      setNotice(tabLimitNotice(locale))
      return false
    }
    clearTabLimitNotice()
    // A menu click can change the context of an already open tab. Do not replace the list's opener with its own form.
    if ((workCenterRail || sharedDefinitionRail) && sourcePage !== nextPage && sourcePage !== 'manufacturing-work-center-create') {
      openers.current.set(nextPage, sourcePage)
    }
    const context = { ...(workCenterRail ? { workCenterRail } : {}), ...(sharedDefinitionRail ? { sharedDefinitionRail } : {}) }
    setActivePage(nextPage)
    setModuleTabs(current => current.some(tab => tab.id === nextPage)
      ? current.map(tab => tab.id === nextPage ? { ...tab, label: knownLabel || tab.label, ...context } : tab)
      : [...current, { id: nextPage, label, ...context }])
    return true
  }, [pageResults, moduleTabs, locale, onSelectModule, clearTabLimitNotice])

  const activeDocumentId = usePageParams(page).id
  useEffect(() => {
    // Saving a standard sales document sets its ID without re-opening the tab.
    // While the saved record's number loads, fall back to the existing record title.
    if (!activeDocumentId) return
    const newTitle = newSalesTabTitle(page, locale)
    const recordTitle = knownPageTitle(page, locale)
    if (!newTitle || !recordTitle || newTitle === recordTitle) return
    setModuleTabs(current => current.some(tab => tab.id === page && tab.label === newTitle)
      ? current.map(tab => tab.id === page ? { ...tab, label: recordTitle } : tab)
      : current)
  }, [activeDocumentId, locale, page])

  // The event listeners below subscribe once and read the latest values from here. A listener that re-subscribes whenever
  // these change is missing for a moment in the commit that follows an open (the children's effects run before the
  // parent's re-subscription), so a page that closes its own tab right after it opens (requestClosePage) was lost.
  const live = useRef({ setPage, moduleTabs, dirtyTabs, pageResults, locale, onSelectModule })
  live.current = { setPage, moduleTabs, dirtyTabs, pageResults, locale, onSelectModule }

  /**
   * Özel sayfanın gezinme eylemi: `replace` ise hedef, açan sekmenin (`from`) yerine açılır. Açan sekme açık değilse, kirliyse
   * ya da hedef zaten açıksa hedef normal yolla (yeni sekme ya da var olan sekmeye geçiş) açılır.
   */
  useEffect(() => {
    const onOpen = (event: Event) => {
      const { setPage, moduleTabs, dirtyTabs, pageResults, locale, onSelectModule } = live.current
      const request = (event as CustomEvent<WorkspaceOpenRequest>).detail
      if (!request || typeof request.page !== 'string' || request.page === '') return
      const from = request.from
      // `keepParams` (back to the opener after a record save/delete): the returning card is not the opener's opener.
      if (from && from !== request.page && !request.keepParams) openers.current.set(request.page, from)
      if (request.notice) setNotice(request.notice)
      const canReplace = request.replace && !!from && from !== request.page && request.page !== 'launcher' && request.page !== 'dashboard'
        && moduleTabs.some(tab => tab.id === from) && !moduleTabs.some(tab => tab.id === request.page) && !dirtyTabs.has(from)
      if (!canReplace) {
        // A refused open (tab limit) did not open the tab: the opener openWorkspacePage recorded for it is dropped.
        if (!setPage(request.page) && !request.keepParams) { forgetOpener(request.page); openers.current.delete(request.page) }
        return
      }
      const result = pageResults.find(item => item.page === request.page)
      if (result?.selection) onSelectModule(result.selection)
      const params = pageParamsOf(request.page)
      const label = newStockCardTabTitle(request.page, locale, params.id, params[STOCK_CARD_ORIGIN_PARAM]) || newSalesTabTitle(request.page, locale, params.id) || result?.label || knownPageTitle(request.page, locale) || request.page.replace(/[-_]/g, ' ')
      clearTabLimitNotice()
      setActivePage(request.page)
      setModuleTabs(current => current.map(tab => tab.id === from ? { id: request.page, label } : tab))
      if (from) {
        openers.current.delete(request.page)
        // The replaced tab is gone: opened again later (menu, rail) it was opened directly, not by its old opener.
        openers.current.delete(from)
        forgetOpener(from)
      }
    }
    window.addEventListener(OPEN_PAGE_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_PAGE_EVENT, onOpen)
  }, [clearTabLimitNotice])

  const removeModuleTab = useCallback((tabId: string) => {
    const { moduleTabs: currentTabs, page: currentPage } = latestTabs.current
    if (tabId === 'dashboard' || !currentTabs.some(tab => tab.id === tabId)) return false
    const nextTabs = currentTabs.filter(tab => tab.id !== tabId)
    latestTabs.current = { moduleTabs: nextTabs, page: currentPage }
    setModuleTabs(current => current.filter(tab => tab.id !== tabId))
    // A closed tab forgets its page params: reopening it from the menu or the rail starts without the last record (e.g. a
    // card opened for editing with `customerId` reopens as a new card).
    setPageParams(tabId, {})
    const opener = tabId === PRINT_DESIGN_PAGE || isWorkCenterPage(tabId) || tabId === 'customer-groups' || projectIdFromPage(tabId) ? openers.current.get(tabId) : undefined
    openers.current.delete(tabId)
    forgetOpener(tabId)
    clearTabLimitNotice()
    setDirtyTabs(current => { const next = new Set(current); next.delete(tabId); return next })
    if (currentPage === tabId) setPage(nextTabs.find(tab => tab.id === opener)?.id || nextTabs.at(-1)?.id || 'launcher')
    return true
  }, [setPage, clearTabLimitNotice])

  /**
   * A deleted record's tabs close without the unsaved-changes prompt (the record no longer exists); other tabs keep their
   * state. `from` (the deleting tab, else the active one) stays open unless `closeSource`. An active closed tab hands over
   * to the tab that opened it, else to the deleting tab, else to the last remaining tab.
   */
  useEffect(() => {
    const onDeleted = (event: Event) => {
      const { setPage } = live.current
      const detail = (event as CustomEvent<RecordsDeletedDetail>).detail
      if (!detail || !Array.isArray(detail.ids) || detail.ids.length === 0) return
      const deleted = new Set(detail.ids)
      const { moduleTabs, page } = latestTabs.current
      const source = detail.from ?? page
      const closing = new Set(moduleTabs.filter(tab => tab.id !== 'dashboard' && (tab.id !== source || detail.closeSource === true)
        && [...tabRecordIds(tab.id)].some(id => deleted.has(id))).map(tab => tab.id))
      if (closing.size === 0) return
      const nextTabs = moduleTabs.filter(tab => !closing.has(tab.id))
      let nextPage = page
      setModuleTabs(nextTabs)
      for (const tabId of closing) setPageParams(tabId, {})
      clearTabLimitNotice()
      setDirtyTabs(current => { const next = new Set(current); for (const tabId of closing) next.delete(tabId); return next })
      setPendingCloseTab(current => current && closing.has(current) ? null : current)
      if (closing.has(page)) {
        const open = (tabId: string | undefined) => tabId && nextTabs.some(tab => tab.id === tabId) ? tabId : undefined
        nextPage = open(openers.current.get(page)) || open(source) || nextTabs.at(-1)?.id || 'launcher'
        setPage(nextPage)
      }
      for (const tabId of closing) { openers.current.delete(tabId); forgetOpener(tabId) }
      latestTabs.current = { moduleTabs: nextTabs, page: nextPage === 'dashboard' ? 'launcher' : nextPage }
    }
    window.addEventListener(RECORDS_DELETED_EVENT, onDeleted)
    return () => window.removeEventListener(RECORDS_DELETED_EVENT, onDeleted)
  }, [clearTabLimitNotice])

  /**
   * A page asks to close its own tab without the unsaved-changes prompt (requestClosePage: a record card after its save or
   * delete). It reads and advances the latest tabs like a delete, so an open request right after it (back to the opener) sees
   * the tab already gone. An active closed tab hands over to the tab that opened it, else to the last remaining tab.
   */
  useEffect(() => {
    const onClose = (event: Event) => {
      const { setPage } = live.current
      const tabId = (event as CustomEvent<{ page?: unknown }>).detail?.page
      if (typeof tabId !== 'string' || tabId === '' || tabId === 'dashboard') return
      const { moduleTabs, page } = latestTabs.current
      setPageParams(tabId, {})
      forgetOpener(tabId)
      if (!moduleTabs.some(tab => tab.id === tabId)) { openers.current.delete(tabId); return }
      const nextTabs = moduleTabs.filter(tab => tab.id !== tabId)
      let nextPage = page
      setModuleTabs(current => current.filter(tab => tab.id !== tabId))
      clearTabLimitNotice()
      setDirtyTabs(current => { const next = new Set(current); next.delete(tabId); return next })
      setPendingCloseTab(current => current === tabId ? null : current)
      latestTabs.current = { moduleTabs: nextTabs, page }
      if (page === tabId) {
        const opener = openers.current.get(tabId)
        nextPage = (opener && nextTabs.some(tab => tab.id === opener) ? opener : undefined) || nextTabs.at(-1)?.id || 'launcher'
        setPage(nextPage)
      }
      openers.current.delete(tabId)
      latestTabs.current = { moduleTabs: nextTabs, page: nextPage === 'dashboard' ? 'launcher' : nextPage }
    }
    window.addEventListener(CLOSE_PAGE_EVENT, onClose)
    return () => window.removeEventListener(CLOSE_PAGE_EVENT, onClose)
  }, [clearTabLimitNotice])

  const closeModuleTab = useCallback((tabId: string) => {
    if (tabId === 'dashboard') return
    if (dirtyTabs.has(tabId) && readWorkspacePreferences().confirmTabClose !== false) {
      setPendingCloseTab(tabId)
      return
    }
    removeModuleTab(tabId)
  }, [dirtyTabs, removeModuleTab])

  /** Frees space for the refused screen, then lets the user continue closing clean tabs in the same panel. */
  const closeTabForBlockedOpen = useCallback((tabId: string) => {
    const pending = blockedOpen.current
    if (dirtyTabs.has(tabId) || !removeModuleTab(tabId)) return
    // A shortcut can occasionally leave more than TAB_LIMIT tabs open. Keep the original request and warning until
    // closing enough tabs really makes a slot available.
    if (pending && latestTabs.current.moduleTabs.length >= TAB_LIMIT) {
      blockedOpen.current = pending
      setNotice(tabLimitNotice(locale))
      return
    }
    if (pending) openAfterClose.current = pending
    blockedOpen.current = null
    setNotice(tabCleanupNotice(locale))
  }, [dirtyTabs, removeModuleTab, locale])
  useEffect(() => {
    const pending = openAfterClose.current
    if (!pending) return
    openAfterClose.current = null
    if (moduleTabs.length < TAB_LIMIT) setPage(pending.page, pending.label, pending.sourceRail)
  }, [moduleTabs, setPage])
  useEffect(() => { tabLastUsed.current[page] = Date.now() }, [page])
  const dismissNotice = useCallback(() => { blockedOpen.current = null; openAfterClose.current = null; setNotice('') }, [])

  const confirmCloseModuleTab = useCallback(() => {
    if (pendingCloseTab) removeModuleTab(pendingCloseTab)
    setPendingCloseTab(null)
  }, [pendingCloseTab, removeModuleTab])

  const moveModuleTab = useCallback((draggedId: string, targetId: string) => {
    if (draggedId === targetId) return
    setModuleTabs(current => {
      const from = current.findIndex(tab => tab.id === draggedId)
      const to = current.findIndex(tab => tab.id === targetId)
      if (from < 0 || to < 0) return current
      const next = [...current]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return next
    })
  }, [])

  const resetWorkspace = useCallback(() => {
    setModuleTabs([])
    setActivePage('launcher')
    setDirtyTabs(new Set())
    dismissNotice()
  }, [dismissNotice])

  const markTabClean = useCallback(() => setDirtyTabs(current => { const next = new Set(current); next.delete(page); return next }), [page])

  useEffect(() => {
    if (!tenantId || platformSession || standaloneStudio || page.startsWith('custom-page-preview:')) return
    const safeTabs = moduleTabs.filter(tab => isPersistablePage(tab.id))
    try {
      if (readWorkspacePreferences().rememberTabs === false) sessionStorage.removeItem(workspaceStorageKey(tenantId))
      else sessionStorage.setItem(workspaceStorageKey(tenantId), JSON.stringify({ tabs: safeTabs, activePage: isPersistablePage(page) ? page : 'launcher' }))
    } catch { /* Workspace restore is optional when browser storage is unavailable. */ }
  }, [page, moduleTabs, tenantId, platformSession, standaloneStudio])

  useEffect(() => {
    if (page.startsWith('custom-page-preview:')) return
    const persistAfterPreferenceChange = () => {
      if (!tenantId || platformSession || standaloneStudio) return
      const safeTabs = moduleTabs.filter(tab => isPersistablePage(tab.id))
      try {
        const preferences = readWorkspacePreferences()
        if (preferences.rememberTabs === false || preferences.restoreTabs === false) sessionStorage.removeItem(workspaceStorageKey(tenantId))
        else sessionStorage.setItem(workspaceStorageKey(tenantId), JSON.stringify({ tabs: safeTabs, activePage: isPersistablePage(page) ? page : 'launcher' }))
      } catch { /* Workspace restore is optional when browser storage is unavailable. */ }
    }
    window.addEventListener('nexora:preferences-saved', persistAfterPreferenceChange)
    return () => window.removeEventListener('nexora:preferences-saved', persistAfterPreferenceChange)
  }, [page, moduleTabs, tenantId, platformSession, standaloneStudio])

  useEffect(() => {
    window.addEventListener('nexora:workspace-clean', markTabClean)
    return () => window.removeEventListener('nexora:workspace-clean', markTabClean)
  }, [markTabClean])

  const activeTab = moduleTabs.find(tab => tab.id === page)
  const workCenterRail = workCenterRailForPage(page, activeTab?.workCenterRail)
  const sharedDefinitionRail = sharedDefinitionRailForPage(page, activeTab?.sharedDefinitionRail ?? activeTab?.customerGroupsRail)
  return { page, setActivePage, setPage, moduleTabs, workCenterRail, sharedDefinitionRail, setModuleTabs, dirtyTabs, setDirtyTabs, notice, setNotice, closeModuleTab, closeTabForBlockedOpen, dismissNotice, tabLastUsed: tabLastUsed.current, confirmCloseModuleTab, pendingCloseTab, cancelCloseModuleTab: () => setPendingCloseTab(null), moveModuleTab, resetWorkspace }
}
