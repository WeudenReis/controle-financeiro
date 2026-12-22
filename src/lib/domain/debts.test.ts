import { describe, expect, it } from 'vitest'
import type { Debt } from '@/types/finance'
import { debtProgress, debtsTotal } from './debts'

const debt = (total: number, monthly: number | null, pays: Array<[number, string]> = []): Debt => ({
  id: 'd', name: 'Ana', total, monthly, note: null, created_at: '2026-12-01T00:00:00Z',
  payments: pays.map(([amount, date], i) => ({ id: String(i), debt_id: 'd', amount, date, note: null, transaction_id: null })),
})

describe('debtProgress', () => {
  it('soma o que foi pago sem erro de centavo', () => {
    const p = debtProgress(debt(100.3, null, [[0.1, '2026-10-01'], [0.2, '2026-11-01']]), '2026-12-22')
    expect(p).toMatchObject({ paid: 0.3, remaining: 100, done: false, next: null, endMonth: null })
  })
  it('sem pagar neste mês, o mês atual conta', () => {
    expect(debtProgress(debt(1000, 200), '2026-12-22')).toMatchObject({ next: 200, endMonth: '2027-04' })
  })
  it('já pagou neste mês: o próximo é no mês que vem, e a última parcela pode ser menor', () => {
    expect(debtProgress(debt(1000, 200, [[150, '2026-12-22']]), '2026-12-22')).toMatchObject({ remaining: 850, endMonth: '2027-05' })
    expect(debtProgress(debt(1000, 200, [[900, '2026-11-02']]), '2026-12-22')).toMatchObject({ next: 100, endMonth: '2026-12' })
  })
  it('quase quitada não mostra 100%; paga a mais fica quitada', () => {
    expect(debtProgress(debt(1000, null, [[999.99, '2026-12-01']]), '2026-12-22')).toMatchObject({ pct: 99, done: false })
    expect(debtProgress(debt(100, 50, [[120, '2026-12-01']]), '2026-12-22')).toMatchObject({ pct: 100, done: true, remaining: 0, next: null, endMonth: null })
  })
  it('junta todas', () => {
    expect(debtsTotal([debt(100, null, [[40, '2026-12-01']]), debt(50, null)])).toEqual({ paid: 40, remaining: 110 })
  })
})
