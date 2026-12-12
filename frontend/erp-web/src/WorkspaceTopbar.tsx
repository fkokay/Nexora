import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  Code2,
  Grid2X2,
  KeyRound,
  LogOut,
  Moon,
  PanelRightOpen,
  PanelRightClose,
  Search,
  Settings,
  Sun,
} from "lucide-react";
import type { Locale } from "./WorkspaceComponents";
import type { Tenant, Theme } from "./erp-types";
import { api } from "./erpApi";
import { NotificationMenu } from "./NotificationMenu";
import "./password-change.css";
import "./workspace-quick-search.css";

type Props = {
  /** Open-screen tabs, shown between the search box and the company/user area. */
  tabs?: ReactNode;
  locale: Locale;
  token: string;
  tenant: Tenant;
  tenants: Tenant[];
  theme: Theme;
  standaloneStudio: boolean;
  rightWidgetsOpen: boolean;
  onToggleRightWidgets: () => void;
  developerModeOpen: boolean;
  onOpenSearch: () => void;
  searchOpen: boolean;
  searchDialogId: string;
  searchTriggerRef: RefObject<HTMLButtonElement | null>;
  onThemeChange: (theme: Theme) => void;
  onLocaleChange: (locale: Locale) => void;
  onOpenDeveloperMode: () => void;
  onSelectTenant: (tenant: Tenant) => void | Promise<void>;
  onOpenCompanySettings: () => void;
  onNavigate: (page: string) => void;
  onSignOut: () => void;
};

