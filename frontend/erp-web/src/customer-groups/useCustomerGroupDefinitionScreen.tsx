import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { PageCommands } from "../commands/types";
import { confirmDialog, type ConfirmOptions } from "../confirmDialog";
import type { CustomerGroupItem } from "../erp-types";
import { ownsKeyboard } from "../record-form/recordFormKeys";
import {
  CustomerGroupDefinitionForm,
  customerGroupFieldChanged,
  type CustomerGroupDraft,
  type CustomerGroupDraftKey,
} from "./components/CustomerGroupDefinitionForm";
import { CustomerGroupDefinitionList } from "./components/CustomerGroupDefinitionList";

const BUSY = "İşlem sürüyor…";
const NO_RECORD = "Önce bir kayıt seçin";
const UNSAVED = "Önce değişiklikleri kaydedin veya vazgeçin";
const DISCARD = "Kaydedilmemiş değişiklikler kaybolacak. Devam edilsin mi?";
const KEYS: CustomerGroupDraftKey[] = ["code", "name", "isActive"];
const EMPTY: CustomerGroupDraft = { code: "", name: "", isActive: true };

const draftOf = (group: CustomerGroupItem): CustomerGroupDraft => ({ code: group.code, name: group.name, isActive: group.isActive });
/** Refresh an unchanged form when its saved row has changed. The API does not expose a row version. */
const rowKey = (group: CustomerGroupItem) => JSON.stringify([group.code, group.name, group.isActive]);

type Options = {
  groups: CustomerGroupItem[];
  loading: boolean;
  loaded: boolean;
  settingsOwner: string | null;
  busy: boolean;
  updateReason?: string;
  error: string;
  notice: string;
  clearNotice: () => void;
  setError: (error: string) => void;
  save: (draft: CustomerGroupDraft, editing: CustomerGroupItem | null, statusChanged: boolean) => Promise<CustomerGroupItem | null>;
  setStatus: (group: CustomerGroupItem, isActive: boolean) => Promise<void>;
  remove: (groups: readonly CustomerGroupItem[]) => Promise<boolean>;
  onRefresh: () => void;
};

