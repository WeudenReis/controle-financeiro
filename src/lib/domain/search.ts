// Busca de lançamentos por nome, categoria, observação, valor ou data, tudo na mesma caixa:
//   "mercado"   "45,90"   "12/12"   "12/12/2026"   "mercado 12/12"
import type { Transaction } from '@/types/finance'
import { toCents } from './money'
import { fold } from './normalize'

type Searchable = Pick<Transaction, 'description' | 'merchant' | 'category' | 'notes' | 'amount' | 'date'>

type Term = { kind: 'day'; mmdd: string; year: string | null } | { kind: 'text'; text: string; cents: number | null }

export interface ParsedQuery {
  terms: Term[]
  // tem data escrita: a busca não deve ficar presa ao mês escolhido
  hasDate: boolean
}

const DAY = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/
const MONEY = /^(?:r\$)?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/i

export function parseQuery(query: string): ParsedQuery {
  const terms: Term[] = []
  for (const raw of query.trim().split(/\s+/).filter(Boolean)) {
    const day = DAY.exec(raw)
    if (day && Number(day[1]) >= 1 && Number(day[1]) <= 31 && Number(day[2]) >= 1 && Number(day[2]) <= 12) {
      const year = day[3] ? (day[3].length === 2 ? `20${day[3]}` : day[3]) : null
      terms.push({ kind: 'day', mmdd: `${day[2].padStart(2, '0')}-${day[1].padStart(2, '0')}`, year })
      continue
    }
    if (/^r\$$/i.test(raw)) continue
    const money = MONEY.exec(raw)
    const cents = money ? Number(money[1].replace(/\./g, '')) * 100 + Number((money[2] ?? '').padEnd(2, '0') || 0) : null
    terms.push({ kind: 'text', text: fold(raw), cents })
  }
  return { terms, hasDate: terms.some((t) => t.kind === 'day') }
}

// Todos os pedaços precisam bater.
export function matchesQuery(tx: Searchable, q: ParsedQuery): boolean {
  if (q.terms.length === 0) return true
  const text = fold(`${tx.description} ${tx.merchant ?? ''} ${tx.category} ${tx.notes ?? ''}`)
  const cents = toCents(tx.amount)
  return q.terms.every((t) => {
    if (t.kind === 'day') return tx.date.slice(5) === t.mmdd && (t.year === null || tx.date.startsWith(t.year))
    if (text.includes(t.text)) return true
    // "45" acha R$ 45,xx; "45,90" só o valor exato
    return t.cents !== null && (t.text.includes(',') ? cents === t.cents : Math.floor(cents / 100) * 100 === t.cents)
  })
}

export interface Period {
  from: string | null
  to: string | null
}

export function inPeriod(date: string, p: Period): boolean {
  return (!p.from || date >= p.from) && (!p.to || date <= p.to)
}
