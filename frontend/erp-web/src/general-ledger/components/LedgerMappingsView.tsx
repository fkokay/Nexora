import { Fragment, useId, useRef, useState, type KeyboardEvent } from "react";
import { SquarePen } from "lucide-react";
import { api } from "../../erpApi";
import type { LedgerAccount, LedgerMapping } from "../../erp-types";
import { PageCommandsSlot } from "../../commands/PageCommandsSlot";
import type { PageCommands } from "../../commands/types";
import { confirmDialog } from "../../confirmDialog";
import { DefinitionEmptyPane, DefinitionLayout } from "../../list-page/DefinitionLayout";
import { ListFooter } from "../../list-page/ListFooter";
import { ListPageHeader } from "../../list-page/ListPageHeader";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";
import { ListChipGroup, ListToolbar } from "../../list-page/ListToolbar";
import { StatusTag } from "../../list-page/StatusTag";
import { PageDialog } from "../../custom-page/PageDialog";
import { isInPopup, openDialogs, useWindowKeyDown } from "../../record-form/recordFormKeys";
import { downloadCsv, downloadXlsx } from "../ledgerReportUtils";
import { mappingInfo, mappingModuleLabels, mappingModuleOrder, type MappingModule } from "../mappingCatalog";
import { LedgerAccountCombobox } from "./LedgerAccountCombobox";
import "../../list-page/list-page-v2.css";
import "../ledger-reports.css";
import "../ledger-chart.css";
import "./ledger-mapping-dialog.css";

type Status = "mapped" | "missing" | "inactive";

const statusLabels: Record<Status, string> = { mapped: "Eşleşti", missing: "Eksik", inactive: "Pasif hesap" };
const statusTones: Record<Status, "ok" | "warn"> = { mapped: "ok", missing: "warn", inactive: "warn" };
const ADMIN_ONLY = "Hesap eşleştirmelerini firma yöneticisi düzenler";
const DISCARD = "Kaydedilmemiş değişiklikler kaybolacak. Devam edilsin mi?";

/**
 * Hesap eşleştirmeleri (finance-ledger-mappings) as a definition screen (mockup 04 "Tanım ekranı", mapping in mockup
 * 09): the mapping keys grouped by module on the left, the selected mapping's account on the right. The keys are the
 * system's (no create or delete); Kaydet sends the same PUT as the former inline picker, and replacing an account
 * still asks first. A tenant user sees the card read-only.
 */
