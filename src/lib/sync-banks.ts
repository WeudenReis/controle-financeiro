'use client'

import {
  getLocalBanks,
  getLocalTransactions,
  saveLocalTransactions,
  upsertLocalBank,
} from '@/lib/local-data'

export type SyncResult = {
  imported: number
  reconnect: string[] // nomes dos bancos com consentimento expirado
  errors: string[]
}

// Importa transações + saldo real de um banco (itemId), mesclando no localStorage sem duplicar.
// refresh=true pede à Pluggy dados frescos do banco antes de importar (mais lento).
export async function importItem(itemId: string, opts: { refresh?: boolean } = {}): Promise<number> {
  const res = await fetch('/api/open-finance/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId, refresh: opts.refresh || false }),
  })
  const data = await res.json()

  if (res.status === 409 && data.needsReconnection) {
    upsertLocalBank({ itemId, status: 'reconnect' })
    const err: any = new Error(data.error)
    err.needsReconnection = true
    throw err
  }
  if (!res.ok) throw new Error(data.error || 'Erro ao importar transações.')

  const current = getLocalTransactions()
  const known = new Set(current.map((t: any) => t.external_id).filter(Boolean))
  const fresh = (data.transactions || [])
    .filter((t: any) => !known.has(t.external_id))
    .map((t: any) => ({
      id: `${Date.now()}-${Math.floor(Math.random() * 100000)}-${t.external_id}`,
      created_at: new Date().toISOString(),
      ...t,
    }))

  if (fresh.length) saveLocalTransactions([...fresh, ...current])

  // Preserva o nome real do banco (ex.: "Banco do Brasil" da config/widget) — NÃO
  // sobrescreve com o nome do conector ("MeuPluggy"), senão os cartões perdem a marca.
  const existing = getLocalBanks().find(b => b.itemId === itemId)
  const name = existing?.name || data.item?.connector || undefined

  // Guarda o saldo REAL das contas (o que a home mostra como "saldo disponível")
  upsertLocalBank({
    itemId,
    name,
    status: 'ok',
    lastSync: new Date().toISOString(),
    balance: data.balance?.bank ?? null,
    creditBalance: data.balance?.credit ?? 0,
    accounts: data.balance?.accounts || [],
  })

  return fresh.length
}

// Sincroniza todos os bancos conectados. Silencioso por padrão (para auto-sync).
export async function syncAllBanks(opts: { refresh?: boolean } = {}): Promise<SyncResult> {
  const banks = getLocalBanks()
  const result: SyncResult = { imported: 0, reconnect: [], errors: [] }

  for (const bank of banks) {
    try {
      result.imported += await importItem(bank.itemId, opts)
    } catch (e: any) {
      if (e?.needsReconnection) result.reconnect.push(bank.name || 'Banco')
      else result.errors.push(`${bank.name || 'Banco'}: ${e.message}`)
    }
  }

  return result
}
