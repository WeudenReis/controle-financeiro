// Contas pequenas da tela Recorrentes: texto de frequência, totais do topo e grupos que ainda não são recorrentes.
// A detecção em si é do domínio (detectRecurrences); aqui só se organiza o que a tela mostra.
import type { RecurrenceOverride, Transaction, TransactionType } from '@/types/finance'
import { monthName } from '@/lib/client/format'
import { addMonthsToDate, monthKey } from '@/lib/domain/dates'
import { fromCents, toCents } from '@/lib/domain/money'
import { normalizeDescription, stripNoise } from '@/lib/domain/normalize'
import type { Recurrence } from '@/lib/domain/types'

export function scheduleLabel(r: Recurrence): string {
  if (r.frequency === 'semanal') return 'Toda semana'
  if (r.frequency === 'anual') return `Todo ano em ${monthName(r.lastDate.slice(0, 7))}`
  return r.dayOfMonth ? `Todo dia ${r.dayOfMonth}` : 'Todo mês'
}

export interface RecurringTotals {
  fixed: number
  installments: number
  income: number
  // (fixos + parcelas) / renda recorrente, em %; null sem renda detectada
  pctOfIncome: number | null
}

export function recurringTotals(recs: Recurrence[]): RecurringTotals {
  let fixed = 0
  let installments = 0
  let income = 0
  for (const r of recs) {
    if (r.status !== 'ativa') continue
    const c = toCents(r.monthlyAmount)
    if (r.type === 'receita') {
      if (r.kind !== 'parcelado') income += c
    } else if (r.kind === 'parcelado') installments += c
    else fixed += c
  }
  return {
    fixed: fromCents(fixed),
    installments: fromCents(installments),
    income: fromCents(income),
    pctOfIncome: income > 0 ? Math.round(((fixed + installments) / income) * 100) : null,
  }
}

export interface Candidate {
  key: string
  type: TransactionType
  name: string
  count: number
  total: number
  lastDate: string
}

// Grupos de lançamentos dos últimos 3 meses que NÃO são recorrentes hoje (nem detectados, nem encerrados).
export function candidateGroups(txs: Transaction[], recs: Recurrence[], overrides: RecurrenceOverride[], today: string): Candidate[] {
  const since = addMonthsToDate(today, -3)
  const known = new Set(recs.map((r) => `${r.type}|${r.key}`))
  const sim = new Set(overrides.filter((o) => o.decision === 'sim').map((o) => o.key))
  const groups = new Map<string, { key: string; type: TransactionType; names: Map<string, number>; count: number; cents: number; lastDate: string }>()
  for (const t of txs) {
    if (t.nature !== 'comum' || t.status === 'agendado' || t.date < since || t.date > today) continue
    if ((t.installment_total ?? 0) > 1) continue
    const key = normalizeDescription(t.description, t.merchant)
    if (known.has(`${t.type}|${key}`) || sim.has(key)) continue
    const gk = `${t.type}|${key}`
    let g = groups.get(gk)
    if (!g) {
      g = { key, type: t.type, names: new Map(), count: 0, cents: 0, lastDate: t.date }
      groups.set(gk, g)
    }
    const nm = stripNoise(t.merchant?.trim() || t.description) || key
    g.names.set(nm, (g.names.get(nm) ?? 0) + 1)
    g.count++
    g.cents += toCents(t.amount)
    if (t.date > g.lastDate) g.lastDate = t.date
  }
  return Array.from(groups.values())
    .map((g) => ({
      key: g.key,
      type: g.type,
      name: Array.from(g.names.entries()).sort((a, b) => b[1] - a[1])[0][0],
      count: g.count,
      total: fromCents(g.cents),
      lastDate: g.lastDate,
    }))
    .sort((a, b) => b.count - a.count || b.total - a.total || a.key.localeCompare(b.key))
}

export const sameMonth = (a: string, b: string) => monthKey(a) === monthKey(b)
