import { useEffect, useRef, type FormEvent } from "react";
import { Search } from "lucide-react";
import { api } from "../erpApi";
import { ListSearchShortcutHint, LIST_SEARCH_SHORTCUT } from "../list-page/ListSearchShortcut";
import { OPEN_PAGE_EVENT, recordIdOf } from "../pageNavigation";
import { openSalesRequestRecord } from "../request-create/requestCreateNavigation";
import "./sales-request-search.css";

type Props = {
  token: string; tabKey?: string; id: string; label: string; value: string; hint?: string;
  placeholder: string; onChange: (text: string) => void;
};

const normalizedCode = (value: string) => value.trim().toUpperCase();

/** Typing still filters the list; only an explicit submission looks up a tenant-wide exact request number. */
export function SalesRequestExactSearch({ token, tabKey, id, label, value, hint, placeholder, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const cancel = () => { pending.current?.abort(); pending.current = null; };
  useEffect(() => {
    window.addEventListener(OPEN_PAGE_EVENT, cancel);
    return () => { window.removeEventListener(OPEN_PAGE_EVENT, cancel); cancel(); };
  }, [token, tabKey]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    cancel();
    const input = inputRef.current;
    const code = input?.value.trim() ?? "";
    if (!input || !code || code.length > 40) return;
    const controller = new AbortController();
    pending.current = controller;
    try {
      const matches = await api<{ items: { id: string; code: string }[]; totalCount: number }>(
        "/api/sales/requests/?requestCode=" + encodeURIComponent(code) + "&pageSize=2", token, { signal: controller.signal });
      // A stale response, partial match, or old API ignoring requestCode must never open another request.
      if (controller.signal.aborted || pending.current !== controller || !input.isConnected || input.closest("[hidden]")
        || normalizedCode(input.value) !== normalizedCode(code) || matches?.totalCount !== 1 || matches?.items?.length !== 1) return;
      const row = matches.items[0];
      if (typeof row.code !== "string" || normalizedCode(row.code) !== normalizedCode(code)) return;
      const requestId = recordIdOf(row.id);
      if (requestId) void openSalesRequestRecord(requestId, "view", tabKey);
    } catch {
      // Normal filtering remains usable if this independent exact lookup is not available.
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }

  return <form className="list-workspace-search list-v2-search nx-sales-request-search" role="search" aria-label="Talep arama"
    title={hint || undefined} onSubmit={(event) => void submit(event)}>
    <button type="submit" className="nx-sales-request-search-submit" aria-label="Talep numarasını ara" title="Talep numarasını ara">
      <Search size={16} aria-hidden="true" />
    </button>
    <input ref={inputRef} type="search" id={id} aria-label={label} aria-keyshortcuts={LIST_SEARCH_SHORTCUT}
      placeholder={placeholder} value={value} onChange={(event) => { cancel(); onChange(event.target.value); }} />
    <ListSearchShortcutHint />
  </form>;
}
