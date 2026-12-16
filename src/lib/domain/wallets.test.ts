import { describe, expect, it } from 'vitest'
import type { Wallet } from '@/types/finance'
import { makeTx } from './fixtures'
import { incomeTemplate, missingIncomeWeeks, moneyBefore, moneyPlaces, openInvoices, planCheckin, walletReminders, weekStart } from './wallets'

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
    expect(r[0].last!.amount).toBe(260)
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

describe('o que entrou na carteira', () => {
  it('primeira vez: as semanas do mês até hoje, sem data futura nem de outro mês', () => {
    expect(missingIncomeWeeks([], caju, TODAY)).toEqual([
      { start: '2026-11-30', end: '2026-12-06', date: '2026-12-04' },
      { start: '2026-12-07', end: '2026-12-13', date: '2026-12-11' },
      { start: '2026-12-14', end: '2026-12-20', date: '2026-12-15' },
    ])
    // mês que começa no sábado: a sexta da primeira semana é do mês anterior
    expect(missingIncomeWeeks([], caju, '2026-08-04')[0]).toEqual({ start: '2026-07-27', end: '2026-08-02', date: '2026-08-01' })
  })
  it('depois: só as semanas desde a última, no mesmo dia da semana', () => {
    expect(missingIncomeWeeks([income('2026-12-02')], caju, TODAY).map((w) => w.date)).toEqual(['2026-12-09', '2026-12-15'])
    expect(missingIncomeWeeks([income('2026-12-14')], caju, TODAY)).toEqual([])
  })
  it('Caju começa como comissão; depois repete a última', () => {
    expect(incomeTemplate([], caju)).toEqual({ description: 'Comissão Caju', category: 'Comissão', amount: null })
    expect(incomeTemplate([income('2026-12-08', 255)], caju).amount).toBe(255)
    expect(incomeTemplate([], { ...caju, name: 'Dinheiro' }).category).toBe('Renda extra')
  })
  it('a conta: entrou 480, sobrou 19,78, gastou o resto', () => {
    expect(planCheckin({ current: 1978, received: 48000, now: 1978, untouched: true })).toEqual({ opening: 0, spent: 46022, extra: 0 })
    // já tinha mais do que entrou agora: a diferença é de antes
    expect(planCheckin({ current: 30000, received: 24000, now: 30000, untouched: true })).toEqual({ opening: 6000, spent: 0, extra: 0 })
    expect(planCheckin({ current: 1978, received: 24000, now: 9500, untouched: false })).toEqual({ opening: null, spent: 16478, extra: 0 })
    expect(planCheckin({ current: 1978, received: 0, now: 5000, untouched: false })).toEqual({ opening: null, spent: 0, extra: 3022 })
  })
  it('carteira nova só com a sobra pede o que entrou; antiga e vazia não incomoda', () => {
    const nova = { ...caju, created_at: '2026-12-15T19:17:00.000Z' }
    expect(walletReminders([], [nova], TODAY)).toEqual([{ wallet: nova, commissionDue: true, balanceStale: false, last: null }])
    expect(walletReminders([], [caju], TODAY)).toEqual([])
  })
})

describe('onde está o dinheiro', () => {
  const conta = (id: string, item_id: string, bank_name: string, balance: number, type: 'BANK' | 'CREDIT' = 'BANK') => ({ id, item_id, external_id: id, bank_name, name: 'Conta', type, subtype: null, number: null, balance, credit_limit: null, updated_at: '' })
  it('contas, caixinha e carteira, do maior para o menor; cartão e zerado ficam fora', () => {
    const banco = (item_id: string, name: string, invested: number | null) => ({ item_id, name, connector_name: null, status: 'ok' as const, last_sync_at: null, last_error: null, invested, created_at: '' })
    const r = moneyPlaces({
      accounts: [conta('a', 'nu', 'Nubank', 0), conta('b', 'bb', 'Banco do Brasil', 50.1), conta('c', 'nu', 'Nubank', 900, 'CREDIT')],
      banks: [banco('nu', 'Nubank', 100.2), banco('bb', 'Banco do Brasil', null)],
      wallets: [{ ...caju, balance: 20 }],
    })
    expect(r.places.map((p) => [p.label, p.amount])).toEqual([['Caixinha do Nubank', 100.2], ['Banco do Brasil', 50.1], ['Caju', 20]])
    expect(r.total).toBe(170.3)
  })
  it('o que já tinha antes do mês mais a sobra dá o saldo de hoje', () => {
    const accounts = [conta('a', 'bb', 'Banco do Brasil', 130), conta('c', 'nu', 'Nubank', 270, 'CREDIT')]
    const transactions = [
      makeTx({ description: 'Salário', amount: 500, type: 'receita', date: '2026-12-04', account_id: 'a' }),
      makeTx({ description: 'Fatura', amount: 190, type: 'despesa', date: '2026-12-04', nature: 'fatura', account_id: 'a' }),
      makeTx({ description: 'Mercado', amount: 200, type: 'despesa', date: '2026-12-05', account_id: 'a' }),
      makeTx({ description: 'Compra no cartão', amount: 99, type: 'despesa', date: '2026-12-05', account_id: 'c' }),
      makeTx({ description: 'Aplicação', amount: 10, type: 'despesa', date: '2026-12-05', nature: 'investimento', account_id: 'a' }),
      makeTx({ description: 'Mês passado', amount: 70, type: 'despesa', date: '2026-11-05', account_id: 'a' }),
    ]
    // 130 na conta + 50 na caixinha = 180; no mês entraram 500 e saíram 390
    expect(moneyBefore({ accounts, transactions }, 180, '2026-12')).toBe(70)
    expect(openInvoices(accounts)).toBe(270)
  })
})
