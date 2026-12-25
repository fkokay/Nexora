type Props = {
  tenant: { name: string };
  loading: boolean;
  busy: boolean;
  onNavigate?: (page: string) => void;
  onRefresh: () => void;
};

export function TenantSettingsHeader({
  tenant,
  loading,
  busy,
  onNavigate,
  onRefresh,
}: Props) {
  return (
    <header className="settings-heading tenant-settings-commandbar screen-page-header">
      <div>
        <div>
          <h1 className="nx-list-screen-title">Firma Ayarları</h1>
          <p>Ticari kimlik ve operasyon kurallarını yönetin · {tenant.name}</p>
        </div>
      </div>
      <div>
        <button
          className="secondary"
          onClick={() => onNavigate?.("license-settings")}
        >
          Lisans ve kota
        </button>
        <button
          className="secondary"
          onClick={onRefresh}
          disabled={loading || busy}
        >
          <span aria-hidden>↻</span> Yenile
        </button>
      </div>
    </header>
  );
}
