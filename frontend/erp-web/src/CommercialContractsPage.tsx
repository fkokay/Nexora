import { openRequestCreate, REQUEST_CREATED_EVENT } from "./request-create/requestCreateNavigation";
import { useEffect, useRef, useState } from "react";
import { authenticatedFetch, sessionPreferenceOwner } from "./authApi";
import { X } from "lucide-react";
import { localDateString } from "./dateUtils";
import ContractRegister, {
  type ContractTab,
} from "./commercial-contracts/components/ContractRegister";
import {
  dateLabel,
  statusLabel,
  statusLabelsEn,
  type Contract,
  type ContractStatus,
  type ContractType,
  type ContractSort,
  type Detail,
  type Page,
  type Transition,
} from "./commercial-contracts/types";
import { downloadCsv, downloadXlsx } from "./general-ledger/ledgerReportUtils";
import "./list-page/list-page-v2.css";
import "./document-detail/document-detail.css";
import "./finance-hub.css";
import "./commercial-contracts.css";
import "./commercial-contracts/commercial-contracts.css";
import { problemDetail } from "./erpApi";

const EXPORT_PAGE_SIZE = 100;
const MAX_EXPORT_ROWS = 10_000;
const INITIAL_SORT = { field: "createdAt", direction: "desc" } as const;

function contractUrl(search: string, type: ContractType | "", status: ContractStatus | "",
  sort: ContractSort, page: number, pageSize: number) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), sortBy: sort.field, sortDirection: sort.direction });
  if (search.trim()) params.set("search", search.trim());
  if (type) params.set("type", type);
  if (status) params.set("status", status);
  return "/api/commercial-contracts?" + params;
}

