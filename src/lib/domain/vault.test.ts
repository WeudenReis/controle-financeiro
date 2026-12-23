import { describe, expect, it } from 'vitest'
import type { Transaction, Vault } from '@/types/finance'
import { makeTx } from './fixtures'
import { owedCents, vaultView } from './vault'

const guardou = (amount: number, date: string, id?: string) => makeTx({ id, description: 'Aplicação RDB', amount, date, type: 'despesa', nature: 'investimento' })
const tirou = (amount: number, date: string, id?: string) => makeTx({ id, description: 'Resgate RDB', amount, date, type: 'receita', nature: 'investimento' })
const aberto: Vault = { since: null, ok: [] }
const ver = (txs: Transaction[], saved: number, today: string, vault = aberto) => vaultView(txs, vault, saved, today)

describe('dias sem tirar', () => {
  it('conta desde a última retirada e guarda o recorde', () => {
    const txs = [guardou(500, '2026-10-01'), tirou(50, '2026-11-10'), tirou(20, '2026-11-15')]
    expect(ver(txs, 430, '2026-12-22')).toMatchObject({ days: 37, record: 40 })
    expect(ver(txs, 430, '2027-01-10')).toMatchObject({ days: 56, record: 56 })
  })

  it('retirada que era para acontecer não quebra a sequência', () => {
    const txs = [guardou(500, '2026-10-01'), tirou(50, '2026-12-20', 'netflix')]
    expect(ver(txs, 450, '2026-12-22')).toMatchObject({ days: 2, record: 80 })
    expect(ver(txs, 450, '2026-12-22', { since: null, ok: ['netflix'] })).toMatchObject({ days: 82, record: 82 })
  })

  it('caixinha vazia não faz recorde: recomeça quando ele guarda de novo', () => {
    const txs = [guardou(200, '2026-06-01'), tirou(200, '2026-06-05'), guardou(300, '2026-11-01'), tirou(50, '2026-11-11')]
    expect(ver(txs, 250, '2026-11-15')).toMatchObject({ days: 4, record: 10 })
    // esvaziou hoje: não há dias a contar
    expect(ver([guardou(200, '2026-06-01'), tirou(200, '2026-06-05')], 0, '2026-12-22')).toMatchObject({ days: 0, record: 4 })
  })

  it('já havia dinheiro antes do primeiro lançamento conhecido', () => {
    expect(ver([tirou(100, '2026-12-01')], 900, '2026-12-11')).toMatchObject({ days: 10 })
    expect(ver([], 900, '2026-12-11')).toMatchObject({ days: 0, record: 0, withdrawals: [] })
  })

  it('rendimento não faz a caixinha vazia contar dias; dinheiro antigo conta', () => {
    const txs = [guardou(200, '2026-06-01'), tirou(200, '2026-06-05'), guardou(3000, '2026-11-01')]
    expect(ver(txs, 3000, '2026-12-22')).toMatchObject({ days: 51, record: 51 })
    expect(ver(txs, 3045, '2026-12-22')).toMatchObject({ days: 51, record: 51 })
    expect(ver(txs, 6000, '2026-12-22')).toMatchObject({ days: 200, record: 200 })
    // sobrou só o rendimento: não está vazia, e os dias contam da última retirada
    expect(ver([guardou(5000, '2026-01-05'), tirou(5000, '2026-11-10')], 500, '2026-12-22')).toMatchObject({ days: 42 })
    // tirou tudo com o que rendeu
    expect(ver([guardou(200, '2026-06-01'), tirou(203, '2026-06-05')], 0, '2026-12-22')).toMatchObject({ days: 0, record: 4 })
  })

  it('banco que não diz quanto há guardado fica fora da contagem', () => {
    const txs = [guardou(1000, '2026-06-01'), { ...guardou(2000, '2026-11-01'), account_id: 'outro' }]
    expect(vaultView(txs, aberto, 1000, '2026-12-22', new Set(['outro']))).toMatchObject({ days: 204, record: 204 })
    // mas a retirada dele aparece na lista: é nela que se marca "era para tirar"
    const saiu = { ...tirou(200, '2026-12-10', 'x'), account_id: 'outro' }
    expect(vaultView([...txs, saiu], { since: '2026-12-01', ok: [] }, 1000, '2026-12-22', new Set(['outro']))).toMatchObject({ days: 204, owed: 200, withdrawals: [{ id: 'x' }] })
  })

  it('lista as retiradas da mais nova para a mais antiga', () => {
    const v = ver([guardou(500, '2026-10-01'), tirou(50, '2026-11-10', 'a'), tirou(20, '2026-11-15', 'b')], 430, '2026-12-22', { since: null, ok: ['a'] })
    expect(v.withdrawals.map((w) => [w.id, w.meant])).toEqual([['b', false], ['a', true]])
  })
})

describe('devolver', () => {
  const fechado = (since: string, ok: string[] = []): Vault => ({ since, ok })

  it('aberto não cobra nada; fechado cobra o que saiu depois', () => {
    const txs = [guardou(500, '2026-12-01'), tirou(80, '2026-12-05'), tirou(30, '2026-12-12')]
    expect(owedCents(txs, aberto, '2026-12-22')).toBe(0)
    expect(owedCents(txs, fechado('2026-12-01'), '2026-12-22')).toBe(11000)
    expect(owedCents(txs, fechado('2026-12-10'), '2026-12-22')).toBe(3000)
    expect(owedCents(txs, fechado('2026-12-10', [txs[2].id]), '2026-12-22')).toBe(0)
  })

  it('guardar depois devolve; guardar antes não perdoa a retirada', () => {
    const txs = [guardou(500, '2026-12-05'), tirou(200, '2026-12-08'), guardou(120, '2026-12-10')]
    expect(owedCents(txs, fechado('2026-12-01'), '2026-12-22')).toBe(8000)
    expect(owedCents([...txs, guardou(300, '2026-12-15')], fechado('2026-12-01'), '2026-12-22')).toBe(0)
    // só até o dia pedido
    expect(owedCents(txs, fechado('2026-12-01'), '2026-12-09')).toBe(20000)
  })

  it('tirar e guardar no mesmo dia não vira dívida, em qualquer ordem que o banco mande', () => {
    for (const [a, b] of [['1', '2'], ['2', '1']]) expect(owedCents([tirou(500, '2026-12-10', a), guardou(500, '2026-12-10', b)], fechado('2026-12-01'), '2026-12-22')).toBe(0)
  })
})
