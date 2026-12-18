import { useEffect, useState } from "react";
import { api } from "../erpApi";

export const payrollPage = "human-resources";
export const payrollCapabilitiesPath = "/api/hr/payroll/compensation/capabilities";
export type PayrollMenuAccess = "checking" | "allowed" | "denied";

export function hasPayrollWorkspaceAccess(capabilities: unknown): boolean {
  if (capabilities === null || typeof capabilities !== "object") return false;
  const { view, change, approve } = capabilities as Record<string, unknown>;
  return view === true || change === true || approve === true;
}

/** Use effective payroll grants, not the tenant role, and never reuse another session's result. */
export function usePayrollMenuAccess(token?: string, tenantId?: string): PayrollMenuAccess {
  const [result, setResult] = useState<{ token: string; tenantId: string; access: PayrollMenuAccess } | null>(null);
  useEffect(() => {
    if (!token || !tenantId) return;
    const controller = new AbortController();
    const commit = (access: PayrollMenuAccess) => {
      if (!controller.signal.aborted) setResult({ token, tenantId, access });
    };
    void api<unknown>(payrollCapabilitiesPath, token, { signal: controller.signal })
      .then((capabilities) => commit(hasPayrollWorkspaceAccess(capabilities) ? "allowed" : "denied"))
      .catch(() => commit("denied"));
    return () => controller.abort();
  }, [token, tenantId]);
  if (!token || !tenantId) return "denied";
  return result?.token === token && result.tenantId === tenantId ? result.access : "checking";
}
