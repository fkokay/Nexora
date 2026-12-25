import type { GlobalSearchResult, Locale } from './WorkspaceComponents'
import type { InventoryPageKey, SalesPageKey, ManufacturingPageKey } from './erp-types'
import type { CustomerPageKey } from './erp-types'
import { stockCardOrigin } from './inventory/stockCardKind'

export const customerPageTitles: Record<CustomerPageKey, string> = {
  customers: 'Cari Hesaplar', 'customer-create': 'Yeni Cari Kart', 'customer-edit': 'Cari Kart Düzenle',
  'customer-ledger': 'Cari Hesap Hareketleri', 'customer-card': 'Cari hesap görüntüleme', 'customer-balance-report': 'Cari Bakiye Listesi', 'customer-aging-report': 'Vade Yaşlandırma', 'customer-payment-terms': 'Ödeme vadeleri',
}

export const shellText: Record<Locale, Record<string, string>> = {
  tr: { workspace:'ÇALIŞMA ALANI', overview:'Genel Bakış', customers:'Cari Hesaplar', crm:'CRM Fırsatları', manufacturing:'Üretim', inventory:'Stok & Depo', sales:'Satış', purchasing:'Satın Alma', finance:'Finans', management:'YÖNETİM', audit:'İşlem kayıtları', access:'İzin politikaları', integrations:'Entegrasyon kuyruğu', development:'GELİŞTİRME MERKEZİ', requests:'Geliştirme talepleri', assistant:'AI ERP Asistanı', platformTools:'PLATFORM UYARLAMA', settings:'Ayarlar', help:'Yardım merkezi', tenantWorkspace:'Kurumsal çalışma alanı', search:'Hızlı ara', platform:'Platform', signOut:'Oturumu kapat', language:'Dil / Language', recipes:'Ürün reçeteleri', workCenters:'İş merkezleri', orders:'Üretim emirleri', mrp:'Malzeme planlama', studio:'AI Development Studio', modules:'Modül pazaryeri', forms:'Özel formlar', workflows:'İş akışları', rules:'İş kuralları', reports:'Rapor oluşturucu', lists:'Dinamik listeler', menus:'Özel menüler' },
  en: { workspace:'WORKSPACE', overview:'Overview', customers:'Customer management', crm:'CRM opportunities', manufacturing:'Manufacturing', inventory:'Inventory & Warehousing', sales:'Sales', purchasing:'Purchasing', finance:'Finance', management:'ADMINISTRATION', audit:'Audit log', access:'Access policies', integrations:'Integration queue', development:'DEVELOPMENT CENTER', requests:'Development requests', assistant:'AI ERP Assistant', platformTools:'PLATFORM CUSTOMIZATION', settings:'Settings', help:'Help center', tenantWorkspace:'Business workspace', search:'Search', platform:'Platform', signOut:'Sign out', language:'Language / Dil', recipes:'Product recipes', workCenters:'Work centers', orders:'Production orders', mrp:'Material planning', studio:'AI Development Studio', modules:'Module marketplace', forms:'Custom forms', workflows:'Workflows', rules:'Business rules', reports:'Report builder', lists:'Dynamic lists', menus:'Custom menus' }
}

export const inventoryPageTitles: Record<InventoryPageKey, string> = {
  'inventory-stock':'Stok Kartları', 'inventory-services':'Hizmet Kartları', 'inventory-stock-create':'Yeni stok kartı', 'inventory-categories':'Kategoriler', 'inventory-units':'Ölçü birimleri', 'inventory-vat-rates':'KDV oranları', 'inventory-stock-card':'Stok kartı görüntüleme', 'inventory-stock-movements':'Stok Hareketleri', 'inventory-cost':'Stok Değerleme', 'inventory-warehouses':'Depo Yönetimi', 'inventory-stock-count':'Stok Sayımı', 'inventory-transfers':'Depolar arası transferler', 'inventory-transfer-document':'Depo transferi belgesi', 'inventory-locations':'Raf ve Konumlar', 'inventory-tracking':'Lot / Seri İzleme', 'inventory-stock-balance-report':'Depo Bazlı Stok Bakiyesi', 'inventory-stock-movement-report':'Stok Hareket Özeti', 'warehouse-location-report':'Raf ve Konum Bazında Stok', 'warehouse-transfer-report':'Depolar Arası Transfer Raporu'
}
const inventoryPageTitlesEn: Record<InventoryPageKey, string> = {
  'inventory-stock':'Stock items', 'inventory-services':'Service items', 'inventory-stock-create':'Create stock item', 'inventory-categories':'Categories', 'inventory-units':'Units of measure', 'inventory-vat-rates':'VAT rates', 'inventory-stock-card':'Stock item view', 'inventory-stock-movements':'Stock movements', 'inventory-cost':'Stock valuation', 'inventory-warehouses':'Warehouses', 'inventory-stock-count':'Stock count', 'inventory-transfers':'Inter-warehouse transfers', 'inventory-transfer-document':'Warehouse transfer document', 'inventory-locations':'Shelf and locations', 'inventory-tracking':'Lot / serial tracking', 'inventory-stock-balance-report':'Warehouse stock balances', 'inventory-stock-movement-report':'Stock movement summary', 'warehouse-location-report':'Stock by shelf and location', 'warehouse-transfer-report':'Inter-warehouse transfer report'
}

