import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Bell, ExternalLink, ShieldAlert } from "lucide-react";
import type { Locale } from "./WorkspaceComponents";
import { api } from "./erpApi";
import "./notification-alerts.css";

type ExpiryAlert = {
  id: string;
  facilityCode: string;
  code: string;
  amount: number;
  currencyCode: string;
  expiryDate: string;
  alert: "Expired" | "Expiring";
};

type AlertSummary = {
  expiredCount: number;
  expiringCount: number;
  items: ExpiryAlert[];
};

type Props = {
  locale: Locale;
  token: string;
  enabled?: boolean;
  launcher?: boolean;
  onOpenFinance?: () => void;
};

export function NotificationMenu({ locale, token, enabled = true, launcher = false, onOpenFinance }: Props) {
  const english = locale === "en";
  const title = english ? "Notifications" : "Bildirimler";
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [alerts, setAlerts] = useState<ExpiryAlert[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [dismissing, setDismissing] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const request = useRef<AbortController | null>(null);

  const loadAlerts = useCallback(async () => {
    if (!enabled || !token) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setLoading(true);
    setError("");
    try {
      const result = await api<AlertSummary>("/api/finance/credit-facilities/securities/alerts?expiryWithinDays=30", token, { signal });
      if (signal.aborted) return;
      setAlerts(result.items ?? []);
      setCount((result.expiredCount ?? 0) + (result.expiringCount ?? 0));
    } catch (err) {
      if (!signal.aborted) setError(err instanceof Error ? err.message : english ? "Notifications could not be loaded." : "Bildirimler yüklenemedi.");
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [enabled, english, token]);

  useEffect(() => {
    if (!enabled || !token) return;
    void loadAlerts();
    const timer = window.setInterval(() => void loadAlerts(), 5 * 60 * 1000);
    return () => {
      request.current?.abort();
      window.clearInterval(timer);
    };
  }, [enabled, loadAlerts, token]);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapperRef.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);

  async function dismiss(alert: ExpiryAlert) {
    const key = alert.id + ":" + alert.alert;
    setDismissing(key);
    setError("");
    try {
      await api<void>("/api/finance/credit-facilities/securities/" + alert.id + "/alerts/" + alert.alert + "/dismiss", token, { method: "POST" });
      setAlerts(current => current.filter(item => item.id !== alert.id || item.alert !== alert.alert));
      setCount(current => Math.max(0, current - 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : english ? "Notification could not be dismissed." : "Bildirim kapatılamadı.");
    } finally {
      setDismissing(null);
    }
  }

  function openFinance() {
    setOpen(false);
    onOpenFinance?.();
  }

  return (
    <div className="notification-menu-wrap notification-wrap" ref={wrapperRef}>
      <button ref={triggerRef} type="button" className={"icon-button notification" + (launcher ? " launcher-notification-button" : "")}
        title={title} aria-label={count ? title + " (" + count + ")" : title}
        aria-haspopup="dialog" aria-controls={open ? panelId : undefined} aria-expanded={open}
        onClick={() => { setOpen(!open); if (!open) void loadAlerts(); }}>
        <Bell size={18} aria-hidden="true" />
        {count > 0 && <span className="notification-count" aria-hidden="true">{count > 99 ? "99+" : count}</span>}
      </button>
      {open && <section id={panelId} ref={panelRef} tabIndex={-1} className="notification-popover" role="dialog" aria-label={title}>
        <header><div>
          <b>{english ? "Expiry alerts" : "Vade uyarıları"}</b>
          <small>{english ? "Active guarantees and collateral" : "Aktif teminat ve garantiler"}</small>
        </div></header>
        {error ? <p className="notification-message error" role="alert">{error}</p>
          : loading && !alerts.length ? <p className="notification-message" role="status">{english ? "Loading alerts…" : "Uyarılar yükleniyor…"}</p>
          : !alerts.length ? <p className="notification-message">{english ? "No active expiry alerts." : "Etkin vade uyarısı yok."}</p>
          : <div className="notification-list">{alerts.map(alert => {
            const key = alert.id + ":" + alert.alert;
            const expired = alert.alert === "Expired";
            const date = new Intl.DateTimeFormat(english ? "en" : "tr-TR").format(new Date(alert.expiryDate + "T00:00:00"));
            const amount = new Intl.NumberFormat(english ? "en" : "tr-TR", { maximumFractionDigits: 2 }).format(alert.amount);
            return <div className="notification-item" key={key}>
              <button type="button" className="notification-open" disabled={!onOpenFinance} onClick={openFinance}>
                <span className={"notification-indicator" + (expired ? " expired" : "")}><ShieldAlert size={15} aria-hidden="true" /></span>
                <span className="notification-copy">
                  <b>{alert.code} · {alert.facilityCode}</b>
                  <small>{english ? (expired ? "Expired " : "Expires ") + date : date + (expired ? " tarihinde vadesi doldu" : " tarihinde vadesi doluyor")}</small>
                </span>
                <strong className={expired ? "expired" : ""}>{amount} {alert.currencyCode}</strong>
              </button>
              <button type="button" className="notification-dismiss" aria-label={english ? "Dismiss " + alert.code : alert.code + " uyarısını kapat"}
                title={english ? "Dismiss" : "Kapat"} disabled={dismissing !== null} onClick={() => void dismiss(alert)}>
                {dismissing === key ? "…" : "×"}
              </button>
            </div>;
          })}</div>}
        {onOpenFinance && <footer><button type="button" onClick={openFinance}>
          {english ? "Open loans & financing" : "Krediler ve finansmanı aç"}<ExternalLink size={13} aria-hidden="true" />
        </button></footer>}
      </section>}
    </div>
  );
}
