# Shared ERP grids

The common renderer is `frontend/erp-web/src/AdvancedDataGrid.tsx`. This is where grid chrome, focus, checked rows, sorting, density, filters, export and pagination live. New page templates should delegate to it rather than introducing their own table engine. Keep the page-specific filters, record actions, totals and permissions in the caller.

- **Standard and configured lists**: TenantCustomPage's advanced data-table path, SalesDocumentGrid and FinanceStudioGrid already delegate to the shared renderer. Zimmet listesi (the fixed-asset-assignments published list) and Banka Ekstreleri (via SalesDocumentGrid) are the two visual reference screens. The flat Hizmet Kartları list also uses the common grid now, without adding extra export or filtering over its capped result.
- **External queries/paging**: give the grid `serverData` with supported features when those operations run on the server. A caller that already owns its pagination uses `externalPagination` so it does not get a second pager. It must not promise export or exhaustive search of data it has not loaded.
- **Data types and layout**: mark numeric amount/count fields with `nx-num`; retain variable-height rendering when multi-line rows require it. Keep optional actions hidden when not supported. Use the page's existing XLSX/CSV, external action slots and loading/empty states.
- **Üretim**: Üretim Bildirimleri, Operasyon Kuyruğu, Kalite Kontrol ve Kapasite Yükleme’nin günlük tahsis listesi `ManufacturingListGrid` üzerinden ortak gridi kullanır. Ekranlar aramayı, sırayı ve sayfalamayı kendileri yönetir; grid ikinci bir filtre veya sayfalayıcı eklemez. OEE ve Kapasite başlık, özet ve filtre düzenini paylaşır. OEE’nin toplam satırı/grafiği ile Kapasite’nin günlere göre etkileşimli takvimi korunur.
- **Özel gösterimler**: `LedgerReportFrame` kullanan Mizan, Bilanço ve Nakit Akışı gibi muhasebe raporları ortak başlığı ve filtre zeminini kullanır. Hesap ağacı, toplam/alt toplam ve baskı düzenleri, kiracıların seçtiği basit/kart görünümleri ve düzenlenebilir belge satırları düz bir liste gibi dönüştürülmez. Bu gösterimlerin seçimi, hiyerarşisi ve toplamları korunmalıdır.


Zimmet's existing workspace-height fill and narrow-screen card adaptation remain template behaviors. Grid chrome updates do not change how its server-paged layout chooses these modes.
