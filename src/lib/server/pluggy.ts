// Cliente da API da Pluggy (agregador de Open Finance). Só roda no servidor.
// Docs: https://docs.pluggy.ai
// O endereço vem de PLUGGY_API_URL (os testes apontam para o Pluggy simulado).

export interface PluggyAccount {
  id: string
  itemId?: string
  type: 'BANK' | 'CREDIT'
  subtype?: string | null
  name?: string | null
  marketingName?: string | null
  number?: string | null
  balance?: number | null
  // titular da conta: serve só para reconhecer transferência entre contas do próprio dono
  owner?: string | null
  taxNumber?: string | null
  creditData?: { creditLimit?: number | null } | null
}

export interface PluggyTransaction {
  id: string
  description?: string | null
  descriptionRaw?: string | null
  amount: number
  date: string
  type: 'DEBIT' | 'CREDIT'
  status?: 'POSTED' | 'PENDING' | string | null
  category?: string | null
  categoryId?: string | null
  merchant?: { name?: string | null; businessName?: string | null } | null
  creditCardMetadata?: { installmentNumber?: number | null; totalInstallments?: number | null } | null
}

export interface PluggyItem {
  id: string
  status: string
  executionStatus: string | null
  connectorName: string | null
  // quando a Pluggy leu o banco e quando vai ler de novo
  readAt: string | null
  nextReadAt: string | null
}

// Erro com mensagem em português. needsReconnection = o consentimento venceu ou o banco
// pediu uma ação do dono: só o widget de conexão resolve.
export class PluggyError extends Error {
  needsReconnection: boolean
  status: number | null
  constructor(message: string, opts: { needsReconnection?: boolean; status?: number | null } = {}) {
    super(message)
    this.name = 'PluggyError'
    this.needsReconnection = opts.needsReconnection ?? false
    this.status = opts.status ?? null
  }
}

export function isReconnectionError(err: unknown): boolean {
  return err instanceof PluggyError && err.needsReconnection
}

function baseUrl(): string {
  return (process.env.PLUGGY_API_URL || '').trim().replace(/\/+$/, '') || 'https://api.pluggy.ai'
}

function envNumber(name: string, fallback: number): number {
  const raw = process.env[name]
  if (raw === undefined || raw.trim() === '') return fallback
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : fallback
}

export function hasPluggyCredentials(): boolean {
  return Boolean((process.env.PLUGGY_CLIENT_ID || '').trim() && (process.env.PLUGGY_CLIENT_SECRET || '').trim())
}

// A apiKey vale 2 h; fica em memória e renova com folga (90 min).
interface CachedKey {
  key: string
  expiresAt: number
  base: string
  clientId: string
}
let cachedApiKey: CachedKey | null = null
let cachedCategories: { map: Map<string, string>; base: string; expiresAt: number } | null = null

// Só para os testes
export function resetPluggyCache(): void {
  cachedApiKey = null
  cachedCategories = null
}

async function rawFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(envNumber('PLUGGY_TIMEOUT_MS', 30_000)) })
  } catch (err) {
    const timeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')
    throw new PluggyError(timeout ? 'A Pluggy demorou demais para responder.' : 'Não foi possível falar com a Pluggy. Confira a internet e tente de novo.')
  }
}

// Só o texto "message" que a Pluggy devolve (curto); nunca o corpo inteiro
async function errorDetail(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { message?: unknown }
    return typeof body.message === 'string' ? ` (${body.message.slice(0, 120)})` : ''
  } catch {
    return ''
  }
}

