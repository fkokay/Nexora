import { authenticatedFetch } from "../authApi";

export type Project = {
  id: string;
  code: string;
  name: string;
  customerAccountId: string | null;
  startDate: string | null;
  endDate: string | null;
  status: string;
  budgetAmount: number;
  currencyCode: string;
  notes: string | null;
  createdByUserId: string;
  updatedByUserId: string;
  createdAt: string;
  updatedAt: string;
};
export type Task = {
  id: string;
  projectId: string;
  code: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
  plannedHours: number;
  status: string;
  createdAt: string;
};
export type Allocation = {
  id: string;
  projectId: string;
  taskId: string | null;
  employeeId: string | null;
  resourceName: string;
  plannedHours: number;
  plannedHourlyCost: number | null;
  currencyCode: string;
  notes: string | null;
  createdAt: string;
};
export type TimeEntry = {
  id: string;
  projectId: string;
  taskId: string | null;
  userId: string;
  workDate: string;
  hours: number;
  description: string | null;
  createdAt: string;
};
export type Detail = {
  project: Project;
  tasks: Task[];
  allocations: Allocation[];
  timeEntries: TimeEntry[];
};
export type Employee = {
  id: string;
  personnelCode: string;
  fullName: string;
  status: string;
};
export async function projectApi<T>(
  url: string,
  token: string,
  init?: RequestInit,
): Promise<T> {
  const r = await authenticatedFetch(url, token, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!r.ok) {
    let msg = `İstek başarısız (${r.status})`;
    try {
      const b = await r.json();
      msg =
        b.error ||
        Object.values(b.errors || {})
          .flat()
          .join(" ") ||
        b.title ||
        msg;
    } catch {}
    throw new Error(msg);
  }
  return r.json();
}

export function isTenantAdmin(token: string) {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return (
      JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, "=")))
        .role === "TenantAdmin"
    );
  } catch {
    return false;
  }
}

export const projectStatusLabel = (s: string, en: boolean) =>
    ({
      Draft: en ? "Draft" : "Taslak",
      Active: en ? "Active" : "Devam ediyor",
      OnHold: en ? "On hold" : "Beklemede",
      Completed: en ? "Completed" : "Tamamlandı",
      Cancelled: en ? "Cancelled" : "İptal",
    })[s] || s;
