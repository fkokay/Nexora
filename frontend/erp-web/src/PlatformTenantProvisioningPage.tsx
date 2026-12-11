import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { promptDialog } from "./confirmDialog";
import ProvisioningCompanyList from "./platform-tenant-provisioning/components/ProvisioningCompanyList";
import ProvisioningForm from "./platform-tenant-provisioning/components/ProvisioningForm";
import ProvisioningHeader from "./platform-tenant-provisioning/components/ProvisioningHeader";
import ProvisioningJobStatus from "./platform-tenant-provisioning/components/ProvisioningJobStatus";
import ProvisioningSteps from "./platform-tenant-provisioning/components/ProvisioningSteps";
import type {
  PlatformTenantSummary,
  CompanyLifecyclePreview,
  ProvisioningRequest,
  ProvisioningStatus,
} from "./platform-tenant-provisioning/types";
import "./platform-tenant-provisioning.css";

type ApiRequest = <T>(
  url: string,
  token?: string,
  init?: RequestInit,
) => Promise<T>;

export type PlatformTenantProvisioningPageProps = {
  token: string;
  api: ApiRequest;
};

const errorText: Record<string, string> = {
  active_admin_user_required:
    "Bu e-posta etkin bir platform kullanıcısına ait değil. Önce kullanıcıyı hesap açılışından oluşturun veya davet edin; hesap etkinleştikten sonra firma yöneticisi olarak seçin.",
  company_slug_already_exists:
    "Bu firma kısa adı başka bir firma tarafından kullanılıyor. Farklı bir kısa ad deneyin.",
  idempotency_key_reused:
    "Bu istek anahtarı daha önce farklı firma bilgileriyle kullanılmış. Formu yenileyip yeniden deneyin.",
  tenant_database_provisioning_failed:
    "Veritabanı hazırlığı tamamlanamadı. Yeniden deneyebilirsiniz.",
  tenant_database_not_ready:
    "Veritabanı henüz hazır değil. Yeniden deneyebilirsiniz.",
  tenant_database_provisioning_interrupted:
    "Hazırlık işlemi kesildi. Yeniden deneyebilirsiniz.",
};

const lifecycleBlockers: Record<string, string> = {
  company_managed_staging_fixture: "Bu firma sistemin otomatik test ortamına ait.",
  company_catalog_identity_unknown: "Firmanın veritabanı sahipliği doğrulanamadı.",
  provisioning_in_progress: "Firma hazırlığı sürüyor.",
  company_integration_in_progress: "Bekleyen, çalışan veya sonucu kesinleşmemiş entegrasyon işlemi var.",
  company_catalog_not_stable: "Firmanın veritabanı hazırlığı henüz tamamlanmadı.",
  company_archive_inconsistent: "Arşiv bilgisi doğrulanamadı.",
  company_preview_stale: "Firma bilgisi veya onayın süresi değişti. İşlemi yeniden açın.",
  company_lifecycle_blocked: "Firma artık bu işlem için uygun değil. İşlemi yeniden açıp nedenini görün.",
  company_slug_confirmation_mismatch: "Firma kısa adı eşleşmedi.",
};

const terminal = (status: ProvisioningStatus["status"]) =>
  status === "Completed" || status === "Failed";

