import { useCallback, useContext, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, CalendarDays, Clock, Database, Paperclip, Plus } from "lucide-react";
import AdvancedDataGrid from "../AdvancedDataGrid";
import SearchableRecordPicker, { type SearchableRecordOption } from "../SearchableRecordPicker";
import ScreenViewGroupHeader from "../ScreenViewGroupHeader";
import { screenViewGridDefaults } from "../screenViewGridLayout";
import { localDateString } from "../dateUtils";
import ModuleRecordForm from "../human-resources/components/ModuleRecordForm";
import { RecordFormGroup } from "../record-form/RecordForm";
import { FormSaveCommand } from "../record-form/FormSaveCommand";
import { ActionBarSlot, useSlotBreadcrumb } from "../action-bar/ActionBarSlot";
import { useActionBarMounted, ViewActiveContext } from "../commands/CommandProvider";
import { confirmDialog } from "../confirmDialog";
import { useTabRecord } from "../pageNavigation";
import { setWorkspacePageTitle } from "../workspacePageTitles";
import { ProjectCostSummaryCard } from "./components/ProjectCostSummaryCard";
import { projectApi as api, isTenantAdmin, type Detail, type Employee, type Project } from "./api";
import { PROJECT_REFRESH_EVENT } from "./projectWorkspace";
import type { ProjectCostSummary as CostSummary, ProjectDocuments, ProjectScreenField } from "./types";
import "../operational-projects.css";
import "./project-editor.css";

const defaultProjectTaskFields: ProjectScreenField[] = [
  { key: "code", label: "Görev kodu", visible: true, position: 0 },
  { key: "name", label: "Görev", visible: true, position: 1 },
  { key: "status", label: "Durum", visible: true, position: 2 },
  { key: "plannedHours", label: "Planlanan saat", visible: true, position: 3 },
  { key: "startDate", label: "Başlangıç", visible: true, position: 4 },
  { key: "endDate", label: "Bitiş", visible: true, position: 5 },
  {
    key: "actions",
    label: "Durum işlemi",
    visible: true,
    position: 6,
    fixed: true,
  },
];
const defaultProjectTimeFields: ProjectScreenField[] = [
  { key: "workDate", label: "Çalışma tarihi", visible: true, position: 0 },
  { key: "taskName", label: "Görev", visible: true, position: 1 },
  { key: "hours", label: "Gerçekleşen saat", visible: true, position: 2 },
  { key: "description", label: "Açıklama", visible: true, position: 3 },
];
const documentTypeLabels: Record<string, [string, string]> = {
  salesQuote: ["Satış teklifi", "Sales quote"], salesOrder: ["Satış siparişi", "Sales order"], salesDelivery: ["Sevkiyat", "Delivery"],
  salesInvoice: ["Satış faturası", "Sales invoice"], purchaseRequest: ["Satınalma talebi", "Purchase request"], purchaseOrder: ["Satınalma siparişi", "Purchase order"],
  purchaseReceipt: ["Mal kabul", "Goods receipt"], purchaseInvoice: ["Satınalma faturası", "Purchase invoice"], stockMovement: ["Stok hareketi", "Stock movement"],
  inventoryTransfer: ["Depo transferi", "Stock transfer"], cashMovement: ["Kasa/banka hareketi", "Cash/bank movement"], financialTransfer: ["Hesap transferi", "Account transfer"],
  journalEntry: ["Yevmiye fişi", "Journal entry"], manufacturingOrder: ["Üretim emri", "Production order"],
};

/** Bağlı belge satırındaki durum/yön kodları (sunucu enum adını döndürür). */
const documentStatusLabels: Record<string, string> = {
  Issued: "Kesildi", Draft: "Taslak", Open: "Açık", Posted: "Kaydedildi", Voided: "İptal edildi", Deleted: "Silindi", Cancelled: "İptal edildi",
  Sent: "Gönderildi", Accepted: "Kabul edildi", Rejected: "Reddedildi", Expired: "Süresi doldu", PendingApproval: "Onay bekliyor",
  Fulfilled: "Sevk edildi", Invoiced: "Faturalandı", Submitted: "Gönderildi", Approved: "Onaylandı", Ordered: "Sipariş verildi",
  PartiallyReceived: "Kısmen teslim alındı", Received: "Teslim alındı", Planned: "Planlandı", Released: "Serbest bırakıldı",
  Completed: "Tamamlandı", Inflow: "Giriş", Outflow: "Çıkış", Receipt: "Giriş", Issue: "Çıkış",
};


type ProjectDraft = {code: string; name: string; customerAccountId: string; startDate: string; endDate: string; budgetAmount: string; currencyCode: string; notes: string};
const toDraft = (project: Project): ProjectDraft => ({
  code: project.code, name: project.name, customerAccountId: project.customerAccountId ?? "",
  startDate: project.startDate ?? "", endDate: project.endDate ?? "", budgetAmount: String(project.budgetAmount),
  currencyCode: project.currencyCode, notes: project.notes ?? "",
});
const transitions: Record<string, string[]> = {Draft: ["Active", "Cancelled"], Active: ["OnHold", "Completed", "Cancelled"], OnHold: ["Active", "Cancelled"]};
const terminal = (status: string) => status === "Completed" || status === "Cancelled";
const taskColumnWidths: Record<string,number> = {code:104,name:206,status:120,plannedHours:118,startDate:104,endDate:104,actions:128};
const timeColumnWidths: Record<string,number> = {workDate:104,taskName:150,hours:110,description:150};
type Entry = "task" | "resource" | "time";
type Customer = {id: string; code: string; name: string; type: string; isActive?: boolean};
const customerOption = (c: Customer): SearchableRecordOption => ({id:c.id, label: c.code + " · " + c.name});

