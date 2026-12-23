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

const cents = (t: Transaction) => (t.type === 'despesa' ? toCents(t.amount) : -toCents(t.amount))
const moves = (txs: Transaction[]) => txs.filter((t) => t.nature === 'investimento' && t.status !== 'agendado').sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))

// O banco não diz a ordem dentro do dia: o que conta é como o dia terminou.
function byDay(list: Transaction[], meant: ReadonlySet<string>) {
  const days = new Map<string, { date: string; net: number; broke: boolean }>()
  for (const t of list) {
    const d = days.get(t.date) ?? { date: t.date, net: 0, broke: false }
    d.net += cents(t)
    d.broke ||= t.type === 'receita' && !meant.has(t.id)
    days.set(t.date, d)
  }
  return Array.from(days.values())
}

// Quanto falta para o cofre voltar ao maior valor que já teve desde que foi fechado (centavos).
export function owedCents(txs: Transaction[], vault: Vault, until: string): number {
  const { since } = vault
  if (!since) return 0
  const meant = new Set(vault.ok)
  let level = 0
  let peak = 0
  for (const d of byDay(moves(txs).filter((t) => t.date > since && t.date <= until && !meant.has(t.id)), meant)) {
    level += d.net
    peak = Math.max(peak, level)
  }
  return peak - level
}

// O que os lançamentos não explicam é rendimento, se for pouco perto do que passou por ali, ou dinheiro mais antigo que eles.
const YIELD = 0.15

function before(days: Array<{ net: number }>, saved: number): number {
  let run = 0
  let low = 0
  let high = 0
  for (const d of days) {
    run += d.net
    low = Math.min(low, run)
    high = Math.max(high, run)
  }
  // para nunca ter saído mais do que havia
  const need = -low
  const rest = saved - run - need
  return need + (rest > (high - low) * YIELD ? rest : 0)
}

// `saved` = quanto há guardado hoje, em reais. Com ele dá para refazer o caminho e saber quando a caixinha esvaziou.
// `unknown` = contas de banco que não diz quanto há guardado: fora da contagem de dias.
export function vaultView(txs: Transaction[], vault: Vault, saved: number, today: string, unknown: ReadonlySet<string> = new Set()): VaultView {
  const list = moves(txs).filter((t) => t.date <= today)
  const meant = new Set(vault.ok)
  const path = byDay(list.filter((t) => !(t.account_id && unknown.has(t.account_id))), meant)
  let level = before(path, toCents(saved))
  let start: string | null = level >= EMPTY && path.length > 0 ? path[0].date : null
  let record = 0
  for (const d of path) {
    if (d.broke && start) record = Math.max(record, diffDays(start, d.date))
    level += d.net
    if (level < EMPTY) start = null
    else if (d.broke || !start) start = d.date
  }
  // o que há hoje é do banco, não da conta acima: se há dinheiro, os dias contam desde o último movimento
  if (!start && toCents(saved) >= EMPTY && path.length > 0) start = path[path.length - 1].date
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
