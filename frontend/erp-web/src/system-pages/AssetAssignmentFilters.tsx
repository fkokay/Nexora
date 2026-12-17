import { useEffect, useState } from "react";
import { api } from "../erpApi";
import SearchableRecordPicker from "../SearchableRecordPicker";
import { DateInput } from "../custom-page/DateInput";
import { WorkspaceFilterSelect } from "../custom-page/WorkspaceFilterSelect";
import "./asset-assignment-filters.css";

type StaffRow = { id: string; fullName: string; personnelCode: string; employmentStatus: string };
type StaffResult = { items: StaffRow[]; page: number; pageSize: number; totalCount: number };
type FilterOptions = { categories: string[]; departments: string[] };
const employment = [
  { value: "Active", label: "Çalışıyor" }, { value: "OnLeave", label: "İzinde" }, { value: "Terminated", label: "Ayrıldı" },
];
const states = [
  { value: "open", label: "Açık" }, { value: "returned", label: "İade edildi" }, { value: "terminatedEmployee", label: "Ayrılan personelde" },
];
export function useAssignmentFilterOptions(token: string, enabled: boolean) {
  const [result, setResult] = useState<{ owner: string; options: FilterOptions }>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void api<FilterOptions>("/api/fixed-assets/assignments/filter-options", token, { signal: controller.signal })
      .then((options) => { if (!controller.signal.aborted) setResult({ owner: token, options }); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [token, enabled]);
  return enabled && result?.owner === token ? result.options : undefined;
}

export function AssignmentField({ field, id, label, token, value, onChange, options }: {
  field: string; id: string; label: string; token: string; value: string; onChange: (value?: string) => void; options?: FilterOptions;
}) {
  if (field === "employeeId") return <AssignmentStaffFilter id={id} token={token} value={value} onChange={onChange} />;
  if (field === "assignedFrom" || field === "assignedTo") return <div className="tenant-page-input assignment-date-filter">
    <label htmlFor={id}>{label}</label>
    <DateInput id={id} aria-label={label} placeholder="gg.aa.yyyy" value={value} onChange={(date) => onChange(date || undefined)} />
  </div>;
  const asChoices = (values: string[] | undefined) => (values ?? []).map((text) => ({ value: text, label: text }));
  const choices = field === "status" ? states : field === "employmentStatus" ? employment
    : field === "category" ? asChoices(options?.categories) : asChoices(options?.departments);
  return <WorkspaceFilterSelect id={id} label={label} value={value} choices={choices} placeholder="Tümü" onChange={(next) => onChange(next || undefined)} />;
}

function AssignmentStaffFilter({ id, token, value, onChange }: { id: string; token: string; value: string; onChange: (value?: string) => void }) {
  const [term, setTerm] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [list, setList] = useState<{ key: string; response?: StaffResult; error?: string }>();
  const [choice, setChoice] = useState<{ owner: string; id: string; label: string }>();
  const selectedLabel = choice?.owner === token && choice.id === value ? choice.label : undefined;
  const key = JSON.stringify([token, term, currentPage]);
  const state = list?.key === key ? list : undefined;
  const response = state?.response;
  const options = (response?.items ?? []).map((employee) => ({
    id: employee.id, label: employee.fullName,
    description: [employee.personnelCode, employment.find((status) => status.value === employee.employmentStatus)?.label].filter(Boolean).join(" · "),
  }));
  useEffect(() => {
    if (term === null) return;
    const controller = new AbortController();
    const pending = window.setTimeout(() => {
      const params = new URLSearchParams({ page: String(currentPage) });
      if (term.trim()) params.set("q", term.trim());
      void api<StaffResult>(`/api/fixed-assets/assignments/employees?${params}`, token, { signal: controller.signal })
        .then((response) => { if (!controller.signal.aborted) setList({ key, response }); })
        .catch(() => { if (!controller.signal.aborted) setList({ key, error: "Personel listesi yüklenemedi." }); });
    }, term ? 180 : 0);
    return () => { window.clearTimeout(pending); controller.abort(); };
  }, [token, term, currentPage, key]);
  useEffect(() => {
    if (!value || selectedLabel) return;
    const controller = new AbortController();
    void api<StaffResult>(`/api/fixed-assets/assignments/employees?employeeId=${encodeURIComponent(value)}`, token, { signal: controller.signal })
      .then(({ items }) => {
        const employee = items.find((row) => row.id === value);
        if (employee && !controller.signal.aborted) setChoice({ owner: token, id: value, label: employee.fullName });
      }).catch(() => undefined);
    return () => controller.abort();
  }, [token, value, selectedLabel]);
  return <div className="tenant-page-input tenant-page-input-lookup tenant-page-filter-searchable">
    <label htmlFor={id}>Personel</label>
    <SearchableRecordPicker id={id} title="Personel seç" triggerLabel="Personel seç" placeholder="Tüm personel"
      searchPlaceholder="Personel kodu veya adı" emptyMessage="Zimmete bağlı personel bulunamadı."
      options={options} selectedId={value} selectedLabel={value ? selectedLabel || "Seçili personel" : undefined} modalKeyboard
      clearable triggerVariant="ellipsis" clearLabel="Personel seçimini kaldır" serverFiltered paginated
      loading={term !== null && !state} error={state?.error} totalCount={response?.totalCount}
      onSearchChange={(search) => { setCurrentPage(1); setTerm(search); }}
      onSelect={(next) => {
        const row = options.find((option) => option.id === next);
        setChoice(row ? { owner: token, id: next, label: row.label } : undefined);
        onChange(next || undefined);
      }}
      footer={response && response.totalCount > response.pageSize ? <div className="searchable-record-picker-pagination">
        <button type="button" className="secondary" disabled={currentPage <= 1} onClick={() => setCurrentPage(currentPage - 1)}>Önceki</button>
        <span>{currentPage} / {Math.ceil(response.totalCount / response.pageSize)}</span>
        <button type="button" className="secondary" disabled={currentPage * response.pageSize >= response.totalCount} onClick={() => setCurrentPage(currentPage + 1)}>Sonraki</button>
      </div> : undefined} />
  </div>;
}
