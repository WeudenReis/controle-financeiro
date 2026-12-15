import { describe, expect, it } from 'vitest'
import type { Transaction } from '@/types/finance'
import { detectRecurrences } from '@/lib/domain/recurrence'
import { candidateGroups, recurringTotals, scheduleLabel } from './recurring-utils'

let n = 0
function tx(description: string, date: string, amount: number, over: Partial<Transaction> = {}): Transaction {
  n++
  return {
    id: `t${n}`, description, amount, type: 'despesa', category: 'Outros', date, status: 'pago', nature: 'comum', source: 'manual',
    notes: null, merchant: null, account_id: null, wallet_id: null, external_id: null, installment_number: null, installment_total: null,
    category_locked: false, nature_locked: false, is_recurring: false, created_at: date, updated_at: date, ...over,
  }
}

const TODAY = '2026-12-15'
const txs = [
  ...['2026-08-10', '2026-09-10', '2026-10-10', '2026-11-10', '2026-12-10'].map((d) => tx('Spotify', d, 21.9)),
  ...['2026-08-05', '2026-09-05', '2026-10-05', '2026-11-05', '2026-12-05'].map((d) => tx('Salário', d, 6000, { type: 'receita' })),
  tx('Padaria Central', '2026-11-03', 20),
  tx('Padaria Central', '2026-12-03', 25),
  tx('Livraria', '2026-12-04', 80),
]

describe('recurring-utils', () => {
  const recs = detectRecurrences(txs, [], TODAY)

  it('escreve a frequência em português', () => {
    const spotify = recs.find((r) => r.key === 'SPOTIFY')!
    expect(scheduleLabel(spotify)).toBe('Todo dia 10')
  })

  it('soma fixos e a parcela da renda recorrente', () => {
    const t = recurringTotals(recs)
    expect(t.fixed).toBeCloseTo(21.9, 2)
    expect(t.income).toBeCloseTo(6000, 2)
    expect(t.pctOfIncome).toBe(0)
  })

  it('sem renda detectada não há percentual', () => {
    expect(recurringTotals(recs.filter((r) => r.type === 'despesa')).pctOfIncome).toBeNull()
  })

  it('lista só o que ainda não é recorrente, com contagem e total', () => {
    const c = candidateGroups(txs, recs, [], TODAY)
    expect(c.map((x) => x.key)).toEqual(['PADARIA CENTRAL', 'LIVRARIA'])
    expect(c[0]).toMatchObject({ count: 2, total: 45 })
  })
})
