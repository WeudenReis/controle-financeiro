import { describe, expect, it } from 'vitest'
import { buildFixture, FIXTURE_TODAY, makeTx } from './fixtures'
import { detectRecurrences, recurringTransactionIds } from './recurrence'
import { cardIds, dayScale, monthDays, monthHistory, monthSummary, savingsCapacity } from './summary'
import { fromCents, toCents } from './money'

const T = FIXTURE_TODAY

describe('monthSummary (contas pequenas à mão)', () => {
  const txs = [
    makeTx({ description: 'Salário', amount: 3000, type: 'receita', date: '2026-11-05', category: 'Salário', id: 'sal' }),
    makeTx({ description: 'Bônus', amount: 500, type: 'receita', date: '2026-11-20', category: 'Outros' }),
    makeTx({ description: 'Aluguel', amount: 1000, type: 'despesa', date: '2026-11-10', category: 'Moradia', id: 'alu' }),
    makeTx({ description: 'Loja', amount: 200, type: 'despesa', date: '2026-11-12', category: 'Compras', installment_number: 2, installment_total: 5 }),
    makeTx({ description: 'Mercado', amount: 300.1, type: 'despesa', date: '2026-11-15', category: 'Mercado' }),
    makeTx({ description: 'Mercado', amount: 0.2, type: 'despesa', date: '2026-11-16', category: 'Mercado' }),
    makeTx({ description: 'Estorno loja', amount: 50, type: 'receita', date: '2026-11-18', category: 'Compras', nature: 'estorno' }),
    makeTx({ description: 'Pix próprio', amount: 700, type: 'despesa', date: '2026-11-19', nature: 'transferencia' }),
    makeTx({ description: 'Pix próprio', amount: 700, type: 'receita', date: '2026-11-19', nature: 'transferencia' }),
    makeTx({ description: 'Fatura', amount: 900, type: 'despesa', date: '2026-11-25', nature: 'fatura' }),
    makeTx({ description: 'Conta futura', amount: 80, type: 'despesa', date: '2026-11-28', status: 'agendado' }),
    makeTx({ description: 'Tesouro', amount: 400, type: 'despesa', date: '2026-11-07', nature: 'investimento' }),
  ]
  const s = monthSummary(txs, '2026-11', new Set(['sal', 'alu']), T)

  it('só natureza comum conta; estorno abate; agendado não conta', () => {
    expect(s.income).toBe(3500)
    expect(s.expenses).toBe(1450.3) // 1000 + 200 + 300,10 + 0,20 - 50
    expect(s.leftover).toBe(1149.7) // 3500 - 1450,30 - 900 da fatura paga
    expect(s).toMatchObject({ received: 3500, paid: 2350.3, invoicePaid: 900 })
    expect(s.refunds).toBe(50)
    expect(s.scheduled).toEqual({ amount: 80, count: 1 })
    expect(s.savingsRate).toBe(32.8)
  })
  it('separa renda recorrente e extra, fixo, parcelado e variável', () => {
    expect(s.incomeRecurring).toBe(3000)
    expect(s.incomeExtra).toBe(500)
    expect(s.expensesFixed).toBe(1000)
    expect(s.expensesInstallments).toBe(200)
    expect(s.expensesVariable).toBe(250.3)
    expect(s.expensesFixed + s.expensesInstallments + s.expensesVariable).toBeCloseTo(s.expenses, 2)
  })
  it('explica o que não contou', () => {
    const byNature = Object.fromEntries(s.excluded.map((e) => [e.nature, e]))
    expect(byNature.transferencia).toMatchObject({ total: 1400, count: 2 })
    expect(byNature.fatura).toMatchObject({ total: 900, count: 1 })
    expect(byNature.investimento).toMatchObject({ total: 400, count: 1 })
  })
  it('categorias ordenadas com percentual e sem categoria zerada', () => {
    expect(s.byCategory.map((c) => c.name)).toEqual(['Moradia', 'Mercado', 'Compras'])
    expect(s.byCategory[0]).toMatchObject({ name: 'Moradia', amount: 1000, count: 1 })
    expect(s.byCategory.find((c) => c.name === 'Compras')?.amount).toBe(150) // 200 - estorno 50
    expect(s.incomeByCategory[0].name).toBe('Salário')
    expect(s.topExpenses[0].description).toBe('Aluguel')
    expect(s.transactionsCount).toBe(6)
  })
  it('média diária: mês passado usa dias do mês; mês corrente usa dias decorridos', () => {
    expect(s.dailyAverage).toBe(48.34) // 1450,30 / 30
    const dez = monthSummary([makeTx({ description: 'x', amount: 150, type: 'despesa', date: '2026-12-02' })], '2026-12', new Set(), T)
    expect(dez.dailyAverage).toBe(10) // 150 / 15
  })
  it('estorno nunca deixa o gasto negativo', () => {
    const r = monthSummary([makeTx({ description: 'e', amount: 50, type: 'receita', date: '2026-11-18', nature: 'estorno' })], '2026-11', new Set(), T)
    expect(r.expenses).toBe(0)
  })
})