export default function PlatformTenantProvisioningPage({
  token,
  api,
}: PlatformTenantProvisioningPageProps) {
  const [form, setForm] = useState<ProvisioningRequest>({
    name: "",
    slug: "",
    baseCurrencyCode: "TRY",
    adminEmail: "",
    adminDisplayName: "",
    sectorProfile: "general",
  });
  const [job, setJob] = useState<ProvisioningStatus | null>(null);
  const [companies, setCompanies] = useState<PlatformTenantSummary[]>([]);
  const [companySearch, setCompanySearch] = useState("");
  const [archived, setArchived] = useState(false);
  const [listRevision, setListRevision] = useState(0);
  const lifecycleLock = useRef(false);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [lifecycleError, setLifecycleError] = useState("");
  const [lifecycleNotice, setLifecycleNotice] = useState("");
  const [view, setView] = useState<"create" | "list">("create");
  const companyListId = useId();
  const companyFormId = useId();
  const [companiesLoading, setCompaniesLoading] = useState(true);
  const [companiesError, setCompaniesError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pollError, setPollError] = useState("");
  const keyForRequest = useRef<{ fingerprint: string; key: string } | null>(
    null,
  );

  useEffect(() => {
    if (!job || terminal(job.status)) return;
    let cancelled = false;
    let timer = 0;
    const poll = async () => {
      try {
        const next = await api<ProvisioningStatus>(job.statusUrl, token);
        if (!cancelled) {
          setJob(next);
          setPollError("");
        }
      } catch {
        if (!cancelled)
          setPollError("Durum alınamadı. Biraz sonra yeniden denenecek.");
      } finally {
        if (!cancelled) timer = window.setTimeout(poll, 2500);
      }
    };
    timer = window.setTimeout(poll, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [api, job?.jobId, job?.status, job?.statusUrl, token]);

  useEffect(() => {
    let cancelled = false;
    setCompaniesLoading(true);
    setCompaniesError("");
    api<PlatformTenantSummary[]>(archived ? "/api/platform/tenants?archived=true" : "/api/platform/tenants", token)
      .then((result) => {
        if (!cancelled) setCompanies(result);
      })
      .catch(() => {
        if (!cancelled)
          setCompaniesError("Firma listesi alınamadı. Yeniden deneyin.");
      })
      .finally(() => {
        if (!cancelled) setCompaniesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, archived, listRevision, job?.status, token]);

  const update = (field: keyof ProvisioningRequest, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setError("");
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const payload = {
      name: form.name.trim(),
      slug: form.slug.trim().toLowerCase(),
      baseCurrencyCode: form.baseCurrencyCode.trim().toUpperCase(),
      adminEmail: form.adminEmail.trim().toLowerCase(),
      adminDisplayName: form.adminDisplayName.trim(),
      sectorProfile: form.sectorProfile,
      ...(form.isTest ? { isTest: true } : {}),
    };
    const fingerprint = JSON.stringify(payload);
    if (
      !keyForRequest.current ||
      keyForRequest.current.fingerprint !== fingerprint
    ) {
      keyForRequest.current = { fingerprint, key: crypto.randomUUID() };
    }
    try {
      const created = await api<ProvisioningStatus>(
        "/api/platform/tenants",
        token,
        {
          method: "POST",
          headers: { "Idempotency-Key": keyForRequest.current.key },
          body: JSON.stringify(payload),
        },
      );
      setJob(created);
    } catch (requestError) {
      const message = requestError instanceof Error
        ? requestError.message
        : "Firma oluşturma isteği başarısız oldu.";
      setError(errorText[message] ?? message);
    } finally {
      setBusy(false);
    }
  };

  const changeCompany = async (company: PlatformTenantSummary) => {
    if (lifecycleLock.current) return;
    lifecycleLock.current = true;
    setLifecycleBusy(true);
    setLifecycleError("");
    setLifecycleNotice("");
    const action = archived ? "restore" : "archive";
    const path = "/api/platform/tenants/" + encodeURIComponent(company.id);
    try {
      const preview = await api<CompanyLifecyclePreview>(path + "/lifecycle-preview", token);
      if (preview.id.toLowerCase() !== company.id.toLowerCase() || preview.action !== action) {
        setLifecycleError(lifecycleBlockers.company_preview_stale);
        setListRevision((rev) => rev + 1);
        return;
      }
      if (!preview.confirmationToken || preview.blockers.length) {
        setLifecycleError(preview.blockers.map((code) => lifecycleBlockers[code] ?? "Firma bu işlem için uygun değil.").join(" ") ||
          "Firma bu işlem için uygun değil.");
        return;
      }
      const typedSlug = await promptDialog({
        title: action === "archive" ? "Firmayı sil" : "Firmayı geri yükle",
        message: action === "archive"
          ? preview.name + " firma listesinden ve firma seçim ekranından kaldırılır. Firma oturumları sonlandırılır. Veriler kalıcı olarak silinmez; Arşivlenen firmalar bölümünden geri yükleyebilirsiniz."
          : preview.name + " firma listesine geri döner. Eski yenileme oturumları açılmaz.",
        tone: action === "archive" ? "danger" : "default",
        label: "Onaylamak için firma kısa adını aynen yazın: " + preview.slug,
        expectedValue: preview.slug,
        required: true,
        maxLength: 100,
        confirmLabel: action === "archive" ? "Sil ve arşivle" : "Geri yükle",
      });
      if (typedSlug === null) return;
      if (typedSlug !== preview.slug) {
        setLifecycleError(lifecycleBlockers.company_slug_confirmation_mismatch);
        return;
      }
      await api(path + "/" + action, token, {
        method: "POST",
        body: JSON.stringify({ confirmationToken: preview.confirmationToken, typedSlug }),
      });
      setCompanies((current) => current.filter((row) => row.id !== company.id));
      setListRevision((rev) => rev + 1);
      setLifecycleNotice(action === "archive"
        ? preview.name + " arşivlendi. Arşivlenen firmalar bölümünden geri yükleyebilirsiniz."
        : preview.name + " geri yüklendi.");
    } catch (failure) {
      const requestError = failure as Error & { serverError?: string };
      setLifecycleError(lifecycleBlockers[requestError.serverError ?? requestError.message] ??
        requestError.message ?? "Firma işlemi tamamlanamadı.");
    } finally {
      lifecycleLock.current = false;
      setLifecycleBusy(false);
    }
  };

  const retry = async () => {
    if (!job) return;
    setBusy(true);
    setError("");
    try {
      const updated = await api<ProvisioningStatus>(
        `${job.statusUrl}/retry`,
        token,
        { method: "POST" },
      );
      setJob(updated);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Yeniden deneme isteği başarısız oldu.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="platform-provisioning-page">
      <ProvisioningHeader
        listMode={view === "list"}
        nextViewId={view === "list" ? companyFormId : companyListId}
        onSwitchView={() => setView((previous) => previous === "list" ? "create" : "list")}
      />
      <div id={companyListId} hidden={view !== "list"}>
        {lifecycleError && <p className="platform-provisioning-error" role="alert">{lifecycleError}</p>}
        {lifecycleNotice && <p className="platform-provisioning-note" role="status">{lifecycleNotice}</p>}
        <ProvisioningCompanyList
          companies={companies}
          search={companySearch}
          loading={companiesLoading}
          error={companiesError}
          onSearchChange={setCompanySearch}
          archived={archived}
          lifecycleBusy={lifecycleBusy}
          onArchiveFilterChange={(next) => {
            if (archived === next) return;
            setCompanies([]);
            setCompaniesLoading(true);
            setCompanySearch("");
            setLifecycleError("");
            setArchived(next);
          }}
          onLifecycle={(company) => { void changeCompany(company); }}
        />
      </div>
      <div id={companyFormId} className="platform-provisioning-create" hidden={view !== "create"}>
        <ProvisioningSteps job={job} />
        <ProvisioningForm
          form={form}
          error={error}
          busy={busy}
          onChange={update}
          onTestChange={(isTest) => setForm((current) => ({ ...current, isTest }))}
          onSubmit={submit}
        />
        {job && (
          <ProvisioningJobStatus
            job={job}
            pollError={pollError}
            busy={busy}
            errorText={(code) =>
              errorText[code] ?? "Hazırlık işlemi tamamlanamadı."
            }
            onRetry={() => void retry()}
          />
        )}
      </div>
    </div>
  );
}
