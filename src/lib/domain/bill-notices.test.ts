import { describe, expect, it } from 'vitest'
import type { PlanItem, PlanMark, Snapshot, Transaction } from '@/types/finance'
import { billNotices, nextCheck, secondsLeft, tooLate } from './bill-notices'
import { makeTx } from './fixtures'

// Dezembro de 2026: 5º dia útil no dia 4 (sexta; o 5º cai no sábado), comissão no dia 20.
const item = (name: string, amount: number, over: Partial<PlanItem> = {}): PlanItem => ({ id: name, kind: 'conta', name, amount, moment: 'salario', match: [name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()], match_amount: null, varies: false, from_month: '2026-01', until_month: null, debt_id: null, ...over })
const comissao = (name: string, amount: number, over: Partial<PlanItem> = {}) => item(name, amount, { moment: 'comissao', ...over })
const pago = (description: string, amount: number, date: string, over: Partial<Transaction> = {}) => makeTx({ description, amount, date, type: 'despesa', ...over })
const snap = (items: PlanItem[], transactions: Transaction[] = [], marks: PlanMark[] = []) => ({ transactions, accounts: [], debts: [], plan: { items, links: [], marks } }) as unknown as Snapshot
const real = (s: string) => s.replace(/\u00a0/g, ' ')
const ver = (s: Snapshot, dia: string) => billNotices(s, dia).map((n) => [n.topic, real(n.title), real(n.body), n.path])

const CONTAS = [item('Aluguel', 600), item('Luz', 150), comissao('Internet', 99.9), comissao('Academia', 80), comissao('Celular', 55), comissao('Streaming', 29.9)]

describe('avisos das contas', () => {
  it('avisa na véspera e no dia, do maior para o menor, e cala nos outros', () => {
    expect(ver(snap(CONTAS), '2026-12-02')).toEqual([])
    expect(ver(snap(CONTAS), '2026-12-03')).toEqual([['amanha', 'Amanhã: 2 contas, R$ 750,00', 'Aluguel e Luz', '/plan']])
    expect(ver(snap(CONTAS), '2026-12-04')).toEqual([['hoje', 'Hoje: 2 contas, R$ 750,00', 'Aluguel e Luz', '/plan']])
    expect(ver(snap(CONTAS), '2026-12-19')).toEqual([['amanha', 'Amanhã: 4 contas, R$ 264,80', 'Internet, Academia, Celular e mais 1', '/plan']])
  })

  it('conta paga ou tirada do mês não entra; paga em parte entra pelo que falta', () => {
    const s = snap(CONTAS, [pago('Aluguel', 250, '2026-12-01')], [{ item_id: 'Luz', month: '2026-12', state: 'pulado', amount: null, date: null }])
    expect(ver(s, '2026-12-03')).toEqual([['amanha', 'Amanhã vence: Aluguel', 'R$ 350,00', '/plan']])
    expect(ver(snap(CONTAS, [pago('Aluguel', 600, '2026-12-02'), pago('Luz', 150, '2026-12-02')]), '2026-12-03')).toEqual([])
  })

  it('pergunta pelo que ficou em aberto dois e cinco dias depois, e só', () => {
    const s = snap(CONTAS, [pago('Aluguel', 600, '2026-12-04')])
    const dias = ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']
    expect(dias.filter((d) => ver(s, d).length > 0)).toEqual(['2026-12-06', '2026-12-09'])
    expect(ver(s, '2026-12-06')).toEqual([['aberto', 'Ainda em aberto: Luz', 'R$ 150,00. Já pagou? Marque no Plano.', '/plan']])
    expect(ver(snap(CONTAS), '2026-12-06')).toEqual([['aberto', '2 contas ainda em aberto', 'Aluguel e Luz, R$ 750,00. Já pagou? Marque no Plano.', '/plan']])
  })

  it('gasto com data marcada avisa junto, sem repetir o que já é conta do plano', () => {
    const ipva = pago('IPVA', 1240, '2027-01-01', { status: 'agendado' })
    expect(ver(snap(CONTAS, [ipva]), '2026-12-31')).toEqual([['amanha', 'Amanhã vence: IPVA', 'R$ 1.240,00', '/transactions?dia=2027-01-01']])
    const luz = pago('Luz', 150, '2026-12-04', { status: 'agendado' })
    expect(ver(snap(CONTAS, [luz, pago('Seguro', 50, '2026-12-04', { status: 'agendado' })]), '2026-12-04')).toEqual([['hoje', 'Hoje: 3 contas, R$ 800,00', 'Aluguel, Luz e Seguro', '/plan']])
    // entrada marcada não é conta
    expect(ver(snap([], [makeTx({ description: 'Bônus', amount: 90, type: 'receita', date: '2026-12-04', status: 'agendado' })]), '2026-12-04')).toEqual([])
  })

  it('o que ele tirou da soma, e parcela futura do cartão, não são conta a vencer', () => {
    const marcado = (over: Partial<Transaction>) => pago('Loja', 100, '2026-12-04', { status: 'agendado', ...over })
    for (const nature of ['ignorada', 'investimento', 'transferencia', 'fatura', 'estorno'] as const) expect(ver(snap([], [marcado({ nature })]), '2026-12-04')).toEqual([])
    const comCartao = { ...snap([], [marcado({ account_id: 'cartao' })]), accounts: [{ id: 'cartao', type: 'CREDIT' }] } as unknown as Snapshot
    expect(ver(comCartao, '2026-12-04')).toEqual([])
    expect(ver(snap([], [marcado({})]), '2026-12-04')).toHaveLength(1)
  })

  it('Pix marcado sem nome, do valor exato de uma conta em aberto, é ela', () => {
    const semNome = (amount: number) => pago('Pix enviado', amount, '2026-12-04', { status: 'agendado' })
    expect(ver(snap(CONTAS, [semNome(150)]), '2026-12-04')[0][1]).toBe('Hoje: 2 contas, R$ 750,00')
    expect(ver(snap(CONTAS, [semNome(151)]), '2026-12-04')[0][1]).toBe('Hoje: 3 contas, R$ 901,00')
  })

  it('manda guardar só com a comissão na conta e as contas dela pagas, pelo que falta', () => {
    const itens = [item('Salário', 1000, { kind: 'entrada' }), comissao('Comissão', 500, { kind: 'entrada' }), comissao('Internet', 100)]
    const chegou = makeTx({ description: 'Comissão', amount: 500, type: 'receita', date: '2026-12-16' })
    const guardou = (amount: number) => pago('Caixinha', amount, '2026-12-17', { nature: 'investimento' })
    expect(ver(snap(itens), '2026-12-17')).toEqual([])
    expect(ver(snap(itens, [chegou]), '2026-12-17')).toEqual([])
    const quite = [chegou, pago('Internet', 100, '2026-12-16')]
    expect(ver(snap(itens, quite), '2026-12-17')).toEqual([['guardar', 'Guarde R$ 1.100,00 na caixinha', 'As contas da comissão estão pagas.', '/plan']])
    expect(ver(snap(itens, [...quite, guardou(300)]), '2026-12-18')).toEqual([['guardar', 'Guarde R$ 800,00 na caixinha', 'Já foram R$ 300,00 neste mês.', '/plan']])
    expect(ver(snap(itens, [...quite, guardou(1100)]), '2026-12-18')).toEqual([])
  })

  it('sem plano e sem nada marcado, silêncio', () => {
    expect(ver(snap([]), '2026-12-20')).toEqual([])
  })
})

