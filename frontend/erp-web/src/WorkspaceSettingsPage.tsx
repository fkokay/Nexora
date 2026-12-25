import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import {
  Bell,
  Building2,
  Database,
  FileText,
  Hash,
  Info,
  KeyRound,
  Link2,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Cpu,
  Users,
} from "lucide-react";
import type { Locale } from "./WorkspaceComponents";
import "./workspace-settings.css";
import "./workspace-settings/settings-layout.css";
import {
  SettingsSidebar,
  type SettingsNavigationItem,
} from "./workspace-settings/components/SettingsSidebar";
import { SettingsPageHeader } from "./workspace-settings/components/SettingsPageHeader";
import { SettingsTabs } from "./workspace-settings/components/SettingsTabs";
import { SettingsContent } from "./workspace-settings/components/SettingsContent";
import { CompanyInformationSettings } from "./workspace-settings/components/CompanyInformationSettings";
import { AccessControlPage } from "./AccessControlPage";
import CustomListsPage from "./CustomListsPage";
import IntegrationQueuePage from "./IntegrationQueuePage";
import { DocumentNumberTemplatesPanel } from "./DocumentNumberTemplatesPanel";
import TenantLicensePage from "./TenantLicensePage";
import { SettingsCard } from "./workspace-settings/components/SettingsCard";
import { SettingsRow } from "./workspace-settings/components/SettingsRow";
import { SettingsSwitch } from "./workspace-settings/components/SettingsSwitch";
import "./tenant-operational-settings.css";
type ApiRequest = typeof import("./erpApi").api;
import {
  defaultPreferences,
  isSessionTimeout,
  parseSessionTimeout,
  type Preferences,
  type SettingsTab,
} from "./workspace-settings/types";

const AISettingsPage = lazy(() => import("./AISettingsPage"));

const prefsKey = () =>
  `aierp.workspace-preferences.${encodeURIComponent((localStorage.getItem("aierp.user") || "user").trim().toLocaleLowerCase("tr-TR"))}`;