async function getApiKey(): Promise<string> {
  const base = baseUrl()
  const clientId = (process.env.PLUGGY_CLIENT_ID || '').trim()
  if (cachedApiKey && cachedApiKey.base === base && cachedApiKey.clientId === clientId && Date.now() < cachedApiKey.expiresAt) {
    return cachedApiKey.key
  }
  if (!hasPluggyCredentials()) {
    throw new PluggyError('Credenciais da Pluggy ausentes. Preencha PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET e reinicie o servidor.', { status: 501 })
  }
  const res = await rawFetch(`${base}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, clientSecret: (process.env.PLUGGY_CLIENT_SECRET || '').trim() }),
  })
  if (!res.ok) {
    throw new PluggyError(`Falha na autenticação com a Pluggy (HTTP ${res.status}). Confira PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET.`, { status: res.status })
  }
  const data = (await res.json()) as { apiKey?: string }
  if (!data.apiKey) throw new PluggyError('A Pluggy não devolveu a chave de acesso.')
  cachedApiKey = { key: data.apiKey, expiresAt: Date.now() + 90 * 60 * 1000, base, clientId }
  return data.apiKey
}

async function pluggyFetch<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  const apiKey = await getApiKey()
  const res = await rawFetch(`${baseUrl()}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', 'X-API-KEY': apiKey, ...(init.headers || {}) },
  })
  if (res.status === 401 && !retried) {
    // chave vencida antes da hora: pede outra e tenta uma vez
    cachedApiKey = null
    return pluggyFetch<T>(path, init, true)
  }
  if (!res.ok) {
    const where = path.split('?')[0]
    throw new PluggyError(`A Pluggy respondeu com erro (HTTP ${res.status}) em ${where}${await errorDetail(res)}.`, { status: res.status })
  }
  return (await res.json()) as T
}

// Token do widget Pluggy Connect (vale ~30 min). Com itemId, o widget abre em modo "reconectar".
export async function createConnectToken(itemId?: string): Promise<string> {
  const data = await pluggyFetch<{ accessToken?: string }>('/connect_token', {
    method: 'POST',
    body: JSON.stringify(itemId ? { itemId } : {}),
  })
  if (!data.accessToken) throw new PluggyError('A Pluggy não devolveu o token de conexão.')
  return data.accessToken
}

interface RawItem {
  id?: string
  status?: string
  executionStatus?: string | null
  connector?: { name?: string | null } | null
  lastUpdatedAt?: string | null
  nextAutoSyncAt?: string | null
}

function isoOrNull(v: string | null | undefined): string | null {
  const t = v ? Date.parse(v) : NaN
  return Number.isFinite(t) ? new Date(t).toISOString() : null
}

export async function getItem(itemId: string): Promise<PluggyItem> {
  const it = await pluggyFetch<RawItem>(`/items/${encodeURIComponent(itemId)}`)
  return {
    id: it.id || itemId,
    status: it.status || 'UNKNOWN',
    executionStatus: it.executionStatus ?? null,
    connectorName: it.connector?.name ?? null,
    readAt: isoOrNull(it.lastUpdatedAt),
    nextReadAt: isoOrNull(it.nextAutoSyncAt),
  }
}

// Pede à Pluggy que busque dados novos no banco (assíncrono: depois é só esperar o item ficar pronto).
export async function refreshItem(itemId: string): Promise<void> {
  await pluggyFetch<unknown>(`/items/${encodeURIComponent(itemId)}`, { method: 'PATCH', body: JSON.stringify({}) })
}

const RECONNECT_MESSAGE = 'O consentimento com o banco venceu ou as credenciais mudaram. Reconecte o banco para voltar a importar.'

// Estados em que só o dono resolve (widget de conexão)
// USER_AUTHORIZATION_EXPIRED: a autorização do Meu Pluggy (vale 1 ano) venceu; só refazendo a conexão.
function needsUser(item: PluggyItem): boolean {
  return (
    item.status === 'LOGIN_ERROR' ||
    item.status === 'WAITING_USER_INPUT' ||
    item.status === 'WAITING_USER_ACTION' ||
    item.executionStatus === 'USER_AUTHORIZATION_EXPIRED' ||
    item.executionStatus === 'USER_AUTHORIZATION_PENDING'
  )
}

