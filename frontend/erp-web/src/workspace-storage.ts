import type { Tenant } from './erp-types'
import { requestCreateKind } from './request-create/requestCreateNavigation'
import { canBeSystemPage, canBeSystemPageAlias } from './system-pages/systemPageKeys'

export const tokenKey='aierp.accessToken'
export const refreshTokenKey='aierp.refreshToken'
export const activeTenantKey='aierp.tenant'
export const platformAdminAvailableKey='aierp.platformAdminAvailable'
export const platformSessionKey='aierp.platformSession'
const platformCustomizationPages=['modules','custom-forms','workflows','business-rules','reports','custom-lists','screen-views','custom-menus','settings','ai-settings']
export const workspaceStorageKey=(tenantId:string)=>`aierp.workspace.${tenantId}`
const workspacePreferencesKey=()=>`aierp.workspace-preferences.${encodeURIComponent((localStorage.getItem('aierp.user')||'user').trim().toLocaleLowerCase('tr-TR'))}`
export function readWorkspacePreferences(){try{return JSON.parse(localStorage.getItem(workspacePreferencesKey())||'{}') as {defaultPage?:string;rememberTabs?:boolean;restoreTabs?:boolean;confirmTabClose?:boolean}}catch{return {}}}
const persistablePages=new Set(['projects','foreign-trade','integrations','erp-assistant','screen-views','custom-lists','custom-menus','business-rules','reports','workflows','custom-forms','customers','customer-create','customer-edit','customer-ledger','customer-card','customer-balance-report','customer-aging-report','customer-groups','crm-opportunities','crm-opportunity-create','fixed-assets','fixed-asset-create','fixed-asset-card','human-resources','modules','inventory-tracking','inventory-stock-movements','inventory-locations','inventory-stock','inventory-stock-create','inventory-services','inventory-stock-card','inventory-categories','inventory-units','inventory-vat-rates','customer-payment-terms','inventory-cost','inventory-warehouses','inventory-transfers','commercial-contracts','sales-requests','sales-purchase-quotes','sales-quotes','sales-quote-create','sales-orders','sales-order-create','sales-invoices','sales-invoice-document','sales-deliveries','sales-promotions','sales-campaign-performance','sales-distribution','sales-purchasing','sales-purchase-invoices','sales-purchase-receipts','sales-returns','sales-purchase-returns','sales-customer-requests','sales-purchase-delivery-notes','sales-purchase-invoice-drafts','manufacturing-order-create','finance-accounts','finance-banks','finance-statements','finance-cash-flow','finance-fx','finance-ledger','finance-ledger-chart','finance-ledger-mappings','finance-journal-voucher-document','finance-trial-balance','finance-balance-sheet','finance-journal-ledger','finance-transfer-sources','finance-budget','finance-cash-budget','finance-exposure','finance-maturities','finance-instruments','finance-instrument-create','finance-credit-facilities','finance-credit-facility-create','finance-credit-schedule-create','finance-credit-movement-create','finance-credit-repayment-create','finance-credit-security-create','ai-settings','audit','access','company-settings','license-settings','settings','hr-employees','hr-employee-create','hr-leave-requests','hr-attendance','hr-period-summary','foreign-trade-case'])
// Native routes have no published system-page definition but are still normal workspace tabs.
const nativeReportAndSettingsPages = new Set([
  'inventory-stock-balance-report', 'inventory-stock-movement-report', 'warehouse-location-report', 'warehouse-transfer-report',
  'inventory-stock-count', 'sales-quick-sale', 'ready-reports', 'foreign-trade-reports', 'sales-purchase-invoice-entry',
  'hr-payroll-rule-sets', 'settings-series', 'settings-members', 'settings-e-transactions', 'settings-notifications', 'settings-storage', 'settings-system',
])
// Old entry links dispatch to a real document tab. Do not restore the redirect itself as a saved tab.
const directEntryPages = new Set([
  'sales-invoice-create', 'sales-delivery-create', 'sales-purchase-order-create', 'finance-journal-vouchers',
])
// Every key with a system page standard (or alias) is a built-in screen too: ?page=<key> and the system preview open it.
export const isPersistablePage=(page:string)=>persistablePages.has(page)||nativeReportAndSettingsPages.has(page)||canBeSystemPage(page)||canBeSystemPageAlias(page)||page.startsWith('manufacturing-')||page.startsWith('module:')||page.startsWith('custom-page:')||page==='address-definitions'
const guidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
/**
 * Studio's "ERP'de önizle" for a system page draft: `?page=<screenKey>&systemPreview=<draftId>`. The workspace opens the
 * built-in screen (module menu, breadcrumb, tab title) and renders the draft in it. Null without a valid pair.
 */
