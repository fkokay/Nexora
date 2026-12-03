import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CustomerItem } from './erp-types'
import type { GlobalSearchResult, Locale } from './WorkspaceComponents'
import { api } from './erpApi'
import { CUSTOMER_SEARCH_REQUEST_EVENT } from './customers/customerLabels'
import { setPageParams } from './pageNavigation'
import type { Tenant } from './erp-types'
import type { ModuleMenuSelection } from './ModuleMarketplacePage'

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
  const [customers, setCustomers] = useState<CustomerItem[]>([])
  const [customerSearch, setCustomerSearch] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const normalizedQuery = query.trim().toLocaleLowerCase(locale === 'tr' ? 'tr-TR' : 'en-US')

  const results = useMemo<GlobalSearchResult[]>(() => {
    if (!normalizedQuery) return quickLinks
    const matchingPages = pages.filter(result => `${result.label} ${result.description}`.toLocaleLowerCase(locale === 'tr' ? 'tr-TR' : 'en-US').includes(normalizedQuery))
    const matchingCustomers = customers.map(customer => ({
      kind: 'customer' as const,
      label: customer.name,
      description: `${customer.code} · ${customer.type === 'Supplier' ? 'Tedarikçi' : customer.type === 'Both' ? 'Müşteri / Tedarikçi' : 'Müşteri'}`,
      query: customer.code
    }))
    return [...matchingCustomers, ...matchingPages].slice(0, 10)
  }, [pages, quickLinks, customers, query, normalizedQuery, locale])

  useEffect(() => {
    // Only typed searches preselect: without a query the dialog moves the index over all modules, not over `results`.
    if ((open || page === 'launcher') && normalizedQuery && results.length > 0 && (activeIndex < 0 || activeIndex >= results.length)) setActiveIndex(0)
  }, [open, page, normalizedQuery, activeIndex, results.length])

  const clearQuery = useCallback(() => {
    setQuery('')
    setCustomers([])
    setActiveIndex(-1)
  }, [])

  const changeQuery = useCallback((nextQuery: string) => {
    setQuery(nextQuery)
    setCustomers([])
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
        .then(data => { if (active) setCustomers(data.items) })
        .catch(() => { if (active) setCustomers([]) })
    }, 180)
    return () => { active = false; window.clearTimeout(timer) }
  }, [open, page, normalizedQuery, query, token, tenant?.id])

  return {
    activeIndex, setActiveIndex, open, setOpen, query, customers, customerSearch,
    inputRef, normalizedQuery, results, clearQuery, changeQuery, openSearch,
    toggleSearch, moveActiveIndex, openResult
  }
}
