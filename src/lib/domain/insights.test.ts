import { describe, expect, it } from 'vitest'
import type { Goal } from '@/types/finance'
import { buildFixture, FIXTURE_TODAY, makeTx } from './fixtures'
import { buildInsights } from './insights'
import { detectRecurrences } from './recurrence'

const T = FIXTURE_TODAY
const txs = buildFixture()
const recurrences = detectRecurrences(txs, [], T)
const meta = (p: Partial<Goal>): Goal => ({
  id: 'g1', name: 'Carro novo', target: 60000, deadline: '2027-12-15', icon: 'car', created_at: '2026-01-01T00:00:00Z', archived_at: null, contributions: [], ...p,
})
const run = (month: string, goals: Goal[] = []) => buildInsights({ txs, recurrences, goals, month, today: T })

describe('buildInsights', () => {
  it('sem dados suficientes: lista vazia, sem frase genérica', () => {
    expect(buildInsights({ txs: [], recurrences: [], goals: [], month: '2026-12', today: T })).toEqual([])
    expect(buildInsights({ txs, recurrences, goals: [], month: '2027-05', today: T })).toEqual([])
  })
  it('novembro: categoria que subiu, comprometimento, sobra e maior gasto, com números', () => {
    const lista = run('2026-11')
    const ids = lista.map((i) => i.id)
    expect(ids).toContain('categoria-subiu-Restaurantes')
    expect(ids).toContain('comprometido')
    expect(ids).toContain('maior-gasto')
    expect(ids).not.toContain('reajuste-NETFLIX.COM') // o reajuste só aconteceu em dezembro
    const cat = lista.find((i) => i.id === 'categoria-subiu-Restaurantes')!
    expect(cat.tone).toBe('atencao')
    expect(cat.text).toMatch(/Restaurantes soma R\$ \d/)
    expect(cat.amount).toBeGreaterThanOrEqual(50)
    const comp = lista.find((i) => i.id === 'comprometido')!
    expect(comp.text).toMatch(/\d+% do que você recebeu em novembro de 2026 já está comprometido com gastos fixos e parcelas/)
  })
  it('dezembro: ganho extra, parcelas, aumento do Netflix e projeção do mês corrente', () => {
    const lista = run('2026-12')
    const ids = lista.map((i) => i.id)
    expect(ids).toContain('ganho-extra')
    expect(ids).toContain('reajuste-NETFLIX.COM')
    expect(lista.find((i) => i.id === 'ganho-extra')!.amount).toBe(600)
    expect(lista.find((i) => i.id === 'reajuste-NETFLIX.COM')!.text).toContain('12,5%')
    // parcelas só terminam em 2027-03 (fora da janela de 2 meses)
    expect(ids).not.toContain('parcelas-terminando')
  })
  it('parcelas que terminam em até 2 meses liberam dinheiro', () => {
    const fim = [7, 8, 9, 10, 11].map((n) => makeTx({ description: `TV PARC ${n}/12`, amount: 200, type: 'despesa', date: `2026-${String(n).padStart(2, '0')}-10`, installment_number: n, installment_total: 12 }))
    const todas = [...txs, ...fim]
    const rec = detectRecurrences(todas, [], T)
    const lista = buildInsights({ txs: todas, recurrences: rec, goals: [], month: '2026-11', today: T })
    const p = lista.find((i) => i.id === 'parcelas-terminando')!
    expect(p.tone).toBe('bom')
    expect(p.amount).toBe(200)
    expect(p.text).toContain('R$ 200,00 por mês')
    expect(p.text).toContain('dez/2026')
  })
  it('metas: atrasada e no ritmo', () => {
    const atrasada = run('2026-11', [meta({ deadline: '2026-10-01', contributions: [{ id: 'a', goal_id: 'g1', amount: 1000, date: '2026-05-01', note: null }] })])
    const a = atrasada.find((i) => i.id === 'meta-atrasada-g1')!
    expect(a.tone).toBe('atencao')
    expect(a.text).toContain('R$ 59.000,00')
    const foraDoRitmo = run('2026-11', [meta({})])
    expect(foraDoRitmo.find((i) => i.id === 'meta-atrasada-g1')!.text).toMatch(/por mês/)
    const noRitmo = run('2026-11', [meta({ target: 5000, contributions: [{ id: 'a', goal_id: 'g1', amount: 4000, date: '2026-05-01', note: null }] })])
    expect(noRitmo.find((i) => i.id === 'meta-no-ritmo-g1')!.tone).toBe('bom')
  })
  it('mês no vermelho avisa', () => {
    const so = [makeTx({ description: 'Gasto', amount: 900, type: 'despesa', date: '2026-11-04' }), makeTx({ description: 'Renda', amount: 300, type: 'receita', date: '2026-11-03' })]
    const lista = buildInsights({ txs: so, recurrences: [], goals: [], month: '2026-11', today: T })
    expect(lista.find((i) => i.id === 'sobra-negativa')).toMatchObject({ tone: 'atencao', amount: 600 })
  })
  it('no máximo 8, atenção primeiro, sem travessão, sem exclamação', () => {
    for (const month of ['2026-06', '2026-08', '2026-10', '2026-11', '2026-12']) {
      const lista = run(month, [meta({}), meta({ id: 'g2', name: 'Apartamento', deadline: '2026-09-01' })])
      expect(lista.length).toBeLessThanOrEqual(8)
      const tons = lista.map((i) => (i.tone === 'atencao' ? 0 : 1))
      expect(tons).toEqual([...tons].sort())
      for (const i of lista) {
        expect(`${i.title} ${i.text}`).not.toMatch(/[—–!]/)
        expect(i.text.length).toBeGreaterThan(10)
      }
    }
  })
})