export const manufacturingPageTitles: Record<ManufacturingPageKey, string> = {
  'manufacturing-recipe-document':'Üretim reçetesi','manufacturing-recipes':'Tanımlı reçeteler', 'manufacturing-work-centers':'İş merkezleri', 'manufacturing-setup-families':'Kurulum aileleri', 'manufacturing-work-center-create':'İş merkezi tanımla', 'manufacturing-orders':'Üretim emirleri', 'manufacturing-operations':'Operasyon kuyruğu', 'manufacturing-order-create':'Yeni üretim emri', 'manufacturing-mrp':'Malzeme planlama', 'manufacturing-capacity':'Kapasite yükleme', 'manufacturing-quality':'Kalite kontrol', 'manufacturing-completions':'Üretim bildirimleri', 'manufacturing-cost-variance':'Maliyet analizi', 'manufacturing-oee':'Verimlilik (OEE)'
}
const manufacturingPageTitlesEn: Record<ManufacturingPageKey, string> = {
  'manufacturing-recipe-document':'Production recipe','manufacturing-recipes':'Defined recipes', 'manufacturing-work-centers':'Work centers', 'manufacturing-setup-families':'Setup families', 'manufacturing-work-center-create':'Define work center', 'manufacturing-orders':'Production orders', 'manufacturing-operations':'Operation queue', 'manufacturing-order-create':'New production order', 'manufacturing-mrp':'Material planning', 'manufacturing-capacity':'Capacity load', 'manufacturing-quality':'Quality control', 'manufacturing-completions':'Production confirmations', 'manufacturing-cost-variance':'Cost analysis', 'manufacturing-oee':'Efficiency (OEE)'
}

const salesPageTitles: Record<SalesPageKey, string> = {
  'sales-customer-requests':'Satış Talepleri', 'sales-customer-request-create':'Yeni satış talebi', 'purchase-request-create':'Yeni satınalma talebi', 'commercial-contract-create':'Yeni ticari sözleşme', 'sales-requests':'Satınalma Talepleri', 'sales-purchase-quotes':'Satınalma Teklifleri', 'sales-quotes':'Satış Teklifleri', 'sales-quote-create':'Yeni Teklif', 'sales-quick-sale':'Hızlı Satış', 'sales-orders':'Satış Siparişleri', 'sales-order-create':'Yeni Sipariş', 'sales-order-document':'Sipariş Belgesi', 'sales-quote-document':'Teklif Belgesi', 'sales-invoice-document':'Fatura Belgesi', 'sales-delivery-document':'İrsaliye Belgesi', 'sales-campaign-performance':'Kampanya Performansı', 'purchase-order-document':'Yeni Satınalma siparişi', 'purchase-invoice-document':'Yeni Satınalma faturası', 'sales-invoices':'Satış Faturaları', 'sales-deliveries':'Satış İrsaliyeleri', 'sales-delivery-create':'Yeni İrsaliye', 'sales-promotions':'Kampanyalar', 'sales-distribution':'Dağıtım planı', 'sales-purchasing':'Satınalma Siparişleri', 'sales-purchase-invoices':'Satınalma Faturaları', 'sales-purchase-invoice-entry':'Mal kabul faturası girişi', 'sales-purchase-receipts':'Mal kabulleri', 'sales-returns':'Satış İadeleri', 'sales-purchase-returns':'Satınalma İadeleri', 'sales-purchase-delivery-notes':'Satınalma İrsaliyeleri', 'sales-purchase-invoice-drafts':'Satınalma faturası taslakları', 'commercial-contracts':'Ticari sözleşmeler'
}
const salesPageTitlesEn: Record<SalesPageKey, string> = {
  'sales-customer-requests':'Sales requests', 'sales-customer-request-create':'New sales request', 'purchase-request-create':'New purchase request', 'commercial-contract-create':'New commercial contract', 'sales-requests':'Purchase requests', 'sales-purchase-quotes':'Purchase supplier quotes', 'sales-quotes':'Sales quotes', 'sales-quote-create':'New quote', 'sales-quick-sale':'Quick sale', 'sales-orders':'Sales orders', 'sales-order-create':'New sales order', 'sales-order-document':'Sales order document', 'sales-quote-document':'Sales quote document', 'sales-invoice-document':'Sales invoice document', 'sales-delivery-document':'Sales delivery document', 'sales-campaign-performance':'Campaign performance', 'purchase-order-document':'New purchase order', 'purchase-invoice-document':'New purchase invoice', 'sales-invoices':'Sales invoices', 'sales-deliveries':'Sales deliveries', 'sales-delivery-create':'New delivery', 'sales-promotions':'Sales promotions', 'sales-distribution':'Distribution plan', 'sales-purchasing':'Purchase orders', 'sales-purchase-invoices':'Purchase invoices', 'sales-purchase-invoice-entry':'Purchase invoice entry', 'sales-purchase-receipts':'Goods receipts', 'sales-returns':'Sales returns', 'sales-purchase-returns':'Purchase returns', 'sales-purchase-delivery-notes':'Supplier delivery notes', 'sales-purchase-invoice-drafts':'Independent invoice drafts', 'commercial-contracts':'Commercial contracts'
}

