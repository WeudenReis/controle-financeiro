import { describe, expect, it } from 'vitest'
import type { Account, BankItem, PlanItem, PlanMark, Transaction } from '@/types/finance'
import { dailySpend } from './daily'
import { makeTx } from './fixtures'

// Dezembro de 2026: 5º dia útil no dia 4, comissão no dia 20. Janeiro de 2027: 5º dia útil no dia 7.
const item = (name: string, amount: number, over: Partial<PlanItem> = {}): PlanItem => ({ id: name, kind: 'conta', name, amount, moment: 'salario', match: [name.toUpperCase()], match_amount: null, varies: false, from_month: '2026-01', until_month: null, debt_id: null, ...over })
const comissao = (name: string, amount: number, over: Partial<PlanItem> = {}) => item(name, amount, { moment: 'comissao', ...over })
const ENTRADAS = [item('Empresa', 2000, { kind: 'entrada' }), comissao('Vendas', 1500, { kind: 'entrada' })]
const conta = (balance: number) => [{ id: 'acc-bank', item_id: 'b1', type: 'BANK', balance } as Account, { id: 'cartao', item_id: 'b1', type: 'CREDIT', balance: 300 } as Account]
const banco = [{ item_id: 'b1', read_at: '2026-12-22T01:00:00.000Z', invested: 0 } as BankItem]
const saiu = (description: string, amount: number, date: string, over: Partial<Transaction> = {}) => makeTx({ description, amount, date, type: 'despesa', ...over })
const entrou = (description: string, amount: number, date: string, over: Partial<Transaction> = {}) => makeTx({ description, amount, date, type: 'receita', ...over })
const SALARIO = entrou('Empresa', 2000, '2026-12-04')
const COMISSAO = entrou('Vendas', 1500, '2026-12-20')

const dia = (today: string, saldo: number, items: PlanItem[], transactions: Transaction[], marks: PlanMark[] = []) =>
  dailySpend({ accounts: conta(saldo), banks: banco, plan: { plan: { items: [...ENTRADAS, ...items], links: [], marks }, txs: transactions, debts: [], cards: new Set(['cartao']), today } })