export function useCustomerGroupDefinitionScreen(o: Options) {
  const [search, setSearch] = useState(""),
    [mode, setMode] = useState<"none" | "create" | "edit">("none"),
    [focusedId, setFocusedId] = useState<string | null>(null),
    [checkedIds, setCheckedIds] = useState<string[]>([]),
    [selectedId, setSelectedId] = useState<string | null>(null),
    [draft, setDraft] = useState<CustomerGroupDraft>(EMPTY),
    [baseline, setBaseline] = useState<CustomerGroupDraft | null>(null),
    [baseRow, setBaseRow] = useState<string | null>(null);
  const formId = "customer-group-definition-" + useId();
  const listRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const mutation = useRef(false);
  const confirmation = useRef(false);
  const current = selectedId ? o.groups.find((row) => row.id === selectedId) : undefined;
  const formOpen = mode !== "none";
  const changedCount = mode === "edit" && baseline ? KEYS.filter((key) => customerGroupFieldChanged(key, draft, baseline)).length : 0;
  const hasChanges = mode === "edit" ? changedCount > 0 : mode === "create" && KEYS.some((key) => customerGroupFieldChanged(key, draft, EMPTY));
  const isBusy = () => o.busy || mutation.current || confirmation.current;
  const formElement = () => document.getElementById(formId) as HTMLFormElement | null;
  const listTarget = () => listRef.current?.querySelector<HTMLElement>(".advanced-grid-scroll") ?? null;
  const focusForm = () => formElement()?.querySelector<HTMLInputElement>("input:not([readonly])")?.focus();
  const rememberOpener = (trigger?: HTMLElement | null) => {
    const target = trigger ?? document.activeElement;
    returnFocus.current = target instanceof HTMLElement && target !== document.body ? target : listTarget();
  };

  async function confirmAction(options: ConfirmOptions) {
    if (isBusy()) return false;
    confirmation.current = true;
    const source = document.activeElement;
    try {
      const accepted = await confirmDialog(options);
      if (source instanceof HTMLElement && source.isConnected) source.focus();
      return accepted;
    } finally {
      confirmation.current = false;
    }
  }
  const confirmDiscard = (title: string) => !hasChanges || confirmAction({ title, message: DISCARD, confirmLabel: "Devam" });

  function openRecord(group: CustomerGroupItem) {
    const base = draftOf(group);
    setFocusedId(group.id);
    setSelectedId(group.id);
    setMode("edit");
    setBaseline(base);
    setBaseRow(rowKey(group));
    setDraft(base);
    o.setError("");
  }
  function closeRecord() {
    setSelectedId(null);
    setMode("none");
    setBaseline(null);
    setBaseRow(null);
    setDraft(EMPTY);
    o.setError("");
  }
  function dismissRecord() {
    closeRecord();
    // For example, the initial "Grup ekle" button disappears when that group was saved.
    window.setTimeout(() => {
      if (!returnFocus.current?.isConnected && document.activeElement === document.body) listTarget()?.focus();
    }, 0);
  }
  function requestOpen(group: CustomerGroupItem, opener?: HTMLElement | null) {
    if (formOpen || o.updateReason || o.loading || isBusy() || !visible.some((row) => row.id === group.id)) return;
    rememberOpener(opener ?? listTarget());
    o.clearNotice();
    openRecord(group);
  }
  async function close() {
    if (!formOpen || isBusy() || !(await confirmDiscard("Vazgeç"))) return;
    dismissRecord();
  }
  async function startCreate() {
    if (isBusy() || !(await confirmDiscard("Yeni kayıt"))) return;
    if (!formOpen) rememberOpener();
    closeRecord();
    o.clearNotice();
    setMode("create");
    if (formOpen) focusForm();
  }

  // A changed draft is not replaced by a refresh. An unchanged record follows its saved row.
  useEffect(() => {
    if (mode !== "edit" || !baseRow || o.busy || hasChanges) return;
    if (!current) {
      if (!o.loading) dismissRecord();
      return;
    }
    if (rowKey(current) !== baseRow) openRecord(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current && rowKey(current), hasChanges, o.loading, o.busy]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (isBusy() || !ownsKeyboard(formElement()) || mode === "none" || (mode === "edit" && (o.updateReason || !hasChanges || !current))) return;
    mutation.current = true;
    try {
      const saved = await o.save(draft, mode === "edit" ? current ?? null : null, !!baseline && customerGroupFieldChanged("isActive", draft, baseline));
      if (saved) openRecord(saved);
    } finally {
      mutation.current = false;
    }
  }

  const term = search.trim().toLocaleLowerCase("tr-TR");
  const visible = o.groups.filter((group) => (group.code + " " + group.name).toLocaleLowerCase("tr-TR").includes(term));
  const checked = visible.filter((group) => checkedIds.includes(group.id));
  const focused = visible.find((group) => group.id === focusedId);
  const targets = formOpen ? (current ? [current] : []) : checked.length ? checked : focused ? [focused] : [];

  async function setStatus(group: CustomerGroupItem, isActive: boolean) {
    if (formOpen || o.updateReason || o.loading || !(await confirmAction({
      title: isActive ? "Cari grubunu etkinleştir" : "Cari grubunu pasife al",
      message: `"${group.name}" grubuna bağlı cari kartlar değişmez.`,
      tone: isActive ? "success" : "warning",
      confirmLabel: isActive ? "Etkinleştir" : "Pasife al",
    }))) return;
    mutation.current = true;
    try { await o.setStatus(group, isActive); } finally { mutation.current = false; }
  }

  async function remove(groups: readonly CustomerGroupItem[]) {
    if (o.loading || hasChanges || !groups.length || !(await confirmAction({
      title: groups.length === 1 ? "Cari grubunu sil" : `Seçilen ${groups.length} cari grubu silinsin mi?`,
      message: (groups.length === 1 ? '"' + groups[0].name + '" grubu silinsin mi? ' : '') +
        "Gruba bağlı cari kartlar varsa silme işlemi engellenir.",
      tone: "danger",
      confirmLabel: groups.length === 1 ? "Grubu sil" : "Grupları sil",
      cancelLabel: "Vazgeç",
      keyHints: true,
    }))) return;
    mutation.current = true;
    try {
      if (await o.remove(groups)) {
        if (formOpen) dismissRecord();
        setFocusedId(null);
      }
    } finally {
      mutation.current = false;
    }
  }

  const deleteDisabledReason = !targets.length ? NO_RECORD : hasChanges ? UNSAVED : o.busy || o.loading ? BUSY : undefined;
  const editTarget = checked.length === 1 ? checked[0] : checked.length === 0 ? focused : undefined;
  const editDisabledReason = o.updateReason || (o.loading || o.busy ? BUSY
    : checked.length > 1 ? "Yalnızca bir cari grubu seçin" : !editTarget ? NO_RECORD : undefined);
  const commands: PageCommands = {
    new: { disabledReason: o.busy ? BUSY : undefined, run: () => void startCreate() },
    open: { label: "Düzenle", disabledReason: formOpen ? BUSY : editDisabledReason,
      run: () => { if (editTarget && !editDisabledReason) requestOpen(editTarget, document.activeElement as HTMLElement | null); } },
    view: { hidden: true },
    delete: {
      disabledReason: deleteDisabledReason,
      selectionCount: !formOpen && !deleteDisabledReason && checked.length ? checked.length : undefined,
      run: () => { if (!deleteDisabledReason) void remove(targets); },
    },
  };
  const list = <div ref={listRef} className="tenant-page-data-grid">
    <CustomerGroupDefinitionList groups={o.groups} visible={visible} loading={o.loading} loaded={o.loaded}
      currentId={focusedId} settingsOwner={o.settingsOwner} onRefresh={o.onRefresh} onCurrentRowChange={setFocusedId}
      onSelectionChange={(ids) => setCheckedIds((prev) => prev.length === ids.length && prev.every((id, i) => id === ids[i]) ? prev : ids)}
      onOpen={requestOpen} onDelete={(group) => void remove([group])} onSetStatus={(group, active) => void setStatus(group, active)}
      actionDisabledReason={o.loading || o.busy ? BUSY : null}
      editDisabledReason={o.updateReason || (o.loading || o.busy ? BUSY : null)}
    />
  </div>;
  const editor = mode !== "none" && <CustomerGroupDefinitionForm
        mode={mode}
        current={mode === "edit" ? current : undefined}
        draft={draft}
        baseline={mode === "edit" ? baseline : null}
        changedCount={changedCount}
        busy={o.busy}
        error={o.error}
        notice={o.notice}
        saveDisabledReason={mode === "edit" ? o.updateReason || (!current ? "Cari grubu artık mevcut değil" : !hasChanges ? "Kaydedilecek değişiklik yok" : undefined) : undefined}
        deleteDisabledReason={deleteDisabledReason}
        formId={formId}
        returnFocus={returnFocus.current}
        onDismissError={() => o.setError("")}
        onChange={setDraft}
        onSubmit={(event) => void submit(event)}
        onCancel={() => void close()}
        onNew={() => void startCreate()}
        onDelete={mode === "edit" && current ? () => void remove([current]) : undefined}
      />;

  return { commands, list, editor, formOpen, search, setSearch };
}