// The standard document pages serve both new forms and existing records. Only the
// former use these labels; the saved document code remains the record tab title.
const newSalesTabTitles: Record<string, Record<Locale, string>> = {
  'sales-order-document': { tr: 'Yeni satış siparişi', en: 'New sales order' },
  'sales-customer-request-create': { tr: 'Yeni satış talebi', en: 'New sales request' },
  'sales-quote-document': { tr: 'Yeni satış teklifi', en: 'New sales quote' },
  'sales-delivery-document': { tr: 'Yeni satış irsaliyesi', en: 'New sales delivery note' },
}

export function newStockCardTabTitle(page: string, locale: Locale, id?: string, origin?: unknown): string | undefined {
  return page === 'inventory-stock-create' && !id && stockCardOrigin(origin) === 'inventory-services'
    ? (locale === 'en' ? 'New Service Item' : 'Yeni Hizmet Kartı') : undefined
}

export function newSalesTabTitle(page: string, locale: Locale, id?: string): string | undefined {
  return id ? undefined : newSalesTabTitles[page]?.[locale]
}

export const salesNavigationPages: SalesPageKey[] = ['sales-quick-sale','sales-customer-requests','sales-quotes','sales-orders','sales-deliveries','sales-invoices','sales-returns','sales-distribution','sales-promotions']
export const purchasingNavigationPages: SalesPageKey[] = ['sales-requests','sales-purchase-quotes','sales-purchasing','sales-purchase-delivery-notes','sales-purchase-receipts','sales-purchase-invoices','sales-purchase-invoice-entry','sales-purchase-returns','sales-purchase-invoice-drafts','purchase-order-document','purchase-invoice-document','commercial-contracts']

/**
 * Arama sonuçlarında (menüde) yer almayan, profil menüsü, ayarlar veya geliştirici
 * modu panelinden açılan ekranların sekme başlıkları. Burada olmayan bir ekran,
 * sekme başlığı olarak ham sayfa anahtarını gösterir.
 */