export default function ProjectDetailPage({ token, projectId, tabKey, locale, onBack, onClose, onDirty }: {
  token: string; projectId: string; tabKey: string; locale: "tr" | "en"; onBack: () => void; onClose: () => void;
  onDirty?: (page: string, value: boolean) => void;
}) {
  const en = locale === "en";
  const canManage = isTenantAdmin(token);
  const [selected, setSelected] = useState<Detail | null>(null);
  const [costSummary, setCostSummary] = useState<CostSummary | null>(null);
  const [projectDocuments, setProjectDocuments] = useState<ProjectDocuments | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [draft, setDraft] = useState<ProjectDraft | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [customerSearch, setCustomerSearch] = useState<string | null>(null);
  const [customerOptions, setCustomerOptions] = useState<SearchableRecordOption[]>([]);
  const [customerSelected, setCustomerSelected] = useState<SearchableRecordOption | null>(null);
  const [customerLoading, setCustomerLoading] = useState(false);
  const [customerError, setCustomerError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const pendingWrite = useRef(false);
  const formId = useId();
  const customerId = useId();
  const {slotRef, breadcrumb} = useSlotBreadcrumb();
  const actionBarMounted = useActionBarMounted();
  const active = useContext(ViewActiveContext);
  const hourUnit = en ? "h" : "saat";
  const formatHours = (value: number) => value.toLocaleString(en ? "en-US" : "tr-TR", {maximumFractionDigits: 2});
  const money = (amount: number, currency: string) => amount.toLocaleString(en ? "en-US" : "tr-TR", {style:"currency", currency});
  const [taskCode, setTaskCode] = useState(""),
    [taskName, setTaskName] = useState(""),
    [taskHours, setTaskHours] = useState("0"),
    [taskStart, setTaskStart] = useState(""),
    [taskEnd, setTaskEnd] = useState("");
  const [resource, setResource] = useState(""),
    [employee, setEmployee] = useState(""),
    [task, setTask] = useState(""),
    [hours, setHours] = useState("1"),
    [hourlyCost, setHourlyCost] = useState(""),
    [allocationCurrency, setAllocationCurrency] = useState("TRY");
  const [timeTask, setTimeTask] = useState(""),
    [workDate, setWorkDate] = useState(localDateString()),
    [actualHours, setActualHours] = useState("1"),
    [timeDescription, setTimeDescription] = useState("");
  const [taskScreenFields, setTaskScreenFields] = useState<
    ProjectScreenField[]
  >(defaultProjectTaskFields);
  const [timeScreenFields, setTimeScreenFields] = useState<
    ProjectScreenField[]
  >(defaultProjectTimeFields);
  useEffect(() => {
    let active = true;
    setTaskScreenFields(defaultProjectTaskFields);
    setTimeScreenFields(defaultProjectTimeFields);
    void Promise.all([
      api<{ fields: ProjectScreenField[] }>(
        `/api/screen-views/operational-project-tasks/active?projectId=${encodeURIComponent(projectId)}`,
        token,
      ),
      api<{ fields: ProjectScreenField[] }>(
        `/api/screen-views/operational-project-time-entries/active?projectId=${encodeURIComponent(projectId)}`,
        token,
      ),
    ])
      .then(([tasks, times]) => {
        if (!active) return;
        if (tasks.fields?.length)
          setTaskScreenFields(
            tasks.fields.map((field, index) => ({
              ...field,
              fixed: field.key === "actions",
              position: field.position ?? index,
            })),
          );
        if (times.fields?.length)
          setTimeScreenFields(
            times.fields.map((field, index) => ({
              ...field,
              position: field.position ?? index,
            })),
          );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token, projectId]);
  const visibleTaskFields = taskScreenFields
    .filter((field) => field.fixed || field.visible)
    .sort((a, b) =>
      a.key === "actions"
        ? 1
        : b.key === "actions"
          ? -1
          : a.position - b.position,
    );
  const visibleTimeFields = timeScreenFields
    .filter((field) => field.visible)
    .sort((a, b) => a.position - b.position);

  const project = selected?.project;
  const dirty = !!(project && draft && JSON.stringify(draft) !== JSON.stringify(toDraft(project)));
  const writable = !!project && canManage && !terminal(project.status);
  const timeWritable = !!project && project.status !== "Cancelled";
  const code = project?.code;
  useTabRecord(tabKey, projectId);
  useEffect(() => { if (active) heading.current?.focus({preventScroll:true}); }, [active]);
  useEffect(() => {
    if (code) setWorkspacePageTitle(tabKey, code);
    return () => setWorkspacePageTitle(tabKey, null);
  }, [tabKey, code]);
  const dirtyReporter = useRef(onDirty);
  dirtyReporter.current = onDirty;
  useEffect(() => { dirtyReporter.current?.(tabKey, dirty || busy || !!entry); }, [dirty, busy, entry, tabKey]);
  useEffect(() => () => dirtyReporter.current?.(tabKey, false), [tabKey]);

  const sequence = useRef(0);
  const load = useCallback(async (initial: boolean) => {
    const current = ++sequence.current;
    try {
      const result = await api<Detail>("/api/projects/" + projectId, token);
      if (sequence.current !== current) return;
      setSelected(result);
      if (initial) setDraft(currentDraft => currentDraft ?? toDraft(result.project));
      const [cost, docs] = await Promise.allSettled([
        api<CostSummary>("/api/projects/" + projectId + "/cost-summary", token),
        canManage ? api<ProjectDocuments>("/api/projects/" + projectId + "/documents", token) : Promise.resolve(null),
      ]);
      if (sequence.current !== current) return;
      setCostSummary(cost.status === "fulfilled" ? cost.value : null);
      setProjectDocuments(docs.status === "fulfilled" ? docs.value : null);
      if (cost.status === "rejected" || docs.status === "rejected")
        setError(en ? "Some project summaries could not load." : "Bazı proje özetleri yüklenemedi.");
    } catch(e) {
      if (sequence.current === current) setError((e as Error).message);
    }
  }, [canManage, en, projectId, token]);
  useEffect(() => { void load(true); return () => { sequence.current++; }; }, [load]);
  useEffect(() => {
    if (!canManage || entry !== "resource") return;
    let current = true;
    void api<Employee[]>("/api/hr/employees", token).then((all) => { if (current) setEmployees(all.filter(x => x.status !== "Terminated")); }).catch(() => {});
    return () => {current = false;};
  }, [canManage, entry, token]);

  useEffect(() => {
    const id = draft?.customerAccountId;
    if (!id || customerSelected?.id === id) return;
    let current = true;
    void api<Customer>("/api/customers/" + encodeURIComponent(id), token).then(c => { if (current) setCustomerSelected(customerOption(c)); }).catch(() => {});
    return () => { current = false; };
  }, [customerSelected?.id, draft?.customerAccountId, token]);
  useEffect(() => {
    if (!writable || customerSearch == null) return;
    const request = new AbortController();
    const params = new URLSearchParams({page:"1", pageSize:"50", q:customerSearch.trim()});
    setCustomerLoading(true);
    setCustomerOptions([]);
    setCustomerError("");
    const timer = window.setTimeout(() => {
      void api<{items: Customer[]}>("/api/customers/?" + params, token, {signal: request.signal})
        .then(result => {if (!request.signal.aborted) setCustomerOptions(result.items.filter(c => (c.type === "Customer" || c.type === "Both") && c.isActive !== false).map(customerOption));})
        .catch((e: Error) => {if (!request.signal.aborted) {setCustomerOptions([]); setCustomerError(e.message);}})
        .finally(() => {if (!request.signal.aborted) setCustomerLoading(false);});
    }, 180);
    return () => {window.clearTimeout(timer); request.abort();};
  }, [customerSearch, token, writable]);

  async function run(action: () => Promise<unknown>, success: string, closeEntry = true) {
    if (pendingWrite.current) return;
    pendingWrite.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(success);
      if (closeEntry) setEntry(null);
      window.dispatchEvent(new Event(PROJECT_REFRESH_EVENT));
      await load(false);
    } catch (e) { setError((e as Error).message); }
    finally { pendingWrite.current = false; setBusy(false); }
  }
  const field = <K extends keyof ProjectDraft>(key: K, value: ProjectDraft[K]) => setDraft(current => current && ({ ...current, [key]:value }));
  function saveProject(e: FormEvent) {
    e.preventDefault();
    if (!writable || !draft || !dirty) return;
    if (draft.startDate && draft.endDate && draft.endDate < draft.startDate) {
      setError(en ? "End date cannot be before start date." : "Bitiş tarihi başlangıçtan önce olamaz.");
      return;
    }
    return run(async () => {
      const updated = await api<Project>("/api/projects/" + projectId, token, {
        method:"PUT", body: JSON.stringify({...draft, customerAccountId:draft.customerAccountId || null,
          startDate:draft.startDate || null, endDate:draft.endDate || null, budgetAmount:Number(draft.budgetAmount), notes:draft.notes || null}),
      });
      setSelected(current => current && ({ ...current, project: updated }));
      setDraft(toDraft(updated));
    }, en ? "Project saved." : "Proje kaydedildi.", false);
  }
  function cancelChanges() {
    if (!busy) onClose();
  }
  async function changeStatus(next: string) {
    if (!writable || !project || !transitions[project.status]?.includes(next) || busy) return;
    if (terminal(next) && !(await confirmDialog({title: en ? "Change project status?" : "Proje durumu değişsin mi?",
          message: en ? "The project will become read-only." : "Bu işlemden sonra proje bilgileri düzenlenemez."}))) return;
    return run(() => api("/api/projects/" + projectId + "/status", token, {method:"POST",body:JSON.stringify({status:next})}),
      en ? "Status updated" : "Durum güncellendi", false);
  }
  function createTask(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !writable) return;
    return run(
      async () => {
        await api(`/api/projects/${selected.project.id}/tasks`, token, {
          method: "POST",
          body: JSON.stringify({
            code: taskCode,
            name: taskName,
            startDate: taskStart || null,
            endDate: taskEnd || null,
            plannedHours: Number(taskHours),
          }),
        });
        setTaskCode("");
        setTaskName("");
        setTaskStart("");
        setTaskEnd("");
        setTaskHours("0");
      },
      en ? "Task added" : "Görev eklendi",
    );
  }
  function allocate(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !writable) return;
    return run(
      () =>
        api(`/api/projects/${selected.project.id}/resources`, token, {
          method: "POST",
          body: JSON.stringify({
            taskId: task || null,
            employeeId: employee || null,
            resourceName: employee ? null : resource,
            plannedHours: Number(hours),
            plannedHourlyCost: hourlyCost === "" ? null : Number(hourlyCost),
            currencyCode: allocationCurrency,
            notes: null,
          }),
        }),
      en ? "Resource allocation recorded" : "Kaynak planlaması kaydedildi",
    );
  }
  function recordTime(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !timeWritable) return;
    return run(
      () =>
        api(`/api/projects/${selected.project.id}/time-entries`, token, {
          method: "POST",
          body: JSON.stringify({
            taskId: timeTask || null,
            workDate,
            hours: Number(actualHours),
            description: timeDescription || null,
          }),
        }),
      en ? "Time recorded" : "Çalışma süresi kaydedildi",
    );
  }
  const status = (s: string) =>
    ({
      Draft: en ? "Draft" : "Taslak",
      Active: en ? "Active" : "Devam ediyor",
      OnHold: en ? "On hold" : "Beklemede",
      Completed: en ? "Completed" : "Tamamlandı",
      Cancelled: en ? "Cancelled" : "İptal",
    })[s] || s;
  const taskStatus = (s: string) =>
    ({
      Open: en ? "Open" : "Açık",
      InProgress: en ? "In progress" : "Devam ediyor",
      Blocked: en ? "Blocked" : "Engellendi",
      Completed: en ? "Completed" : "Tamamlandı",
      Cancelled: en ? "Cancelled" : "İptal",
    })[s] || s;

  const saveDisabledReason = busy ? (en ? "Saving…" : "Kaydediliyor…") : !dirty ? (en ? "No changes" : "Değişiklik yok") : undefined;
  const entryHeading = entry === "task" ? (en ? "Add task" : "Görev ekle")
    : entry === "resource" ? (en ? "Record allocation" : "Kaynak planla") : (en ? "Record work time" : "Süre kaydet");
  const trigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!entry && trigger.current) {trigger.current.focus(); trigger.current = null;}
  }, [entry]);
  const openEntry = (kind: Entry) => {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setError("");
    setEntry(kind);
  };
  const disposeEntry = () => {setError(""); setEntry(null);};
  return (
    <main className="op-editor">
      <header className="op-editor-heading">
        {breadcrumb}
        <div className="op-editor-heading-row">
          <div className="op-editor-title">
            <h1 ref={heading} tabIndex={-1}>{writable ? (en ? "Edit project" : "Proje düzenle") : (en ? "Project details" : "Proje ayrıntıları")}</h1>
            {project && <p>{project.code} · {project.name}</p>}
          </div>
          <div className="op-editor-actions">
            <button type="button" className="secondary" onClick={onBack}><ArrowLeft size={16}/>{en ? "Back to list" : "Listeye dön"}</button>
            {writable && <button type="button" className="secondary" disabled={busy} onClick={cancelChanges}>{en ? "Cancel" : "Vazgeç"}</button>}
            {writable && !actionBarMounted && <button className="primary" disabled={!!saveDisabledReason} form={formId}>{en ? "Save" : "Kaydet"}</button>}
            <ActionBarSlot slotRef={slotRef}/>
          </div>
        </div>
      </header>
      {error && !entry && <p role="alert" className="alert inline-alert">{error}</p>}
      {notice && <p role="status" className="op-editor-message">{notice}</p>}
      {!project && !error && <p role="status">{en ? "Loading project…" : "Proje yükleniyor…"}</p>}
      {!project && error && <button type="button" className="secondary" onClick={() => {setError(""); void load(true);}}>{en ? "Try again" : "Tekrar dene"}</button>}
      {selected && project && draft && <>
        <div className="op-editor-layout">
          <div className="op-editor-main">
            <section className="op-editor-section">
              <header className="op-editor-section-header">
                <h2>{en ? "Project information" : "Proje bilgileri"}</h2>
                <label className="op-editor-status">
                  {en ? "Project status" : "Proje durumu"}
                  <select disabled={!writable || busy || dirty} value={project.status} onChange={e => void changeStatus(e.target.value)}
                    title={dirty ? (en ? "Save project changes before changing status" : "Durumu değiştirmeden önce proje bilgilerini kaydedin") : undefined}>
                    {[project.status, ...(writable ? transitions[project.status] ?? [] : [])].map(value => <option key={value} value={value}>{status(value)}</option>)}
                  </select>
                </label>
              </header>
              <form id={formId} ref={form} onSubmit={saveProject} className="op-editor-info">
                {writable && <FormSaveCommand formRef={form} disabledReason={saveDisabledReason}/>}
                <fieldset disabled={!writable || busy}>
                  <label className="op-editor-name"><span className="op-editor-label">{en ? "Project name" : "Proje adı"} <span aria-hidden="true">*</span></span><input required maxLength={160} value={draft.name} onChange={e => field("name",e.target.value)} /></label>
                  <label><span className="op-editor-label">{en ? "Project code" : "Proje kodu"} <span aria-hidden="true">*</span></span><input required maxLength={40} value={draft.code} onChange={e => field("code",e.target.value)} /></label>
                  <label className="op-editor-wide" htmlFor={customerId}><span className="op-editor-label">{en ? "Customer" : "Müşteri"}</span>
                    {writable ? <SearchableRecordPicker id={customerId} selectedId={draft.customerAccountId} title={en ? "Select customer" : "Cari seç"}
                      triggerVariant="ellipsis" locale={locale} modalKeyboard clearable serverFiltered disabled={busy}
                      options={customerOptions} selectedLabel={customerSelected?.id === draft.customerAccountId ? customerSelected.label : draft.customerAccountId || undefined}
                      placeholder={en ? "Select customer" : "Cari seç"} emptyMessage={en ? "No matching customer" : "Eşleşen cari bulunamadı"}
                      searchPlaceholder={en ? "Search by code or name" : "Kod veya ad ile ara"}
                      error={customerError} loading={customerLoading} onSearchChange={setCustomerSearch}
                      onSelect={(id) => {field("customerAccountId", id); setCustomerSelected(customerOptions.find(c => c.id === id) ?? null);}}
                    /> : <input id={customerId} value={(customerSelected?.id === draft.customerAccountId ? customerSelected.label : draft.customerAccountId) || "—"} readOnly />}
                  </label>
                  <label><span className="op-editor-label">{en ? "Start date" : "Başlangıç tarihi"}</span><input type="date" value={draft.startDate} onChange={e => field("startDate",e.target.value)} /></label>
                  <label><span className="op-editor-label">{en ? "End date" : "Bitiş tarihi"}</span><input type="date" value={draft.endDate} onChange={e => field("endDate",e.target.value)} /></label>
                  <div className="op-editor-budget op-editor-wide">
                    <label>{en ? "Budget" : "Bütçe"}<input type="number" min="0" max="9999999999999999" step="0.01" value={draft.budgetAmount} onChange={e => field("budgetAmount",e.target.value)} /></label>
                    <label>{en ? "Currency" : "Para birimi"} <span aria-hidden="true">*</span><input required pattern="[A-Z]{3}" maxLength={3} value={draft.currencyCode} onChange={e => field("currencyCode",e.target.value.toUpperCase())} /></label>
                  </div>
                  <label className="op-editor-wide"><span className="op-editor-label">{en ? "Notes" : "Notlar"}</span><textarea maxLength={1000} rows={3} value={draft.notes} onChange={e => field("notes",e.target.value)} /></label>
                </fieldset>
              </form>
            </section>
            <section className="op-editor-section op-editor-tasks">
              <header className="op-editor-section-header">
                <h2>{en ? "Tasks" : "Görevler"}</h2>
                {writable && <button className="primary op-editor-add-task" type="button" onClick={() => openEntry("task")}><Plus size={16}/>{en ? "Add task" : "Görev ekle"}</button>}
              </header>
              <div className="op-editor-section-body">
                  <AdvancedDataGrid
                    hideSearch
                    selectable
                    hideExportCommand
                    className="op-project-detail-grid nx-record-grid-frame"
                    gridId="operational-project-tasks"
                    {...screenViewGridDefaults(visibleTaskFields, field => taskColumnWidths[field.key])}
                  >
                    <thead>
                      <ScreenViewGroupHeader
                        fields={visibleTaskFields}
                        generalLabel={en ? "Task" : "Görev"}
                      />
                      <tr>
                        {visibleTaskFields.map((field) => (
                          <th key={field.key}>
                            {en
                              ? ((
                                  {
                                    code: "Code",
                                    name: "Task",
                                    status: "Status",
                                    plannedHours: "Planned hours",
                                    startDate: "Start date",
                                    endDate: "End date",
                                    actions: "Status action",
                                  } as Record<string, string>
                                )[field.key] ?? field.label)
                              : field.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {selected.tasks.map((t) => (
                        <tr key={t.id}>
                          {visibleTaskFields.map((field) => (
                            <td key={field.key}>
                              {field.key === "code" ? (
                                t.code
                              ) : field.key === "name" ? (
                                t.name
                              ) : field.key === "status" ? (
                                <span className={"op-editor-task-status " + t.status.toLowerCase()}>{taskStatus(t.status)}</span>
                              ) : field.key === "plannedHours" ? (
                                `${formatHours(t.plannedHours)} ${hourUnit}`
                              ) : field.key === "startDate" ? (
                                t.startDate || "—"
                              ) : field.key === "endDate" ? (
                                t.endDate || "—"
                              ) : field.key === "actions" && writable ? (
                                <select
                                  aria-label={
                                    en
                                      ? `Status for ${t.name}`
                                      : `${t.name} görevinin durumu`
                                  }
                                  value={t.status}
                                  disabled={
                                    busy ||
                                    ["Completed", "Cancelled"].includes(
                                      t.status,
                                    ) ||
                                    ["Completed", "Cancelled"].includes(
                                      selected.project.status,
                                    )
                                  }
                                  onChange={(e) =>
                                    void run(
                                      () =>
                                        api(
                                          `/api/projects/${selected.project.id}/tasks/${t.id}/status`,
                                          token,
                                          {
                                            method: "POST",
                                            body: JSON.stringify({
                                              status: e.target.value,
                                            }),
                                          },
                                        ),
                                      en
                                        ? "Task status updated"
                                        : "Görev durumu güncellendi",
                                    )
                                  }
                                >
                                  <option value="Open">
                                    {taskStatus("Open")}
                                  </option>
                                  <option value="InProgress">
                                    {taskStatus("InProgress")}
                                  </option>
                                  <option value="Blocked">
                                    {taskStatus("Blocked")}
                                  </option>
                                  <option value="Completed">
                                    {taskStatus("Completed")}
                                  </option>
                                  <option value="Cancelled">
                                    {taskStatus("Cancelled")}
                                  </option>
                                </select>
                              ) : field.key === "actions" ? (
                                "—"
                              ) : (
                                "—"
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                      {!selected.tasks.length && (
                        <tr>
                          <td
                            colSpan={visibleTaskFields.length}
                            className="muted"
                          >
                            {en ? "No tasks" : "Görev eklenmemiş."}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </AdvancedDataGrid>
                  </div>

                </section>
            <div className="op-editor-lower">
              <section className="op-editor-section">
                <header className="op-editor-section-header">
                  <h2><CalendarDays size={18}/>{en ? "Resource allocations" : "Kaynak planlamaları"}</h2>
                  {writable && <button className="secondary" type="button" onClick={() => openEntry("resource")}><Plus size={16}/>{en ? "Plan resource" : "Kaynak planla"}</button>}
                </header>
                <div className="op-editor-section-body">
                  <p className="muted">{en ? "Planned resources" : "Planlanan kaynak"}: {selected.allocations.length} · {en ? "Planned effort" : "Toplam plan"}: {formatHours(selected.allocations.reduce((total,x) => total + x.plannedHours,0))} {hourUnit}</p>
                  <div className="op-project-table">
                    {selected.allocations.map((a) => (
                      <div key={a.id}>
                        <b>{a.resourceName}</b>
                        <span>
                          {formatHours(a.plannedHours)} {hourUnit}
                          {a.plannedHourlyCost !== null
                            ? ` · ${a.plannedHourlyCost} ${a.currencyCode}/${hourUnit}`
                            : ""}
                        </span>
                      </div>
                    ))}
                    {!selected.allocations.length && (
                      <p className="muted">
                        {en ? "No allocations" : "Kaynak planlaması yok."}
                      </p>
                    )}
                  </div>
                  </div>

                </section>
              <section className="op-editor-section op-editor-time">
                <header className="op-editor-section-header">
                  <h2><Clock size={18}/>{en ? "Time entries" : "Süre kayıtları"}</h2>
                  {timeWritable && <button className="secondary" type="button" onClick={() => openEntry("time")}><Plus size={16}/>{en ? "Record time" : "Süre kaydet"}</button>}
                </header>
                <div className="op-editor-section-body">
                    <p>
                      {en
                        ? `${formatHours(selected.timeEntries.reduce((sum, x) => sum + x.hours, 0))} h visible in this view`
                        : `Bu görünümde ${formatHours(selected.timeEntries.reduce((sum, x) => sum + x.hours, 0))} saat`}
                    </p>
                <AdvancedDataGrid
                  hideSearch
                  selectable
                  hideExportCommand
                  className="op-project-detail-grid nx-record-grid-frame"
                  gridId="operational-project-time-entries"
                  {...screenViewGridDefaults(visibleTimeFields, field => timeColumnWidths[field.key])}
                >
                  <thead>
                    <ScreenViewGroupHeader
                      fields={visibleTimeFields}
                      generalLabel={en ? "Time entry" : "Süre kaydı"}
                    />
                    <tr>
                      {visibleTimeFields.map((field) => (
                        <th key={field.key}>
                          {en
                            ? ((
                                {
                                  workDate: "Work date",
                                  taskName: "Task",
                                  hours: "Actual hours",
                                  description: "Description",
                                } as Record<string, string>
                              )[field.key] ?? field.label)
                            : field.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {selected.timeEntries.map((x) => (
                      <tr key={x.id}>
                        {visibleTimeFields.map((field) => (
                          <td key={field.key}>
                            {field.key === "workDate"
                              ? x.workDate
                              : field.key === "taskName"
                                ? x.taskId
                                  ? selected.tasks.find(
                                      (t) => t.id === x.taskId,
                                    )?.name || "—"
                                  : en
                                    ? "Project level"
                                    : "Proje geneli"
                                : field.key === "hours"
                                  ? `${formatHours(x.hours)} ${hourUnit}`
                                  : field.key === "description"
                                    ? x.description || "—"
                                    : "—"}
                          </td>
                        ))}
                      </tr>
                    ))}
                    {!selected.timeEntries.length && (
                      <tr>
                        <td
                          colSpan={Math.max(1, visibleTimeFields.length)}
                          className="muted"
                        >
                          {en
                            ? "No time entries visible"
                            : "Henüz görünür süre kaydı yok."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </AdvancedDataGrid>

                <p className="op-project-footnote">
                  {en
                    ? "Entries are append-only, limited to 24 hours per user per day, and do not post to payroll or accounting."
                    : "Kayıtlar değiştirilemez; kullanıcı başına günlük 24 saatle sınırlıdır ve bordro/muhasebeye aktarılmaz."}
                </p>
                </div>
              </section>
            </div>

              <p className="op-project-footnote">
                {en ? "Operational project plans do not post to statutory accounting, payroll or actual-cost ledgers."
                  : "Operasyonel proje planları yasal muhasebeye, bordroya veya gerçekleşen maliyet defterlerine kayıt atmaz."}
              </p>
          </div>
          <aside className="op-editor-rail" aria-label={en ? "Project summaries" : "Proje özetleri"}>
            <section className="op-editor-section">
              <header className="op-editor-section-header"><h2><Database size={18}/>{en ? "Cost summary" : "Maliyet özeti"}</h2></header>
              <ProjectCostSummaryCard summary={costSummary} en={en} />
            </section>
            {canManage && <section className="op-editor-section">
              <header className="op-editor-section-header"><h2><Paperclip size={18}/>{en ? "Linked documents" : "Bağlı belgeler"}</h2></header>
              {projectDocuments ? <div className="op-editor-summary">
                <dl>
                  <div><dt>{en ? "Sales revenue" : "Satış geliri"}</dt><dd>{money(projectDocuments.salesRevenueBase,projectDocuments.baseCurrencyCode)}</dd></div>
                  <div><dt>{en ? "Purchase cost" : "Satın alma maliyeti"}</dt><dd>{money(projectDocuments.purchaseCostBase,projectDocuments.baseCurrencyCode)}</dd></div>
                </dl>
                <p className="muted">{en ? "Totals are in base currency; documents without a rate are shown separately." : "Toplamlar baz para birimindedir. Kuru olmayan belgeler ayrı gösterilir."}</p>
                {[...projectDocuments.unconvertedRevenue,...projectDocuments.unconvertedCost].map(x => <p key={x.kind + x.currencyCode} className="muted">{x.kind === "revenue" ? (en ? "Unconverted revenue" : "Çevrilmemiş gelir") : (en ? "Unconverted cost" : "Çevrilmemiş maliyet")}: {money(x.amount,x.currencyCode)}</p>)}
                {projectDocuments.documents.length ? <ul>{projectDocuments.documents.map(d => <li key={d.type + ":" + d.id}>
                  <b>{d.code}</b> <small>{documentTypeLabels[d.type]?.[en ? 1 : 0] ?? d.type} · {d.date} · {en ? d.status : documentStatusLabels[d.status] ?? d.status}</small>
                  <span>{d.isVoided ? (en ? "Voided" : "İptal edildi") : d.amount ? d.baseAmount == null
                    ? money(d.amount,d.currencyCode) + (en ? " · unconverted" : " · çevrilmedi") : money(d.baseAmount,projectDocuments.baseCurrencyCode) : "—"}</span>
                </li>)}</ul> : <p className="muted">{en ? "No linked documents" : "Bağlı belge yok."}</p>}
              </div> : <p className="op-editor-summary muted">{en ? "Linked documents unavailable." : "Bağlı belgeler görüntülenemiyor."}</p>}
            </section>}
          </aside>
        </div>
        {entry && <div className="op-project-modal-backdrop" role="presentation">
          <section className="op-project-modal" role="dialog" aria-modal="true" aria-label={entryHeading}>
            {entry === "task" && <ModuleRecordForm
                    title={en ? "Add task" : "Görev ekle"}
                    mode="create"
                    onCancel={disposeEntry}
                    error={error}
                    onDismissError={() => setError("")}
                    busy={busy}
                    saveLabel={en ? "Add task" : "Görev ekle"}
                    onSubmit={createTask}
                  >
                    <RecordFormGroup
                      title={en ? "Task identity" : "Görev Kimliği"}
                      bodyClassName="rf-identity hrp-identity-even"
                    >
                      <label>
                        {en ? "Code" : "Kod"}
                        <input
                          required
                          value={taskCode}
                          onChange={(e) => setTaskCode(e.target.value)}
                        />
                      </label>
                      <label>
                        {en ? "Name" : "Ad"}
                        <input
                          required
                          value={taskName}
                          onChange={(e) => setTaskName(e.target.value)}
                        />
                      </label>
                    </RecordFormGroup>
                    <RecordFormGroup
                      title={en ? "Plan" : "Planlama"}
                      bodyClassName="hrp-grid"
                    >
                      <label>
                        {en ? "Planned hours" : "Planlanan saat"}
                        <input
                          type="number"
                          min="0"
                          step="0.25"
                          value={taskHours}
                          onChange={(e) => setTaskHours(e.target.value)}
                        />
                      </label>
                      <label>
                        {en ? "Start" : "Başlangıç"}
                        <input
                          type="date"
                          value={taskStart}
                          onChange={(e) => setTaskStart(e.target.value)}
                        />
                      </label>
                      <label>
                        {en ? "End" : "Bitiş"}
                        <input
                          type="date"
                          value={taskEnd}
                          onChange={(e) => setTaskEnd(e.target.value)}
                        />
                      </label>
                    </RecordFormGroup>
                  </ModuleRecordForm>}
            {entry === "resource" && <ModuleRecordForm
                    title={en ? "Record allocation" : "Kaynak planla"}
                    mode="create"
                    onCancel={disposeEntry}
                    error={error}
                    onDismissError={() => setError("")}
                    busy={busy}
                    saveLabel={en ? "Save allocation" : "Planlamayı kaydet"}
                    onSubmit={allocate}
                  >
                    <RecordFormGroup
                      title={en ? "Resource" : "Kaynak"}
                      bodyClassName="rf-identity hrp-identity-even"
                    >
                      <label>
                        {en ? "Employee" : "Personel"}
                        <SearchableRecordPicker
                          options={employees.map((x) => ({
                            id: x.id,
                            label: `${x.personnelCode} · ${x.fullName}`,
                          }))}
                          selectedId={employee}
                          onSelect={(id) => {
                            setEmployee(id);
                            if (id) setResource("");
                          }}
                          title={en ? "Select employee" : "Personel seçin"}
                          placeholder={
                            en ? "Select employee" : "Personel seçin"
                          }
                          searchPlaceholder={
                            en
                              ? "Search by code or name"
                              : "Personel kodu veya adıyla ara"
                          }
                          emptyMessage={
                            en
                              ? "No matching employee"
                              : "Eşleşen personel bulunamadı"
                          }
                          clearable
                          clearLabel={
                            en
                              ? "External / named resource"
                              : "Harici / adı girilen kaynak"
                          }
                        />
                      </label>
                      <label>
                        {en ? "Resource name" : "Kaynak adı"}
                        <input
                          value={resource}
                          disabled={!!employee}
                          onChange={(e) => setResource(e.target.value)}
                        />
                      </label>
                      <label>
                        {en ? "Task" : "Görev"}
                        <select
                          value={task}
                          onChange={(e) => setTask(e.target.value)}
                        >
                          <option value="">
                            {en ? "Project level" : "Proje geneli"}
                          </option>
                          {selected.tasks.map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.code} · {x.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </RecordFormGroup>
                    <RecordFormGroup
                      title={en ? "Planned effort and cost" : "Planlanan Süre ve Maliyet"}
                      bodyClassName="hrp-grid"
                    >
                      <label>
                        {en ? "Planned hours" : "Planlanan saat"}
                        <input
                          type="number"
                          min="0.25"
                          step="0.25"
                          value={hours}
                          onChange={(e) => setHours(e.target.value)}
                        />
                      </label>
                      <label>
                        {en ? "Planned hourly cost" : "Plan saatlik maliyet"}
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={hourlyCost}
                          onChange={(e) => setHourlyCost(e.target.value)}
                        />
                      </label>
                      <label>
                        {en ? "Currency" : "Para birimi"}
                        <input
                          maxLength={3}
                          value={allocationCurrency}
                          onChange={(e) =>
                            setAllocationCurrency(e.target.value.toUpperCase())
                          }
                        />
                      </label>
                    </RecordFormGroup>
                  </ModuleRecordForm>}
            {entry === "time" && <ModuleRecordForm
                  title={en ? "Record work time" : "Çalışma süresi gir"}
                  mode="create"
                    onCancel={disposeEntry}
                    error={error}
                    onDismissError={() => setError("")}
                  busy={busy}
                  saveLabel={en ? "Record time" : "Süreyi kaydet"}
                  onSubmit={recordTime}
                >
                  <RecordFormGroup
                    title={en ? "Time entry" : "Süre Kaydı"}
                    bodyClassName="rf-identity hrp-identity-even"
                  >
                    <label>
                      {en ? "Task" : "Görev"}
                      <select
                        value={timeTask}
                        onChange={(e) => setTimeTask(e.target.value)}
                      >
                        <option value="">
                          {en ? "Project level" : "Proje geneli"}
                        </option>
                        {selected.tasks
                          .filter((x) => x.status !== "Cancelled")
                          .map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.code} · {x.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      {en ? "Work date" : "Çalışma tarihi"}
                      <input
                        required
                        type="date"
                        max={localDateString()}
                        value={workDate}
                        onChange={(e) => setWorkDate(e.target.value)}
                      />
                    </label>
                    <label>
                      {en ? "Actual hours" : "Gerçekleşen saat"}
                      <input
                        required
                        type="number"
                        min="0.25"
                        max="24"
                        step="0.25"
                        value={actualHours}
                        onChange={(e) => setActualHours(e.target.value)}
                      />
                    </label>
                  </RecordFormGroup>
                  <RecordFormGroup title={en ? "Description" : "Açıklama"}>
                    <label>
                      {en ? "Description" : "Açıklama"}
                      <input
                        maxLength={500}
                        value={timeDescription}
                        onChange={(e) => setTimeDescription(e.target.value)}
                      />
                    </label>
                  </RecordFormGroup>
                </ModuleRecordForm>}
          </section>
        </div>}
      </>}
    </main>
  );
}