export function readSystemPreview(search=window.location.search):{screenKey:string;previewId:string}|null{
  const query=new URLSearchParams(search)
  const screenKey=query.get('page'), previewId=query.get('systemPreview')
  if(!screenKey||!previewId||!/^[a-z0-9-]{1,39}$/.test(screenKey)||!isPersistablePage(screenKey)||!guidPattern.test(previewId))return null
  return {screenKey,previewId}
}
// Read once at load: the preview belongs to the page the window was opened for, not to later navigation.
let initialSystemPreview:{screenKey:string;previewId:string}|null|undefined
/** The draft id to preview for this built-in screen key (see readSystemPreview), or undefined. */
export function systemPreviewFor(screenKey:string):string|undefined{
  if(initialSystemPreview===undefined)initialSystemPreview=typeof window==='undefined'?null:readSystemPreview()
  return initialSystemPreview?.screenKey===screenKey?initialSystemPreview.previewId:undefined
}
/** Tests: forget the preview captured at load. */
export function resetSystemPreviewForTests(){initialSystemPreview=undefined}
// A bare legacy bookmark always used to display rules. Do not repurpose links carrying
// payroll context or change the in-app identity of open/restored Payroll and Pay tabs.
export function workspaceDirectPage(query: URLSearchParams): string | null {
  const page = query.get('page')
  if (page === 'human-resources' && [...query.keys()].every(key => key === 'page' || key === 'section')
      && (query.size === 1 || (query.size === 2 && query.get('section') === 'rules'))) return 'hr-payroll-rule-sets'
  return page
}
export function getInitialPage(standaloneStudio:boolean,embeddedStudioTool=false){
  if(!embeddedStudioTool&&localStorage.getItem(platformSessionKey)==='true')return 'platform-tenants'
  if(standaloneStudio)return 'studio'
  const query = new URLSearchParams(window.location.search)
  const previewId = query.get('customPagePreview')
  if (previewId && guidPattern.test(previewId)) return `custom-page-preview:${previewId}`
  const publishedCustomPage = query.get('customPage')
  if (publishedCustomPage && /^[a-z0-9_-]{1,40}$/i.test(publishedCustomPage)) return `custom-page:${publishedCustomPage}`
  const requestedPlatformTool=query.get('platformTool')
  if(requestedPlatformTool&&platformCustomizationPages.includes(requestedPlatformTool))return requestedPlatformTool
  // ?page=<key> opens a built-in screen directly (e.g. a system page link); anything else is ignored.
  const requestedPage=workspaceDirectPage(query)
  if(requestedPage&&/^[a-z0-9-]{1,39}$/.test(requestedPage)&&(isPersistablePage(requestedPage)||directEntryPages.has(requestedPage)||requestCreateKind(requestedPage)))return requestedPage
  try{const activeTenant=JSON.parse(localStorage.getItem(activeTenantKey)||'null') as Tenant|null;if(!localStorage.getItem(tokenKey)||!activeTenant?.id)return 'launcher';const workspace=JSON.parse(sessionStorage.getItem(workspaceStorageKey(activeTenant.id))||'null') as {activePage?:unknown}|null;const preferences=readWorkspacePreferences();if(preferences.restoreTabs===false)return 'launcher';return typeof workspace?.activePage==='string'&&isPersistablePage(workspace.activePage)?workspace.activePage:'launcher'}catch{return 'launcher'}
}
export function readWorkspaceTabs(tenantId:string|undefined):Array<{id:string;label:string}>{
 if(!tenantId)return []
 try{const workspace=JSON.parse(sessionStorage.getItem(workspaceStorageKey(tenantId))||'null') as {tabs?:unknown}|null;if(!Array.isArray(workspace?.tabs)||readWorkspacePreferences().restoreTabs===false)return [];return workspace.tabs.filter((tab):tab is {id:string;label:string}=>Boolean(tab)&&typeof tab==='object'&&typeof (tab as {id?:unknown}).id==='string'&&isPersistablePage((tab as {id:string}).id)&&typeof (tab as {label?:unknown}).label==='string').slice(0,12).map(tab=>tab.id==='sales-order-create'?{...tab,label:'Yeni Sipariş'}:tab)}catch{return []}
}
