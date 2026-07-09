// Cliente da API Pluggy (agregador Open Finance) — usado apenas no servidor.
// Docs: https://docs.pluggy.ai

const PLUGGY_API = 'https://api.pluggy.ai'

export function hasPluggyCredentials() {
  return Boolean(process.env.PLUGGY_CLIENT_ID && process.env.PLUGGY_CLIENT_SECRET)
}

// apiKey da Pluggy vale 2h; cacheia em memória e renova com folga
let cachedApiKey: { key: string; expiresAt: number } | null = null

async function getApiKey(): Promise<string> {
  if (cachedApiKey && Date.now() < cachedApiKey.expiresAt) return cachedApiKey.key

  const res = await fetch(`${PLUGGY_API}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      clientId: process.env.PLUGGY_CLIENT_ID,
      clientSecret: process.env.PLUGGY_CLIENT_SECRET,
    }),
  })
  if (!res.ok) throw new Error(`Falha na autenticação com a Pluggy (HTTP ${res.status}). Confira PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET no .env.local.`)

  const { apiKey } = await res.json()
  cachedApiKey = { key: apiKey, expiresAt: Date.now() + 90 * 60 * 1000 }
  return apiKey
}

async function pluggyFetch(path: string, init?: RequestInit) {
  const apiKey = await getApiKey()
  const res = await fetch(`${PLUGGY_API}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-API-KEY': apiKey,
      ...(init?.headers || {}),
    },
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Pluggy ${path} falhou (HTTP ${res.status}): ${body.slice(0, 200)}`)
  }
  return res.json()
}

// Token de acesso do widget Pluggy Connect (vale ~30min).
// Com itemId, o widget abre em modo "atualizar/reconectar" aquele banco.
export async function createConnectToken(itemId?: string): Promise<string> {
  const data = await pluggyFetch('/connect_token', {
    method: 'POST',
    body: JSON.stringify(itemId ? { itemId } : {}),
  })
  return data.accessToken
}

// Após conectar, o item fica "UPDATING" enquanto a Pluggy sincroniza com o banco.
// Espera ficar pronto (até ~45s) antes de buscar as transações.
async function waitForItem(itemId: string) {
  let item: any = null
  for (let i = 0; i < 15; i++) {
    item = await pluggyFetch(`/items/${itemId}`)
    if (item.status === 'UPDATED' || item.status === 'OUTDATED') return item
    if (item.status === 'LOGIN_ERROR') {
      // Consentimento Open Finance expirado ou credenciais inválidas — exige reconexão pelo widget
      const err: any = new Error('O consentimento com o banco expirou ou as credenciais mudaram. Reconecte o banco para continuar sincronizando.')
      err.needsReconnection = true
      throw err
    }
    await new Promise(r => setTimeout(r, 3000))
  }
  return item // segue mesmo assim; pode vir parcial
}

export async function fetchItemTransactions(itemId: string) {
  const item = await waitForItem(itemId)

  const accounts = await pluggyFetch(`/accounts?itemId=${itemId}`)
  const all: any[] = []

  // Saldo real das contas (o que o app deve mostrar como "saldo disponível").
  // Contas bancárias (BANK) somam ao saldo; cartão de crédito (CREDIT) é fatura/dívida,
  // reportado à parte para não inflar o saldo positivo.
  let bankBalance = 0
  let creditBalance = 0
  for (const account of accounts.results || []) {
    if (account.type === 'CREDIT') creditBalance += Number(account.balance) || 0
    else bankBalance += Number(account.balance) || 0
  }

  for (const account of accounts.results || []) {
    // /v2/transactions pagina por cursor: o campo "next" aponta para a próxima página.
    // Formatos observados: URL completa, query string ("?accountId=...&after=...") ou cursor puro.
    let path: string | null = `/v2/transactions?accountId=${account.id}`
    let guard = 0
    while (path && guard++ < 200) {
      const data: any = await pluggyFetch(path)
      all.push(...(data.results || []))
      const next = data.next ? String(data.next) : null
      if (!next) path = null
      else if (next.startsWith('http')) path = next.replace(PLUGGY_API, '')
      else if (next.startsWith('?')) path = `/v2/transactions${next}`
      else if (next.startsWith('/')) path = next
      else path = `/v2/transactions?accountId=${account.id}&cursor=${encodeURIComponent(next)}`
    }
  }

  return {
    transactions: all,
    item: item
      ? { id: item.id, status: item.status, connector: item.connector?.name || 'Banco' }
      : { id: itemId, status: 'UNKNOWN', connector: 'Banco' },
    balance: {
      bank: Number(bankBalance.toFixed(2)),
      credit: Number(creditBalance.toFixed(2)),
      accounts: (accounts.results || []).map((a: any) => ({
        name: a.name,
        type: a.type,
        subtype: a.subtype,
        balance: Number(a.balance) || 0,
      })),
    },
  }
}

// Força a Pluggy a re-sincronizar o item com o banco (dados frescos) antes de importar
export async function refreshItem(itemId: string) {
  try {
    await pluggyFetch(`/items/${itemId}`, { method: 'PATCH', body: JSON.stringify({}) })
  } catch {
    // se o refresh falhar, seguimos com os dados que já existem
  }
}

// Mapa categoryId da Pluggy -> nome traduzido em PT (ex.: "01010000" -> "Salário")
let cachedCategories: Map<string, string> | null = null

export async function getCategoryMap(): Promise<Map<string, string>> {
  if (cachedCategories) return cachedCategories
  try {
    const data = await pluggyFetch('/categories')
    cachedCategories = new Map(
      (data.results || []).map((c: any) => [String(c.id), c.descriptionTranslated || c.description])
    )
  } catch {
    cachedCategories = new Map()
  }
  return cachedCategories
}

// Converte transação da Pluggy para o formato usado pelo app (localStorage)
export function mapPluggyTransaction(tx: any, categories?: Map<string, string>) {
  const isExpense = tx.type === 'DEBIT'
  const categoryPt = (tx.categoryId && categories?.get(String(tx.categoryId))) || tx.category || 'Outros'
  return {
    external_id: tx.id,
    description: tx.description || tx.descriptionRaw || 'Transação importada',
    amount: Math.abs(Number(tx.amount) || 0),
    type: isExpense ? 'despesa' : 'receita',
    category: categoryPt,
    status: 'pago',
    notes: 'Importado via Open Finance (Pluggy)',
    is_recurring: false,
    date: String(tx.date).slice(0, 10),
    user_id: 'local-user',
  }
}
