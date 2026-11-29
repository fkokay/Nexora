import { authenticatedFetch } from "../erp-src/authApi";

/** Kurallar ekranının iş kuralı / akış uçlarına yaptığı çağrı; hata iletisini sunucudan okur. */
export async function apiRequest<T>(token: string, url: string, init?: RequestInit): Promise<T> {
  const response = await authenticatedFetch(url, token, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string; title?: string; errors?: Record<string, string[]> } | null;
    throw new Error(body?.error || Object.values(body?.errors ?? {}).flat().join(" ") || body?.title || `İstek başarısız (${response.status})`);
  }
  return response.status === 204 ? (undefined as T) : (response.json() as Promise<T>);
}
