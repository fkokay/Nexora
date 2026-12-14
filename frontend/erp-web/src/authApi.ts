import { deletedRecordIdFromUrl, publishRecordsDeleted } from './pageNavigation'

const accessTokenKey = 'aierp.accessToken'
const refreshTokenKey = 'aierp.refreshToken'
const platformSessionKey = 'aierp.platformSession'

let refreshInFlight: Promise<string | null> | null = null

/** The claims only name a local preference bucket; they never authorize an API request. */
export function sessionPreferenceOwner(token: string): string | null {
  try {
    const payload = token.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/')
    if (!payload) return null
    const { sub, tenant_id } = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '=')))
    if (typeof sub !== 'string' || !sub.trim() || typeof tenant_id !== 'string' || !tenant_id.trim()) return null
    return JSON.stringify([tenant_id, sub])
  } catch {
    return null
  }
}

function tokenExpiresSoon(token: string, leewayMs = 60_000): boolean {
  try {
    const payload = token.split('.')[1]
    if (!payload) return false
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/')
    const claims = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='))) as { exp?: unknown }
    return typeof claims.exp === 'number' && claims.exp * 1000 <= Date.now() + leewayMs
  } catch {
    return false
  }
}

async function addTraceIdentifierToError(response: Response): Promise<Response> {
  if (response.ok || !(response.status === 403 || response.status === 404 || response.status >= 500)) return response

  const traceId = response.headers.get('X-Trace-Id')
  if (!traceId || !response.headers.get('Content-Type')?.toLowerCase().includes('json')) return response

  const payload = await response.clone().json().catch(() => null) as Record<string, unknown> | null
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return response
  if (typeof payload.traceId !== 'string') payload.traceId = traceId

  const suffix = `İz kimliği: ${traceId}.`
  if (typeof payload.error === 'string') {
    if (!payload.error.includes(traceId)) payload.error = `${payload.error} ${suffix}`
  } else if (typeof payload.title === 'string') {
    if (!payload.title.includes(traceId)) payload.title = `${payload.title} ${suffix}`
  } else {
    payload.error = `İstek başarısız (${response.status}). ${suffix}`
  }

  const headers = new Headers(response.headers)
  headers.delete('Content-Length')
  return new Response(JSON.stringify(payload), {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight

  if (localStorage.getItem(platformSessionKey) === 'true') {
    refreshInFlight = (async () => {
      try {
        const response = await fetch('/api/auth/platform/refresh', {
          method: 'POST',
          headers: { 'X-Platform-Session': 'cookie' },
          credentials: 'same-origin',
        })
        if (!response.ok) throw new Error('Platform session refresh failed')
        const result = await response.json() as { accessToken: string }
        if (!result.accessToken) throw new Error('Platform refresh response was incomplete')
        localStorage.setItem(accessTokenKey, result.accessToken)
        window.dispatchEvent(new CustomEvent('aierp:token-refreshed', { detail: result.accessToken }))
        return result.accessToken
      } catch {
        expireSession()
        return null
      } finally {
        refreshInFlight = null
      }
    })()
    return refreshInFlight
  }

  const refreshToken = localStorage.getItem(refreshTokenKey)
  if (!refreshToken) return null
  refreshInFlight = (async () => {
    try {
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      })
      if (!response.ok) throw new Error('Session refresh failed')
      const result = await response.json() as { accessToken: string; refreshToken: string }
      if (!result.accessToken || !result.refreshToken) throw new Error('Session refresh response was incomplete')
      if (localStorage.getItem(refreshTokenKey) !== refreshToken) return null
      localStorage.setItem(accessTokenKey, result.accessToken)
      localStorage.setItem(refreshTokenKey, result.refreshToken)
      window.dispatchEvent(new CustomEvent('aierp:token-refreshed', { detail: result.accessToken }))
      return result.accessToken
    } catch {
      if (localStorage.getItem(refreshTokenKey) === refreshToken) expireSession()
      return null
    } finally {
      refreshInFlight = null
    }
  })()
  return refreshInFlight
}

function expireSession() {
  localStorage.removeItem(accessTokenKey)
  localStorage.removeItem(refreshTokenKey)
}

/** Sends an ERP API request and retries once after a coordinated access-token refresh. */
export async function authenticatedFetch(url: string, token?: string, init?: RequestInit, acceptsToken?: (token: string | undefined) => boolean): Promise<Response> {
  const platformRequest = url.startsWith('/api/auth/platform/')
  const platformSelectRequest = url === '/api/auth/platform/select'
  const assertAcceptedToken = (accessToken?: string) => {
    if (acceptsToken && !acceptsToken(accessToken)) throw new Error('Firma veya oturum değişti. Önceki faturayı aynı firmada kontrol edin.')
  }
  const send = (accessToken?: string) => {
    assertAcceptedToken(accessToken)
    if (acceptsToken) assertAcceptedToken(localStorage.getItem(accessTokenKey) || accessToken)
    const headers = new Headers(init?.headers)
    if (!headers.has('Content-Type') && !(typeof FormData !== 'undefined' && init?.body instanceof FormData)) headers.set('Content-Type', 'application/json')
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`)
    if (platformRequest) headers.set('X-Platform-Session', 'cookie')
    return fetch(url, {
      ...init,
      ...(platformRequest ? { credentials: 'same-origin' as const } : {}),
      headers,
    })
  }

  let accessToken = token
  const storedToken = localStorage.getItem(accessTokenKey)
  if (accessToken && storedToken && storedToken !== accessToken) accessToken = storedToken
  assertAcceptedToken(accessToken)
  // Platform selection consumes a tenant-scoped session and must start with
  // its latest refresh-token rotation, even when the access JWT is not near expiry.
  if (accessToken && (!url.startsWith('/api/auth/') || platformSelectRequest) && (platformSelectRequest || tokenExpiresSoon(accessToken))) {
    accessToken = await refreshAccessToken() || accessToken
  }

  let response = await send(accessToken)
  if (response.status !== 401 || !accessToken || (url.startsWith('/api/auth/') && !platformSelectRequest)) return markWorkspaceSaved(url, init, addTraceIdentifierToError(response))

  const currentToken = localStorage.getItem(accessTokenKey)
  const refreshedToken = currentToken && currentToken !== accessToken ? currentToken : await refreshAccessToken()
  if (refreshedToken) response = await send(refreshedToken)
  if (response.status === 401) window.dispatchEvent(new CustomEvent('aierp:session-expired', { detail: accessToken }))
  return markWorkspaceSaved(url, init, addTraceIdentifierToError(response))
}

/**
 * A successful write means the active workspace tab's form was saved, so its unsaved-changes mark is cleared; a successful
 * DELETE also announces the deleted record.
 * Pages call this helper through their own fetch wrappers too, not only through erpApi's `api`.
 */
function markWorkspaceSaved<T extends Response | Promise<Response>>(url: string, init: RequestInit | undefined, response: T): T {
  const method = init?.method?.toUpperCase()
  if (!method || method === 'GET' || method === 'HEAD' || url.startsWith('/api/auth/')) return response
  void Promise.resolve(response).then(result => {
    if (!result.ok) return
    window.dispatchEvent(new CustomEvent('nexora:workspace-clean'))
    // A successful DELETE of a record (`…/{guid}`) closes the card tabs that show it (the deleting tab stays open).
    const deletedId = method === 'DELETE' ? deletedRecordIdFromUrl(url) : null
    if (deletedId) publishRecordsDeleted({ ids: [deletedId] })
  })
  return response
}