describe('hora do aviso', () => {
  it('o próximo horário é hoje ou amanhã, no fuso de Brasília', () => {
    expect(nextCheck('09:00', '2026-12-22', new Date('2026-12-22T11:59:00Z')).toISOString()).toBe('2026-12-22T12:00:00.000Z')
    expect(nextCheck('09:00', '2026-12-22', new Date('2026-12-22T12:00:00Z')).toISOString()).toBe('2026-12-23T12:00:00.000Z')
    expect(nextCheck('23:30', '2026-12-31', new Date('2027-01-01T02:45:00Z')).toISOString()).toBe('2027-01-02T02:30:00.000Z')
  })
  it('horas depois, espera o dia seguinte', () => {
    const due = new Date('2026-12-22T12:00:00Z')
    expect(tooLate(due, new Date('2026-12-22T17:00:00Z'))).toBe(false)
    expect(tooLate(due, new Date('2026-12-22T19:00:00Z'))).toBe(true)
  })
  it('o aviso vale até a meia-noite de Brasília', () => {
    expect(secondsLeft('2026-12-22', new Date('2026-12-22T23:00:00Z'))).toBe(4 * 3600)
    expect(secondsLeft('2026-12-22', new Date('2026-12-23T02:59:50Z'))).toBe(60)
  })
})

describe('aviso do cofre', () => {
  const tirou = (amount: number, date: string, visto: string, over: Partial<Transaction> = {}) => makeTx({ description: 'Resgate RDB', amount, date, type: 'receita', nature: 'investimento', created_at: visto, ...over })
  const com = (transactions: Transaction[], ok: string[] = [], since: string | null = '2026-12-01') => ({ ...snap([], transactions), vault: { since, ok } }) as unknown as Snapshot
  // conferência das 9h em Brasília do dia 12
  const desde = new Date('2026-12-11T12:00:00.000Z')
  const avisos = (s: Snapshot, dia = '2026-12-12') => billNotices(s, dia, { from: desde, to: new Date('2026-12-12T12:00:00.000Z') }).map((n) => [n.topic, real(n.title), real(n.body), n.path])

  it('fala do que apareceu desde a última conferência, uma vez', () => {
    const novo = tirou(120, '2026-12-11', '2026-12-12T01:00:00.000Z')
    const velho = tirou(30, '2026-12-10', '2026-12-11T01:00:00.000Z')
    expect(avisos(com([velho, novo]))).toEqual([['cofre', 'Saíram R$ 120,00 do cofre', 'Faltam R$ 150,00 para ele voltar ao que era. Era para tirar? Marque no Poupi.', '/dashboard?cofre=1']])
    expect(avisos(com([velho]))).toEqual([])
    // chegou depois desta conferência: fica para a próxima
    expect(avisos(com([tirou(40, '2026-12-12', '2026-12-12T12:00:00.000Z')]))).toEqual([])
  })

  it('cala com o cofre aberto, com a retirada já marcada e com a que é anterior a ele', () => {
    const t = tirou(120, '2026-12-11', '2026-12-12T01:00:00.000Z')
    expect(avisos(com([t], [], null))).toEqual([])
    expect(avisos(com([t], [t.id]))).toEqual([])
    expect(avisos(com([t], [], '2026-12-11'))).toEqual([])
    // extrato antigo importado hoje
    expect(avisos(com([tirou(120, '2026-12-02', '2026-12-12T01:00:00.000Z')]))).toEqual([])
  })
})
