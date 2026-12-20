import { useEffect, useState } from "react";
import { authenticatedFetch } from "./authApi";
import "./custom-menus.css";
import type { Entry } from "./custom-menus/types";
import { CUSTOM_MENUS_CHANGED } from "./custom-menus/changeEvent";

export function TenantCustomMenuNavigation({
  token,
  page,
  onSelect,
}: {
  token: string;
  page: string;
  onSelect: (page: string, label?: string) => void;
}) {
  const [loaded, setLoaded] = useState<{ token: string; entries: Entry[] }>();
  const entries = loaded?.token === token ? loaded.entries : [];
  useEffect(() => {
    let pending: AbortController | undefined;
    const reload = () => {
      pending?.abort();
      const request = new AbortController();
      pending = request;
      void authenticatedFetch("/api/custom-menus/", token, {
        headers: { Authorization: `Bearer ${token}` },
        signal: request.signal,
      })
        .then(async (response) =>
          response.ok ? (response.json() as Promise<Entry[]>) : [],
        )
        .then((items) => {
          if (!request.signal.aborted) setLoaded({ token, entries: items });
        })
        .catch(() => {
          if (!request.signal.aborted) setLoaded({ token, entries: [] });
        });
    };
    reload();
    window.addEventListener(CUSTOM_MENUS_CHANGED, reload);
    return () => {
      window.removeEventListener(CUSTOM_MENUS_CHANGED, reload);
      pending?.abort();
    };
  }, [token]);
  if (entries.length === 0) return null;
  return (
    <div className="custom-menu-navigation-group">
      <div className="side-label custom-menu-label">ÖZEL MENÜLER</div>
      <nav aria-label="Özel menüler">
        {entries.map((entry) => (
          <button
            key={entry.id}
            title={entry.targetLabel}
            className={`nav-item ${page === entry.targetPage ? "active" : ""}`}
            onClick={() => onSelect(entry.targetPage, entry.label)}
          >
            <span className="custom-menu-dot" aria-hidden="true" />
            {entry.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