describe('monthSummary com o gerador de 7 meses', () => {
  it('com e sem cartão conectado a conta fecha igual (sem contar a compra duas vezes)', () => {
    const com = buildFixture({ hasCreditAccount: true })
    const sem = buildFixture({ hasCreditAccount: false })
    const a = monthSummary(com, '2026-11', new Set(), T)
    const b = monthSummary(sem, '2026-11', new Set(), T)
    expect(a.expenses).toBe(b.expenses)
    expect(a.income).toBe(b.income)
    expect(a.excluded.find((e) => e.nature === 'fatura')?.count).toBe(2) // pagamento na conta + "pagamento recebido" no cartão
    expect(b.excluded.find((e) => e.nature === 'fatura')).toBeUndefined()
    expect(b.byCategory.some((c) => c.name === 'Cartão de crédito')).toBe(true)
    expect(a.byCategory.some((c) => c.name === 'Cartão de crédito')).toBe(false)
    expect(a.refunds).toBe(120)
  })
  it('transferência própria e CDB ficam fora; ganho extra aparece como extra', () => {
    const txs = buildFixture()
    const recIds = recurringTransactionIds(detectRecurrences(txs, [], T))
    const out = monthSummary(txs, '2026-10', recIds, T)
    const nat = Object.fromEntries(out.excluded.map((e) => [e.nature, e.count]))
    expect(nat.transferencia).toBe(2)
    expect(nat.investimento).toBe(2) // aplicação e resgate de CDB
    expect(out.incomeExtra).toBe(800)
    expect(out.incomeRecurring).toBeGreaterThan(4900)
  })
  it('compara com a média dos 3 meses anteriores (iFood de novembro)', () => {
    const nov = monthSummary(buildFixture(), '2026-11', new Set(), T)
    const rest = nov.byCategory.find((c) => c.name === 'Restaurantes')!
    expect(rest.deltaPct).toBeGreaterThan(80)
    expect(rest.average3m).toBeGreaterThan(100)
    const jun = monthSummary(buildFixture(), '2026-06', new Set(), T)
    expect(jun.byCategory.every((c) => c.average3m === null && c.deltaPct === null)).toBe(true)
  })
  it('agendado fora do histórico e da capacidade', () => {
    const base = [makeTx({ description: 's', amount: 1000, type: 'receita', date: '2026-11-05' }), makeTx({ description: 'g', amount: 400, type: 'despesa', date: '2026-11-06' })]
    const comAgendado = [...base, makeTx({ description: 'f', amount: 300, type: 'despesa', date: '2026-11-20', status: 'agendado' })]
    expect(monthHistory(comAgendado, '2026-11', 1)[0].expenses).toBe(400)
    expect(savingsCapacity(comAgendado, T)).toBe(600)
  })
})

describe('monthHistory e savingsCapacity', () => {
  const txs = buildFixture()
  it('lista do mais antigo ao mais novo, com meses zerados', () => {
    const h = monthHistory(txs, '2027-01', 3)
    expect(h.map((p) => p.month)).toEqual(['2026-11', '2026-12', '2027-01'])
    expect(h[2]).toEqual({ month: '2027-01', income: 0, expenses: 0, received: 0, paid: 0, leftover: 0 })
    expect(monthHistory(txs, '2026-12', 12)).toHaveLength(12)
    expect(monthHistory(txs, '2026-12', 12)[0].income).toBe(0)
  })
  it('capacidade: média dos últimos 3 meses FECHADOS, sem o mês corrente', () => {
    const h = monthHistory(txs, '2026-11', 3)
    const expected = Math.round((h.reduce((s, p) => s + p.leftover, 0) / 3) * 100) / 100
    expect(savingsCapacity(txs, T)).toBe(expected)
    expect(savingsCapacity(txs, T)).toBeGreaterThan(0)
  })
  it('nunca negativa e zero sem histórico', () => {
    const gasto = [makeTx({ description: 'g', amount: 500, type: 'despesa', date: '2026-11-06' })]
    expect(savingsCapacity(gasto, T)).toBe(0)
    expect(savingsCapacity([], T)).toBe(0)
    expect(savingsCapacity([makeTx({ description: 's', amount: 900, type: 'receita', date: '2026-12-05' })], T)).toBe(0)
  })
})

