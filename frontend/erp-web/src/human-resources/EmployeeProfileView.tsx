import { ArrowRight, Check, ChevronLeft, ChevronRight, Clock3, Eye, Pencil, Plus, RefreshCw } from "lucide-react";
import { useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ViewActiveContext, ViewKeyContext, useOptionalCommandRegistry } from "../commands/CommandProvider";
import { useVisibleContentTab } from "../design/useVisibleContentTab";
import { openWorkspacePage } from "../pageNavigation";
import { useEmployeeOverviewWidgetsHidden } from "../shell/workspaceWidgets";
import { EMPLOYEE_LEAVE_PAGE_SIZE, EMPLOYEE_PROFILE_PAGE, openEmployeeEditor, openEmployeeLeaveDraft,
  readEmployeeLeave, readEmployeeOverview, readProfileEmployee,
  type EmployeeAssetItem, type EmployeeLeaveItem, type EmployeePayrollItem, type EmployeeProfileOverview, type ProfileEmployee } from "./employeeProfile";
import "./employee-profile.css";

type Tab = "general" | "leave" | "assets" | "payroll" | "debt";
type Translation = (tr: string, en: string) => string;
const TEXT = {
  general: ["Genel Bakış", "Overview"], leave: ["İzinler", "Leave"], assets: ["Zimmetler", "Assigned Assets"],
  payroll: ["Maaş Hareketleri", "Payroll History"], debt: ["Personel Borçları", "Employee Debt"],
} satisfies Record<Tab, [string, string]>;
const dates = (iso?: string | null) => /^\d{4}-\d{2}-\d{2}/.test(iso ?? "") ? iso!.slice(0, 10).split("-").reverse().join(".") : "—";
const validMoney = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const isMoneyCode = (code: unknown): code is string => typeof code === "string" && /^[A-Z]{3}$/.test(code);
const statusLabels: Record<string, [string, string]> = {
  Requested: ["Bekliyor", "Pending"], Approved: ["Onaylandı", "Approved"], Rejected: ["Reddedildi", "Rejected"],
  Cancelled: ["İptal", "Cancelled"], Assigned: ["Zimmetli", "Assigned"], Returned: ["İade edildi", "Returned"],
  Active: ["Aktif", "Active"], Terminated: ["Ayrıldı", "Terminated"],
};
const leaveLabels: Record<string, [string, string]> = {
  Annual: ["Yıllık izin", "Annual leave"], Health: ["Sağlık izni", "Health leave"], Unpaid: ["Ücretsiz izin", "Unpaid leave"],
  Excuse: ["Mazeret izni", "Excuse leave"], Other: ["Diğer izin", "Other leave"],
};

