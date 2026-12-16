import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { api } from "./erpApi";
import type * as AppTypes from "./erp-types";
import { AuditLogFilters } from "./audit-log/components/AuditLogFilters";
import { AuditRetentionSettings } from "./audit-log/components/AuditRetentionSettings";
import { AuditEventGrid } from "./audit-log/components/AuditEventGrid";
import { AuditEventDetail } from "./audit-log/components/AuditEventDetail";
import type { AuditEvent, AuditRetentionPolicy } from "./audit-log/types";
import { PagedTableFooter } from "./custom-page/PagedTableFooter";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import type { PageCommands } from "./commands/types";
import type { GridExportActions } from "./AdvancedDataGrid";
import { csvExportCommand } from "./commands/gridCommands";
import "./audit-log/audit-log-list-v2.css";
import "./list-page/action-bar-list-pages.css";
type AuditEventPage = AppTypes.AuditEventPage;

export function AuditLogPage({ token }: { token: string }) {
  const [items, setItems] = useState<AuditEvent[]>([]),
    [total, setTotal] = useState(0),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [page, setPage] = useState(1),
    [selectedAuditId, setSelectedAuditId] = useState<number | null>(null);
  const [detailOpen, setDetailOpen] = useState(true);
  const [retention, setRetention] = useState<AuditRetentionPolicy | null>(null),
    [retentionDays, setRetentionDays] = useState("365"),
    [retentionBusy, setRetentionBusy] = useState(false),
    [retentionError, setRetentionError] = useState(""),
    [retentionNotice, setRetentionNotice] = useState("");
  const [gridToolsSlot, setGridToolsSlot] = useState<HTMLDivElement | null>(
    null,
  );
  const exportRef = useRef<GridExportActions | null>(null);
  const [gridSettingsSlot, setGridSettingsSlot] = useState<HTMLDivElement | null>(null);
  async function load() {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: String(page), pageSize: "50" });
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (filter) params.set("q", filter);
    try {
      const result = await api<AuditEventPage>(
        `/api/audit-events?${params}`,
        token,
      );
      setItems(result.items);
      setTotal(result.totalCount);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  async function loadRetention() {
    try {
      const policy = await api<AuditRetentionPolicy>(
        "/api/audit-retention",
        token,
      );
      setRetention(policy);
      setRetentionDays(String(policy.retentionDays));
    } catch (e) {
      setRetentionError((e as Error).message);
    }
  }
  async function saveRetention(e: React.FormEvent) {
    e.preventDefault();
    setRetentionBusy(true);
    setRetentionError("");
    setRetentionNotice("");
    try {
      const policy = await api<AuditRetentionPolicy>(
        "/api/audit-retention",
        token,
        {
          method: "PUT",
          body: JSON.stringify({ retentionDays: Number(retentionDays) }),
        },
      );
      setRetention(policy);
      setRetentionDays(String(policy.retentionDays));
      setRetentionNotice(
        "Saklama politikası güncellendi; günlük temizlik bir sonraki 02.00 UTC çalışmasında uygular.",
      );
    } catch (e) {
      setRetentionError((e as Error).message);
    } finally {
      setRetentionBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, [token, page, from, to, filter]);
  useEffect(() => {
    void loadRetention();
  }, [token]);
  const selectedAudit =
    items.find((item) => item.id === selectedAuditId) ?? items[0] ?? null;
  const commands: PageCommands = {
    refresh: {
      disabledReason: loading ? "Yükleniyor…" : undefined,
      run: () => void load(),
    },
    export: {
      disabledReason: items.length ? undefined : "Dışa aktarılacak kayıt yok",
      run: () => void exportRef.current?.exportExcel(),
    },
    more: [csvExportCommand(exportRef)],
  };
  return (
    <div className="audit-log-page list-v2">
      <PageCommandsSlot commands={commands} />
      <ListPageHeader
        title="İşlem kayıtları"
        description="Seçili firmadaki kullanıcı ve sistem işlemlerinin değiştirilemez kayıtları."
        count={loading && total === 0 ? null : total}
      />
      {error && (
        <div className="alert inline-alert">
          {error}
          <button onClick={() => setError("")}>
            <X size={15} />
          </button>
        </div>
      )}
      <div className="audit-workbench">
        <section
          className="erp-list-pane audit-list-pane list-v2-list list-workspace-results"
          aria-label="Denetim kayıtları"
        >
          <AuditLogFilters
            search={search}
            from={from}
            to={to}
            onReset={() => { setPage(1); setSelectedAuditId(null); setSearch(""); setFilter(""); setFrom(""); setTo(""); }}
            onSearchChange={setSearch}
            onFromChange={(value) => {
              setPage(1);
              setFrom(value);
            }}
            onToChange={(value) => {
              setPage(1);
              setTo(value);
            }}
            onApply={() => {
              setPage(1);
              setFilter(search.trim());
            }}
            onRefresh={() => void load()}
            toolsSlotRef={setGridToolsSlot}
          />
          <AuditEventGrid
            token={token}
            items={items}
            selectedId={selectedAudit?.id ?? null}
            loading={loading}
            toolbarContainer={gridToolsSlot}
            settingsContainer={gridSettingsSlot}
            exportActionsRef={exportRef}
            onSelect={(id) => {
              setSelectedAuditId(id);
              setDetailOpen(true);
            }}
          />
          <PagedTableFooter page={page} pageSize={50} total={total} meta={[]} onPage={setPage} loading={loading} workspace
            settings={<div className="list-workspace-settings" ref={setGridSettingsSlot} />} />
        </section>
        {detailOpen && selectedAudit && <AuditEventDetail item={selectedAudit} onClose={() => setDetailOpen(false)} />}
      </div>
      <AuditRetentionSettings
        retention={retention}
        retentionDays={retentionDays}
        busy={retentionBusy}
        error={retentionError}
        notice={retentionNotice}
        onDaysChange={setRetentionDays}
        onClearError={() => setRetentionError("")}
        onClearNotice={() => setRetentionNotice("")}
        onSubmit={saveRetention}
      />
    </div>
  );
}
