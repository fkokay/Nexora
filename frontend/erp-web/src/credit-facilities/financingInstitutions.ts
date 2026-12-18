import { useEffect, useReducer, useState } from "react";
import { api } from "../erpApi";

export type FinancingInstitutionKind = "Bank" | "Other";
export type FinancingInstitution = {
  id: string; code: string; name: string; kind: FinancingInstitutionKind; isActive: boolean; rowVersion: string;
};
export const FINANCING_INSTITUTIONS_PAGE = "finance-credit-institutions";
export const FINANCING_INSTITUTIONS_TITLE = "Finansman kurumları";
export const FINANCING_INSTITUTIONS_URL = "/api/finance/credit-facilities/institutions";
export const FINANCING_INSTITUTIONS_CHANGED = "nexora:financing-institutions-changed";
export const institutionKindLabel = (kind: FinancingInstitutionKind) => kind === "Bank" ? "Banka" : "Diğer";
const emptyInstitutions: FinancingInstitution[] = [];

export function useFinancingInstitutions(token: string, { enabled = true, activeOnly = false } = {}) {
  const [revision, reload] = useReducer((value: number) => value + 1, 0);
  const [result, setResult] = useState<{ token: string; revision: number; activeOnly: boolean; rows: FinancingInstitution[]; error?: string }>();
  useEffect(() => {
    if (!enabled) return;
    window.addEventListener(FINANCING_INSTITUTIONS_CHANGED, reload);
    return () => window.removeEventListener(FINANCING_INSTITUTIONS_CHANGED, reload);
  }, [enabled, reload]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const url = FINANCING_INSTITUTIONS_URL + (activeOnly ? "?activeOnly=true" : "");
    void api<FinancingInstitution[]>(url, token, { signal: controller.signal }).then((rows) => {
      if (!controller.signal.aborted) setResult({ token, revision, activeOnly, rows });
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setResult({ token, revision, activeOnly, rows: [], error:
        cause instanceof Error ? cause.message : "Finansman kurumları yüklenemedi." });
    });
    return () => controller.abort();
  }, [activeOnly, enabled, revision, token]);
  const sameScope = enabled && result?.token === token && result.activeOnly === activeOnly ? result : undefined;
  return {
    rows: sameScope?.rows ?? emptyInstitutions,
    loading: enabled && sameScope?.revision !== revision,
    error: sameScope?.revision === revision ? sameScope?.error : undefined,
    reload,
  };
}
