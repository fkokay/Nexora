import { Building2, CircleAlert, LoaderCircle, Search } from "lucide-react";
import type { PlatformTenantSummary } from "../types";

type Props = {
  companies: PlatformTenantSummary[];
  search: string;
  loading: boolean;
  error: string;
  onSearchChange: (value: string) => void;
  archived: boolean;
  lifecycleBusy: boolean;
  onArchiveFilterChange: (archived: boolean) => void;
  onLifecycle: (company: PlatformTenantSummary) => void;
};

export default function ProvisioningCompanyList({
  companies,
  search,
  loading,
  error,
  onSearchChange,
  archived,
  lifecycleBusy,
  onArchiveFilterChange,
  onLifecycle,
}: Props) {
  const filteredCompanies = companies.filter((company) =>
    `${company.name} ${company.slug}`
      .toLocaleLowerCase("tr-TR")
      .includes(search.trim().toLocaleLowerCase("tr-TR")),
  );

  return (
    <section
      className="platform-provisioning-companies"
      aria-live="polite"
    >
      <div className="platform-provisioning-companies-heading">
        <h2>{archived ? "Arşivlenen firmalar" : "Firma listesi"}</h2>
        {!loading && (
          <span className="platform-provisioning-company-count">
            {companies.length}
          </span>
        )}
      </div>
      <div className="platform-provisioning-list-controls" role="group" aria-label="Firma durumuna göre liste">
        <button type="button" aria-pressed={!archived} disabled={lifecycleBusy} onClick={() => onArchiveFilterChange(false)}>Tanımlı firmalar</button>
        <button type="button" aria-pressed={archived} disabled={lifecycleBusy} onClick={() => onArchiveFilterChange(true)}>Arşivlenen firmalar</button>
      </div>
      {!loading && !error && companies.length > 0 && (
        <label className="platform-provisioning-company-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            aria-label="Tanımlı firmalarda ara"
            placeholder="Firma adı veya kısa ada göre ara"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
          />
        </label>
      )}
      {loading ? (
        <div className="platform-provisioning-companies-empty">
          <LoaderCircle size={18} className="platform-provisioning-spin" />{" "}
          Firmalar yükleniyor…
        </div>
      ) : error ? (
        <div className="platform-provisioning-companies-empty is-error">
          <CircleAlert size={17} />
          <span>{error}</span>
        </div>
      ) : companies.length === 0 ? (
        <div className="platform-provisioning-companies-empty">
          {archived ? "Arşivlenen firma yok." : "Henüz tanımlı firma yok."}
        </div>
      ) : filteredCompanies.length === 0 ? (
        <div className="platform-provisioning-companies-empty">
          Aramanızla eşleşen firma bulunamadı.
        </div>
      ) : (
        <div className="platform-provisioning-company-list">
          {filteredCompanies.map((company) => {
            const databaseLabel =
              company.archivedAt ? "ERP ve Studio verileri saklanıyor" : company.provisioningState === "Ready"
                ? "Veritabanı hazır"
                : company.provisioningState === "Failed"
                  ? "Veritabanı hatası"
                  : company.provisioningState
                    ? "Veritabanı hazırlanıyor"
                    : "Veritabanı durumu yok";
            const licenseLabel =
              company.licenseStatus === "Active"
                ? "Lisans aktif"
                : company.licenseStatus === "Expired"
                  ? "Lisans süresi doldu"
                  : company.licenseStatus === "Invalid"
                    ? "Lisans geçersiz"
                    : "Lisans yok";
            const licenseDetails = company.licenseTier
              ? `${company.licenseTier}${company.licenseExpiresAt ? ` · ${new Date(company.licenseExpiresAt).toLocaleDateString("tr-TR")} tarihine kadar` : ""}`
              : "Henüz etkinleştirilmemiş";
            return (
              <article
                className="platform-provisioning-company"
                key={company.id}
              >
                <span className="platform-provisioning-company-icon">
                  <Building2 size={17} />
                </span>
                <div className="platform-provisioning-company-info">
                  <b>{company.name}</b>
                  <small>
                    {company.slug} · {company.baseCurrencyCode}{company.isTest ? " · Test firması" : ""}
                  </small>
                </div>
                <div className="platform-provisioning-company-state">
                  <span
                    className={`platform-provisioning-company-badge ${company.isActive ? "is-active" : company.provisioningState === "Failed" ? "is-failed" : "is-pending"}`}
                  >
                    {company.archivedAt
                      ? "Arşivlendi"
                      : company.isActive
                      ? "Aktif"
                      : company.provisioningState === "Failed"
                        ? "Başarısız"
                        : "Hazırlanıyor"}
                  </span>
                  <small>{databaseLabel}</small>
                  <span
                    className={`platform-provisioning-company-badge is-license-${company.licenseStatus.toLowerCase()}`}
                  >
                    {licenseLabel}
                  </span>
                  <small>{licenseDetails}</small>
                  <button
                    className="platform-provisioning-lifecycle-button"
                    type="button"
                    disabled={lifecycleBusy}
                    aria-label={(archived ? "Geri yükle: " : "Firmayı sil: ") + company.name}
                    onClick={() => onLifecycle(company)}
                  >
                    {archived ? "Geri yükle" : "Firmayı sil"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
