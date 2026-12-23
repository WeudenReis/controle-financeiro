import { describe, expect, it } from 'vitest'
import type { PlanItem, Snapshot, Transaction } from '@/types/finance'
import { dailySpend } from '@/lib/domain/daily'
import { widgetData } from './data'
import { widgetSize } from './size'

const item = (id: string, over: Partial<PlanItem>): PlanItem => ({ id, kind: 'conta', name: id, amount: 100, moment: 'salario', match: [id.toUpperCase()], match_amount: null, varies: false, from_month: '2026-01', until_month: null, debt_id: null, ...over })
const tx = (id: string, description: string, amount: number, date: string, type: 'receita' | 'despesa' = 'despesa') =>
  ({ id, description, merchant: null, amount, type, category: 'Outros', date, status: 'pago', nature: 'comum', source: 'banco', account_id: 'c1', wallet_id: null, created_at: `${date}T12:00:00.000Z` }) as unknown as Transaction

const snap = (items: PlanItem[], transactions: Transaction[] = []): Snapshot =>
  ({
    transactions,
    accounts: [{ id: 'c1', item_id: 'b1', external_id: 'x', bank_name: 'Nubank', name: 'Conta', type: 'BANK', subtype: 'CHECKING_ACCOUNT', number: null, balance: 732.4, credit_limit: null, updated_at: '2026-12-22T00:00:00.000Z' }],
    banks: [{ item_id: 'b1', name: 'Nubank', connector_name: 'Nubank', status: 'ok', last_sync_at: null, read_at: null, next_read_at: null, last_error: null, invested: 3100, created_at: '2026-01-01T00:00:00.000Z' }],
    wallets: [{ id: 'w1', name: 'Caju', balance: 54.3, created_at: '2026-01-01T00:00:00.000Z' }],
    debts: [],
    plan: { items, links: [], marks: [] },
  }) as unknown as Snapshot

const ITEMS = [item('salario', { kind: 'entrada', amount: 2400 }), item('aluguel', { amount: 600 }), item('luz', { amount: 150 }), item('streaming', { moment: 'comissao', amount: 29.9 }), item('guardar', { kind: 'reserva', amount: 200 })]

describe('dados do widget', () => {
  it('mostra os mesmos saldos do Início: conta, guardado e carteira separados', () => {
    expect(widgetData(snap([]), '2026-12-22')).toMatchObject({ account: 732.4, saved: 3100, wallets: [{ label: 'Caju', amount: 54.3 }], sides: [], bills: [] })
  })

  it('o que já foi pago dá lugar ao próximo recebimento', () => {
    const pagos = [tx('1', 'Aluguel', 600, '2026-12-05'), tx('2', 'Luz', 150, '2026-12-05')]
    const d = widgetData(snap(ITEMS, pagos), '2026-12-22')
    expect(d.sides.map((s) => [s.moment, s.payday, s.toPay])).toEqual([
      ['comissao', '2026-12-20', 29.9],
      ['salario', '2027-01-07', 750],
    ])
    expect(d.bills.map((b) => [b.name, b.payday, b.amount])).toEqual([
      ['streaming', '2026-12-20', 29.9],
      ['aluguel', '2027-01-07', 600],
      ['luz', '2027-01-07', 150],
    ])
    expect(new Set(d.bills.map((b) => b.id)).size).toBe(3)
  })

  it('conta paga em parte mostra só o que falta, e a barra separa o pago', () => {
    const d = widgetData(snap(ITEMS, [tx('1', 'Aluguel', 250, '2026-12-05')]), '2026-12-06')
    expect(d.sides[0]).toMatchObject({ moment: 'salario', payday: '2026-12-04', toPay: 500 })
    expect(d.bills[0]).toMatchObject({ name: 'aluguel', amount: 350 })
    expect(d.sides[0].blocks.slice(0, 2)).toMatchObject([{ cents: 25000, tone: 'paid' }, { cents: 35000, tone: 'open' }])
  })
})

describe('para gastar hoje, no widget', () => {
  it('some sem recebimento no plano; com ele, é o mesmo número do Início', () => {
    expect(widgetData(snap([item('luz', {})]), '2026-12-22').today).toBeNull()
    const itens = [...ITEMS, item('vendas', { kind: 'entrada', moment: 'comissao', amount: 500 })]
    const recebeu = [tx('1', 'Salario', 2400, '2026-12-04', 'receita'), tx('2', 'Aluguel', 600, '2026-12-05'), tx('3', 'Luz', 150, '2026-12-05'), tx('4', 'Vendas', 500, '2026-12-20', 'receita'), tx('5', 'Streaming', 29.9, '2026-12-20')]
    const s = snap(itens, recebeu)
    const inicio = dailySpend({ accounts: s.accounts, banks: s.banks, plan: { plan: s.plan, txs: s.transactions, debts: [], cards: new Set(), today: '2026-12-22' } })
    expect(widgetData(s, '2026-12-22').today).toBe(inicio!.left)
  })
})

describe('tamanho do widget', () => {
  it('usa a tela do iPhone, também deitado; tela estranha cai no padrão', () => {
    expect(widgetSize('medium', '430x932')).toEqual({ width: 364, height: 170 })
    expect(widgetSize('large', '852x393')).toEqual({ width: 338, height: 354 })
    expect(widgetSize('small', '390x844')).toEqual({ width: 158, height: 158 })
    for (const s of [null, '', 'x', '99999x99999', '1x2x3']) expect(widgetSize('small', s)).toEqual({ width: 170, height: 170 })
  })
})
