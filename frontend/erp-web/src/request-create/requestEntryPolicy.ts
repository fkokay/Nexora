import { useEffect, useState } from "react";
import { api } from "../erpApi";

export const requestEntryPolicyPath = "/api/settings/request-entry-policy";
export const requestEntryPolicyChanged = "nexora:request-entry-policy-changed";

export type RequestEntryPolicy = {
  salesCustomerRequired: boolean;
  salesEstimatedUnitPriceRequired: boolean;
  purchaseSupplierRequired: boolean;
  purchaseProjectRequired: boolean;
  purchaseEstimatedUnitPriceRequired: boolean;
};

export async function readRequestEntryPolicy(token: string, signal: AbortSignal): Promise<RequestEntryPolicy> {
  const policy = await api<RequestEntryPolicy>(requestEntryPolicyPath, token, { signal });
  if (!policy || typeof policy.salesCustomerRequired !== "boolean"
    || typeof policy.salesEstimatedUnitPriceRequired !== "boolean"
    || typeof policy.purchaseSupplierRequired !== "boolean"
    || typeof policy.purchaseProjectRequired !== "boolean"
    || typeof policy.purchaseEstimatedUnitPriceRequired !== "boolean") {
    throw new Error("Invalid request entry policy");
  }
  return policy;
}

export function useRequestEntryPolicy(token: string, tenantId: string, enabled: boolean) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ token: string; tenantId: string; revision: number; policy: RequestEntryPolicy | null }>();
  const reload = () => setRevision((current) => current + 1);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void readRequestEntryPolicy(token, controller.signal).then(
      (policy) => { if (!controller.signal.aborted) setResult({ token, tenantId, revision, policy }); },
      () => { if (!controller.signal.aborted) setResult({ token, tenantId, revision, policy: null }); },
    );
    return () => controller.abort();
  }, [enabled, revision, tenantId, token]);

  useEffect(() => {
    if (!enabled) return;
    window.addEventListener(requestEntryPolicyChanged, reload);
    return () => window.removeEventListener(requestEntryPolicyChanged, reload);
  }, [enabled]);

  const current = enabled && result?.token === token && result.tenantId === tenantId && result.revision === revision ? result : undefined;
  return { policy: current?.policy, failed: current?.policy === null, loading: enabled && !current, reload };
}