export function LedgerMappingsView({
  token,
  role,
  accounts,
  mappings,
  loaded,
  onSaved,
  onRefresh,
  onNavigate,
}: {
  token: string;
  role: string;
  accounts: LedgerAccount[];
  mappings: LedgerMapping[];
  /** False until the first load finished, so the default chip waits for the real counts. */
  loaded: boolean;
  onSaved: () => Promise<void>;
  onRefresh: () => void;
  onNavigate?: (page: string) => void;
}) {
  const [search, setSearch] = useState(""),
    [statusFilter, setStatusFilter] = useState<string | null>(null),
    [moduleFilter, setModuleFilter] = useState(""),
    [selectedKey, setSelectedKey] = useState<string | null>(null),
    [draft, setDraft] = useState(""),
    [editing, setEditing] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    // Rows saved while the "Eksik" filter is on stay in it until the filter changes.
    [keptKeys, setKeptKeys] = useState<Set<string>>(() => new Set());
  const rootRef = useRef<HTMLDivElement | null>(null);
  const editorId = useId();
  const editorOpener = useRef<HTMLElement | null>(null);
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const activeAccounts = accounts.filter((account) => account.isActive);
  const statusOf = (mapping: LedgerMapping): Status => {
    if (!mapping.accountId) return "missing";
    return accountById.get(mapping.accountId)?.isActive ? "mapped" : "inactive";
  };
  const isAdmin = role === "TenantAdmin";
  const query = search.trim().toLocaleLowerCase("tr-TR");
  const rows = mappings
    .map((mapping) => ({ mapping, info: mappingInfo(mapping.mappingKey), status: statusOf(mapping) }))
    .filter(
      ({ mapping, info }) =>
        !query ||
        `${mapping.label} ${info.description} ${mapping.accountCode || ""} ${mapping.accountName || ""}`
          .toLocaleLowerCase("tr-TR")
          .includes(query),
    );
  const totalMissing = mappings.filter((mapping) => statusOf(mapping) !== "mapped").length;
  const doneCount = mappings.length - totalMissing;
  // Default: "Eksik" while anything is missing, otherwise "Tümü".
  const activeStatus = statusFilter ?? (loaded && totalMissing > 0 ? "missing" : "");
  const moduleRows = moduleFilter ? rows.filter((row) => row.info.module === moduleFilter) : rows;
  const visible = moduleRows.filter(
    ({ mapping, status }) => activeStatus !== "missing" || status !== "mapped" || keptKeys.has(mapping.mappingKey),
  );
  const missingCount = moduleRows.filter((row) => row.status !== "mapped").length;
  const moduleCounts = mappingModuleOrder
    .map((module) => ({ module, count: rows.filter((row) => row.info.module === module).length }))
    .filter((item) => item.count > 0);

  const selected = selectedKey ? mappings.find((mapping) => mapping.mappingKey === selectedKey) ?? null : null;
  const selectedStatus = selected ? statusOf(selected) : null;
  const baseline = selected && selectedStatus === "mapped" ? selected.accountId || "" : "";
  const dirty = Boolean(selected) && draft !== baseline;
  const savingRef = useRef(false);

  const openEditor = (opener?: HTMLElement) => {
    if (!isAdmin || !selected || editing || savingRef.current) return;
    editorOpener.current = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setDraft(baseline);
    setError("");
    setNotice("");
    setEditing(true);
  };
  function requestRow(key: string) {
    if (editing || savingRef.current || key === selectedKey) return;
    setSelectedKey(key);
    setNotice("");
  }
  function closeDetails() {
    if (!selected || editing) return;
    const row = Array.from(rootRef.current?.querySelectorAll<HTMLElement>(".nx-def-list tr[data-mapping-key]") ?? [])
      .find(element => element.dataset.mappingKey === selectedKey);
    setSelectedKey(null);
    setNotice("");
    window.requestAnimationFrame(() => row?.focus());
  }
  function focusEditor() {
    window.requestAnimationFrame(() => document.getElementById(editorId + "-account")?.focus());
  }
  async function closeEditor() {
    if (!editing || savingRef.current) return;
    savingRef.current = true;
    try {
      if (dirty && !(await confirmDialog({ title: "Vazgeç", message: DISCARD, confirmLabel: "Devam" }))) {
        focusEditor();
        return;
      }
      setEditing(false);
      setError("");
    } finally {
      savingRef.current = false;
    }
  }
  async function submit() {
    if (!isAdmin || !editing || !selected || !dirty || !activeAccounts.some(account => account.id === draft) || savingRef.current) return;
    const mapping = selected;
    const accountId = draft;
    savingRef.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      if (
        mapping.accountId &&
        !(await confirmDialog({
          title: "Hesap eşleştirmesi değiştirilsin mi?",
          message: "Bu eşleştirme sonraki aktarımlarda kullanılacak. Daha önce oluşturulmuş yevmiye fişleri değişmez.",
          tone: "warning",
          confirmLabel: "Eşleştirmeyi değiştir",
        }))
      ) {
        focusEditor();
        return;
      }
      await api(`/api/finance/general-ledger/mappings/${encodeURIComponent(mapping.mappingKey)}`, token, {
        method: "PUT",
        body: JSON.stringify({ mappingKey: mapping.mappingKey, accountId }),
      });
      if (activeStatus === "missing") setKeptKeys(keys => new Set(keys).add(mapping.mappingKey));
      setEditing(false);
      setNotice("Kaydedildi");
      await onSaved();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  function exportRows() {
    return [
      ["Modül", "Kullanım", "Açıklama", "Hesap kodu", "Hesap adı", "Durum"],
      ...visible.map(({ mapping, info, status }) => [
        mappingModuleLabels[info.module],
        mapping.label,
        info.description,
        mapping.accountCode || "",
        mapping.accountName || "",
        statusLabels[status],
      ]),
    ];
  }

  useWindowKeyDown(Boolean(selected) && !editing, (event) => {
    if (event.key !== "Escape" || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (isInPopup(event.target) || !rootRef.current || rootRef.current.closest("[hidden]")) return;
    if (openDialogs().length) return;
    event.preventDefault();
    closeDetails();
  });
  const rowKeyHandler = (key: string) => (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (selectedKey === key && isAdmin) openEditor(event.currentTarget);
      else requestRow(key);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const all = [...(rootRef.current?.querySelectorAll<HTMLElement>(".nx-def-list tr[data-mapping-key]") ?? [])];
      const next = all[all.indexOf(event.currentTarget) + (event.key === "ArrowDown" ? 1 : -1)];
      if (!next) return;
      event.preventDefault();
      next.focus();
      requestRow(next.dataset.mappingKey!);
    }
  };

  const commands: PageCommands = {
    new: { disabledReason: "Eşleştirme anahtarları sistemde tanımlıdır; yeni eşleştirme eklenmez" },
    open: {
      disabledReason: !isAdmin ? ADMIN_ONLY : !selected ? "Önce bir kayıt seçin" : undefined,
      run: () => openEditor(),
    },
    save: { disabledReason: isAdmin ? "Kaydetmek için eşleştirme penceresini açın" : ADMIN_ONLY },
    delete: { disabledReason: "Eşleştirmeler silinmez; başka bir hesap seçin" },
    export: {
      disabledReason: !mappings.length ? "Dışa aktarılacak eşleştirme yok" : undefined,
      run: () => void downloadXlsx("hesap-eslestirmeleri.xlsx", "Eşleştirmeler", exportRows()),
    },
    more: [
      {
        id: "ledger-mappings-chart",
        label: "Hesap planı",
        disabledReason: onNavigate ? undefined : "Bu ekranda kullanılamaz",
        run: () => onNavigate?.("finance-ledger-chart"),
      },
      {
        id: "ledger-mappings-csv",
        label: "CSV",
        disabledReason: !mappings.length ? "Dışa aktarılacak eşleştirme yok" : undefined,
        run: () => downloadCsv("hesap-eslestirmeleri.csv", exportRows()),
      },
    ],
  };

  const info = selected ? mappingInfo(selected.mappingKey) : null;
  const pane = !selected || !info || !selectedStatus
    ? <DefinitionEmptyPane>Hesabını görmek ya da değiştirmek için bir eşleştirme seçin.</DefinitionEmptyPane>
    : <RecordDetailPanel
        ariaLabel="Hesap eşleştirmesi özeti"
        title={selected.label}
        kind="Muhasebe eşleştirmesi"
        metrics={[{ label: "Hesap durumu", value: statusLabels[selectedStatus] }]}
        facts={[
          { label: "Etkilenen kayıt türü", value: mappingModuleLabels[info.module] },
          { label: "Kullanım alanı", value: info.description || "—" },
          { label: "Eşleştirme anahtarı", value: selected.mappingKey },
          { label: "Muhasebe hesabı", value: selected.accountId ? `${selected.accountCode} · ${selected.accountName}` : "—" },
        ]}
        related={onNavigate ? [{ label: "Hesap planı", code: selected.accountCode || undefined, onClick: () => onNavigate("finance-ledger-chart") }] : []}
        actions={isAdmin && <button type="button" className="secondary glmp-edit-button" onClick={event => openEditor(event.currentTarget)}>
          <SquarePen size={15} aria-hidden="true" /> Eşleştirmeyi düzenle
        </button>}
        note={notice ? <span role="status">{notice}</span> : undefined}
        error={!editing && error ? error : undefined}
        onClose={closeDetails}
      />;

  const editor = selected && info && selectedStatus && isAdmin && <PageDialog
    id={editorId} title={`Hesap eşleştirmesi · ${selected.label}`} open={editing}
    presentation="dialog" trapFocus saveInDialogOnly className="glmp-edit-dialog"
    onClose={() => void closeEditor()} returnFocus={editorOpener.current}
    ids={["mapping"]} status={error ? { tone: "error", text: error } : null}
    save={{ label: "Kaydet", busy: saving, disabledReason: !draft ? "Bir hesap seçin" : !dirty ? "Kaydedilecek değişiklik yok" : undefined, run: () => void submit() }}
    renderOwned={() => <>
      <dl className="glmp-edit-context">
        <div><dt>Modül</dt><dd>{mappingModuleLabels[info.module]}</dd></div>
        <div><dt>Eşleştirme durumu</dt><dd><StatusTag tone={statusTones[selectedStatus]}>{statusLabels[selectedStatus]}</StatusTag></dd></div>
        {info.description && <div><dt>Kullanım alanı</dt><dd>{info.description}</dd></div>}
      </dl>
      <div className="glmp-account">
        <label htmlFor={editorId + "-account"} className="glmp-account-label">Muhasebe hesabı</label>
        <LedgerAccountCombobox
          accounts={activeAccounts} value={draft} onChange={accountId => { setDraft(accountId); setError(""); }}
          inputId={editorId + "-account"} ariaLabel={`${selected.label} için hesap ara`} disabled={saving}
          preferredPrefixes={info.prefixes}
        />
        {selectedStatus === "inactive" && <small className="glmp-hint">{`Önceki hesap pasif: ${selected.accountCode} · ${selected.accountName}`}</small>}
      </div>
      <p className="glmp-edit-note">Bu eşleştirme sonraki aktarımlarda kullanılır. Daha önce oluşturulan yevmiye fişleri değişmez.</p>
    </>}
  />;

  const list = (
    <>
      <ListToolbar
        search={search}
        onSearchChange={setSearch}
        searchLabel="Eşleştirmelerde ara"
        searchPlaceholder="Kullanım veya hesap kodu/adı"
        onRefresh={onRefresh}
      >
        <ListChipGroup
          label="Eşleştirme durumu"
          value={activeStatus}
          onChange={(value) => {
            setStatusFilter(value);
            setKeptKeys(new Set());
          }}
          options={[
            { value: "", label: "Tümü", count: moduleRows.length },
            ...(missingCount > 0 || activeStatus === "missing" ? [{ value: "missing", label: "Eksik", count: missingCount }] : []),
          ]}
        />
        <label className="list-v2-filter">
          <span>Modül</span>
          <select value={moduleFilter} onChange={(event) => setModuleFilter(event.target.value)} aria-label="Modül">
            <option value="">{`Tümü (${rows.length.toLocaleString("tr-TR")})`}</option>
            {moduleCounts.map(({ module, count }) => (
              <option key={module} value={module}>{`${mappingModuleLabels[module as MappingModule]} · ${count}`}</option>
            ))}
          </select>
        </label>
      </ListToolbar>
      <section className="list-v2-list glch-list glmp-list" aria-label="Hesap eşleştirmeleri">
        <div className="glrp-table-wrap">
          <table className="glch-table glmp-table">
            <thead>
              <tr>
                <th scope="col">Kullanım</th>
                <th scope="col">Muhasebe hesabı</th>
                <th scope="col">Durum</th>
              </tr>
            </thead>
            <tbody>
              {mappingModuleOrder.map((module) => {
                const groupRows = visible.filter((row) => row.info.module === module);
                if (!groupRows.length) return null;
                return (
                  <Fragment key={module}>
                    <tr className="glch-class-row">
                      <th scope="rowgroup" colSpan={3}>{`${mappingModuleLabels[module]} · ${groupRows.length}`}</th>
                    </tr>
                    {groupRows.map(({ mapping, info: rowInfo, status }) => {
                      const isSelected = mapping.mappingKey === selectedKey;
                      return (
                        <tr
                          key={mapping.mappingKey}
                          data-mapping-key={mapping.mappingKey}
                          className={`glch-row${isSelected ? " is-selected" : ""}`}
                          tabIndex={0}
                          aria-current={isSelected || undefined}
                          title={rowInfo.description || undefined}
                          onClick={() => requestRow(mapping.mappingKey)}
                          onKeyDown={rowKeyHandler(mapping.mappingKey)}
                        >
                          <td className="glch-name">{mapping.label}</td>
                          <td className="glch-name">
                            {mapping.accountId ? `${mapping.accountCode} · ${mapping.accountName}` : <span className="glmp-unset">Eşleştirilmedi</span>}
                          </td>
                          <td>
                            <StatusTag tone={statusTones[status]}>{statusLabels[status]}</StatusTag>
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                );
              })}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={3} className="glrp-empty">
                    {mappings.length
                      ? activeStatus === "missing"
                        ? "Eksik eşleştirme yok."
                        : "Aramayla eşleşen kaynak bulunamadı."
                      : "Henüz alt defter kaynağı bulunmuyor."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <ListFooter hints="↑↓ listede gez · Enter seç veya düzenle · Esc listeye dön">
          <span>
            <span>{mappings.length.toLocaleString("tr-TR")}</span> <span>eşleştirme</span> · <span>{doneCount.toLocaleString("tr-TR")}</span>{" "}
            <span>tamam</span> · <span>{totalMissing.toLocaleString("tr-TR")}</span> <span>eksik</span>
          </span>
        </ListFooter>
      </section>
    </>
  );

  return (
    <>
      <PageCommandsSlot commands={commands} />
      <div className="glmp-workspace" inert={editing || undefined}>
      <ListPageHeader
        title="Hesap eşleştirmeleri"
        description="Alt defter kaynaklarını muhasebe hesaplarıyla eşleştirin. Eksik eşleştirme aktarımı engeller."
        count={mappings.length}
        countLabel={`eşleştirme · ${doneCount.toLocaleString("tr-TR")} tamam`}
      />
      <DefinitionLayout
        rootRef={rootRef}
        className="glch-def glmp-def"
        paneOpen={Boolean(selected)}
        paneLabel="Hesap eşleştirmesi"
        list={list}
        pane={pane}
      />
      </div>
      {editor}
    </>
  );
}
