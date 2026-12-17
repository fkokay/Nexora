import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CustomerItem } from './erp-types'
import type { GlobalSearchResult, Locale } from './WorkspaceComponents'
import { api } from './erpApi'
import { CUSTOMER_SEARCH_REQUEST_EVENT } from './customers/customerLabels'
import { setPageParams } from './pageNavigation'
import type { Tenant } from './erp-types'
import type { ModuleMenuSelection } from './ModuleMarketplacePage'
import { authorizedReportQuickLinks, customerReportPage, mergeReportSearchPages, normalizeReportSearch, useReadyReportCatalog } from './ready-reports/readyReportCatalog'

const emptyCustomers: CustomerItem[] = []

type Props = {
  pages: GlobalSearchResult[]
  quickLinks: GlobalSearchResult[]
  locale: Locale
  token: string
  tenant: Tenant | null
  page: string
  setPage: (page: string, label?: string) => void
  onSelectModule: (selection: ModuleMenuSelection) => void
}

export function useWorkspaceSearch({ pages, quickLinks, locale, token, tenant, page, setPage, onSelectModule }: Props) {
  const [activeIndex, setActiveIndex] = useState(-1)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [customerMatches, setCustomerMatches] = useState<{ tenantId: string; token: string; query: string; items: CustomerItem[] } | null>(null)
  const [customerSearch, setCustomerSearch] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const customers = customerMatches && customerMatches.tenantId === tenant?.id && customerMatches.token === token && customerMatches.query === query
    ? customerMatches.items : emptyCustomers
  const normalizedQuery = normalizeReportSearch(query)
  const { items: reports } = useReadyReportCatalog(token, !!tenant && (open || page === 'launcher'), tenant?.id)
  const authorizedPages = useMemo(() => mergeReportSearchPages(pages, reports, locale), [pages, reports, locale])
  const authorizedQuickLinks = useMemo(() => authorizedReportQuickLinks(quickLinks, authorizedPages), [quickLinks, authorizedPages])

  const results = useMemo<GlobalSearchResult[]>(() => {
    if (!normalizedQuery) return authorizedQuickLinks
    const matchingPages = authorizedPages.flatMap(result => {
      const label = normalizeReportSearch(result.label)
      const terms = (result.searchTerms ?? []).map(normalizeReportSearch)
      const rank = label === normalizedQuery || terms.includes(normalizedQuery) ? 0 :
        label.startsWith(normalizedQuery) || terms.some(term => term.startsWith(normalizedQuery)) ? 1 :
          label.includes(normalizedQuery) || terms.some(term => term.includes(normalizedQuery)) ? 2 :
            normalizeReportSearch(result.description).includes(normalizedQuery) ? 3 : -1
      return rank < 0 ? [] : [{ result, rank }]
    }).sort((a, b) => a.rank - b.rank).map(({ result }) => result)
    const matchingCustomers = customers.map(customer => ({
      kind: 'customer' as const,
      label: customer.name,
      description: `${customer.code} · ${customer.type === 'Supplier' ? 'Tedarikçi' : customer.type === 'Both' ? 'Müşteri / Tedarikçi' : 'Müşteri'}`,
      query: customer.code
    }))
    return [...matchingCustomers, ...matchingPages]
  }, [authorizedPages, authorizedQuickLinks, customers, normalizedQuery])

  useEffect(() => {
    // Only typed searches preselect: without a query the dialog moves the index over all modules, not over `results`.
    if ((open || page === 'launcher') && normalizedQuery && results.length > 0 && (activeIndex < 0 || activeIndex >= results.length)) setActiveIndex(0)
  }, [open, page, normalizedQuery, activeIndex, results.length])

  const clearQuery = useCallback(() => {
    setQuery('')
    setCustomerMatches(null)
    setActiveIndex(-1)
  }, [])

  const changeQuery = useCallback((nextQuery: string) => {
    setQuery(nextQuery)
    setCustomerMatches(null)
    setActiveIndex(-1)
  }, [])

  const openSearch = useCallback(() => {
    clearQuery()
    setOpen(true)
    window.setTimeout(() => inputRef.current?.focus(), 0)
  }, [clearQuery])

  const toggleSearch = useCallback(() => {
    if (open) setOpen(false)
    else openSearch()
  }, [open, openSearch])

  const moveActiveIndex = useCallback((delta: number, itemCount = results.length) => {
    setActiveIndex(current => {
      if (itemCount <= 0) return -1
      if (current < 0 && delta < 0) return itemCount - 1
      return Math.max(0, Math.min(itemCount - 1, current + delta))
    })
  }, [results.length])

  const openResult = useCallback((result: GlobalSearchResult) => {
    if (result.kind === 'customer') {
      setCustomerSearch(result.query || result.label)
      // The Cari Hesaplar system page reads the search from its page param `q` (its search box's searchParam).
      setPageParams('customers', { q: result.query || result.label })
      setPage('customers')
      // A Cari Hesaplar list that is already open applies the search again, even when the text is unchanged.
      window.dispatchEvent(new CustomEvent(CUSTOMER_SEARCH_REQUEST_EVENT, { detail: result.query || result.label }))
    } else if (result.kind === 'report' && result.page) {
      if (customerReportPage(result.page)) setPageParams(result.page, {})
      setPage(result.page)
    } else if (result.kind === 'custom-menu' && result.page) {
      setPage(result.page, result.label)
    } else if (result.selection && result.page) {
      onSelectModule(result.selection)
      setPage(result.page, result.label)
    } else if (result.page) {
      setPage(result.page)
    }
    setActiveIndex(-1)
    setOpen(false)
  }, [onSelectModule, setPage])

  useEffect(() => {
    if ((!open && page !== 'launcher') || normalizedQuery.length < 1 || !token || !tenant) return
    let active = true
    const timer = window.setTimeout(() => {
      void api<{ items: CustomerItem[]; totalCount: number }>(`/api/customers/?q=${encodeURIComponent(query.trim())}&page=1&pageSize=6`, token)
        .then(data => { if (active) setCustomerMatches({ tenantId: tenant.id, token, query, items: data.items }) })
        .catch(() => { if (active) setCustomerMatches(null) })
    }, 180)
    return () => { active = false; window.clearTimeout(timer) }
  }, [open, page, normalizedQuery, query, token, tenant?.id])

  return {
    activeIndex, setActiveIndex, open, setOpen, query, customers, customerSearch,
    inputRef, normalizedQuery, results, authorizedPages, authorizedQuickLinks, clearQuery, changeQuery, openSearch,
    toggleSearch, moveActiveIndex, openResult
  }
}