describe('sobra é dinheiro de verdade', () => {
  const cards = cardIds([{ id: 'conta', type: 'BANK' }, { id: 'cartao', type: 'CREDIT' }])
  const txs = [
    makeTx({ description: 'Salário', amount: 2000, type: 'receita', date: '2026-12-04', account_id: 'conta' }),
    makeTx({ description: 'Escola', amount: 500, type: 'despesa', date: '2026-12-04', account_id: 'conta' }),
    makeTx({ description: 'Pagamento da fatura', amount: 190, type: 'despesa', date: '2026-12-04', nature: 'fatura', account_id: 'conta' }),
    makeTx({ description: 'Pagamento recebido', amount: 190, type: 'receita', date: '2026-12-04', nature: 'fatura', account_id: 'cartao' }),
    makeTx({ description: 'Parcelamento de fatura', amount: 84, type: 'despesa', date: '2026-12-09', nature: 'fatura', account_id: 'cartao' }),
    makeTx({ description: 'Juros', amount: 50, type: 'despesa', date: '2026-12-04', account_id: 'cartao' }),
    makeTx({ description: 'Gastos no cartão de benefício', amount: 60, type: 'despesa', date: '2026-12-10', wallet_id: 'w1', account_id: null }),
  ]
  it('fatura paga sai da sobra; compra e juros no cartão só saem quando a fatura é paga', () => {
    const s = monthSummary(txs, '2026-12', new Set(), T, cards)
    expect(s.expenses).toBe(610) // 500 + 50 + 60, sem contar a fatura de novo
    expect(s).toMatchObject({ received: 2000, paid: 750, invoicePaid: 190, leftover: 1250 })
    expect(monthHistory(txs, '2026-12', 1, cards)[0]).toMatchObject({ received: 2000, paid: 750, leftover: 1250 })
  })
  it('a capacidade de guardar usa a mesma sobra', () => {
    expect(savingsCapacity(txs, '2027-01-10', 3, cards)).toBe(1250)
  })
  it('estorno maior que o que saiu vira dinheiro que entrou', () => {
    const s = monthSummary([makeTx({ description: 'e', amount: 50, type: 'receita', date: '2026-12-04', nature: 'estorno', account_id: 'conta' })], '2026-12', new Set(), T, cards)
    expect(s).toMatchObject({ received: 50, paid: 0, leftover: 50 })
  })
})

describe('régua do mês', () => {
  const sum = (list: number[]) => fromCents(list.reduce((n, v) => n + toCents(v), 0))

  it('os dias somam o mesmo saldo do resumo do mês; sem estorno, os mesmos totais', () => {
    const fx = buildFixture()
    const months = Array.from(new Set(fx.map((t) => t.date.slice(0, 7))))
    for (const m of months) {
      const totals = (txs: typeof fx) => {
        const days = monthDays(txs, m)
        return { in: sum(days.map((d) => d.in)), out: sum(days.map((d) => d.out)), s: monthSummary(txs, m, new Set(), T) }
      }
      const all = totals(fx)
      expect([m, sum([all.in, -all.out])]).toEqual([m, sum([all.s.received, -all.s.paid])])
      const plain = totals(fx.filter((t) => t.nature !== 'estorno'))
      expect([m, plain.in, plain.out]).toEqual([m, plain.s.received, plain.s.paid])
    }
  })

  it('um lugar por dia do mês, com o que entrou e o que saiu', () => {
    const days = monthDays(
      [
        makeTx({ description: 'x', amount: 1000, type: 'receita', date: '2027-02-05' }),
        makeTx({ description: 'x', amount: 30.1, type: 'despesa', date: '2027-02-05' }),
        makeTx({ description: 'x', amount: 0.2, type: 'despesa', date: '2027-02-05' }),
        makeTx({ description: 'x', amount: 80, type: 'despesa', date: '2027-02-28', status: 'agendado' }),
        makeTx({ description: 'x', amount: 99, type: 'despesa', date: '2027-03-01' }),
      ],
      '2027-02',
    )
    expect(days).toHaveLength(28)
    expect(days[4]).toEqual({ date: '2027-02-05', in: 1000, out: 30.3 })
    expect(days.filter((d) => d.in || d.out)).toHaveLength(1)
  })

  it('um dia fora do comum não achata os outros', () => {
    const day = (out: number) => ({ date: '2026-12-01', in: 0, out })
    expect(dayScale([])).toBe(0)
    expect(dayScale([day(0), day(40)])).toBe(40)
    expect(dayScale([day(20), day(40), day(60), day(80)])).toBe(80)
    // o aluguel de 3.000 num mês de compras pequenas é cortado
    expect(dayScale([day(20), day(30), day(40), day(50), day(60), day(3000)])).toBe(125)
  })
})