describe('para gastar hoje', () => {
  it('divide o que sobra na conta pelos dias até o próximo recebimento', () => {
    // 10 a 19 de dezembro: 10 dias até a comissão. Sobram 3.500 no mês, o plano manda guardar 2.800 e a comissão (1.500) não cobre 1.300 disso.
    expect(dia('2026-12-10', 2000, [], [SALARIO])).toMatchObject({ days: 10, next: { moment: 'comissao', payday: '2026-12-20' }, account: 2000, bills: 0, save: 0, ahead: 1300, start: 700, perDay: 70, left: 70, tomorrow: 77.77 })
  })

  it('tira da conta o que ainda falta pagar deste recebimento', () => {
    const contas = [item('Aluguel', 1200), item('Luz', 200)]
    const d = dia('2026-12-10', 900, contas, [SALARIO, saiu('Aluguel', 1200, '2026-12-05')])
    expect(d).toMatchObject({ bills: 200, short: 0 })
    // sobram 2.100, guardar 1.650; a comissão paga 1.500 e os 150 que faltam saem de agora
    expect(d).toMatchObject({ ahead: 150, start: 550, perDay: 55 })
  })

  it('depois da comissão, separa o que falta guardar', () => {
    const d = dia('2026-12-22', 3000, [], [SALARIO, COMISSAO, saiu('Aplicação RDB', 1000, '2026-12-21', { nature: 'investimento' })])
    expect(d).toMatchObject({ save: 1800, days: 16, start: 1200, perDay: 75, extra: 0, next: { moment: 'salario', payday: '2027-01-07' } })
  })

  it('guardou além do plano: a conta zera e ele fica sabendo quanto daria com o que sobrou lá', () => {
    const d = dia('2026-12-22', 0, [], [SALARIO, COMISSAO, saiu('Aplicação RDB', 3440, '2026-12-21', { nature: 'investimento' })])
    expect(d).toMatchObject({ save: 0, left: 0, short: 0, extra: 640, perDayWithExtra: 40 })
  })

  it('faltando dinheiro para as contas, não sobra nada e diz quanto falta', () => {
    const d = dia('2026-12-22', 50, [comissao('Internet', 100)], [SALARIO, COMISSAO, saiu('Aplicação RDB', 2700, '2026-12-21', { nature: 'investimento' })])
    expect(d).toMatchObject({ perDay: 0, left: 0, short: 50, tomorrow: 0 })
  })

  it('recebimento que não cobre as próprias contas puxa de agora', () => {
    const janeiro = item('IPVA', 2300, { from_month: '2027-01', until_month: '2027-01' })
    const d = dia('2026-12-22', 3000, [janeiro], [SALARIO, COMISSAO, saiu('Aplicação RDB', 2800, '2026-12-21', { nature: 'investimento' })])
    // 7 de janeiro entram 2.000 e saem 2.300
    expect(d).toMatchObject({ ahead: 300, start: 2700 })
  })

  it('gasto de hoje sai do dia, e a conta do dia não muda por causa dele', () => {
    const base = [SALARIO, COMISSAO, saiu('Aplicação RDB', 2800, '2026-12-21', { nature: 'investimento' })]
    const antes = dia('2026-12-22', 1600, [], base)!
    expect(antes).toMatchObject({ perDay: 100, left: 100, spent: 0 })
    // o banco já descontou 30 do saldo
    const doBanco = dia('2026-12-22', 1570, [], [...base, saiu('Mercado', 30, '2026-12-22')])!
    expect(doBanco).toMatchObject({ perDay: 100, spent: 30, left: 70, settled: 30, tomorrow: 104.66 })
    // anotado à mão na conta depois da leitura: o saldo de agora já conta
    const naMao = dia('2026-12-22', 1600, [], [...base, saiu('Mercado', 30, '2026-12-22', { source: 'manual', external_id: null, created_at: '2026-12-22T15:00:00.000Z' })])!
    expect(naMao).toMatchObject({ perDay: 100, spent: 30, left: 70, tomorrow: 104.66 })
    // sem dizer de que conta saiu
    const semConta = dia('2026-12-22', 1600, [], [...base, saiu('Mercado', 30, '2026-12-22', { source: 'manual', external_id: null, account_id: null })])!
    expect(semConta).toMatchObject({ perDay: 100, spent: 30, left: 70, settled: 0, tomorrow: 104.66 })
  })

  it('passou do dia: diz quanto e quanto dá amanhã', () => {
    const base = [SALARIO, COMISSAO, saiu('Aplicação RDB', 2800, '2026-12-21', { nature: 'investimento' })]
    expect(dia('2026-12-22', 1350, [], [...base, saiu('Mercado', 250, '2026-12-22')])).toMatchObject({ perDay: 100, left: 0, over: 150, tomorrow: 90 })
  })

  it('conta do plano, cartão de crédito, Caju e caixinha não são gasto do dia', () => {
    const base = [SALARIO, COMISSAO]
    const d = dia('2026-12-22', 3000, [comissao('Internet', 100)], [
      ...base,
      saiu('Internet', 100, '2026-12-22'),
      saiu('Loja', 80, '2026-12-22', { account_id: 'cartao' }),
      saiu('Padaria', 12, '2026-12-22', { account_id: null, wallet_id: 'caju' }),
      saiu('Aplicação RDB', 200, '2026-12-22', { nature: 'investimento' }),
      saiu('Seguro', 40, '2026-12-22', { status: 'agendado' }),
    ])
    expect(d).toMatchObject({ spent: 0, bills: 0 })
  })

  it('véspera do recebimento é o último dia; no dia seguinte o prazo já é outro', () => {
    expect(dia('2026-12-19', 2000, [], [SALARIO])).toMatchObject({ days: 1, tomorrow: null })
    // dia 20 e a comissão ainda não apareceu: não conta como dinheiro, e o prazo vai até o salário
    const atraso = dia('2026-12-20', 2000, [], [SALARIO])!
    expect(atraso).toMatchObject({ late: 'comissao', days: 18, next: { payday: '2027-01-07' }, account: 2000 })
    expect(atraso.start).toBeLessThanOrEqual(2000)
  })

  it('começo de janeiro: ainda valem as contas e o guardar da comissão de dezembro', () => {
    const txs = [SALARIO, COMISSAO, saiu('Aplicação RDB', 1000, '2026-12-21', { nature: 'investimento' })]
    const d = dia('2027-01-03', 3000, [comissao('Internet', 100)], txs)!
    expect(d).toMatchObject({ days: 4, next: { moment: 'salario', payday: '2027-01-07' }, bills: 100, save: 1700 })
    // guardou o resto depois da virada
    expect(dia('2027-01-03', 1300, [comissao('Internet', 100)], [...txs, saiu('Aplicação RDB', 1700, '2027-01-02', { nature: 'investimento' })])).toMatchObject({ save: 0 })
  })

  it('recebimento adiantado já conta', () => {
    const cedo = entrou('Vendas', 1500, '2026-12-18')
    expect(dia('2026-12-18', 3500, [], [SALARIO, cedo])).toMatchObject({ days: 20, next: { payday: '2027-01-07' } })
  })

  it('sem recebimento no plano não há o que mostrar', () => {
    expect(dailySpend({ accounts: conta(100), banks: banco, plan: { plan: { items: [item('Luz', 100)], links: [], marks: [] }, txs: [], debts: [], cards: new Set(), today: '2026-12-22' } })).toBeNull()
  })

  it('a conta da folha fecha: conta - contas - guardar - depois + gasto de hoje', () => {
    const d = dia('2026-12-22', 4234.56, [item('Aluguel', 700), comissao('Internet', 99.9)], [SALARIO, COMISSAO, saiu('Aluguel', 700, '2026-12-05'), saiu('Mercado', 37.41, '2026-12-22')])!
    expect(Math.round((d.account + d.marked - d.bills - d.save - d.ahead + d.settled) * 100)).toBe(Math.round(d.start * 100))
  })

  describe('o que o dono já disse e o banco ainda não mostrou', () => {
    const rdb = (amount: number) => saiu('Aplicação RDB', amount, '2026-12-20', { nature: 'investimento' })
    const base = [SALARIO, COMISSAO]
    const marca = (item_id: string, date: string | null): PlanMark => ({ item_id, month: '2026-12', state: 'pago', amount: null, date })

    it('"Já paguei" não libera o dinheiro da conta', () => {
      const contas = [comissao('Internet', 800)]
      const antes = dia('2026-12-22', 1000, contas, [...base, rdb(2700)])!
      expect(antes).toMatchObject({ bills: 800, marked: 0, start: 200 })
      expect(dia('2026-12-22', 1000, contas, [...base, rdb(2700)], [marca('Internet', '2026-12-22')])).toMatchObject({ bills: 0, marked: -800, start: 200, perDay: antes.perDay })
      // a leitura de outro dia já trouxe o saldo sem ele
      expect(dia('2026-12-22', 200, contas, [...base, rdb(2700)], [marca('Internet', '2026-12-20')])).toMatchObject({ marked: 0, start: 200 })
    })

    it('"Já recebi" soma o que ainda não caiu no saldo', () => {
      const d = dia('2026-12-22', 600, [], [SALARIO, rdb(2800)], [marca('Vendas', '2026-12-22')])!
      expect(d).toMatchObject({ marked: 1500, start: 2100, short: 0 })
    })

    it('registrado sem dizer a conta vale igual; com a conta, o saldo de agora já sabe', () => {
      const contas = [comissao('Internet', 100)]
      const solto = saiu('Internet', 100, '2026-12-22', { source: 'manual', external_id: null, account_id: null })
      expect(dia('2026-12-22', 1000, contas, [...base, rdb(3000), solto])).toMatchObject({ marked: -100, spent: 0, start: 900 })
      const naConta = { ...solto, account_id: 'acc-bank', created_at: '2026-12-22T15:00:00.000Z' }
      expect(dia('2026-12-22', 1000, contas, [...base, rdb(3000), naConta])).toMatchObject({ account: 900, marked: 0, start: 900 })
    })
  })

  describe('marcado na mão, mas o banco já trouxe sem reconhecer', () => {
    const rdb = saiu('Aplicação RDB', 2700, '2026-12-20', { nature: 'investimento' })
    const marca = (item_id: string, date: string): PlanMark => ({ item_id, month: '2026-12', state: 'pago', amount: null, date })
    const lido = (read_at: string, over: Partial<BankItem> = {}) => ({ ...banco[0], read_at, ...over }) as BankItem
    const ver = (today: string, saldo: number, txs: Transaction[], marks: PlanMark[], banks: BankItem[], accounts = conta(saldo)) =>
      dailySpend({ accounts, banks, plan: { plan: { items: [...ENTRADAS, comissao('Internet', 800)], links: [], marks }, txs, debts: [], cards: new Set(['cartao']), today } })

    it('entrada e saída não contam duas vezes', () => {
      const noite = [lido('2026-12-20T22:20:00.000Z')]
      const joao = entrou('Joao da Silva', 1500, '2026-12-20')
      expect(ver('2026-12-20', 4000, [SALARIO, joao], [marca('Vendas', '2026-12-20')], noite)).toMatchObject({ marked: 0, account: 4000 })
      const loja = saiu('Loja Qualquer', 800, '2026-12-22')
      expect(ver('2026-12-23', 200, [SALARIO, COMISSAO, rdb, loja], [marca('Internet', '2026-12-22')], [lido('2026-12-22T22:20:00.000Z')])).toMatchObject({ marked: 0, short: 0 })
      // valor bem diferente é outro lançamento
      expect(ver('2026-12-23', 1000, [SALARIO, COMISSAO, rdb, { ...loja, amount: 300 }], [marca('Internet', '2026-12-22')], [lido('2026-12-22T22:20:00.000Z')])).toMatchObject({ marked: -800 })
    })

    it('banco parado há semanas não segura a marca para sempre', () => {
      const dois = [...conta(1000), { id: 'velha', item_id: 'b2', type: 'BANK', balance: 0 } as Account]
      const bancos = [lido('2026-12-30T22:20:00.000Z'), lido('2026-12-08T22:20:00.000Z', { item_id: 'b2' })]
      expect(ver('2026-12-31', 1000, [SALARIO, COMISSAO, rdb], [marca('Internet', '2026-12-22')], bancos, dois)).toMatchObject({ marked: 0 })
    })
  })

  describe('mês fora do comum', () => {
    const pulou = (item_id: string, month = '2026-12'): PlanMark => ({ item_id, month, state: 'pulado', amount: null, date: null })
    const guardou = (amount: number, date: string) => saiu('Aplicação RDB', amount, date, { nature: 'investimento' })

    it('comissão que não vem não leva as contas dela junto', () => {
      const d = dia('2026-12-10', 1500, [comissao('Fatura', 800)], [SALARIO, guardou(1000, '2026-12-05')], [pulou('Vendas')])!
      expect(d).toMatchObject({ days: 28, ahead: 800, start: 700, perDay: 25, next: { payday: '2027-01-07' } })
      expect(dia('2026-12-20', 1500, [comissao('Fatura', 800)], [SALARIO, guardou(1000, '2026-12-05')], [pulou('Vendas')])).toMatchObject({ start: 700, late: null })
    })

    it('plano só com comissão: a de novembro não soma com a de dezembro', () => {
      const so = (today: string, saldo: number, txs: Transaction[]) => dailySpend({ accounts: conta(saldo), banks: banco, plan: { plan: { items: [ENTRADAS[1]], links: [], marks: [] }, txs, debts: [], cards: new Set(['cartao']), today } })
      const nov = entrou('Vendas', 1500, '2026-11-20')
      expect(so('2026-12-22', 1500, [nov, COMISSAO])).toMatchObject({ save: 1200, start: 300, short: 0 })
      // antes da de dezembro, quem vale é a de novembro
      expect(so('2026-12-10', 1500, [nov])).toMatchObject({ save: 1200, start: 300 })
    })

    it('comissão recebida em parte: o guardado já conta', () => {
      const bonus = comissao('Bonus', 500, { kind: 'entrada' })
      const txs = [SALARIO, COMISSAO, guardou(3200, '2026-12-21')]
      expect(dia('2026-12-22', 300, [bonus], txs)).toMatchObject({ short: 0, start: 300, late: 'comissao' })
      expect(dia('2026-12-22', 300, [bonus], txs, [pulou('Bonus')])).toMatchObject({ short: 0, start: 300, late: null })
    })

    it('guardar nunca faz faltar: leva só o que há', () => {
      expect(dia('2026-12-22', 1000, [comissao('Internet', 400)], [SALARIO, COMISSAO])).toMatchObject({ bills: 400, save: 600, start: 0, short: 0, left: 0 })
      expect(dia('2026-12-22', 300, [comissao('Internet', 400)], [SALARIO, COMISSAO])).toMatchObject({ bills: 400, save: 0, start: -100, short: 100 })
    })

    it('a virada do mês não apaga o que ficou em aberto', () => {
      const contas = [item('Luz', 150), comissao('Internet', 100)]
      const txs = [SALARIO, COMISSAO, guardou(2600, '2026-12-21')]
      const fim = dia('2026-12-31', 1000, contas, txs)!
      const virou = dia('2027-01-01', 1000, contas, txs)!
      expect([fim.bills, virou.bills, fim.start, virou.start]).toEqual([250, 250, 750, 750])
      // a comissão atrasada também não: as contas dela continuam por pagar
      const semComissao = [SALARIO, guardou(1000, '2026-12-05')]
      const atrasada = [comissao('Fatura', 1800)]
      expect(dia('2027-01-01', 1000, atrasada, semComissao)!.start).toBe(dia('2026-12-31', 1000, atrasada, semComissao)!.start)
    })

    it('um vale pequeno em janeiro não apaga dezembro', () => {
      const itens = [item('Vale', 300, { kind: 'entrada' }), item('Luz', 150)]
      const txs = [SALARIO, COMISSAO, entrou('Vale', 300, '2026-12-04'), guardou(1000, '2026-12-21')]
      const antes = dia('2027-01-01', 2500, itens, txs)!
      const depois = dia('2027-01-02', 2800, itens, [...txs, entrou('Vale', 300, '2027-01-02')])!
      expect([depois.bills, depois.save]).toEqual([antes.bills, antes.save])
      expect(depois.start - antes.start).toBe(300)
    })

    it('em janeiro, tirar e guardar o mesmo valor não abate do que falta guardar', () => {
      const txs = [SALARIO, COMISSAO, guardou(1000, '2026-12-21')]
      const antes = dia('2027-01-03', 2500, [], txs)!
      const depois = dia('2027-01-03', 2500, [], [...txs, saiu('Resgate RDB', 1000, '2027-01-02', { nature: 'investimento', type: 'receita' }), guardou(1000, '2027-01-02')])!
      expect([antes.save, depois.save]).toEqual([1800, 1800])
    })
  })
})