// Espera o item sair de UPDATING (limite de tempo curto; se estourar, segue com o que já existe).
// Lança PluggyError com needsReconnection quando o banco pede reconexão.
export async function waitForItem(
  itemId: string,
  opts: { timeoutMs?: number; intervalMs?: number } = {},
): Promise<PluggyItem> {
  const timeoutMs = opts.timeoutMs ?? envNumber('PLUGGY_WAIT_TIMEOUT_MS', 60_000)
  const intervalMs = opts.intervalMs ?? envNumber('PLUGGY_POLL_INTERVAL_MS', 3_000)
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const item = await getItem(itemId)
    if (needsUser(item)) throw new PluggyError(RECONNECT_MESSAGE, { needsReconnection: true })
    if (item.status !== 'UPDATING' && item.status !== 'CREATED') return item
    if (Date.now() >= deadline) return item
    await new Promise(r => setTimeout(r, intervalMs))
  }
}

export async function listAccounts(itemId: string): Promise<PluggyAccount[]> {
  const data = await pluggyFetch<{ results?: PluggyAccount[] }>(`/accounts?itemId=${encodeURIComponent(itemId)}`)
  return data.results ?? []
}

// Soma do que está guardado no banco hoje (caixinhas, RDB, CDB...). null = nenhum investimento informado.
// `balance` já vem com o rendimento; o que foi todo resgatado vem com saldo zero.
export async function getInvested(itemId: string): Promise<number | null> {
  const data = await pluggyFetch<{ results?: { balance?: number | null; status?: string | null }[] }>(`/investments?itemId=${encodeURIComponent(itemId)}`)
  const list = data.results ?? []
  if (list.length === 0) return null
  return list.filter(i => i.status !== 'TOTAL_WITHDRAWAL').reduce((s, i) => s + (Number(i.balance) || 0), 0)
}

// Segue o cursor `next` (query string pronta da próxima página) até acabar.
export async function listTransactions(accountId: string, opts: { dateFrom?: string } = {}): Promise<PluggyTransaction[]> {
  const q = new URLSearchParams({ accountId })
  if (opts.dateFrom) q.set('dateFrom', opts.dateFrom)
  let path: string | null = `/v2/transactions?${q.toString()}`
  const all: PluggyTransaction[] = []
  for (let page = 0; path && page < 500; page++) {
    const data: { results?: PluggyTransaction[]; next?: string | null } = await pluggyFetch(path)
    all.push(...(data.results ?? []))
    const next: string | null = data.next ? String(data.next) : null
    if (!next) path = null
    else if (next.startsWith('?')) path = `/v2/transactions${next}`
    else if (/^https?:\/\//.test(next)) {
      // URL completa: usa só caminho e query (a chave nunca vai para outro endereço)
      const u = new URL(next)
      path = `${u.pathname}${u.search}`
    } else path = `/v2/transactions?${next.replace(/^\?/, '')}`
  }
  return all
}

// categoryId da Pluggy -> nome em português (ex.: "01010000" -> "Salário"). Falha = mapa vazio.
export async function getCategoryMap(): Promise<Map<string, string>> {
  const base = baseUrl()
  if (cachedCategories && cachedCategories.base === base && Date.now() < cachedCategories.expiresAt) return cachedCategories.map
  try {
    const data = await pluggyFetch<{ results?: { id: string; description?: string; descriptionTranslated?: string }[] }>('/categories')
    const map = new Map<string, string>()
    for (const c of data.results ?? []) {
      const name = c.descriptionTranslated || c.description
      if (name) map.set(String(c.id), name)
    }
    cachedCategories = { map, base, expiresAt: Date.now() + 24 * 60 * 60 * 1000 }
    return map
  } catch (err) {
    console.error('Não foi possível carregar as categorias da Pluggy:', err instanceof Error ? err.message : 'desconhecido')
    return new Map()
  }
}
