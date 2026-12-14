import { countActiveFilters } from "./list-page/FilterCountBadge";
import type { GridExportActions } from "./AdvancedDataGrid";
import { usePageCommands } from "./commands/CommandProvider";
import { csvExportCommand } from "./commands/gridCommands";
import { STANDARD_SHORTCUTS } from "./commands/shortcuts";
import { useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { projectApi as api, isTenantAdmin, projectStatusLabel, type Project } from "./operational-projects/api";
import { PROJECT_REFRESH_EVENT, projectDetailKey } from "./operational-projects/projectWorkspace";
import { openWorkspacePage } from "./pageNavigation";
import { ViewActiveContext } from "./commands/CommandProvider";
import "./operational-projects.css";
import ModuleRecordForm from "./human-resources/components/ModuleRecordForm";
import { RecordFormGroup } from "./record-form/RecordForm";
import { NativeListSearch, NativeListWorkspace } from "./list-page/NativeListWorkspace";
import { sessionPreferenceOwner } from "./authApi";
import "./operational-projects/operational-projects-list-v2.css";

import { ProjectListFilters } from "./operational-projects/components/ProjectListFilters";
import { ProjectRegister } from "./operational-projects/components/ProjectRegister";
import type {
  ProjectSummary as Summary,
  ProjectPage as Page,

  ProjectScreenField,
} from "./operational-projects/types";

const defaultProjectScreenFields: ProjectScreenField[] = [
  { key: "code", label: "Proje kodu", visible: true, position: 0 },
  { key: "name", label: "Proje adı", visible: true, position: 1 },
  { key: "status", label: "Durum", visible: true, position: 2 },
  { key: "endDate", label: "Bitiş", visible: true, position: 3 },
  { key: "budgetAmount", label: "Bütçe", visible: true, position: 4 },
  { key: "taskCount", label: "Görev", visible: true, position: 5 },
  {
    key: "overdueTaskCount",
    label: "Geciken görev",
    visible: false,
    position: 6,
  },
  {
    key: "actualHours",
    label: "Gerçekleşen saat",
    visible: false,
    position: 7,
  },
  { key: "nextTaskDate", label: "Sıradaki görev", visible: false, position: 8 },
  { key: "startDate", label: "Başlangıç", visible: false, position: 9 },
  { key: "currencyCode", label: "Döviz", visible: false, position: 10 },
  {
    key: "completedTaskCount",
    label: "Tamamlanan görev",
    visible: false,
    position: 11,
  },
  {
    key: "actions",
    label: "İşlemler",
    visible: true,
    position: 12,
    fixed: true,
  },
];
export default function OperationalProjectsPage({
  token,
  locale = "tr",
}: {
  token: string;
  locale?: "tr" | "en";
}) {
  const en = locale === "en",
    canManage = isTenantAdmin(token),
    [page, setPage] = useState<Page | null>(null),
    [pageNumber, setPageNumber] = useState(1),
    [gridSort, setGridSort] = useState<{
      field: string;
      direction: "asc" | "desc";
    }>({ field: "updatedAt", direction: "desc" }),

    // `searchText` is the text in the search box; `search` is the applied search.
    [searchText, setSearchText] = useState(""),
    [search, setSearch] = useState(""),
    [statusFilter, setStatusFilter] = useState(""),
    [taskFilter, setTaskFilter] = useState(""),
    [overdueOnly, setOverdueOnly] = useState(false),
    [upcomingWithinDays, setUpcomingWithinDays] = useState(""),
    [timeEntryDays, setTimeEntryDays] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const hourUnit = en ? "h" : "saat",
    formatHours = (value: number) =>
      value.toLocaleString(en ? "en-US" : "tr-TR", {
        maximumFractionDigits: 2,
      });
  const [code, setCode] = useState(""),
    [name, setName] = useState(""),
    [customer, setCustomer] = useState(""),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [budget, setBudget] = useState("0"),
    [currency, setCurrency] = useState("TRY"),
    [notes, setNotes] = useState(""),
    stayAfterCreate = useRef(false),
    [projectFormOpen, setProjectFormOpen] = useState(false);
  const formDialog = useRef<HTMLElement | null>(null);
  const formOpener = useRef<HTMLElement | null>(null);
  const gridExportRef = useRef<GridExportActions | null>(null);
  const pivotToggleRef = useRef<(() => void) | null>(null);
  const [loading, setLoading] = useState(true);
  const filtersId = "project-filters-" + useId();
  const [filtersOpen, setFiltersOpen] = useState(() => typeof window.matchMedia !== "function" || window.matchMedia("(min-width: 880px)").matches);
  const activeFilterCount = countActiveFilters(Boolean(statusFilter), Boolean(taskFilter), overdueOnly, Boolean(upcomingWithinDays), Boolean(timeEntryDays));
  usePageCommands({
    new: canManage
      ? { label: en ? "New project" : "Yeni proje", primary: true, run: () => {
          formOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setProjectFormOpen(true);
        } }
      : { hidden: true },
    filter: { label: en ? "Filters" : "Filtre", leadingFilter: true, filterCount: activeFilterCount, disclosure: { id: filtersId, open: filtersOpen }, run: () => setFiltersOpen((open) => !open) },
    refresh: { label: en ? "Refresh" : "Yenile", run: () => load() },
    more: page?.items.length && !loading ? [csvExportCommand(gridExportRef), {
      id: "project-pivot", label: en ? "Pivot view" : "Pivot görünümü", run: () => pivotToggleRef.current?.(),
    }] : [],
  });
  const [projectScreenFields, setProjectScreenFields] = useState<
    ProjectScreenField[]
  >(defaultProjectScreenFields);
  useEffect(() => {
    let active = true;
    void api<{ fields: ProjectScreenField[] }>(
      "/api/screen-views/operational-projects/active",
      token,
    )
      .then((view) => {
        if (active && view.fields?.length)
          setProjectScreenFields(
            view.fields.map((field, index) => ({
              ...field,
              fixed: field.key === "actions",
              position: field.position ?? index,
            })),
          );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token]);
  const shownProjectFields = projectScreenFields
    .filter((field) => field.fixed || field.visible)
    .sort((a, b) =>
      a.key === "actions"
        ? 1
        : b.key === "actions"
          ? -1
          : a.position - b.position,
    );
  // The code stays with the name, so it gets no column of its own while the name
  // column is visible.
  const hasProjectNameColumn = shownProjectFields.some(
    (field) => field.key === "name",
  );
  const visibleProjectFields = shownProjectFields.filter(
    (field) => !(hasProjectNameColumn && field.key === "code"),
  );
  const listLoadSequence = useRef(0);
  const load = useCallback(async () => {
    const sequence = ++listLoadSequence.current;
    setError("");
    setLoading(true);
    try {
      const query = new URLSearchParams({
        page: String(pageNumber),
        pageSize: "100",
        overdueOnly: String(overdueOnly),
        sortBy: gridSort.field,
        sortDirection: gridSort.direction,
      });
      if (timeEntryDays) query.set("timeEntryDays", timeEntryDays);
      if (search.trim()) query.set("search", search.trim());
      if (statusFilter) query.set("status", statusFilter);
      if (taskFilter) query.set("taskCompletion", taskFilter);
      if (upcomingWithinDays)
        query.set("upcomingWithinDays", upcomingWithinDays);
      const result = await api<Page>(`/api/projects?${query}`, token);
      if (sequence !== listLoadSequence.current) return;
      setPage(result);
    } catch (e) {
      if (sequence === listLoadSequence.current) {
        setPage(null);
        setError((e as Error).message);
      }
    } finally {
      if (sequence === listLoadSequence.current) setLoading(false);
    }
  }, [
    token,
    search,
    statusFilter,
    taskFilter,
    overdueOnly,
    upcomingWithinDays,
    timeEntryDays,
    pageNumber,
    gridSort,
  ]);
  // Other filters reset the server page in the same render as changing the filter.
  useEffect(() => {
    if (searchText.trim() === search) return;
    const timer = window.setTimeout(() => { setPageNumber(1); setSearch(searchText.trim()); }, 350);
    return () => window.clearTimeout(timer);
  }, [searchText, search]);
  const changeFilter = <T,>(apply: (value: T) => void) => (value: T) => {
    setPageNumber(1);
    apply(value);
  };
  const active = useContext(ViewActiveContext);
  useEffect(() => {
    if (!active) return;
    if (projectFormOpen) formDialog.current?.querySelector<HTMLInputElement>('input:not([disabled])')?.focus();
    else if (formOpener.current) {
      formOpener.current.focus({ preventScroll: true });
      formOpener.current = null;
    }
  }, [active, projectFormOpen]);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener(PROJECT_REFRESH_EVENT, refresh);
    return () => window.removeEventListener(PROJECT_REFRESH_EVENT, refresh);
  }, [load]);
  useEffect(() => {
    if (active && opener.current) {
      opener.current.focus({ preventScroll: true });
      opener.current = null;
    }
  }, [active]);
  function openProject(project: Pick<Project, "id" | "code">, focusTarget?: HTMLElement | null) {
    const page = projectDetailKey(project.id);
    if (!page) return;
    const control = document.activeElement;
    opener.current = focusTarget ?? (control instanceof HTMLElement ? control : null);
    openWorkspacePage({ page, params: { id: project.id, code: project.code }, from: "projects", replace: false });
  }
  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(success);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function resetProjectForm() {
    setCode("");
    setName("");
    setCustomer("");
    setStart("");
    setEnd("");
    setBudget("0");
    setCurrency("TRY");
    setNotes("");
  }
  function createProject(e: React.FormEvent) {
    e.preventDefault();
    return run(
      async () => {
        const p = await api<Project>("/api/projects", token, {
          method: "POST",
          body: JSON.stringify({
            code,
            name,
            customerAccountId: customer || null,
            startDate: start || null,
            endDate: end || null,
            budgetAmount: Number(budget),
            currencyCode: currency,
            notes: notes || null,
          }),
        });
        resetProjectForm();
        if (!stayAfterCreate.current) {
          setProjectFormOpen(false);
          openProject(p);
        }
      },
      en ? "Project created" : "Proje oluşturuldu",
    );
  }
  async function importProjectRows(rows: Record<string, unknown>[]) {
    if (!canManage)
      throw new Error("Proje içe aktarma yalnızca firma yöneticisine açıktır.");
    let imported = 0;
    for (let index = 0; index < rows.length; index++) {
      const fields = Object.entries(rows[index]).map(
          ([key, value]) =>
            [
              key.trim().toLocaleLowerCase("tr-TR"),
              String(value ?? "").trim(),
            ] as const,
        ),
        read = (...keys: string[]) =>
          fields.find(([key]) => keys.includes(key))?.[1] ?? "",
        projectCode = read("proje kodu", "code", "project code"),
        projectName = read("proje adı", "name", "project name");
      if (!projectCode || !projectName)
        throw new Error(
          `Excel satır ${index + 2}: proje kodu ve proje adı zorunludur.`,
        );
      const budgetText =
          read("operasyonel bütçe", "budget", "budget amount") || "0",
        budgetAmount = Number(
          budgetText.replace(/\.(?=\d{3}(?:\D|$))/g, "").replace(",", "."),
        );
      if (!Number.isFinite(budgetAmount) || budgetAmount < 0)
        throw new Error(`Excel satır ${index + 2}: bütçe geçersiz.`);
      try {
        await api<Project>("/api/projects", token, {
          method: "POST",
          body: JSON.stringify({
            code: projectCode,
            name: projectName,
            customerAccountId:
              read("cari hesap kimliği", "customer account id") || null,
            startDate: read("başlangıç", "start date") || null,
            endDate: read("bitiş", "end date") || null,
            budgetAmount,
            currencyCode: (
              read("döviz", "currency", "currency code") || "TRY"
            ).toUpperCase(),
            notes: read("not", "notes") || null,
          }),
        });
        imported++;
      } catch (error) {
        throw new Error(
          `${imported} proje eklendi. Excel satır ${index + 2} kaydedilemedi: ${(error as Error).message}`,
        );
      }
    }
    await load();
    setNotice(`${imported} proje Excel'den aktarıldı.`);
  }
  const formatProjectDate = (value: string | null) =>
    value
      ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString(
          en ? "en-US" : "tr-TR",
        )
      : "—";
  const projectFieldValue = (project: Summary, key: string) => {
    switch (key) {
      case "code":
        return project.code;
      case "name":
        return (
          <span className="op-project-identity" title={project.name + " · " + project.code}>
            <span className="op-project-name">{project.name}</span>
            <small className="op-project-code">{project.code}</small>
          </span>
        );
      case "status":
        return (
          <span className={`op-project-status ${project.status.toLowerCase()}`}>
            {projectStatusLabel(project.status, en)}
          </span>
        );
      case "startDate":
        return formatProjectDate(project.startDate);
      case "endDate":
        return formatProjectDate(project.endDate);
      case "budgetAmount":
        return project.budgetAmount.toLocaleString(en ? "en-US" : "tr-TR", {
          style: "currency",
          currency: project.currencyCode,
        });
      case "currencyCode":
        return project.currencyCode;
      case "taskCount":
        return `${project.taskCount}`;
      case "completedTaskCount":
        return `${project.completedTaskCount}/${project.taskCount}`;
      case "overdueTaskCount":
        return `${project.overdueTaskCount}`;
      case "actualHours":
        return `${formatHours(project.actualHours)} ${hourUnit}`;
      case "nextTaskDate":
        return formatProjectDate(project.nextTaskDate);
      default:
        return "—";
    }
  };
  const hasProjectFilters = Boolean(
    search.trim() ||
      statusFilter ||
      taskFilter ||
      overdueOnly ||
      upcomingWithinDays ||
      timeEntryDays,
  );
  function clearProjectFilters() {
    setSearchText("");
    setSearch("");
    setStatusFilter("");
    setTaskFilter("");
    setOverdueOnly(false);
    setUpcomingWithinDays("");
    setTimeEntryDays("");
    setPageNumber(1);
  }
  return (
    <main className="operational-projects list-v2">
      <NativeListWorkspace
        title={en ? "Projects" : "Projeler"}
        description={en
          ? "Track delivery, dates, budget and planned resources. Budget and cost fields are operational planning values."
          : "Teslimat, tarihler, bütçe ve planlanan kaynakları takip edin. Bütçe ve maliyet alanları operasyonel planlama değeridir."}
        search={<NativeListSearch label={en ? "Search" : "Ara"} placeholder={en ? "Code or name" : "Kod veya ad"}
          value={searchText} onChange={setSearchText}
          onApply={() => { if (search !== searchText.trim()) { setPageNumber(1); setSearch(searchText.trim()); } }} />}
        notices={<>
          {error && <div className="alert inline-alert" role="alert">{error}</div>}
          {notice && <div className="op-project-notice" role="status">{notice}</div>}
        </>}
        filters={{ id: filtersId, open: filtersOpen, label: en ? "Filters" : "Filtre",
          reset: { enabled: hasProjectFilters || !!searchText.trim(), label: en ? "Reset" : "Sıfırla", run: clearProjectFilters },
          content: <ProjectListFilters en={en} statusFilter={statusFilter} taskFilter={taskFilter}
            overdueOnly={overdueOnly} upcomingWithinDays={upcomingWithinDays} timeEntryDays={timeEntryDays}
            status={(value) => projectStatusLabel(value, en)} onStatus={changeFilter(setStatusFilter)}
            onTask={changeFilter(setTaskFilter)} onOverdue={changeFilter(setOverdueOnly)}
            onUpcoming={changeFilter(setUpcomingWithinDays)} onTimeEntryDays={changeFilter(setTimeEntryDays)} />,
        }}
      >
        <ProjectRegister
          page={page} pageNumber={pageNumber} search={search} loading={loading} en={en}
          canManage={canManage} busy={busy} hasFilters={hasProjectFilters} fields={visibleProjectFields}
          selectedId={null} settingsOwner={sessionPreferenceOwner(token)} exportActionsRef={gridExportRef}
          pivotToggleRef={pivotToggleRef} renderValue={projectFieldValue} onPageChange={setPageNumber}
          onQueryChange={(gridQuery) => {
            setSearch(gridQuery.search);
            setPageNumber(gridQuery.page);
            const sort = gridQuery.sorts[0];
            const field = sort ? visibleProjectFields[sort.index]?.key : undefined;
            const next = field && sort ? { field, direction: sort.direction } : { field: "updatedAt", direction: "desc" as const };
            setGridSort((previous) => previous.field === next.field && previous.direction === next.direction ? previous : next);
          }}
          onSelect={openProject} onClearFilters={clearProjectFilters}
          refresh={{ id: "refresh", kind: "normal", label: en ? "Refresh" : "Yenile", shortcut: STANDARD_SHORTCUTS.refresh, run: () => load() }}
          onImportRows={canManage ? importProjectRows : undefined}
        />
      </NativeListWorkspace>
      {projectFormOpen && (
        <div
          className="op-project-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setProjectFormOpen(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setProjectFormOpen(false);
          }}
        >
          <section
            className="op-project-modal"
            ref={formDialog}
            role="dialog"
            aria-modal="true"
            aria-label={en ? "New project" : "Yeni proje"}
          >
            <ModuleRecordForm
              title={en ? "New project" : "Yeni proje"}
              mode="create"
              busy={busy}
              saveLabel={en ? "Create project" : "Projeyi oluştur"}
              onSubmit={createProject}
              onCancel={() => setProjectFormOpen(false)}
              onSaveIntent={(stay) => {
                stayAfterCreate.current = stay;
              }}
              onReset={resetProjectForm}
              error={error}
              onDismissError={() => setError("")}
              status={
                <>
                  <span>
                    {en
                      ? "You can plan tasks and resources after saving."
                      : "Kaydettikten sonra görevleri ve kaynakları planlayabilirsiniz."}
                  </span>
                  {notice && <span className="rf-status-notice">{notice}</span>}
                </>
              }
            >
              <RecordFormGroup
                title={en ? "Project identity" : "Proje Kimliği"}
                bodyClassName="rf-identity hrp-identity-3"
              >
                <label>
                  {en ? "Code" : "Proje kodu"}
                  <input
                    required
                    maxLength={40}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                  />
                </label>
                <label>
                  {en ? "Name" : "Proje adı"}
                  <input
                    required
                    maxLength={160}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label>
                  {en
                    ? "Customer account ID"
                    : "Cari hesap kimliği (isteğe bağlı)"}
                  <input
                    value={customer}
                    onChange={(e) => setCustomer(e.target.value)}
                    placeholder={en ? "UUID" : "Kimlik numarası"}
                  />
                </label>
              </RecordFormGroup>
              <div className="rf-columns">
                <RecordFormGroup title={en ? "Budget" : "Bütçe"}>
                  <div className="rf-pair">
                <label>
                  {en ? "Budget" : "Operasyonel bütçe"}
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                  />
                </label>
                <label>
                  {en ? "Currency" : "Para birimi"}
                  <input
                    required
                    maxLength={3}
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  />
                </label>
                  </div>
                </RecordFormGroup>
                <RecordFormGroup title={en ? "Schedule" : "Takvim"}>
                  <div className="rf-pair">
                <label>
                  {en ? "Start" : "Başlangıç"}
                  <input
                    type="date"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                  />
                </label>
                <label>
                  {en ? "End" : "Bitiş"}
                  <input
                    type="date"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </label>
                  </div>
                </RecordFormGroup>
                <div className="rf-columns-wide">
                  <RecordFormGroup title={en ? "Notes" : "Notlar"}>
              <label>
                {en ? "Notes" : "Not"}
                <textarea
                  value={notes}
                  maxLength={1000}
                  rows={3}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>
                  </RecordFormGroup>
                </div>
              </div>
            </ModuleRecordForm>
          </section>
        </div>
      )}
    </main>
  );
}