function readPreferences(): Preferences {
  try {
    return {
      ...defaultPreferences,
      ...JSON.parse(localStorage.getItem(prefsKey()) || "{}"),
    };
  } catch {
    return defaultPreferences;
  }
}
type Props = {
  token: string;
  tenant: { id: string; name: string; slug: string; role: string };
  requestApi: ApiRequest;
  platformStatus: string;
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  onThemeChange: (theme: "light" | "dark") => void;
  onNavigate: (page: string) => void;
  initialCategory?: string;
};
export function WorkspaceSettingsPage({
  token,
  tenant,
  requestApi,
  platformStatus,
  locale,
  onLocaleChange,
  onThemeChange,
  onNavigate,
  initialCategory = "general",
}: Props) {
  const [values, setValues] = useState<Preferences>(readPreferences);
  const [savedValues, setSavedValues] = useState<Preferences>(readPreferences);
  const tabsId = useId();
  const [tab, setTab] = useState<SettingsTab>("application");
  const [category, setCategory] = useState(initialCategory);
  const [aiVisited, setAiVisited] = useState(initialCategory === "ai-settings");
  const [timeoutDraft, setTimeoutDraft] = useState<string | null>(null);
  const [timeoutFocusRequest, setTimeoutFocusRequest] = useState(0);
  const timeoutInput = useRef<HTMLInputElement>(null);
  const parsedTimeout = timeoutDraft === null ? null : parseSessionTimeout(timeoutDraft);
  const timeoutChanged = timeoutDraft !== null && (parsedTimeout === null || parsedTimeout !== savedValues.sessionTimeout);
  const legacyInvalidTimeout = timeoutDraft === null && !isSessionTimeout(savedValues.sessionTimeout);
  const timeoutInvalid = legacyInvalidTimeout || (timeoutDraft !== null && parsedTimeout === null);
  const timeoutValue = timeoutDraft ?? (typeof values.sessionTimeout === "number" ? String(values.sessionTimeout) : "");
  const dirty = timeoutChanged || JSON.stringify(values) !== JSON.stringify(savedValues);
  useEffect(() => {
    if (timeoutFocusRequest) timeoutInput.current?.focus();
  }, [timeoutFocusRequest]);
  const english = locale === "en";
  const tabs: Array<{ id: SettingsTab; label: string; en: string }> = [
    {
      id: "application",
      label: "Uygulama Ayarları",
      en: "Application settings",
    },
    { id: "appearance", label: "Görünüm ve Tema", en: "Appearance & theme" },
    { id: "regional", label: "Bölgesel Ayarlar", en: "Regional settings" },
    { id: "security", label: "Güvenlik", en: "Security" },
    { id: "notifications", label: "E-Posta (SMTP)", en: "Email (SMTP)" },
  ];
  function update<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }
  function save() {
    if (timeoutChanged && parsedTimeout === null) {
      setCategory("general");
      setTab(current => current === "security" ? current : "application");
      setTimeoutFocusRequest(current => current + 1);
      return;
    }
    // An unchanged legacy value is left as stored, including when saving a different preference.
    const next = parsedTimeout === null ? values : { ...values, sessionTimeout: parsedTimeout };
    localStorage.setItem(prefsKey(), JSON.stringify(next));
    setValues(next);
    setSavedValues(next);
    setTimeoutDraft(null);
    onLocaleChange(next.locale);
    onThemeChange(next.theme);
    window.dispatchEvent(new Event("nexora:preferences-saved"));
  }
  function reset() {
    if (category === "notifications") {
      setValues((current) => ({
        ...current,
        systemNotifications: defaultPreferences.systemNotifications,
        operationNotifications: defaultPreferences.operationNotifications,
        releaseNotes: defaultPreferences.releaseNotes,
      }));
      return;
    }
    setValues(current => ({ ...defaultPreferences, sessionTimeout: current.sessionTimeout }));
    setTimeoutDraft(String(defaultPreferences.sessionTimeout));
  }
  const settingNav: SettingsNavigationItem[] = [
    {
      id: "general",
      group: "workspace",
      label: "Genel Ayarlar",
      en: "General settings",
      icon: Settings,
    },
    {
      id: "company-settings",
      group: "company",
      label: "Şirket Bilgileri",
      en: "Company information",
      icon: Building2,
    },
    {
      id: "access-members",
      group: "company",
      label: "Kullanıcılar ve yetkiler",
      en: "Users & permissions",
      icon: Users,
    },
    {
      id: "access-roles",
      group: "company",
      label: "İzin politikaları",
      en: "Permission policies",
      icon: ShieldCheck,
    },
    { id: "series", group: "operations", label: "Numara Serileri", en: "Number series", icon: Hash },
    {
      id: "custom-lists",
      group: "operations",
      label: "Dinamik Listeler",
      en: "Dynamic lists",
      icon: SlidersHorizontal,
    },
    {
      id: "e-transactions",
      group: "operations",
      label: "E-İşlemler",
      en: "E-transactions",
      icon: FileText,
    },
    {
      id: "integrations",
      group: "operations",
      label: "Entegrasyonlar",
      en: "Integrations",
      icon: Link2,
    },
    {
      id: "ai-settings",
      group: "operations",
      label: "AI sağlayıcı ayarları",
      en: "AI provider settings",
      icon: Cpu,
    },
    {
      id: "notifications",
      group: "workspace",
      label: "Bildirim Ayarları",
      en: "Notification settings",
      icon: Bell,
    },
    { id: "license", group: "system", label: "Lisans ve kota", en: "License & quota", icon: KeyRound },
    { id: "storage", group: "system", label: "Yedekleme", en: "Backup", icon: Database },
    {
      id: "system",
      group: "system",
      label: "Sistem Bilgileri",
      en: "System information",
      icon: Info,
    },
  ];
  const title =
    settingNav.find((item) => item.id === category)?.[
      english ? "en" : "label"
    ] || "Genel Ayarlar";
  const hasPreferenceActions = category === "general" || category === "notifications";
  return (
    <div className="workspace-settings nx-settings-layout">
      <SettingsPageHeader
        title={english ? "Settings" : "Ayarlar"}
        description={english ? "Application and company settings" : "Uygulama ve firma ayarları"}
        english={english}
        dirty={false}
      />
      <SettingsSidebar
        items={settingNav}
        category={category}
        english={english}
        onSelect={(item) => {
          if (item.id === "ai-settings") setAiVisited(true);
          setCategory(item.id);
        }}
      />
      <div className="settings-main" role="region" aria-label={title}>
        {category !== "ai-settings" && <SettingsPageHeader section title={title}
          description={category === "system" ? (english ? "Application and company information." : "Uygulama ve firma çalışma bilgileri.")
            : category === "general" ? (english ? "Configure application preferences." : "Uygulama tercihlerini yapılandırın.")
              : (english ? `Manage settings for ${tenant.name}.` : `${tenant.name} ayarlarını yönetin.`)}
          english={english} dirty={hasPreferenceActions && dirty} onSave={hasPreferenceActions ? save : undefined} />}
        {aiVisited && <div hidden={category !== "ai-settings"} className="settings-ai-pane">
          <Suspense fallback={<div role="status">{english ? "Loading settings…" : "Ayarlar yükleniyor…"}</div>}>
            <AISettingsPage key={tenant.id} token={token} requestApi={requestApi} english={english}
              title={english ? "AI provider settings" : "AI sağlayıcı ayarları"} />
          </Suspense>
        </div>}
        {category === "ai-settings" ? null : category === "general" ? (
          <>
            <SettingsTabs
              id={tabsId}
              tabs={tabs}
              activeTab={tab}
              english={english}
              onSelect={(value) => setTab(value as SettingsTab)}
            />
            {tabs.map(item => <div key={item.id} className="settings-tab-panel" role="tabpanel"
              id={`${tabsId}-panel-${item.id}`} aria-labelledby={`${tabsId}-tab-${item.id}`} hidden={item.id !== tab}>
              {item.id === tab && <SettingsContent
                tab={tab}
                values={values}
                english={english}
                onUpdate={update}
                onNavigate={onNavigate}
                sessionTimeout={{ value: timeoutValue, invalid: timeoutInvalid, legacyInvalid: legacyInvalidTimeout, onChange: setTimeoutDraft, inputRef: timeoutInput }}
              />}
            </div>)}
          </>
        ) : category === "company-settings" ? (
          <CompanyInformationSettings token={token} tenant={tenant} english={english} />
        ) : category === "access-members" || category === "access-roles" ? (
          <div className="settings-embedded-screen settings-access-screen"><AccessControlPage embedded token={token} section={category === "access-members" ? "members" : "policies"} /></div>
        ) : category === "custom-lists" ? (
          <div className="settings-embedded-screen"><CustomListsPage token={token} role={tenant.role} /></div>
        ) : category === "license" ? (
          <div className="settings-embedded-screen"><TenantLicensePage token={token} role={tenant.role} onBack={() => setCategory("company-settings")} /></div>
        ) : category === "series" ? (
          <div className="settings-embedded-screen"><DocumentNumberTemplatesPanel token={token} isAdmin={tenant.role === "TenantAdmin"} /></div>
        ) : category === "e-transactions" ? (
          <div className="settings-card-grid">
            <SettingsCard icon={<FileText size={20} />} title={english ? "Electronic documents" : "Elektronik Belgeler"}>
              <p>{english ? "Manage e-invoice, e-archive and e-delivery note operations from their sales and purchasing screens." : "E-Fatura, E-Arşiv ve E-İrsaliye işlemlerini Satış ve Satın Alma ekranlarından yönetin."}</p>
              <button type="button" className="link-button" onClick={() => onNavigate("sales-invoices")}>{english ? "Open sales invoices" : "Satış Faturalarını Aç"}</button>
            </SettingsCard>
          </div>
        ) : category === "integrations" ? (
          <div className="settings-embedded-screen"><IntegrationQueuePage token={token} requestApi={requestApi} canManageEDocuments={tenant.role === "TenantAdmin"} /></div>
        ) : category === "notifications" ? (
          <div className="settings-card-grid">
            <SettingsCard icon={<Bell size={20} />} title={english ? "Notification preferences" : "Bildirim Tercihleri"}>
              <SettingsRow label={english ? "Show system notifications" : "Sistem bildirimlerini göster"}>
                <SettingsSwitch checked={values.systemNotifications} label={english ? "Show system notifications" : "Sistem bildirimlerini göster"} onChange={() => update("systemNotifications", !values.systemNotifications)} />
              </SettingsRow>
              <SettingsRow label={english ? "Notify about operation results" : "İşlem sonuçlarını bildir"}>
                <SettingsSwitch checked={values.operationNotifications} label={english ? "Notify about operation results" : "İşlem sonuçlarını bildir"} onChange={() => update("operationNotifications", !values.operationNotifications)} />
              </SettingsRow>
              <SettingsRow label={english ? "Show release announcements" : "Güncelleme duyurularını göster"}>
                <SettingsSwitch checked={values.releaseNotes} label={english ? "Show release announcements" : "Güncelleme duyurularını göster"} onChange={() => update("releaseNotes", !values.releaseNotes)} />
              </SettingsRow>
              <p className="settings-hint">{english ? "Save to apply these preferences." : "Bu tercihleri uygulamak için kaydedin."}</p>
            </SettingsCard>
          </div>
        ) : category === "storage" ? (
          <SettingsContent tab="storage" values={values} english={english} onUpdate={update} onNavigate={onNavigate} />
        ) : (
          <div className="settings-system-facts">
              <SettingsRow label={english ? "Application" : "Uygulama"}>Nexora ERP</SettingsRow>
              <SettingsRow label={english ? "Company" : "Firma"}>{tenant.name}</SettingsRow>
              <SettingsRow label={english ? "Company code" : "Firma kodu"}>{tenant.slug}</SettingsRow>
              <SettingsRow label={english ? "Account role" : "Hesap rolü"}>{english ? tenant.role : tenant.role === "TenantAdmin" ? "Firma yöneticisi" : tenant.role === "TenantDeveloper" ? "Uyarlama geliştiricisi" : "Firma kullanıcısı"}</SettingsRow>
              <SettingsRow label={english ? "Platform status" : "Platform durumu"}>{english ? platformStatus : platformStatus === "ready" ? "Hazır" : platformStatus}</SettingsRow>
          </div>
        )}
        {hasPreferenceActions && <div className="settings-restore">
          <button type="button" className="secondary" onClick={reset}>{english ? "Restore defaults" : "Varsayılanlara dön"}</button>
        </div>}
        {hasPreferenceActions && <footer className="settings-page-footer">
          <span>
            <Building2 size={15} />
            {tenant.name}
          </span>
          <span>
            {english
              ? "Changes are applied after saving"
              : category === "general"
                ? "Değişiklikler kaydedildiğinde uygulanır"
                : "Değişiklikler kaydedildikten sonra uygulanır"}
          </span>
        </footer>}
      </div>
    </div>
  );
}
