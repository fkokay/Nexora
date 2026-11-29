import { authenticatedFetch } from "../erp-src/authApi";
import type { DocumentRule, RuleField, RulePerson } from "./documentRulesModel";

// Belge kuralı uçları (ERP API): satış siparişi Onayla kuralları, taslak, yayın, Dene ve kişi listesi.
const routeFor = (document = "satis.siparis", transition = "onayla") => `/api/document-rules/${encodeURIComponent(document)}/${encodeURIComponent(transition)}`;

export type RuleSet = { version: number; status: string; rules: DocumentRule[]; updatedAt: string; publishedAt: string | null };
export type RulesView = {
  document: string; transition: string; chain: { kind: string; label: string; state?: string | null }[]; coreChecks: { title: string; note: string; outcome: string }[]; sampleFieldCodes: string[];
  fields: RuleField[]; operators: Record<string, string[]>; published: RuleSet | null; draft: RuleSet | null;
  history: { version: number; status: string; ruleCount: number; createdAt: string; publishedAt: string | null }[];
};
export type TryStep = { step: string; source: string; outcome: string; message: string | null };
export type TryResult = { result: "blocked" | "approval" | "approved"; steps: TryStep[]; approvers: RulePerson[]; actorExcluded: boolean; usedDraft: boolean };
export type SalesOrderOption = { id: string; code: string; customerName: string; currencyCode: string; grandTotal: number };
export type DocumentEntityOption = { id: string; code: string; label: string };

export class RulesError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

async function call<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const response = await authenticatedFetch(url, token, init ? { ...init, headers: { "Content-Type": "application/json", ...(init.headers ?? {}) } } : undefined);
  const body = (await response.json().catch(() => null)) as (T & { error?: string; errors?: Record<string, string[]> }) | null;
  if (!response.ok) {
    const validation = Object.values(body?.errors ?? {}).flat().join(" ");
    const message = response.status === 403 ? "Bu işlem için yetkiniz yok." : body?.error || validation || `İstek başarısız (${response.status}).`;
    throw new RulesError(message, response.status);
  }
  return body as T;
}

export const loadRules = (token: string, document?: string, transition?: string) => call<RulesView>(routeFor(document, transition), token);
/** `expectedUpdatedAt`: the draft this view showed (null: no draft); a draft changed or created meanwhile is not overwritten. */
export const saveDraft = (token: string, rules: DocumentRule[], expectedUpdatedAt: string | null, document?: string, transition?: string) =>
  call<RulesView>(`${routeFor(document, transition)}/draft`, token, { method: "PUT", body: JSON.stringify({ rules, expectedUpdatedAt, expectDraft: expectedUpdatedAt !== null }) });
export const publishRules = (token: string, expectedUpdatedAt: string | null, document?: string, transition?: string) =>
  call<RulesView>(`${routeFor(document, transition)}/publish`, token, { method: "POST", body: JSON.stringify({ expectedUpdatedAt }) });
export const tryRules = (token: string, body: { orderId?: string; entityId?: string; facts?: Record<string, string>; actorUserId?: string }, document?: string, transition?: string) =>
  call<TryResult>(`${routeFor(document, transition)}/try`, token, { method: "POST", body: JSON.stringify(body) });
export const loadPeople = (token: string) => call<RulePerson[]>("/api/document-rules/people", token);
export const loadSalesOrders = (token: string) => call<{ items: SalesOrderOption[] }>("/api/sales/orders?page=1&pageSize=100", token).then((page) => page.items);
export const loadDocumentEntities = (token: string, document: string) => call<DocumentEntityOption[]>(`/api/document-rules/${encodeURIComponent(document)}/picker`, token);
export const loadBaseCurrency = (token: string) => call<{ baseCurrencyCode: string }>("/api/finance/currency", token).then((settings) => settings.baseCurrencyCode);