function TableCard({ title, columns, rows, empty, action, footer, kind }: {
  title: string; columns: string[]; rows: { key: string; cells: ReactNode[] }[]; empty: string; action?: ReactNode; footer?: ReactNode; kind?: "leave";
}) {
  return <section className="hr-profile-frame" data-profile-card={kind}>
    <div className="hr-profile-section-title"><h2>{title}</h2>{action}</div>
    <table className="hr-profile-table" aria-label={title}>
      <thead><tr>{columns.map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead>
      <tbody>{rows.length ? rows.map(row => <tr key={row.key}>{row.cells.map((cell, i) => <td key={columns[i]}>{cell}</td>)}</tr>)
        : <tr><td className="hr-profile-muted" colSpan={columns.length}>{empty}</td></tr>}</tbody>
    </table>{footer && <div className="hr-profile-note">{footer}</div>}
  </section>;
}

const stateIcon = (status: string) => status === "Requested" ? <Clock3 size={13} aria-hidden /> : (status === "Assigned" || status === "Approved") ? <Check size={13} aria-hidden /> : null;
const badge = (status: string, t: Translation) => <span className="hr-profile-state">{stateIcon(status)}{statusLabels[status] ? t(...statusLabels[status]) : "—"}</span>;
const info = (label: string, detail?: string | null) => <div key={label}><dt>{label}</dt><dd>{detail || "—"}</dd></div>;

export default function EmployeeProfileView({ employeeId, token, locale, leavePageEnabled, editorOpen }: {
  employeeId: string; token: string; locale: "tr" | "en"; leavePageEnabled: boolean; editorOpen: boolean;
}) {
  const en = locale === "en";
  const t: Translation = (tr, english) => en ? english : tr;
  const n = (value: number) => new Intl.NumberFormat(en ? "en-GB" : "tr-TR", { maximumFractionDigits: 2 }).format(value);
  const money = (value: number, code: string) => new Intl.NumberFormat(en ? "en-GB" : "tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
    + " " + (!en && code === "TRY" ? "TL" : code);
  const period = (row: EmployeePayrollItem) => {
    if (row.periodStart.slice(0, 7) === row.periodEnd.slice(0, 7) && dates(row.periodStart) !== "—")
      return new Date(row.periodStart.slice(0, 10) + "T00:00:00Z").toLocaleDateString(en ? "en-GB" : "tr-TR", { month: "long", year: "numeric", timeZone: "UTC" });
    return dates(row.periodStart) + " – " + dates(row.periodEnd);
  };
  const [tab, setTab] = useState<Tab>("general");
  const [identity, setIdentity] = useState<{ employee: ProfileEmployee; token: string } | null>(null);
  const employee = identity?.token === token ? identity.employee : null;
  const [overview, setOverview] = useState<EmployeeProfileOverview | null>(null);
  const [identityStatus, setIdentityStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [overviewFailed, setOverviewFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [leavePage, setLeavePage] = useState(1);
  const [leaveResult, setLeaveResult] = useState<{ items: EmployeeLeaveItem[]; totalCount: number } | null>(null);
  const [leaveStatus, setLeaveStatus] = useState<"loading" | "ready" | "failed">("loading");
  const active = useContext(ViewActiveContext);
  const viewKey = useContext(ViewKeyContext);
  const commandRegistry = useOptionalCommandRegistry();
  const refresh = () => setRevision(v => v + 1);
  const previouslyActive = useRef(active);
  const tabList = useRef<HTMLDivElement>(null);
  const tabId = useId();
  useEmployeeOverviewWidgetsHidden(employeeId);
  useVisibleContentTab(tabList, identityStatus === "ready" ? tab : "loading");
  useEffect(() => commandRegistry?.registerGlobal({
    id: `${viewKey}:employee-profile-refresh`, shortcut: "F5",
    when: () => commandRegistry.getActiveView() === viewKey,
    run: () => setRevision(v => v + 1),
  }), [commandRegistry, viewKey]);
  useEffect(() => {
    if (active && !previouslyActive.current) setRevision(v => v + 1);
    previouslyActive.current = active;
  }, [active]);

  useEffect(() => {
    const controller = new AbortController();
    setIdentityStatus("loading");
    setOverview(null);
    setOverviewFailed(false);
    setLeaveResult(null);
    void readProfileEmployee(employeeId, token, controller.signal).then(async record => {
      if (controller.signal.aborted) return;
      setIdentity({ employee: record, token });
      setIdentityStatus("ready");
      try {
        const result = await readEmployeeOverview(employeeId, token, controller.signal);
        if (!controller.signal.aborted) setOverview(result);
      } catch {
        if (!controller.signal.aborted) setOverviewFailed(true);
      }
    }, () => {
      if (!controller.signal.aborted) { setIdentity(null); setIdentityStatus("failed"); }
    });
    return () => controller.abort();
  }, [employeeId, revision, token]);

  const canReadLeave = overview?.access.leaveHistory === true;
  useEffect(() => {
    if (!canReadLeave || tab !== "leave") return;
    const controller = new AbortController();
    setLeaveStatus("loading");
    setLeaveResult(null);
    void readEmployeeLeave(employeeId, leavePage, token, controller.signal).then(result => {
      if (!controller.signal.aborted) { setLeaveResult(result); setLeaveStatus("ready"); }
    }, () => { if (!controller.signal.aborted) setLeaveStatus("failed"); });
    return () => controller.abort();
  }, [canReadLeave, employeeId, leavePage, revision, tab, token]);

  const canSeeDebt = overview?.access.employeeDebt === true;
  const validDebt = canSeeDebt && overview?.employeeDebt?.available === true
    && validMoney(overview.employeeDebt.amount) && isMoneyCode(overview.employeeDebt.currencyCode)
    ? money(overview.employeeDebt.amount, overview.employeeDebt.currencyCode) : null;
  const tabs: Tab[] = ["general", "leave", "assets", "payroll", ...(canSeeDebt ? ["debt" as const] : [])];
  const shownTab = tabs.includes(tab) ? tab : "general";
  const showTab = (key: Tab, focus = false) => {
    setTab(key);
    if (focus) document.getElementById(tabId + "-" + key)?.focus();
  };

  if (identityStatus !== "ready" || !employee)
    return <section className="hr-profile" role={identityStatus === "failed" ? "alert" : "status"}>
      {identityStatus === "failed" ? <>{t("Personel kaydı açılamadı veya görüntüleme yetkiniz yok.", "The employee record could not be opened.")} <button type="button" className="hr-profile-button" onClick={() => setRevision(v => v + 1)}>{t("Yeniden dene", "Retry")}</button></>
        : t("Personel kaydı yükleniyor…", "Loading employee record…")}
    </section>;

  const assets = overview?.access.assetAssignments === true && Array.isArray(overview.assetAssignments)
    ? overview.assetAssignments.filter((row): row is EmployeeAssetItem => !!row && typeof row.assetName === "string" && typeof row.assetCode === "string"
      && (row.status === "Assigned" || row.status === "Returned")) : null;
  const payroll = overview?.access.finalizedPayroll === true && Array.isArray(overview.finalizedPayroll)
    ? overview.finalizedPayroll.filter(row => !!row && typeof row.periodStart === "string" && typeof row.periodEnd === "string"
      && validMoney(row.netPay) && isMoneyCode(row.currencyCode)) : null;
  const assetsRows = (preview: boolean) => (preview ? assets?.slice(0, 2) : assets)?.map(row => ({ key: row.id, cells: [
    <><b>{row.assetName}</b><small>{row.assetCode}</small></>, dates(row.assignedAt), badge(row.status, t),
  ] })) ?? [];
  const payrollRows = (preview: boolean) => (preview ? payroll?.slice(0, 2) : payroll)?.map(row => ({ key: row.periodStart + ":" + row.periodEnd, cells: [
    <><b>{period(row)}</b><small>{t("Bordro", "Payroll")}</small></>, <span className="hr-profile-amount">{money(row.netPay, row.currencyCode)}</span>, <b className="hr-profile-state">{t("Kesinleşti", "Finalized")}</b>,
  ] })) ?? [];
  const allAction = (key: Tab) => <button type="button" className="hr-profile-small" onClick={() => showTab(key, true)}>{t("Tümünü gör", "See all")} <ArrowRight size={14} aria-hidden /></button>;
  const assetCard = (preview: boolean) => <TableCard title={t(...TEXT.assets)} columns={[t("Varlık", "Asset"), t("Zimmet tarihi", "Assigned date"), t("Durum", "Status")]}
    rows={assetsRows(preview)} empty={assets ? t("Zimmet kaydı bulunamadı.", "No assigned assets.") : t("Zimmet bilgisi görüntülenemiyor.", "Asset assignments are unavailable.")}
    action={preview ? allAction("assets") : undefined}
    footer={!preview && assets ? t("En çok 25 kayıt gösterilir; aktif zimmetler önce gelir.", "Up to 25 assignments are shown, active assignments first.") : undefined} />;
  const payrollCard = (preview: boolean) => <TableCard title={t(...TEXT.payroll)} columns={[t("Dönem", "Period"), t("Net ücret", "Net pay"), t("Durum", "Status")]}
    rows={payrollRows(preview)} empty={payroll ? t("Son dönemlerde doğrulanmış bordro sonucu bulunamadı.", "No verified payroll results in recent periods.") : t("Bordro bilgisi görüntülenemiyor.", "Payroll results are unavailable.")}
    action={preview ? allAction("payroll") : undefined}
    footer={payroll ? <>{t("Bordro sonucu, ödeme yapıldığını göstermez.", "A payroll result does not indicate that a payment was made.")}
      {!preview && <small className="hr-profile-history-note">{t("En çok 12 doğrulanmış son dönem gösterilir.", "Up to 12 verified recent periods are shown.")}</small>}</> : undefined} />;
  const leaveBalance = canReadLeave && overview?.annualLeave?.available === true && validMoney(overview.annualLeave.remainingDays)
    ? n(overview.annualLeave.remainingDays) + " " + t("gün", "days") : null;
  const initials = employee.fullName.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("").toLocaleUpperCase(en ? "en-GB" : "tr-TR");
  const leaveRows = leaveResult?.items.map(row => ({ key: row.id, cells: [
    <b>{leaveLabels[row.leaveType] ? t(...leaveLabels[row.leaveType]) : row.leaveType || "—"}</b>,
    row.startDate === row.endDate ? dates(row.startDate) : dates(row.startDate) + " – " + dates(row.endDate),
    <span className="hr-profile-amount">{validMoney(row.requestedDays) ? n(row.requestedDays) + " " + t("gün", "days") : "—"}</span>, badge(row.status, t),
  ] })) ?? [];

  return <article className="hr-profile" aria-label={t("Personel Görüntüleme", "Employee profile")}>
    <nav className="hr-profile-crumb" aria-label={t("Konum", "Breadcrumb")}>
      <button type="button" className="hr-profile-small" onClick={() => openWorkspacePage({
        page: "hr-employees", from: EMPLOYEE_PROFILE_PAGE, params: {}, replace: false, keepParams: true,
      })}>{t("Personel", "Employees")}</button><ChevronRight size={13} aria-hidden /><strong>{t("Görüntüleme", "View")}</strong>
    </nav>
    <header className="hr-profile-header">
      <div className="hr-profile-identity"><span className="hr-profile-avatar" aria-hidden>{initials}</span>
        <div><h1>{employee.fullName}</h1><p><b>{employee.personnelCode}</b>{employee.department ? " · " + employee.department : ""}</p></div>
      </div>
      <div className="hr-profile-actions">
        <button type="button" aria-label={t("Yenile", "Refresh")} className="hr-profile-button" onClick={refresh}><RefreshCw size={14} aria-hidden />{t("Yenile", "Refresh")}</button>
        {overview?.access.editEmployee === true && <button type="button" className="hr-profile-button is-primary" onClick={() => openEmployeeEditor(employeeId, editorOpen)}><Pencil size={14} aria-hidden />{t("Düzenle", "Edit")}</button>}
      </div>
    </header>
    <div className="hr-profile-mode"><Eye size={16} aria-hidden />{t("Salt okunur", "Read only")}<i aria-hidden />{statusLabels[employee.status || ""] ? t(...statusLabels[employee.status!]) : "—"}</div>
    <div className="hr-profile-tabs" role="tablist" aria-label={t("Personel bölümleri", "Employee sections")} ref={tabList}
      onKeyDown={event => {
        const i = tabs.indexOf(shownTab);
        const target = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
          : event.key === "ArrowRight" ? (i + 1) % tabs.length : event.key === "ArrowLeft" ? (i + tabs.length - 1) % tabs.length : -1;
        if (target >= 0) { event.preventDefault(); showTab(tabs[target], true); }
      }}>
      {tabs.map(key => <button id={tabId + "-" + key} key={key} type="button" role="tab" data-content-tab={key}
        aria-selected={shownTab === key} aria-controls={tabId + "-panel-" + key} tabIndex={shownTab === key ? 0 : -1} onClick={() => showTab(key)}>
        {t(...TEXT[key])}</button>)}
    </div>
    {overviewFailed && <p role="status" className="hr-profile-fetch-note">{t("Ek personel bilgileri şu anda görüntülenemiyor.", "Additional employee information is unavailable.")}</p>}
    <section className="hr-profile-pane" key={shownTab} role="tabpanel" id={tabId + "-panel-" + shownTab} aria-labelledby={tabId + "-" + shownTab}>
      {shownTab === "general" && <>
        <div className="hr-profile-summary">
          <section className="hr-profile-frame"><div className="hr-profile-section-title"><h2>{t("Personel Bilgileri", "Employee Information")}</h2></div>
            <dl className="hr-profile-details">{[
              info(t("Görev", "Job title"), employee.jobTitle), info(t("Departman", "Department"), employee.department),
              info(t("İşe giriş", "Hire date"), dates(employee.hireDate)), info(t("Çalışan kategorisi", "Employment category"), employee.employmentCategory),
            ]}</dl>
          </section>
          {validDebt && <section className="hr-profile-callout"><div><h2>{t("Açık borç / avans", "Outstanding debt / advance")}</h2>
            <button type="button" className="hr-profile-small" onClick={() => showTab("debt", true)}>{t("Borç ayrıntıları", "Debt details")} <ArrowRight size={14} aria-hidden /></button></div><b>{validDebt}</b></section>}
        </div>
        <div className="hr-profile-pair">{assetCard(true)}{payrollCard(true)}</div>
      </>}
      {shownTab === "leave" && <>
        <header className="hr-profile-leave-heading"><div><h2>{t(...TEXT.leave)}</h2>
          <p>{t("Bu personelin izin kayıtları ve yıllık izin bakiyesi", "Leave records and annual leave balance for this employee")}</p></div>
          {leavePageEnabled && employee.status === "Active" && overview?.access.createLeaveDraft === true
            && <button type="button" className="hr-profile-button is-primary" onClick={() => openEmployeeLeaveDraft(employeeId)}><Plus size={15} aria-hidden />{t("İzin Talebi Oluştur", "New Leave Request")}</button>}
        </header>
        <section className="hr-profile-callout hr-profile-leave-balance"><div><h2>{t("Kalan yıllık izin", "Remaining annual leave")}</h2>
          {!leaveBalance && <p>{t("Doğrulanmış bakiye bulunamadı. Bu, izin hakkının sıfır olduğu anlamına gelmez.", "No verified balance was found. This does not mean the entitlement is zero.")}</p>}</div><b>{leaveBalance ?? "—"}</b>
        </section>
        <TableCard kind="leave" title={t("İzin Geçmişi", "Leave History")} columns={[t("İzin türü", "Type"), t("Tarih aralığı", "Dates"), t("Talep edilen", "Requested"), t("Durum", "Status")]} rows={leaveRows}
          empty={!canReadLeave ? t("İzin geçmişi görüntülenemiyor.", "Leave history is unavailable.") : leaveStatus === "loading" ? t("İzin geçmişi yükleniyor…", "Loading leave history…")
            : leaveStatus === "failed" ? t("İzin geçmişi alınamadı.", "Could not load leave history.") : t("İzin kaydı bulunamadı.", "No leave requests.")}
          footer={leaveResult && leaveResult.totalCount > EMPLOYEE_LEAVE_PAGE_SIZE ? <nav className="hr-profile-page-controls" aria-label={t("İzin geçmişi sayfaları", "Leave history pages")}>
            <button type="button" className="hr-profile-button" aria-label={t("Önceki sayfa", "Previous page")} disabled={leavePage <= 1} onClick={() => setLeavePage(v => v - 1)}><ChevronLeft size={15} aria-hidden /></button>
            <span>{leavePage} / {Math.ceil(leaveResult.totalCount / EMPLOYEE_LEAVE_PAGE_SIZE)}</span>
            <button type="button" className="hr-profile-button" aria-label={t("Sonraki sayfa", "Next page")} disabled={leavePage * EMPLOYEE_LEAVE_PAGE_SIZE >= leaveResult.totalCount} onClick={() => setLeavePage(v => v + 1)}><ChevronRight size={15} aria-hidden /></button>
          </nav> : undefined} />
      </>}
      {shownTab === "assets" && <div className="hr-profile-full">{assetCard(false)}</div>}
      {shownTab === "payroll" && <div className="hr-profile-full">{payrollCard(false)}</div>}
      {shownTab === "debt" && <section className="hr-profile-frame hr-profile-full">
        <div className="hr-profile-section-title"><h2>{t(...TEXT.debt)}</h2></div>
        <p className="hr-profile-note">{validDebt ?? t("Doğrulanmış personel borcu verisi bulunamadı.", "No verified employee debt data.")}</p>
      </section>}
    </section>
  </article>;
}
