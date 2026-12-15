import { describe, expect, it } from 'vitest'
import type { Wallet } from '@/types/finance'
import { makeTx } from './fixtures'
import { walletReminders, weekStart } from './wallets'

// 2026-12-15 é terça-feira; a semana começa na segunda, 2026-12-14
const TODAY = '2026-12-15'
const caju: Wallet = { id: 'w1', name: 'Caju', balance: 100, created_at: '2026-11-01T12:00:00.000Z' }

const income = (date: string, amount = 240) =>
  makeTx({ description: 'Comissão Caju', amount, type: 'receita', date, category: 'Comissão', wallet_id: 'w1', source: 'manual' })
const checkin = (date: string) => makeTx({ description: 'Gastos no Caju', amount: 50, type: 'despesa', date, wallet_id: 'w1', source: 'manual' })

describe('weekStart', () => {
  it('segunda a domingo', () => {
    expect(weekStart('2026-12-14')).toBe('2026-12-14')
    expect(weekStart('2026-12-15')).toBe('2026-12-14')
    expect(weekStart('2026-12-20')).toBe('2026-12-14')
    expect(weekStart('2026-12-21')).toBe('2026-12-21')
  })
})

describe('walletReminders', () => {
  it('lembra da comissão quando a última receita foi na semana passada', () => {
    const r = walletReminders([income('2026-12-08'), checkin('2026-12-14')], [caju], TODAY)
    expect(r).toHaveLength(1)
    expect(r[0].commissionDue).toBe(true)
    expect(r[0].last).toEqual({ amount: 240, category: 'Comissão', description: 'Comissão Caju' })
  })

  it('some quando a comissão da semana já foi registrada', () => {
    expect(walletReminders([income('2026-12-08'), income('2026-12-14'), checkin('2026-12-14')], [caju], TODAY)).toEqual([])
  })

  it('segunda-feira de manhã conta como semana nova', () => {
    expect(walletReminders([income('2026-12-13'), checkin('2026-12-14')], [caju], '2026-12-14')[0].commissionDue).toBe(true)
  })

  it('usa o último valor recebido, mesmo fora de ordem', () => {
    const r = walletReminders([income('2026-12-01', 200), income('2026-12-08', 260)], [caju], TODAY)
    expect(r[0].last.amount).toBe(260)
  })

  it('não lembra quando a última receita tem mais de 35 dias', () => {
    expect(walletReminders([income('2026-11-01')], [caju], TODAY)).toEqual([])
  })

  it('carteira sem receita não lembra', () => {
    expect(walletReminders([], [caju], TODAY)).toEqual([])
  })

  it('"Entrada no Caju" (saldo informado) não conta como comissão', () => {
    const entrada = makeTx({ description: 'Entrada no Caju', amount: 10, type: 'receita', date: '2026-12-14', wallet_id: 'w1', source: 'manual' })
    expect(walletReminders([income('2026-12-08'), entrada, checkin('2026-12-14')], [caju], TODAY)[0].commissionDue).toBe(true)
  })

  it('comissão registrada mas saldo parado há mais de 7 dias: só o saldo', () => {
    const r = walletReminders([income('2026-12-14'), checkin('2026-12-05')], [caju], TODAY)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ commissionDue: false, balanceStale: true })
  })

  it('sem nenhum saldo informado, vale a data de criação da carteira', () => {
    expect(walletReminders([income('2026-12-14')], [caju], TODAY)[0].balanceStale).toBe(true)
    expect(walletReminders([income('2026-12-14')], [{ ...caju, created_at: '2026-12-12T12:00:00.000Z' }], TODAY)).toEqual([])
  })

  it('lançamento agendado não conta', () => {
    const futuro = { ...income('2026-12-14'), status: 'agendado' as const }
    expect(walletReminders([income('2026-12-08'), futuro, checkin('2026-12-14')], [caju], TODAY)[0].commissionDue).toBe(true)
  })
})
