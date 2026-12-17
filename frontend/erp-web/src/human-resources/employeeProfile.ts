import { api } from "../erpApi";
import { openWorkspacePage, pageParamsOf, recordIdOf } from "../pageNavigation";

export const EMPLOYEE_PROFILE_PAGE = "hr-employee-view";
export const EMPLOYEE_LEAVE_PAGE = "hr-leave-requests";
export const EMPLOYEE_LEAVE_DRAFT = "profileLeaveEmployeeId";

export type ProfileEmployee = {
  id: string; personnelCode: string; fullName: string; department?: string | null; jobTitle?: string | null;
  employmentCategory?: string | null; hireDate?: string | null; status?: string;
};
export type EmployeeLeaveItem = { id: string; employeeId: string; leaveType: string; startDate: string; endDate: string; requestedDays: number; status: string };
export type EmployeeAssetItem = { id: string; assetCode: string; assetName: string; assignedAt: string; status: "Assigned" | "Returned" };
export type EmployeePayrollItem = { periodStart: string; periodEnd: string; netPay: number; currencyCode: string };
export type EmployeeProfileOverview = {
  employeeId: string;
  access: { assetAssignments?: boolean; finalizedPayroll?: boolean; leaveHistory?: boolean; createLeaveDraft?: boolean; editEmployee?: boolean; employeeDebt?: boolean };
  annualLeave?: { available: boolean; remainingDays: number | null };
  employeeDebt?: { available: boolean; amount: number | null; currencyCode: string | null };
  assetAssignments?: EmployeeAssetItem[];
  finalizedPayroll?: EmployeePayrollItem[];
};

export const sameEmployee = (value: unknown, selected: string) =>
  !!recordIdOf(value) && recordIdOf(value) === recordIdOf(selected);

export async function readProfileEmployee(employeeId: string, token: string, signal: AbortSignal) {
  const employee = await api<ProfileEmployee>("/api/hr/employees/" + encodeURIComponent(employeeId), token, { signal });
  if (!sameEmployee(employee?.id, employeeId) || typeof employee.fullName !== "string" || !employee.fullName.trim()) throw new Error("Personel kaydı doğrulanamadı.");
  return employee;
}

export async function readEmployeeOverview(employeeId: string, token: string, signal: AbortSignal) {
  const overview = await api<EmployeeProfileOverview>("/api/hr/employees/" + encodeURIComponent(employeeId) + "/profile-overview", token, { signal });
  if (!sameEmployee(overview?.employeeId, employeeId) || !overview.access || typeof overview.access !== "object") throw new Error("Personel özeti doğrulanamadı.");
  return overview;
}

export const EMPLOYEE_LEAVE_PAGE_SIZE = 25;
export async function readEmployeeLeave(employeeId: string, page: number, token: string, signal: AbortSignal) {
  const params = new URLSearchParams({ employeeId, page: String(page), pageSize: String(EMPLOYEE_LEAVE_PAGE_SIZE) });
  const result = await api<{ items?: EmployeeLeaveItem[]; totalCount?: number }>("/api/hr/leave-requests?" + params, token, { signal });
  if (!Array.isArray(result?.items) || result.items.some(item => !sameEmployee(item?.employeeId, employeeId))
    || typeof result.totalCount !== "number" || !Number.isInteger(result.totalCount) || result.totalCount < result.items.length)
    throw new Error("İzin geçmişi doğrulanamadı.");
  return { items: result.items, totalCount: result.totalCount };
}

export function openEmployeeLeaveDraft(employeeId: string) {
  if (!recordIdOf(employeeId)) return;
  const existing = pageParamsOf(EMPLOYEE_LEAVE_PAGE);
  openWorkspacePage({ page: EMPLOYEE_LEAVE_PAGE, from: EMPLOYEE_PROFILE_PAGE, replace: false,
    params: { ...existing, [EMPLOYEE_LEAVE_DRAFT]: employeeId } });
}

export function openEmployeeEditor(employeeId: string, editorOpen: boolean) {
  if (!recordIdOf(employeeId)) return;
  const page = "hr-employee-create", current = pageParamsOf(page).employeeId;
  const preserve = (editorOpen || !!current) && !sameEmployee(current, employeeId);
  openWorkspacePage({ page, params: preserve ? {} : { employeeId }, from: EMPLOYEE_PROFILE_PAGE, replace: false, keepParams: preserve,
    ...(preserve ? { notice: "Açık personel düzenleme sekmesi korundu. Bu kaydı düzenlemek için önce açık sekmeyi kapatın." } : {}) });
}