const standalonePageTitles: Record<string, Record<Locale, string>> = {
  'manufacturing-work-center-view': { tr: 'İş Merkezi Görüntüleme', en: 'View work center' },
  'hr-employee-view': { tr: 'Personel görüntüleme', en: 'View employee' },
  'inventory-stock-balance-report': { tr: 'Depo Bazlı Stok Bakiyesi', en: 'Warehouse stock balances' },
  'inventory-stock-movement-report': { tr: 'Stok Hareket Özeti', en: 'Stock movement summary' },
  'warehouse-location-report': { tr: 'Raf ve Konum Bazında Stok', en: 'Stock by shelf and location' },
  'warehouse-transfer-report': { tr: 'Depolar Arası Transfer Raporu', en: 'Inter-warehouse transfer report' },
  'ready-reports': { tr: 'Hazır raporlar', en: 'Ready-made reports' },
  'foreign-trade-reports': { tr: 'Dış ticaret raporları', en: 'Foreign trade reports' },
  'customer-balance-report': { tr: 'Cari Bakiye Listesi', en: 'Customer balance list' },
  'customer-aging-report': { tr: 'Vade Yaşlandırma', en: 'Receivables and payables aging' },
  'finance-instrument-create': { tr: 'Yeni Çek / Senet', en: 'New check / promissory note' },
  'finance-credit-institutions': { tr: 'Finansman kurumları', en: 'Financing institutions' },
  'finance-journal-voucher-document': { tr: 'Yevmiye Fişi Belgesi', en: 'Journal voucher document' },
  modules: { tr: 'Modül pazaryeri', en: 'Module marketplace' },
  'address-definitions': { tr: 'Adres tanımları', en: 'Address definitions' },
  'customer-groups': { tr: 'Cari Grupları', en: 'Customer groups' },
  'customer-free-receipt': { tr: 'Serbest Tahsilat', en: 'Standalone receipt' },
  'sales-customer-request-view': { tr: 'Satış talebi', en: 'Sales request' },
  'sales-customer-request-edit': { tr: 'Satış talebi düzenleme', en: 'Edit sales request' },
  'sales-invoice-view': { tr: 'Satış Faturası', en: 'Sales invoice' },
  'purchase-request-quote-create': { tr: 'Talepten satınalma teklifi', en: 'Quote from request' },
  'purchase-quote-create': { tr: 'Yeni satınalma teklifi', en: 'New purchase quote' },
  'purchase-delivery-create': { tr: 'Yeni satınalma irsaliyesi', en: 'New purchase delivery note' },
  'purchase-receipt-create': { tr: 'Siparişsiz mal kabul', en: 'Standalone goods receipt' },
  'purchase-return-create': { tr: 'Yeni alış iadesi', en: 'New purchase return' },
  'purchase-request-order-create': { tr:'Talepten sipariş', en:'Order from request' },
  'purchase-quote-order-create': { tr:'Tekliften sipariş', en:'Order from quote' },
  'purchase-order-receipt-create': { tr:'Siparişten mal kabul', en:'Receipt from order' },
  'purchase-invoice-payment-create': { tr:'Tedarikçi ödemesi', en:'Supplier payment' },
  'purchase-request-view': { tr: 'Satınalma talebi', en: 'Purchase request' },
  'purchase-request-edit': { tr: 'Satınalma talebi düzenleme', en: 'Edit purchase request' },
  'purchase-receipt-view': { tr: 'Mal kabul belgesi', en: 'Goods receipt' },
  'purchase-invoice-view': { tr: 'Satınalma Faturası', en: 'Purchase invoice' },
  'customer-account-closing': { tr: 'Hesap Kapatma', en: 'Account matching' },
  'supplier-free-payment': { tr: 'Serbest Ödeme', en: 'Standalone payment' },
  'supplier-payment-view': { tr: 'Serbest Ödeme Belgesi', en: 'Standalone payment document' },
  'customer-payment-terms': { tr: 'Ödeme Vadeleri', en: 'Payment terms' },
  'screen-views': { tr: 'Ekran Düzenleri', en: 'Screen layouts' },
  'custom-lists': { tr: 'Dinamik Listeler', en: 'Dynamic lists' },
  'custom-menus': { tr: 'Özel Menüler', en: 'Custom menus' },
  'custom-forms': { tr: 'Özel Formlar', en: 'Custom forms' },
  'business-rules': { tr: 'İş Kuralları', en: 'Business rules' },
  workflows: { tr: 'İş Akışları', en: 'Workflows' },
  reports: { tr: 'Rapor oluşturucu', en: 'Report builder' },
  'company-settings': { tr: 'Firma Ayarları', en: 'Company settings' },
  'license-settings': { tr: 'Firma Lisansı', en: 'Company license' },
  settings: { tr: 'Ayarlar', en: 'Settings' },
  'settings-series': { tr: 'Numara Serileri', en: 'Number series' },
  'settings-members': { tr: 'Kullanıcılar ve yetkiler', en: 'Users & permissions' },
  'settings-e-transactions': { tr: 'E-İşlemler', en: 'E-transactions' },
  'settings-notifications': { tr: 'Bildirim Ayarları', en: 'Notification settings' },
  'settings-storage': { tr: 'Yedekleme', en: 'Backup' },
  'settings-system': { tr: 'Sistem Bilgileri', en: 'System information' },
  'ai-settings': { tr: 'AI sağlayıcı ayarları', en: 'AI provider settings' },
  audit: { tr: 'İşlem kayıtları', en: 'Audit log' },
  access: { tr: 'İzin politikaları', en: 'Permission policies' },
  integrations: { tr: 'Entegrasyonlar', en: 'Integrations' },
  projects: { tr: 'Projeler', en: 'Projects' },
  'foreign-trade': { tr: 'Dış Ticaret', en: 'Foreign trade' },
  'human-resources': { tr: 'Bordro ve ücret', en: 'Payroll and pay' },
  'hr-payroll-rule-sets': { tr: 'Bordro Kural Setleri', en: 'Payroll Rule Sets' },
  'hr-employees': { tr: 'Personel', en: 'Employees' },
  'hr-employee-create': { tr: 'Personel kartı', en: 'Employee card' },
  'hr-leave-requests': { tr: 'İzin talepleri', en: 'Leave requests' },
  'hr-attendance': { tr: 'Puantaj', en: 'Attendance' },
  'hr-period-summary': { tr: 'Dönem özeti', en: 'Period summary' },
  'hr-workplace-calendar': { tr: 'İşyeri ve takvim', en: 'Workplace and calendar' },
  'foreign-trade-case': { tr: 'Yeni dış ticaret dosyası', en: 'New foreign trade case' },
  'finance-account-create': { tr: 'Yeni Kasa', en: 'New cash account' },
  'fixed-assets': { tr: 'Duran Varlıklar', en: 'Fixed assets' },
  'fixed-asset-card': { tr: 'Kıymet kartı', en: 'Fixed asset card' },
  'fixed-asset-assignments': { tr: 'Zimmet listesi', en: 'Asset assignments' },
  'fixed-asset-depreciation-report': { tr: 'Amortisman raporu', en: 'Depreciation report' },
  'fixed-asset-categories': { tr: 'Kategoriler', en: 'Categories' },
  'fixed-asset-depreciation-run': { tr: 'Dönem amortismanı', en: 'Period depreciation' },
}