export function WorkspaceTopbar({
  tabs,
  locale,
  token,
  tenant,
  tenants,
  theme,
  standaloneStudio,
  rightWidgetsOpen,
  onToggleRightWidgets,
  onOpenSearch,
  searchOpen,
  searchDialogId,
  searchTriggerRef,
  onThemeChange,
  onLocaleChange,
  onOpenDeveloperMode,
  onSelectTenant,
  onOpenCompanySettings,
  onNavigate,
  onSignOut,
}: Props) {
  const english = locale === "en";
  const [profileOpen, setProfileOpen] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");
  const [tenantOpen, setTenantOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError("");
    setPasswordNotice("");
    if (newPassword.length < 6) {
      setPasswordError(english ? "Use at least 6 characters for the new password." : "Yeni şifre en az 6 karakter olmalı.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError(english ? "The new passwords do not match." : "Yeni şifreler eşleşmiyor.");
      return;
    }
    setPasswordBusy(true);
    try {
      await api<void>("/api/auth/change-password", token, {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordNotice(english ? "Your password has been changed." : "Şifreniz değiştirildi.");
      setPasswordDialogOpen(false);
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : (english ? "Password could not be changed." : "Şifre değiştirilemedi."));
    } finally {
      setPasswordBusy(false);
    }
  };

  useEffect(() => {
    if (!profileOpen && !tenantOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (!profileRef.current?.contains(event.target)) {
        setProfileOpen(false);
        setTenantOpen(false);
      }
    };
    // Runs only while a menu is open; preventDefault keeps Esc from also cancelling a record form on the page.
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setProfileOpen(false);
        setTenantOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [profileOpen, tenantOpen]);

  return (
    <header className="topbar">
      <button
        type="button"
        ref={searchTriggerRef}
        className={standaloneStudio ? "global-search" : "global-search is-collapsible"}
        title={english ? "Search (Ctrl + K)" : "Hızlı ara (Ctrl + K)"}
        aria-haspopup="dialog"
        aria-expanded={searchOpen}
        aria-controls={searchOpen ? searchDialogId : undefined}
        aria-keyshortcuts="Control+K"
        aria-label={
          english ? "Search pages and customers" : "Ekran ve cari ara"
        }
        onClick={onOpenSearch}
      >
        <Search size={16} aria-hidden="true" />
        {standaloneStudio && <><span>{english ? "Search" : "Hızlı ara"}</span><kbd>Ctrl + K</kbd></>}
      </button>
      {tabs && <div className="topbar-tabs">{tabs}</div>}
      <div className="top-actions">
        {!standaloneStudio && <span className="topbar-company-name" title={tenant.name}>{tenant.name}</span>}
        <NotificationMenu key={tenant.id} locale={locale} token={token} enabled={!standaloneStudio}
          onOpenFinance={standaloneStudio ? undefined : () => onNavigate("finance-credit-facilities")} />
        <button
          type="button"
          className="icon-button topbar-settings"
          aria-label={english ? "Settings" : "Ayarlar"}
          title={english ? "Settings" : "Ayarlar"}
          onClick={() => onNavigate("settings")}
        >
          <Settings size={19} />
        </button>
        <button
          type="button"
          className="icon-button topbar-modules"
          aria-label={english ? "Module marketplace" : "Modül pazaryeri"}
          title={english ? "Module marketplace" : "Modül pazaryeri"}
          onClick={() => onNavigate("modules")}
        >
          <Grid2X2 size={19} />
        </button>
        {!standaloneStudio && (
          <button
            type="button"
            className="topbar-widgets-toggle"
            aria-label={english ? (rightWidgetsOpen ? "Hide side widgets" : "Show side widgets") : (rightWidgetsOpen ? "Yan paneli kapat" : "Yan paneli aç")}
            aria-pressed={rightWidgetsOpen}
            title={english ? (rightWidgetsOpen ? "Hide side widgets" : "Show side widgets") : (rightWidgetsOpen ? "Yan paneli kapat" : "Yan paneli aç")}
            onClick={onToggleRightWidgets}
          >
            {rightWidgetsOpen
              ? <PanelRightClose size={19} strokeWidth={2.25} aria-hidden="true" />
              : <PanelRightOpen size={19} strokeWidth={2.25} aria-hidden="true" />}
            <span>{english ? (rightWidgetsOpen ? "Hide widgets" : "Show widgets") : (rightWidgetsOpen ? "Widgetleri gizle" : "Widgetleri göster")}</span>
          </button>
        )}
        <div className="profile-menu-wrap" ref={profileRef}>
          <button
            className="top-avatar"
            type="button"
            aria-label={english ? "Open profile menu" : "Profil menüsünü aç"}
            aria-haspopup="menu"
            aria-expanded={profileOpen}
            onClick={() => setProfileOpen((value) => !value)}
          >
            <span className="top-avatar-initial">
            {(localStorage.getItem("aierp.user") || "A")
              .slice(0, 1)
              .toUpperCase()}
            </span>
            <ChevronDown size={14} aria-hidden="true" />
          </button>
          {profileOpen && (
            <div className="profile-dropdown" role="menu">
              <div className="profile-dropdown-identity">
                <b>
                  {localStorage.getItem("aierp.user") ||
                    (english ? "User" : "Kullanıcı")}
                </b>
                <small>{tenant.role}</small>
              </div>
              {!standaloneStudio && <>
                <button type="button" role="menuitem" aria-expanded={tenantOpen}
                  onClick={() => setTenantOpen((open) => !open)}>
                  <Grid2X2 size={15} />
                  {english ? `Company · ${tenant.name}` : `Firma · ${tenant.name}`}
                  <ChevronDown size={13} />
                </button>
                {tenantOpen && <div className="profile-company-list" role="group" aria-label={english ? "Available companies" : "Tanımlı firmalar"}>
                  {tenants.map((item) => <button key={item.id} type="button" role="menuitemradio"
                    aria-checked={item.id === tenant.id} className={item.id === tenant.id ? "active" : ""}
                    onClick={() => { setTenantOpen(false); if (item.id !== tenant.id) void onSelectTenant(item); }}>
                    <span className="tenant-context-avatar">{item.name.slice(0, 1).toUpperCase()}</span>
                    <span><b>{item.name}</b><small>{item.role}</small></span>
                    {item.id === tenant.id && <i aria-hidden="true">✓</i>}
                  </button>)}
                </div>}
              </>}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setPasswordError("");
                  setPasswordNotice("");
                  setProfileOpen(false);
                  setPasswordDialogOpen(true);
                }}
              >
                <KeyRound size={15} />
                {english ? "Change password" : "Şifre değiştir"}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setProfileOpen(false);
                  onThemeChange(theme === "dark" ? "light" : "dark");
                }}
              >
                {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
                {theme === "dark"
                  ? english ? "Light appearance" : "Açık görünüm"
                  : english ? "Dark appearance" : "Koyu görünüm"}
              </button>
              <div className="profile-dropdown-languages" role="group" aria-label={english ? "Language" : "Dil"}>
                <button type="button" aria-pressed={!english} onClick={() => onLocaleChange("tr")}>TR</button>
                <button type="button" aria-pressed={english} onClick={() => onLocaleChange("en")}>EN</button>
              </div>
              {!standaloneStudio && tenant.role === "TenantAdmin" && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileOpen(false);
                    onOpenDeveloperMode();
                  }}
                >
                  <Code2 size={15} />
                  {english ? "Developer mode" : "Geliştirici modu"}
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setProfileOpen(false);
                  onOpenCompanySettings();
                }}
              >
                <Settings size={15} />
                {english ? "Company settings" : "Firma ayarları"}
              </button>
              <button
                type="button"
                role="menuitem"
                className="profile-dropdown-signout"
                onClick={() => {
                  setProfileOpen(false);
                  onSignOut();
                }}
              >
                <LogOut size={15} />
                {english ? "Sign out" : "Oturumu kapat"}
              </button>
            </div>
          )}
        </div>
      </div>
      {passwordDialogOpen && createPortal(
        <div
          className="modal-backdrop password-change-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !passwordBusy) setPasswordDialogOpen(false);
          }}
        >
          <section className="modal password-change-modal" role="dialog" aria-modal="true" aria-labelledby="password-change-title">
            <div className="modal-head">
              <h2 id="password-change-title">{english ? "Change password" : "Şifre değiştir"}</h2>
              <button className="icon-button" type="button" aria-label={english ? "Close" : "Kapat"} disabled={passwordBusy} onClick={() => setPasswordDialogOpen(false)}>×</button>
            </div>
            <p className="modal-sub muted">{english ? "Enter your current password and choose a new one." : "Mevcut şifrenizi doğrulayın ve yeni şifrenizi belirleyin."}</p>
            <form onSubmit={(event) => void changePassword(event)}>
              <label>{english ? "Current password" : "Mevcut şifre"}
                <input type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
              </label>
              <label>{english ? "New password" : "Yeni şifre"}
                <input type="password" autoComplete="new-password" minLength={6} maxLength={256} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
              </label>
              <label>{english ? "Confirm new password" : "Yeni şifre (tekrar)"}
                <input type="password" autoComplete="new-password" minLength={6} maxLength={256} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
              </label>
              <p className="password-change-hint">{english ? "Use at least 6 characters." : "En az 6 karakter kullanın."}</p>
              {passwordError && <p className="password-change-error" role="alert">{passwordError}</p>}
              <div className="modal-foot">
                <span />
                <div>
                  <button type="button" className="secondary" disabled={passwordBusy} onClick={() => setPasswordDialogOpen(false)}>{english ? "Cancel" : "Vazgeç"}</button>
                  <button type="submit" className="primary" disabled={passwordBusy}>{passwordBusy ? (english ? "Saving…" : "Kaydediliyor…") : (english ? "Save password" : "Şifreyi kaydet")}</button>
                </div>
              </div>
            </form>
          </section>
        </div>,
        document.body,
      )}
      {passwordNotice && <div className="password-change-toast" role="status">{passwordNotice}</div>}
    </header>
  );
}