async function request<T>(
  url: string,
  token: string,
  init?: RequestInit,
  locale: "tr" | "en" = "tr",
): Promise<T> {
  const response = await authenticatedFetch(url, token, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: string;
      title?: string;
      errors?: Record<string, string[]>;
    } | null;
    const validation = Object.values(body?.errors ?? {})
      .flat()
      .join(" ");
    throw new Error(
      response.status === 403
        ? locale === "en"
          ? "You are not authorized to perform this action."
          : "Bu işlem için yetkiniz yok."
        : body?.error ||
          validation ||
          problemDetail(body) ||
          (locale === "en"
            ? `Request failed (${response.status}).`
            : `İstek başarısız (${response.status}).`),
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

const englishUi: Record<string, string> = {
  "Bu işlem için yetkiniz yok.":
    "You are not authorized to perform this action.",
  Tür: "Type",
  "Tür filtresi": "Type filter",
  "Durum filtresi": "Status filter",
  "Sözleşme durum değişiklikleri": "Contract status changes",
  "Cari hesap": "Account",
  Başlangıç: "Start date",
  Bitiş: "End date",
  Döviz: "Currency",
  Durum: "Status",
  Sürüm: "Revision",
  İşlemler: "Actions",
  "Sözleşme kodu": "Contract code",
  "Sözleşme kimliği": "Contract identity",
  "Sözleşme bölümleri": "Contract sections",
  "Unvan": "Name",
  Belge: "Document",
  "Filtreye uyan sözleşme": "Matching contracts",
  "Bu sayfada aktif": "Active on this page",
  "Aktif firma verisi": "Active company data",
  "SATIŞ · SATIN ALMA": "SALES · PROCUREMENT",
  "Ticari sözleşmeler": "Commercial contracts",
  "Müşteri ve tedarikçi sözleşmelerini firma kapsamında izleyin; durum değişiklikleri geçmişe kaydedilir.":
    "Manage customer and supplier contracts for this company; status changes are recorded in history.",
  Yenile: "Refresh",
  "Yeni sözleşme": "New contract",
  "Sözleşme listesi": "Contract list",
  Filtreler: "Filters",
  "Sözleşme filtreleri": "Contract filters",
  "Sözleşme listesini tür, durum veya cari hesaba göre daraltın.":
    "Narrow the contract list by type, status or account.",
  "Satış ve satın alma sözleşmeleri aynı firma kapsamında listelenir.":
    "Sales and purchase contracts are listed for the same company.",
  "Sözleşme ara": "Search contracts",
  "Kod veya cari hesapta ara": "Search by code or account",
  "Kod veya cari ara": "Search code or account",
  "Sözleşme türüne göre filtrele": "Filter by contract type",
  "Tüm türler": "All types",
  Satış: "Sales",
  "Satın alma": "Purchase",
  "Sözleşme durumuna göre filtrele": "Filter by contract status",
  "Tüm durumlar": "All statuses",
  "Sözleşmeler yükleniyor…": "Loading contracts…",
  "Seçili filtrelerle eşleşen sözleşme bulunamadı.":
    "No contracts match the selected filters.",
  "Henüz sözleşme bulunmuyor.": "No contracts yet.",
  "Filtreleri temizle": "Clear filters",
  "Kayıtlar alınıyor…": "Loading records…",
  görüntüleniyor: "shown",
  "eşleşen kayıt": "matching records",
  "Oluşturma ve durum değiştirme işlemleri firma yöneticisine açıktır.":
    "Creating contracts and changing their status are available to company administrators.",
  "Açılıyor…": "Opening…",
  Detay: "Details",
  "sözleşmesinin detaylarını aç": "Open contract details",
  "Listeye dön": "Back to list",
  "Sözleşme detayını kapat": "Close contract details",
  "Hatayı kapat": "Dismiss error",
  "Bildirimi kapat": "Dismiss notification",
  "SATIŞ SÖZLEŞMESİ": "SALES CONTRACT",
  "SATIN ALMA SÖZLEŞMESİ": "PURCHASE CONTRACT",
  Geçerlilik: "Validity",
  "Para birimi": "Currency",
  "Bağlı kaynak": "Linked source",
  "Bağlı teklif veya sipariş yok": "No linked quote or order",
  "Durum işlemi": "Status action",
  "Yeniden etkinleştir": "Reactivate",
  Etkinleştir: "Activate",
  "Askıya al": "Suspend",
  "Tamamlandı olarak işaretle": "Mark completed",
  Feshet: "Terminate",
  "İptal et": "Cancel",
  "Durum geçmişi": "Status history",
  "Henüz durum değişikliği yapılmadı.": "No status changes yet.",
  "YENİ KAYIT": "NEW RECORD",
  "Sözleşme oluştur": "Create contract",
  "Oluşturma penceresini kapat": "Close create dialog",
  "Sözleşme türü": "Contract type",
  "Cari hesap ara": "Search accounts",
  "Kod, unvan veya vergi no ara": "Search code, name or tax number",
  "Cari hesap seç": "Select account",
  "Cari hesaplar yükleniyor…": "Loading accounts…",
  "Cari seçin": "Select an account",
  "Uygun cari hesap yok": "No eligible accounts",
  "uygun cari": "eligible accounts",
  sayfa: "page",
  Önceki: "Previous",
  Sonraki: "Next",
  "Kaynak belge türü": "Source document type",
  "Bağlantı yok": "No link",
  "Satış teklifi": "Sales quote",
  "Satış siparişi": "Sales order",
  "Tedarikçi teklifi": "Supplier quote",
  "Satın alma siparişi": "Purchase order",
  "Kaynak belge": "Source document",
  "İsteğe bağlı": "Optional",
  "Kaynak belge ara": "Search source document",
  "Önce cari seçin": "Select an account first",
  "Belge kodu veya cari ara": "Search document code or account",
  "Kaynak belgesi seç": "Select source document",
  "Belgeler yükleniyor…": "Loading documents…",
  "Belge seçin": "Select a document",
  "Uygun belge yok": "No eligible documents",
  "uygun belge": "eligible documents",
  "Başlangıç tarihi": "Start date",
  "Bitiş tarihi": "End date",
  "Kaynaklar sunucuda tenant, cari ve para birimine göre filtrelenir. Arama ve sayfalama ile tüm uygun belgeleri bulabilirsiniz.":
    "Sources are filtered on the server by tenant, account and currency. Search and pagination help you find all eligible documents.",
  "Sözleşme taslak olarak oluşturulur. Kaynak belge bağlantısı isteğe bağlıdır; bağlanan belge ile cari ve döviz tutarlılığı API’de yeniden doğrulanır.":
    "The contract is created as a draft. Linking a source document is optional; the API revalidates account and currency consistency.",
  Vazgeç: "Cancel",
  "Kaydediliyor…": "Saving…",
  "Taslağı oluştur": "Create draft",
  "Sözleşme taslak olarak oluşturuldu.": "Contract created as a draft.",
  Askıda: "Suspended",
  Tamamlandı: "Completed",
  Feshedildi: "Terminated",
  İptal: "Cancelled",
  kayıt: "records",
  Filtre: "Filters",
  Sıfırla: "Reset",
  Sözleşme: "Contract",
  Tümü: "All",
  "Sözleşmeleri yenile": "Refresh contracts",
  "İlk sözleşmeyi cari hesap ve geçerlilik tarihleriyle taslak olarak oluşturun.":
    "Create the first contract as a draft with an account and validity dates.",
  "Sözleşmeler firma yöneticisi tarafından oluşturulur.":
    "Contracts are created by company administrators.",
  "Ayrıntıları görmek için soldan bir sözleşme seçin.":
    "Select a contract on the left to see its details.",
  "süresi doldu": "expired",
  "bugün bitiyor": "ends today",
  "Satış sözleşmesi": "Sales contract",
  "Satın alma sözleşmesi": "Purchase contract",
  "Sözleşme ayrıntıları": "Contract details",
  Özet: "Summary",
  "Listelenen sözleşmeleri XLSX olarak indir": "Download listed contracts as XLSX",
  "Listelenen sözleşmeleri CSV olarak indir": "Download listed contracts as CSV",
  "Dışa aktarma dosyası oluşturulamadı.": "The export file could not be created.",
  Sözleşmeler: "Contracts",
  "Durum geçmişi alınamadı.": "Status history could not be loaded.",
};
const translateUi = (value: string, en: boolean) =>
  en ? (englishUi[value] ?? value) : value;

export default function CommercialContractsPage({
  token,
  role,
  locale = "tr",
}: {
  token: string;
  role: string;
  locale?: "tr" | "en";
}) {
  const en = locale === "en";
  const labels = en ? statusLabelsEn : statusLabel;
  const tx = (value: string) => translateUi(value, en);
  const [selectedContract, setSelectedContract] = useState<Contract | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null),
    [detailLoading, setDetailLoading] = useState(false),
    [tab, setTab] = useState<ContractTab>("summary"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [typeFilter, setTypeFilter] = useState<ContractType | "">(""),
    [statusFilter, setStatusFilter] = useState<ContractStatus | "">(""),
    [search, setSearch] = useState("");
  const canEdit = role === "TenantAdmin";
  const today = localDateString();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sort, setSort] = useState<ContractSort>(INITIAL_SORT);
  const [revision, setRevision] = useState(0);
  const query = contractUrl(search, typeFilter, statusFilter, sort, page, pageSize);
  const [listing, setListing] = useState<{ query: string; token: string; revision: number; data?: Page; error?: string } | null>(null);
  const current = listing?.query === query && listing.token === token && listing.revision === revision ? listing : null;
  const loading = current == null;
  const exportAbort = useRef<AbortController | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const base = { query, token, revision };
    const timer = window.setTimeout(() => {
      void request<Page>(query, token, { signal: controller.signal }, locale).then(data => {
        if (!controller.signal.aborted) {
          setListing({ ...base, data });
          setSelectedContract(selected => {
            const refreshed = data.items.find(item => item.id === selected?.id);
            return selected && refreshed && refreshed.revision >= selected.revision ? refreshed : selected;
          });
        }
      }).catch(error => {
        if (!controller.signal.aborted) setListing({ ...base, error: (error as Error).message });
      });
    }, search.trim() ? 180 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, token, revision, locale, search]);
  useEffect(() => () => { exportAbort.current?.abort(); }, [query, token, revision, locale]);

  useEffect(() => {
    function created(event: Event) {
      const { kind } = (event as CustomEvent<{ kind: string; recordId?: string }>).detail;
      if (kind !== "contract") return;
      exportAbort.current?.abort(); exportAbort.current = null; setExporting(false);
      setSearch(""); setTypeFilter(""); setStatusFilter(""); setTab("summary");
      setSelectedContract(null);
      setPage(1);
      setRevision(value => value + 1);
    }
    window.addEventListener(REQUEST_CREATED_EVENT, created);
    return () => window.removeEventListener(REQUEST_CREATED_EVENT, created);
  }, []);
  const selectedContractId = selectedContract?.id ?? "";
  const selectedRevision = selectedContract?.revision ?? 0;
  useEffect(() => {
    if (!selectedContractId) {
      setDetail(null);
      setDetailLoading(false);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    void request<Detail>(
      `/api/commercial-contracts/${selectedContractId}`,
      token,
      undefined,
      locale,
    )
      .then((result) => {
        if (!cancelled) setDetail(result);
      })
      .catch((e) => {
        if (!cancelled) setError((e as Error).message);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedContractId, selectedRevision, token, locale]);
  async function transition(status: ContractStatus) {
    // Only act on the detail that belongs to the contract on screen (its id and revision).
    if (!detail || detail.contract.id !== selectedContractId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await request<{
        contract: Contract;
        transition: Transition;
      }>(
        `/api/commercial-contracts/${detail.contract.id}/transitions`,
        token,
        {
          method: "POST",
          body: JSON.stringify({
            status,
            reason: "",
            idempotencyKey: crypto.randomUUID(),
            revision: detail.contract.revision,
          }),
        },
        locale,
      );
      setDetail((current) =>
        current && current.contract.id === result.contract.id
          ? {
              contract: result.contract,
              transitions: [...current.transitions, result.transition],
            }
          : current,
      );
      // Keep the changed contract selected even when it leaves the active status filter.
      setSelectedContract(result.contract);
      if (statusFilter && statusFilter !== result.contract.status) { setStatusFilter(""); setPage(1); }
      setNotice(
        en
          ? `Contract status updated to “${labels[status]}”.`
          : `Sözleşme durumu “${labels[status]}” olarak güncellendi.`,
      );
      setRevision(value => value + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function exportRows(contracts: Contract[]) {
    return [
      [
        tx("Sözleşme kodu"),
        tx("Tür"),
        tx("Cari hesap"),
        tx("Başlangıç"),
        tx("Bitiş"),
        tx("Döviz"),
        tx("Durum"),
        tx("Sürüm"),
      ],
      ...contracts.map((item) => [
        item.code,
        item.type === "Sales" ? tx("Satış") : tx("Satın alma"),
        item.counterpartyName,
        dateLabel(item.effectiveFrom, en),
        dateLabel(item.effectiveThrough, en),
        item.currencyCode,
        labels[item.status],
        `v${item.revision}`,
      ]),
    ];
  }
  const exportName = `${en ? "commercial-contracts" : "ticari-sozlesmeler"}-${today}`;
  async function exportListing(format: "xlsx" | "csv") {
    if (!current?.data || exportAbort.current) return;
    const controller = new AbortController();
    exportAbort.current = controller;
    setError(""); setExporting(true); setExportProgress(0);
    const expected = current.data.total;
    const tooMany = en ? "Export is limited to 10,000 contracts. Narrow the filters and try again."
      : "Dışa aktarma 10.000 sözleşmeyle sınırlıdır. Filtreleri daraltıp yeniden deneyin.";
    const changed = en ? "The matching contracts changed during export. Refresh and try again."
      : "Dışa aktarma sırasında sonuçlar değişti. Listeyi yenileyip yeniden deneyin.";
    try {
      if (expected > MAX_EXPORT_ROWS) throw new Error(tooMany);
      const records: Contract[] = [];
      const ids = new Set<string>();
      for (let number = 1; records.length < expected; number++) {
        const batch = await request<Page>(contractUrl(search, typeFilter, statusFilter, sort, number, EXPORT_PAGE_SIZE),
          token, { signal: controller.signal }, locale);
        if (controller.signal.aborted) return;
        if (batch.total > MAX_EXPORT_ROWS) throw new Error(tooMany);
        if (batch.total !== expected || batch.page !== number || batch.pageSize !== EXPORT_PAGE_SIZE
          || batch.items.length !== Math.min(EXPORT_PAGE_SIZE, expected - records.length)
          || batch.items.some(item => ids.has(item.id))) throw new Error(changed);
        for (const item of batch.items) ids.add(item.id);
        if (ids.size !== records.length + batch.items.length) throw new Error(changed);
        records.push(...batch.items);
        setExportProgress(records.length);
      }
      if (controller.signal.aborted) return;
      if (format === "xlsx") await downloadXlsx(exportName + ".xlsx", tx("Sözleşmeler"), exportRows(records), controller.signal);
      else downloadCsv(exportName + ".csv", exportRows(records));
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : tx("Dışa aktarma dosyası oluşturulamadı."));
    } finally {
      if (exportAbort.current === controller) {
        exportAbort.current = null;
        setExporting(false);
      }
    }
  }
  function resetExport() {
    exportAbort.current?.abort();
    exportAbort.current = null;
    setExporting(false);
  }
  return (
    <main className="contracts-page commercial-contracts-page list-v2 fh-page cf-page">
      <ContractRegister
        settingsOwner={sessionPreferenceOwner(token)}
        onExportXlsx={() => void exportListing("xlsx")}
        onExportCsv={() => void exportListing("csv")}
        exporting={exporting}
        notices={<>
          {exporting && current?.data && <div className="contracts-notice" role="status">
            {en ? "Preparing export: " : "Dışa aktarma hazırlanıyor: "}
            {exportProgress.toLocaleString(en ? "en-US" : "tr-TR")} / {current.data.total.toLocaleString(en ? "en-US" : "tr-TR")}
            <button type="button" onClick={resetExport} aria-label={en ? "Cancel export" : "Dışa aktarmayı iptal et"}><X size={15} /></button>
          </div>}
          {current?.error && <div className="contracts-alert" role="alert">{current.error}</div>}
          {error && <div className="contracts-alert" role="alert">{error}
            <button type="button" onClick={() => setError("")} aria-label={tx("Hatayı kapat")}><X size={15} /></button>
          </div>}
          {notice && <div className="contracts-notice" role="status">{notice}
            <button type="button" onClick={() => setNotice("")} aria-label={tx("Bildirimi kapat")}><X size={15} /></button>
          </div>}
        </>}
        result={current?.data ?? null}
        page={page}
        pageSize={pageSize}
        sort={sort}
        onPage={(value) => { resetExport(); setPage(value); }}
        onPageSize={(value) => { resetExport(); setPageSize(value); setPage(1); }}
        onSort={(value) => { resetExport(); setSort(value); setPage(1); }}
        selected={selectedContract}
        detail={detail}
        detailLoading={detailLoading}
        loading={loading}
        today={today}
        tab={tab}
        search={search}
        typeFilter={typeFilter}
        statusFilter={statusFilter}
        labels={labels}
        en={en}
        canEdit={canEdit}
        busy={busy}
        tx={tx}
        onSearchChange={(value) => { resetExport(); setSearch(value.slice(0, 100)); setPage(1); }}
        onTypeFilterChange={(value) => { resetExport(); setTypeFilter(value); setPage(1); }}
        onStatusFilterChange={(value) => { resetExport(); setStatusFilter(value); setPage(1); }}
        onRefresh={() => {
          if (!loading) { resetExport(); setRevision(value => value + 1); }
        }}
        onSelect={(contract) => { setTab("summary"); setSelectedContract(contract); }}
        onClearSelection={() => setSelectedContract(null)}
        onTabChange={setTab}
        onTransition={(status) => void transition(status)}
        onClearFilters={() => {
          resetExport();
          setPage(1);
          setSort(INITIAL_SORT);
          setSearch("");
          setTypeFilter("");
          setStatusFilter("");
        }}
        onCreate={() => openRequestCreate("contract")}
      />
    </main>
  );
}