export function standalonePageTitle(page: string, locale: Locale): string | undefined {
  return standalonePageTitles[page]?.[locale]
}

export function salesPageTitle(page: SalesPageKey, locale: Locale) {
  return locale === 'en' ? salesPageTitlesEn[page] : salesPageTitles[page]
}

export function inventoryPageTitle(page: InventoryPageKey, locale: Locale) {
  return locale === 'en' ? inventoryPageTitlesEn[page] : inventoryPageTitles[page]
}

export function manufacturingPageTitle(page: ManufacturingPageKey, locale: Locale) {
  return locale === 'en' ? manufacturingPageTitlesEn[page] : manufacturingPageTitles[page]
}

/** Sekme listesinde olmayan (ör. URL'den açılan önizleme) bilinen bir sayfanın adı; bilinmiyorsa undefined. */
export function knownPageTitle(page: string, locale: Locale): string | undefined {
  const pick = (tr: Record<string, string>, en: Record<string, string>) => (locale === 'en' ? en : tr)[page]
  return standalonePageTitle(page, locale)
    ?? pick(inventoryPageTitles, inventoryPageTitlesEn)
    ?? pick(salesPageTitles, salesPageTitlesEn)
    ?? pick(manufacturingPageTitles, manufacturingPageTitlesEn)
}

/**
 * Sayfa yolunun ve sekmenin adı: sekme başlığı (ham anahtar yedeği değilse), sonra arama dizinindeki ekran adı (ör. 'Cari Hesaplar',
 * 'Mizan'), sonra bilinen başlık; hiçbiri yoksa ham anahtar. URL ile açılan sistem sayfası önizlemesinin sekmesi olmayabilir.
 */
export function workspacePageLabel(page: string, locale: Locale, tabs: readonly { id: string; label: string }[], searchPages: readonly GlobalSearchResult[]): string {
  const raw = page.replace(/[-_]/g, ' ');
  const tabLabel = tabs.find((tab) => tab.id === page)?.label;
  if (tabLabel && tabLabel !== raw) return tabLabel;
  return searchPages.find((result) => result.page === page && result.kind !== 'customer')?.label || knownPageTitle(page, locale) || tabLabel || raw;
}
