import { useEffect, useMemo, useState } from "react";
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
  const scope = useMemo(() => token && tenantId ? { token, tenantId } : null, [token, tenantId]);
  const [result, setResult] = useState<{ scope: NonNullable<typeof scope>; access: PayrollMenuAccess } | null>(null);
  useEffect(() => {
    if (!scope) return;
    const controller = new AbortController();
    const commit = (access: PayrollMenuAccess) => {
      if (!controller.signal.aborted) setResult({ scope, access });
    };
    void api<unknown>(payrollCapabilitiesPath, scope.token, { signal: controller.signal })
      .then((capabilities) => commit(hasPayrollWorkspaceAccess(capabilities) ? "allowed" : "denied"))
      .catch(() => commit("denied"));
    return () => controller.abort();
  }, [scope]);
  if (!scope) return "denied";
  return result?.scope === scope ? result.access : "checking";
}
