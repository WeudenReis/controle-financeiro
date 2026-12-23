// Cofre da caixinha: há quantos dias nada sai, o recorde e o que falta devolver. Função pura.
import type { Transaction, Vault } from '@/types/finance'
import { diffDays } from './dates'
import { fromCents, toCents } from './money'

export interface Withdrawal {
  id: string
  date: string
  amount: number
  // já era para tirar: não quebra a sequência nem vira devolução
  meant: boolean
}

export interface VaultView {
  closed: boolean
  since: string | null
  // dias desde a última retirada que não era para acontecer
  days: number
  record: number
  owed: number
  // da mais nova para a mais antiga
  withdrawals: Withdrawal[]
}

// abaixo disso a caixinha está vazia: passar dias sem tirar o que não existe não conta
const EMPTY = 1000

const moves = (txs: Transaction[]) =>
  txs.filter((t) => t.nature === 'investimento' && t.status !== 'agendado').sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))

// Quanto falta para o cofre voltar ao maior valor que já teve desde que foi fechado (centavos).
export function owedCents(txs: Transaction[], vault: Vault, until: string): number {
  if (!vault.since) return 0
  const meant = new Set(vault.ok)
  let level = 0
  let peak = 0
  for (const t of moves(txs)) {
    if (t.date <= vault.since || t.date > until || meant.has(t.id)) continue
    level += t.type === 'despesa' ? toCents(t.amount) : -toCents(t.amount)
    peak = Math.max(peak, level)
  }
  return peak - level
}

// `saved` = quanto há guardado hoje, em reais. Com ele dá para refazer o caminho e saber quando a caixinha esvaziou.
export function vaultView(txs: Transaction[], vault: Vault, saved: number, today: string): VaultView {
  const list = moves(txs).filter((t) => t.date <= today)
  const meant = new Set(vault.ok)
  const delta = (t: Transaction) => (t.type === 'despesa' ? toCents(t.amount) : -toCents(t.amount))
  let level = toCents(saved) - list.reduce((s, t) => s + delta(t), 0)
  let start: string | null = level >= EMPTY && list.length > 0 ? list[0].date : null
  let record = 0
  for (const t of list) {
    const broke = t.type === 'receita' && !meant.has(t.id)
    if (broke && start) record = Math.max(record, diffDays(start, t.date))
    level += delta(t)
    if (level < EMPTY) start = null
    else if (broke || !start) start = t.date
  }
  const days = start ? diffDays(start, today) : 0
  return {
    closed: vault.since !== null,
    since: vault.since,
    days,
    record: Math.max(record, days),
    owed: fromCents(owedCents(txs, vault, today)),
    withdrawals: list
      .filter((t) => t.type === 'receita')
      .reverse()
      .map((t) => ({ id: t.id, date: t.date, amount: t.amount, meant: meant.has(t.id) })),
  }
}
