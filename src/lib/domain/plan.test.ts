import { describe, expect, it } from 'vitest'
import type { Debt, Plan, PlanItem, Transaction } from '@/types/finance'
import { savingStatus } from '@/components/plan/plan-utils'
import { fifthBusinessDay, invoiceInPlan, planBlocks, planCandidates, planFate, planKeys, planMonth, suggestSaving, type PlanInput, type PlanLine } from './plan'

let n = 0
const tx = (date: string, description: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${++n}`, description, amount, type: 'despesa', category: 'Outros', date, status: 'pago', nature: 'comum', source: 'pluggy', notes: null, merchant: null,
  account_id: 'bb', external_id: null, installment_number: null, installment_total: null, category_locked: false, nature_locked: false, wallet_id: null,
  is_recurring: false, created_at: `${date}T12:00:00.000Z`, updated_at: `${date}T12:00:00.000Z`, ...extra,
})
const item = (name: string, amount: number, match: string[], extra: Partial<PlanItem> = {}): PlanItem => ({
  id: name, kind: 'conta', name, amount, moment: 'salario', match, match_amount: null, varies: false, from_month: '2026-11', until_month: null, debt_id: null, ...extra,
})
const run = (items: PlanItem[], txs: Transaction[], extra: Partial<Omit<PlanInput, 'plan'>> & { plan?: Partial<Plan>; month?: string } = {}) => {
  const { plan, month = '2026-12', ...rest } = extra
  const input: PlanInput = { plan: { items, links: [], marks: [], ...plan }, txs, debts: [], cards: new Set(['cartao']), today: '2026-12-22', ...rest }
  const view = planMonth(input, month)
  const line = (id: string) => view.sides.flatMap((s) => [...s.incomes, ...s.bills]).find((l) => l.item.id === id) as PlanLine
  return { view, line, input }
}

const MAE = 'ANA MARIA DE MOURA'
const three = [item('mae', 300, [MAE]), item('oficina', 80, [MAE]), item('mae2', 95, [MAE], { moment: 'comissao' })]

describe('quem é quem no extrato', () => {
  it('três contas da mesma pessoa saem pelo valor, mesmo com o nome cortado', () => {
    const { line, view } = run(three, [tx('2026-12-04', 'Pix para Ana Maria de Moura', 300), tx('2026-12-05', 'Pix para Ana Maria de Mo', 78), tx('2026-12-16', 'Pix para Ana Maria de Moura Lima', 95)])
    expect([line('mae'), line('oficina'), line('mae2')].map((l) => [l.state, l.paid])).toEqual([['pago', 300], ['pago', 78], ['pago', 95]])
    expect(view.billsPaid).toBe(3)
  })

  it('um Pix só para duas contas se divide', () => {
    const { line } = run(three, [tx('2026-12-04', 'Pix para Ana Maria de Moura', 380)])
    expect([line('mae').paid, line('oficina').paid, line('mae2').state]).toEqual([300, 80, 'falta'])
  })

  it('valor diferente do previsto conta em parte; Pix pequeno não conta', () => {
    const { line } = run(three, [tx('2026-12-02', 'Pix para Ana Maria de Moura', 20), tx('2026-12-04', 'Pix para Ana Maria de Moura', 250)])
    expect(line('mae')).toMatchObject({ state: 'parcial', paid: 250, value: 300 })
    expect(line('oficina').state).toBe('falta')
  })

  it('soma os Pix da mesma conta e o restinho do mesmo dia', () => {
    const it1 = [item('oficina', 330, ['JOSE PEREIRA PRADO'], { moment: 'comissao' })]
    expect(run(it1, [tx('2026-12-16', 'Pix para Jose Pereira Prado', 320), tx('2026-12-16', 'Pix para Jose Pereira Prado', 10)]).line('oficina')).toMatchObject({ state: 'pago', paid: 330 })
    const parts = run(it1, [tx('2026-12-06', 'Pix para Jose Pereira Prado', 120), tx('2026-12-06', 'Pix para Jose Pereira Prado', 30), tx('2026-12-12', 'Pix para Jose Pereira Prado', 180)])
    expect(parts.line('oficina')).toMatchObject({ state: 'pago', paid: 330, date: '2026-12-12' })
    expect(parts.line('oficina').payments).toHaveLength(3)
  })

  it('depois de paga, outro Pix para a mesma pessoa é gasto à parte', () => {
    const { line } = run([item('faculdade', 480.5, ['CENTRO UNIVERSITARIO DO SUL'])], [tx('2026-12-04', 'Pix para Centro Universitario do Sul', 480.5), tx('2026-12-20', 'Pix para Centro Universitario do Sul', 50)])
    expect(line('faculdade').paid).toBe(480.5)
  })

  it('pai com o mesmo nome do dono: só o valor certo, e nunca o que foi para outra conta minha', () => {
    const own = { nature: 'transferencia' as const }
    const pai = [item('pai', 210, ['CARLOS LOPES DE MOURA'])]
    expect(run(pai, [tx('2026-12-04', 'Pix para Carlos Lopes de Moura', 210.6, own)]).line('pai').paid).toBe(210.6)
    expect(run(pai, [tx('2026-12-04', 'Pix para Carlos Lopes de Moura', 250, own)]).line('pai').state).toBe('falta')
    const pair = [tx('2026-12-04', 'Pix para Carlos Lopes de Moura', 210, own), tx('2026-12-04', 'Transferência de Carlos Lopes', 210, { ...own, type: 'receita', account_id: 'nu' })]
    expect(run(pai, pair).line('pai').state).toBe('falta')
  })

  it('conta dividida: procura o valor cheio e conta só a minha parte', () => {
    const { line } = run([item('filme', 15, ['CARLOS LOPES DE MOURA'], { match_amount: 60 })], [tx('2026-12-16', 'Pix para Carlos Lopes de Moura', 60, { nature: 'transferencia' })])
    expect(line('filme')).toMatchObject({ state: 'pago', paid: 15 })
  })

  it('Pix sem nome só com os centavos iguais, e nunca valor redondo', () => {
    const items = [item('celular', 62.9, ['LOJA M LTDA']), item('amigo', 200, ['PEDRO HENRIQUE COSTA'])]
    const { line } = run(items, [tx('2026-12-01', 'Pix enviado', 62.9), tx('2026-12-10', 'Pix enviado', 200), tx('2026-12-11', 'Pix enviado', 63)])
    expect(line('celular').state).toBe('pago')
    expect(line('amigo').state).toBe('falta')
    expect(planKeys({ description: 'Pix enviado', merchant: null })).toEqual([])
  })

  it('valor que muda: o primeiro pagamento completa, com tudo do mesmo dia', () => {
    const { line } = run([item('loja', 240, ['LOJA X'], { varies: true })], [tx('2026-12-02', 'Pix para Loja X', 10), tx('2026-12-06', 'Pix para Loja X', 49.9), tx('2026-12-06', 'Pix para Loja X', 40), tx('2026-12-20', 'Pix para Loja X', 105)])
    expect(line('loja')).toMatchObject({ state: 'pago', paid: 89.9, value: 89.9 })
  })

  it('fatura conta quando sai da conta, não dentro do cartão; agendado não conta', () => {
    const banco = [item('banco', 90, ['BANCO N PAGAMENTOS S A'], { varies: true })]
    const f = { nature: 'fatura' as const }
    expect(run(banco, [tx('2026-12-04', 'Pix para Banco N Pagamentos S/A', 180, f)]).line('banco').paid).toBe(180)
    expect(run(banco, [tx('2026-12-04', 'Pix para Banco N Pagamentos S/A', 90, { ...f, account_id: 'cartao' })]).line('banco').state).toBe('falta')
    expect(run(banco, [tx('2026-12-28', 'Pix para Banco N Pagamentos S/A', 90, { ...f, status: 'agendado' })]).line('banco').state).toBe('falta')
  })

  it('conta paga na virada vale para o mês seguinte quando a do mês já estava paga', () => {
    const cel = [item('celular', 62.9, ['LOJA M LTDA'])]
    const nova = [item('celular', 62.9, ['LOJA M LTDA'], { from_month: '2026-12' })]
    const txs = [tx('2026-12-01', 'Pix enviado', 62.9), tx('2026-12-30', 'Pix para Loja M LTDA', 62.9)]
    expect(run(cel, txs).line('celular').payments).toHaveLength(1)
    expect(run(cel, txs, { month: '2027-01' }).line('celular')).toMatchObject({ state: 'pago', date: '2026-12-30' })
    expect(run(cel, txs.slice(1), { month: '2027-01' }).line('celular').state).toBe('falta')
    // conta que começa agora não sabe se a do mês passado estava paga: fica para o dono
    expect(run(nova, [tx('2026-11-30', 'Pix para Loja M LTDA', 62.9)]).line('celular').state).toBe('falta')
  })
})

describe('escolhas do dono', () => {
  const amigo = [item('amigo', 200, ['PEDRO HENRIQUE COSTA'], { moment: 'comissao' })]
  it('liga e desliga um lançamento', () => {
    const a = tx('2026-12-22', 'Pix enviado', 150)
    const b = tx('2026-12-10', 'Pix para Pedro Henrique Costa', 200)
    const { line } = run(amigo, [a, b], { plan: { links: [{ transaction_id: a.id, item_id: 'amigo', month: '2026-12' }, { transaction_id: b.id, item_id: null, month: null }] } })
    expect(line('amigo')).toMatchObject({ state: 'parcial', paid: 150, value: 200 })
    expect(line('amigo').payments.map((p) => p.transaction_id)).toEqual([a.id])
  })
  it('marca como paga, fecha pelo que já foi e tira do mês', () => {
    const mark = (state: 'pago' | 'pulado', amount: number | null = null) => ({ plan: { marks: [{ item_id: 'amigo', month: '2026-12', state, amount, date: '2026-12-22' }] } })
    expect(run(amigo, [], mark('pago')).line('amigo')).toMatchObject({ state: 'pago', paid: 200, manual: true, date: '2026-12-22' })
    expect(run(amigo, [], mark('pago', 180)).line('amigo').paid).toBe(180)
    const chegou = run(amigo, [tx('2026-12-22', 'Pix para Pedro Henrique Costa', 150)], mark('pago', 180))
    expect(chegou.line('amigo')).toMatchObject({ state: 'pago', paid: 150, manual: false })
    // fechada em 150: o próximo Pix para a mesma pessoa já não é deste mês
    const outro = run(amigo, [tx('2026-12-20', 'Pix para Pedro Henrique Costa', 150), tx('2026-12-30', 'Pix para Pedro Henrique Costa', 200)], mark('pago', 150))
    expect(outro.line('amigo')).toMatchObject({ state: 'pago', paid: 150 })
    const fora = run(amigo, [], mark('pulado'))
    expect(fora.line('amigo')).toMatchObject({ state: 'pulado', value: 0 })
    expect(fora.view).toMatchObject({ billsCount: 0, toPay: 0 })
  })
  it('oferece os lançamentos livres, do valor mais perto para o mais longe', () => {
    const list = [tx('2026-12-10', 'Pix enviado', 90), tx('2026-12-11', 'Pix enviado', 210), tx('2026-12-16', 'Pix para Pedro Henrique Costa', 60), tx('2026-10-10', 'Pix enviado', 200)]
    const { view, line, input } = run(amigo, list)
    expect(line('amigo').paid).toBe(60)
    expect(planCandidates(input, view, line('amigo')).map((t) => t.amount)).toEqual([210, 90])
  })
})

describe('conta ligada a uma dívida', () => {
  const debt = (payments: Array<[string, number, string?, string?]>, total = 600): Debt => ({
    id: 'd1', name: 'Pedro', total, monthly: 200, note: null, created_at: '2026-10-01T00:00:00Z',
    payments: payments.map(([date, amount, t, month], i) => ({ id: `p${i}`, debt_id: 'd1', amount, date, note: null, transaction_id: t ?? null, auto: Boolean(t), month: month ?? null })),
  })
  const amigo = [item('amigo', 200, ['PEDRO HENRIQUE COSTA'], { moment: 'comissao', debt_id: 'd1' })]
  it('vale o que foi anotado na dívida, sem contar de novo quando o banco traz', () => {
    const debts = [debt([['2026-12-22', 200]])]
    expect(run(amigo, [], { debts }).line('amigo')).toMatchObject({ state: 'pago', paid: 200, manual: false })
    expect(run(amigo, [tx('2026-12-21', 'Pix para Pedro Henrique Costa', 200)], { debts }).line('amigo')).toMatchObject({ paid: 200, state: 'pago' })
  })
  it('anotei o total e o banco trouxe em partes, ou o contrário: conta uma vez', () => {
    const conta = [item('amigo', 300, ['PEDRO HENRIQUE COSTA'], { moment: 'comissao', debt_id: 'd1' })]
    const parte = () => tx('2026-12-15', 'Pix para Pedro Henrique Costa', 150)
    const valor = (list: Transaction[], pays: Array<[string, number]>) => run(conta, list, { debts: [debt(pays)] }).line('amigo').paid
    expect(valor([parte()], [['2026-12-15', 300]])).toBe(300)
    expect(valor([parte(), parte()], [['2026-12-15', 300]])).toBe(300)
    expect(valor([tx('2026-12-15', 'Pix para Pedro Henrique Costa', 300)], [['2026-12-15', 150], ['2026-12-15', 150]])).toBe(300)
    // um pedaço em dinheiro e o resto por Pix: soma
    expect(valor([tx('2026-12-20', 'Pix para Pedro Henrique Costa', 200)], [['2026-12-05', 100]])).toBe(300)
  })
  it('pago adiantado conta no mês da conta, não no da data', () => {
    const debts = [debt([['2026-12-05', 200, 't-a', '2026-12'], ['2026-12-20', 200, 't-b', '2027-01']], 500)]
    expect(['2027-01', '2027-02', '2027-03'].map((month) => run(amigo, [], { debts, month }).line('amigo')?.expected ?? 0)).toEqual([200, 100, 0])
  })
  it('centavos e dias de diferença entre o anotado e o extrato ainda são o mesmo pagamento', () => {
    expect(run(amigo, [tx('2026-12-18', 'Pix para Pedro Henrique Costa', 200.5)], { debts: [debt([['2026-12-22', 200]])] }).line('amigo').paid).toBe(200.5)
  })
  it('abater a dívida não muda quem é quem no mês', () => {
    const luz = item('luz', 110, ['PEDRO HENRIQUE COSTA'], { moment: 'comissao' })
    const junto = tx('2026-12-16', 'Pix para Pedro Henrique Costa', 310)
    for (const debts of [[debt([])], [debt([['2026-12-16', 200, junto.id]])]]) {
      const { line } = run([...amigo, luz], [junto], { debts })
      expect([line('amigo').paid, line('luz').paid]).toEqual([200, 110])
    }
    const a = tx('2026-12-20', 'Pix para Pedro Henrique Costa', 200)
    const b = tx('2026-12-30', 'Pix para Pedro Henrique Costa', 200)
    const abatida = { debts: [debt([['2026-12-20', 200, a.id], ['2026-12-30', 200, b.id]])], today: '2027-01-02' }
    expect(run(amigo, [a, b], abatida).line('amigo').paid).toBe(200)
    expect(run(amigo, [a, b], { ...abatida, month: '2027-01' }).line('amigo')).toMatchObject({ state: 'pago', date: '2026-12-30' })
  })
  it('duas contas da mesma dívida: cada pagamento em uma só', () => {
    const duas = [item('um', 100, ['PEDRO HENRIQUE COSTA'], { debt_id: 'd1' }), item('dois', 100, ['PEDRO HENRIQUE COSTA'], { debt_id: 'd1', moment: 'comissao' })]
    const a = tx('2026-12-04', 'Pix para Pedro Henrique Costa', 100)
    const b = tx('2026-12-20', 'Pix para Pedro Henrique Costa', 100)
    const both = run(duas, [a, b], { debts: [debt([['2026-12-04', 100, a.id], ['2026-12-20', 100, b.id]])] })
    expect([both.line('um').paid, both.line('dois').paid]).toEqual([100, 100])
    const anotado = run(duas, [], { debts: [debt([['2026-12-20', 100]])] })
    expect([anotado.line('um').state, anotado.line('dois').state]).toEqual(['falta', 'pago'])
    // dívida de 400, nada pago: dezembro e janeiro acabam com ela
    const meses = (month: string) => run(duas, [], { debts: [debt([], 400)], month }).view.billsCount
    expect(['2026-12', '2027-01', '2027-02'].map(meses)).toEqual([2, 2, 0])
  })
  it('conta que só começa depois, ou mês pulado, não gasta a dívida antes da hora', () => {
    const depois = [{ ...amigo[0], from_month: '2027-03' }]
    const valor = (list: PlanItem[], month: string, marks: Plan['marks'] = [], total = 600) => run(list, [], { debts: [debt([], total)], month, plan: { marks } }).line('amigo')?.expected ?? 0
    expect(['2027-02', '2027-03', '2027-05', '2027-06'].map((m) => valor(depois, m))).toEqual([0, 200, 200, 0])
    const pulado = [{ item_id: 'amigo', month: '2026-12', state: 'pulado' as const, amount: null, date: null }]
    expect(['2027-01', '2027-02', '2027-03'].map((m) => valor(amigo, m, pulado, 400))).toEqual([200, 200, 0])
    // fechada por menos em dezembro: o que faltou vai para o fim
    const fechada = [{ ...pulado[0], state: 'pago' as const, amount: 150 }]
    const { line } = run(amigo, [], { debts: [debt([['2026-12-22', 150]], 400)], plan: { marks: fechada }, month: '2027-02' })
    expect(line('amigo').expected).toBe(50)
  })
  it('no último mês é só o que falta, depois some', () => {
    const debts = [debt([['2026-12-22', 200]], 550)]
    expect(run(amigo, [], { debts, month: '2027-01' }).line('amigo').expected).toBe(200)
    expect(run(amigo, [], { debts, month: '2027-02' }).line('amigo').expected).toBe(150)
    expect(run(amigo, [], { debts, month: '2027-03' }).line('amigo')).toBeUndefined()
  })
})

describe('contas do mês', () => {
  const items = [
    item('salario', 2500, ['EMPRESA TAL LTDA'], { kind: 'entrada' }),
    item('comissao', 1800, ['DEPOSITO EM DINHEIRO'], { kind: 'entrada', moment: 'comissao' }),
    item('contas', 2100.1, ['BANCO A']),
    item('outras', 1420.4, ['BANCO B'], { moment: 'comissao' }),
    item('dia', 150, [], { kind: 'reserva' }),
    item('dia2', 150, [], { kind: 'reserva', moment: 'comissao' }),
  ]
  const entrada = { type: 'receita' as const }
  it('antes de tudo: o previsto', () => {
    const { view } = run(items, [], { month: '2027-01' })
    expect(view.sides.map((s) => [s.left, s.received, s.toPay])).toEqual([[249.9, false, 2100.1], [229.6, false, 1420.4]])
    expect(view).toMatchObject({ left: 479.5, save: 350, saved: 0, toPay: 3520.5, billsCount: 2, billsPaid: 0 })
  })
  it('chegando o dinheiro vale o real; o 13º da mesma empresa não é salário', () => {
    const txs = [
      tx('2026-12-04', 'Transferência de Empresa Tal LTDA', 2150.4, entrada),
      tx('2026-12-17', 'Transferência de Empresa Tal LTDA', 900.5, entrada),
      tx('2026-12-15', 'Aplicação RDB', 80, { nature: 'investimento' }),
      tx('2026-12-16', 'Depósito em dinheiro', 2200, entrada),
      tx('2026-12-16', 'Aplicação RDB', 250, { nature: 'investimento' }),
      tx('2026-12-22', 'Resgate RDB', 40, { nature: 'investimento', type: 'receita' }),
    ]
    const { view } = run(items, txs)
    expect(view.sides.map((s) => [s.income, s.received, s.left])).toEqual([[2150.4, true, -99.7], [2200, true, 629.6]])
    expect(view.saved).toBe(210)
  })
  it('comissão marcada na mão depois: o que já foi guardado antes do toque conta', () => {
    const marks = [{ item_id: 'comissao', month: '2026-12', state: 'pago' as const, amount: 1800, date: '2026-12-22' }]
    expect(run(items, [tx('2026-12-17', 'Aplicação RDB', 300, { nature: 'investimento' })], { plan: { marks } }).view.saved).toBe(300)
  })
  it('conta que acabou some e a que ainda não começou não aparece', () => {
    const list = [item('a', 10, ['A B C D E F G'], { until_month: '2027-01' }), item('b', 10, ['X'], { from_month: '2027-02' })]
    const names = (month: string) => run(list, [], { month }).view.sides[0].bills.map((l) => l.item.id)
    expect([names('2026-12'), names('2027-01'), names('2027-02')]).toEqual([['a'], ['a'], ['b']])
  })
  it('quanto guardar: 80% do que sobra, de 50 em 50', () => {
    expect([480, 880, 135, 40, -90].map(suggestSaving)).toEqual([350, 700, 100, 0, 0])
  })
  it('5º dia útil: sábado conta, feriado não, e cai na sexta quando dá sábado', () => {
    expect(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01'].map(fifthBusinessDay)).toEqual(['2026-09-04', '2026-10-06', '2026-11-06', '2026-12-04', '2027-01-07'])
  })
})

describe('o cofre no quanto guardar', () => {
  const ganhos = [item('salario', 2000, ['EMPRESA'], { kind: 'entrada' }), item('vendas', 1000, ['VENDAS'], { kind: 'entrada', moment: 'comissao' }), item('aluguel', 2000, ['ALUGUEL'])]
  const base = [tx('2026-12-04', 'Empresa', 2000, { type: 'receita' }), tx('2026-12-05', 'Aluguel', 2000)]
  const vendas = tx('2026-12-20', 'Vendas', 1000, { type: 'receita' })
  const caixinha = (date: string, amount: number, type: 'receita' | 'despesa', id?: string) => tx(date, type === 'receita' ? 'Resgate RDB' : 'Aplicação RDB', amount, { type, nature: 'investimento', ...(id && { id }) })
  const ver = (txs: Transaction[], vault?: PlanInput['vault'], month = '2026-12') => {
    const { save, saved, owed } = run(ganhos, [...base, ...txs], { vault, month }).view
    return { save, saved, owed }
  }
  const fechado = { since: '2026-12-01', ok: [] }

  it('o que saiu antes da comissão entra no que guardar, só com o cofre fechado e só neste mês', () => {
    const txs = [caixinha('2026-12-10', 100, 'receita')]
    expect(ver(txs)).toEqual({ save: 800, saved: 0, owed: 0 })
    expect(ver(txs, fechado)).toEqual({ save: 900, saved: 0, owed: 100 })
    expect(ver([...txs, vendas], fechado)).toEqual({ save: 900, saved: 0, owed: 100 })
    expect(ver(txs, fechado, '2027-01')).toMatchObject({ save: 800, owed: 0 })
  })

  it('nunca manda guardar mais do que sobra', () => {
    expect(ver([caixinha('2026-12-10', 700, 'receita'), vendas], fechado)).toEqual({ save: 1000, saved: 0, owed: 200 })
  })

  it('tirar depois da comissão aumenta o que falta; guardar diminui', () => {
    const tirou = caixinha('2026-12-21', 50, 'receita')
    expect(ver([vendas, tirou], fechado)).toEqual({ save: 850, saved: 0, owed: 50 })
    expect(ver([vendas, tirou, caixinha('2026-12-22', 800, 'despesa')], fechado)).toEqual({ save: 800, saved: 750, owed: 0 })
  })

  it('retirada que era para acontecer não desconta do guardado', () => {
    const txs = [vendas, caixinha('2026-12-20', 800, 'despesa'), caixinha('2026-12-21', 60, 'receita', 'netflix')]
    expect(ver(txs)).toMatchObject({ saved: 740 })
    expect(ver(txs, { since: null, ok: ['netflix'] })).toMatchObject({ save: 800, saved: 800 })
  })

  it('depois da virada, o mês que passou continua cobrando a devolução', () => {
    const txs = [...base, caixinha('2026-12-10', 100, 'receita'), vendas, caixinha('2026-12-21', 600, 'despesa')]
    const jan = (today: string) => run(ganhos, txs, { vault: fechado, month: '2026-12', today }).view
    expect(jan('2026-12-31')).toMatchObject({ save: 900, saved: 600, owed: 100 })
    expect(jan('2027-01-01')).toMatchObject({ save: 900, saved: 600, owed: 100 })
  })

  it('mês sem comissão: o que foi guardado conta desde o salário', () => {
    const marks = [{ item_id: 'vendas', month: '2026-12', state: 'pulado' as const, amount: null, date: null }]
    const txs = [tx('2026-12-04', 'Empresa', 2000, { type: 'receita' }), caixinha('2026-12-05', 300, 'despesa')]
    expect(run(ganhos.slice(0, 2), txs, { plan: { marks } }).view).toMatchObject({ save: 1600, saved: 300 })
  })
})

describe('para onde vai o que sobra', () => {
  const plano = (salario: number, comissao: number) => [
    item('salario', salario, ['EMPRESA'], { kind: 'entrada' }),
    item('vendas', comissao, ['VENDAS'], { kind: 'entrada', moment: 'comissao' }),
    item('aluguel', 1400, ['ALUGUEL']),
    item('escola', 1100, ['ESCOLA'], { moment: 'comissao' }),
    item('dia', 200, [], { kind: 'reserva' }),
    item('dia2', 200, [], { kind: 'reserva', moment: 'comissao' }),
  ]
  const blocos = (view: ReturnType<typeof run>['view'], i: number) => planBlocks(view.sides[i], view).blocks.map((b) => [b.tone, b.cents])
  const guardou = (amount: number) => tx('2026-12-21', 'Aplicação RDB', amount, { nature: 'investimento' })
  const VENDAS = tx('2026-12-20', 'Vendas', 1600, { type: 'receita' })

  it('o que sobra do 5º dia útil passa para a comissão, e só ela tem a parte da caixinha', () => {
    const { view } = run(plano(1900, 1600), [], { month: '2027-01' })
    expect(view.sides.map((s) => s.left)).toEqual([300, 300])
    expect(view).toMatchObject({ left: 600, save: 450 })
    expect(planFate(view)).toEqual({ carry: 300, box: 450, stay: 150 })
    expect(blocos(view, 0)).toEqual([['open', 140000], ['reserve', 20000], ['left', 30000]])
    expect(blocos(view, 1)).toEqual([['open', 110000], ['reserve', 20000], ['save', 45000], ['left', 15000]])
  })

  it('o que falta no 5º dia útil sai da comissão', () => {
    const { view } = run(plano(1500, 2000), [], { month: '2027-01' })
    expect(planFate(view)).toEqual({ carry: -100, box: 450, stay: 150 })
    expect(planBlocks(view.sides[0], view).limit).toBeCloseTo(1500 / 1600)
    expect(blocos(view, 1)).toEqual([['open', 10000], ['open', 110000], ['reserve', 20000], ['save', 45000], ['left', 15000]])
    expect(planBlocks(view.sides[1], view).limit).toBeNull()
  })

  it('mês que não fecha não tem caixinha, e diz onde o dinheiro acaba', () => {
    const { view } = run(plano(1500, 1000), [], { month: '2027-01' })
    expect(planFate(view)).toEqual({ carry: -100, box: 0, stay: -400 })
    expect(planBlocks(view.sides[1], view).limit).toBeCloseTo(1000 / 1400)
    expect(savingStatus(view, '2027-01-02')).toMatchObject({ state: 'nada', text: 'Neste mês não dá para guardar' })
  })

  it('o número de guardar é sempre o do plano; o resto da frase diz quando ou quanto já foi', () => {
    const ver = (txs: Transaction[], month = '2026-12', today = '2026-12-22') => savingStatus(run(plano(1900, 1600), txs, { month, today }).view, today)
    expect(ver([], '2027-01')).toEqual({ state: 'espera', text: 'Quando a comissão cair, 20 jan' })
    expect(ver([VENDAS])).toEqual({ state: 'agora', text: 'A comissão caiu, pode guardar' })
    expect(ver([VENDAS, guardou(100)])).toEqual({ state: 'parcial', text: 'Já foram R$ 100,00, faltam R$ 350,00' })
    expect(ver([VENDAS, guardou(450)])).toEqual({ state: 'feito', text: 'Feito' })
    expect(ver([VENDAS, guardou(700)])).toEqual({ state: 'feito', text: 'Feito: você guardou R$ 700,00' })
    expect(ver([VENDAS, guardou(100)], '2026-12', '2027-01-02')).toEqual({ state: 'passou', text: 'Você guardou R$ 100,00' })
  })

  it('em mês que passou, fica na conta o que não foi guardado', () => {
    const jan = (txs: Transaction[]) => planFate(run(plano(1900, 1600), [VENDAS, ...txs], { today: '2027-01-02' }).view)
    expect(jan([])).toMatchObject({ box: 0, stay: 600 })
    expect(jan([guardou(100)])).toMatchObject({ box: 100, stay: 500 })
  })

  it('comissão atrasada não promete data; chegando uma parte, já pode guardar', () => {
    const itens = [...plano(1900, 1600), item('bonus', 300, ['BONUS'], { kind: 'entrada', moment: 'comissao' })]
    const ver = (txs: Transaction[], today: string) => savingStatus(run(itens, txs, { today }).view, today).text
    expect(ver([], '2026-12-18')).toBe('Quando a comissão cair, 20 dez')
    expect(ver([], '2026-12-28')).toBe('Quando a comissão cair')
    expect(ver([VENDAS], '2026-12-22')).toBe('A comissão caiu, pode guardar')
  })

  it('guardou mais do que sobrava: o bloco da caixinha para onde o dinheiro acaba', () => {
    const { view } = run(plano(1900, 1600), [VENDAS, guardou(900)])
    expect(planFate(view)).toEqual({ carry: 300, box: 600, stay: 0 })
    expect(planBlocks(view.sides[1], view).limit).toBeNull()
  })
})

describe('a fatura está no plano?', () => {
  const pagou = tx('2026-12-04', 'Pix para Banco Roxo S/A', 90, { nature: 'fatura' })
  it('só quando alguma conta deste mês é de quem recebe a fatura', () => {
    const tem = (items: PlanItem[], txs = [pagou]) => invoiceInPlan(run(items, txs).input, '2026-12')
    expect(tem([item('luz', 100, ['LUZ DO SUL'])])).toBe(false)
    expect(tem([item('cartao', 90, ['BANCO ROXO S A'])])).toBe(true)
    expect(tem([item('cartao', 90, ['BANCO ROXO S A'], { until_month: '2026-11' })])).toBe(false)
    expect(tem([item('cartao', 90, ['BANCO ROXO S A'])], [])).toBe(false)
  })
})
