import { describe, expect, it } from 'vitest'
import type { Goal, GoalContribution } from '@/types/finance'
import { goalProgress, goalsPlan } from './goals'

const T = '2026-12-15'
const aporte = (amount: number, date: string): GoalContribution => ({ id: `${date}-${amount}`, goal_id: 'g', amount, date, note: null })
const meta = (p: Partial<Goal>): Goal => ({
  id: 'g', name: 'Carro novo', target: 60000, deadline: null, icon: 'car', created_at: '2026-01-01T00:00:00Z', archived_at: null, contributions: [], ...p,
})

describe('goalProgress', () => {
  it('sem prazo: quanto falta e data prevista no ritmo da sobra', () => {
    const p = goalProgress(meta({ contributions: [aporte(10000, '2026-06-10')] }), 2500, T)
    expect(p).toMatchObject({ saved: 10000, remaining: 50000, pct: 16.7, done: false, monthsToDeadline: null, requiredPerMonth: null, onTrack: null, overdue: false })
    expect(p.projectedDate).toBe('2028-08') // 20 meses de 2.500 a partir de dez/2026
  })
  it('com prazo: quanto guardar por mês e se está no ritmo', () => {
    const g = meta({ deadline: '2027-12-15', contributions: [aporte(12000, '2026-10-10')] })
    const p = goalProgress(g, 4000, T)
    expect(p.monthsToDeadline).toBe(12)
    expect(p.requiredPerMonth).toBe(4000)
    expect(p.onTrack).toBe(true) // 12 meses x 4.000 = 48.000
    expect(goalProgress(g, 3000, T).onTrack).toBe(false)
    expect(goalProgress(g, 0, T)).toMatchObject({ projectedDate: null, onTrack: false })
  })
  it('média real dos aportes dos últimos 3 meses; retirada abate', () => {
    const g = meta({ contributions: [aporte(900, '2026-12-01'), aporte(600, '2026-11-10'), aporte(300, '2026-10-10'), aporte(5000, '2026-08-10'), aporte(-100, '2026-12-02')] })
    expect(goalProgress(g, 0, T).averageContribution).toBe(566.67) // (800 + 600 + 300) / 3
    expect(goalProgress(g, 0, T).saved).toBe(6700)
  })
  it('concluída, saldo nunca negativo e prazo vencido', () => {
    expect(goalProgress(meta({ target: 1000, contributions: [aporte(1200, '2026-10-01')] }), 0, T)).toMatchObject({ done: true, pct: 100, remaining: 0, projectedDate: null })
    expect(goalProgress(meta({ contributions: [aporte(-50, '2026-10-01')] }), 0, T).saved).toBe(0)
    const atrasada = goalProgress(meta({ deadline: '2026-11-30', contributions: [aporte(1000, '2026-06-01')] }), 3000, T)
    expect(atrasada).toMatchObject({ overdue: true, onTrack: false, monthsToDeadline: 0 })
    expect(goalProgress(meta({ deadline: '2026-11-30', target: 500, contributions: [aporte(500, '2026-06-01')] }), 0, T).overdue).toBe(false)
  })
})

describe('goalsPlan', () => {
  it('soma o que os prazos pedem e compara com a sobra', () => {
    const a = meta({ id: 'a', name: 'Carro', target: 24000, deadline: '2027-12-15' }) // 2.000/mês
    const b = meta({ id: 'b', name: 'Apartamento', target: 120000 }) // sem prazo
    const c = meta({ id: 'c', name: 'Viagem', target: 6000, deadline: '2027-06-15' }) // 6 meses = 1.000/mês
    const arquivada = meta({ id: 'd', archived_at: '2026-10-01T00:00:00Z', deadline: '2027-01-15' })
    const feita = meta({ id: 'e', target: 100, contributions: [aporte(100, '2026-09-01')], deadline: '2027-01-15' })
    const plano = goalsPlan([a, b, c, arquivada, feita], 2500, T)
    expect(plano.items.map((i) => i.id)).toEqual(['a', 'b', 'c'])
    expect(plano.items[0].name).toBe('Carro')
    expect(plano.totalRequiredPerMonth).toBe(3000)
    expect(plano.gap).toBe(500)
    expect(plano.feasible).toBe(false)
    expect(goalsPlan([a, b, c], 3000, T)).toMatchObject({ feasible: true, gap: 0 })
    expect(goalsPlan([], 100, T)).toMatchObject({ totalRequiredPerMonth: 0, feasible: true, items: [] })
  })
})
