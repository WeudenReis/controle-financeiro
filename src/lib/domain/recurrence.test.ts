import { describe, expect, it } from 'vitest'
import type { RecurrenceOverride, Transaction } from '@/types/finance'
import { addDays } from './dates'
import { buildFixture, FIXTURE_TODAY, makeTx } from './fixtures'
import { detectRecurrences, recurringTransactionIds, upcoming } from './recurrence'
import type { Recurrence } from './types'

const T = FIXTURE_TODAY
const txs = buildFixture()
const recs = detectRecurrences(txs, [], T)
const find = (key: string, type: 'receita' | 'despesa' = 'despesa') => recs.find((r) => r.key === key && r.type === type)

describe('detectRecurrences: o que É recorrente', () => {
  it('salário mensal, mesmo caindo em dias diferentes e com valor variando pouco', () => {
    const r = find('SALARIO EMPRESA XYZ LTDA', 'receita')!
    expect(r).toBeDefined()
    expect(r.frequency).toBe('mensal')
    expect(r.status).toBe('ativa')
    expect(r.occurrences).toBe(7)
    expect(r.dayOfMonth).toBe(6)
    expect(r.source).toBe('detectada')
    expect(r.nextDate).toBe('2027-01-06')
  })
  it('aluguel e assinaturas fixas', () => {
    expect(find('ALUGUEL IMOBILIARIA BOA VISTA')).toMatchObject({ kind: 'fixo', frequency: 'mensal', amount: 1500, monthlyAmount: 1500, dayOfMonth: 10, status: 'ativa', nextDate: '2027-01-10' })
    expect(find('SPOTIFY AB')).toMatchObject({ kind: 'fixo', amount: 21.9, nextDate: '2027-01-15' })
  })
  it('Netflix: fixa com aumento de preço detectado', () => {
    const r = find('NETFLIX.COM')!
    expect(r.kind).toBe('fixo')
    expect(r.amount).toBe(44.9)
    expect(r.priceChangePct).toBe(12.5)
    expect(find('SPOTIFY AB')!.priceChangePct).toBeNull()
  })
  it('conta de luz que varia é variável', () => {
    const r = find('ENEL DISTRIBUICAO GOIAS')!
    expect(r.kind).toBe('variavel')
    expect(r.frequency).toBe('mensal')
    expect(r.priceChangePct).toBeNull()
    expect(r.averageAmount).toBeGreaterThan(200)
    expect(r.averageAmount).toBeLessThan(260)
    expect(r.status).toBe('ativa')
  })
  it('assinatura que parou há mais de um ciclo e meio fica encerrada, sem próxima data', () => {
    const r = find('ASSINATURA REVISTA TECH')!
    expect(r.status).toBe('encerrada')
    expect(r.nextDate).toBeNull()
    expect(r.lastDate).toBe('2026-09-08')
  })
});

describe('detectRecurrences: o que NÃO é recorrente', () => {
  it('mercado, iFood e Uber são hábito', () => {
    expect(find('SUPERMERCADO BOM PRECO')).toBeUndefined()
    expect(find('IFOOD')).toBeUndefined()
    expect(find('UBER')).toBeUndefined()
  })
  it('transferência própria, fatura, investimento, estorno e ganho extra ficam de fora', () => {
    const chaves = recs.map((r) => r.key)
    for (const k of ['MESMA TITULARIDADE', 'PAGAMENTO FATURA CARTAO', 'APLICACAO CDB', 'PAGAMENTO RECEBIDO', 'FREELA SITE', 'VENDA DE BICICLETA']) {
      expect(chaves).not.toContain(k)
    }
  })
  it('sem cartão, a fatura (gasto comum) pode ser recorrente; com cartão não entra', () => {
    const sem = detectRecurrences(buildFixture({ hasCreditAccount: false }), [], T)
    expect(sem.some((r) => r.key === 'PAGAMENTO FATURA CARTAO')).toBe(true)
    expect(sem.some((r) => r.kind === 'parcelado')).toBe(false)
  })
  it('agendado não conta como ocorrência', () => {
    const base = [1, 2, 3].map((i) => makeTx({ description: 'PLANO X', amount: 50, type: 'despesa', date: `2026-0${i + 5}-10` }))
    const agendado = makeTx({ description: 'OUTRO', amount: 50, type: 'despesa', date: '2026-12-20', status: 'agendado' })
    expect(detectRecurrences([...base, agendado], [], T).map((r) => r.key)).toEqual(['PLANO X'])
    const soAgendados = [6, 7, 8].map((m) => makeTx({ description: 'PLANO Y', amount: 50, type: 'despesa', date: `2026-0${m}-10`, status: 'agendado' }))
    expect(detectRecurrences(soAgendados, [], T)).toEqual([])
  })
});

describe('parcelado', () => {
  const r = find('LOJA ELETRO TUDO')!
  it('aparece separado, com parcela atual, total e o que falta', () => {
    expect(r.kind).toBe('parcelado')
    expect(r).toMatchObject({ installmentNumber: 6, installmentTotal: 10, remainingInstallments: 4, remainingAmount: 1000, endMonth: '2027-03', status: 'ativa', nextDate: '2026-12-18', amount: 250, monthlyAmount: 250 })
  })
  it('não entra nos ids de recorrentes fixos/variáveis, os demais entram (ativos ou encerrados)', () => {
    const ids = recurringTransactionIds(recs)
    for (const id of r.transactionIds) expect(ids.has(id)).toBe(false)
    for (const id of find('ASSINATURA REVISTA TECH')!.transactionIds) expect(ids.has(id)).toBe(true)
    for (const id of find('ENEL DISTRIBUICAO GOIAS')!.transactionIds) expect(ids.has(id)).toBe(true)
  })
  it('encerrada quando a última parcela já veio', () => {
    const fim = [9, 10].map((n) => makeTx({ description: `TV PARC ${n}/10`, amount: 100, type: 'despesa', date: `2026-1${n - 9}-10`, installment_number: n, installment_total: 10 }))
    const [p] = detectRecurrences(fim, [], T)
    expect(p).toMatchObject({ status: 'encerrada', remainingInstallments: 0, nextDate: null, endMonth: '2026-11' })
  })
  it('não é misturado com fixo do mesmo lugar', () => {
    const mix = [
      ...[6, 7, 8].map((m) => makeTx({ description: 'LOJA Z', amount: 90, type: 'despesa', date: `2026-0${m}-05` })),
      makeTx({ description: 'LOJA Z PARC 1/3', amount: 90, type: 'despesa', date: '2026-08-06', installment_number: 1, installment_total: 3 }),
    ]
    expect(detectRecurrences(mix, [], T).map((x) => x.kind).sort()).toEqual(['fixo', 'parcelado'])
  })
});

describe('decisão do dono ganha da detecção', () => {
  const ov = (key: string, decision: 'sim' | 'nao', label: string | null = null): RecurrenceOverride => ({ key, decision, label })
  it("'nao' remove o grupo", () => {
    expect(detectRecurrences(txs, [ov('ALUGUEL IMOBILIARIA BOA VISTA', 'nao')], T).some((r) => r.key === 'ALUGUEL IMOBILIARIA BOA VISTA')).toBe(false)
  })
  it("'sim' torna recorrente mesmo com 1 ocorrência, com o nome do dono", () => {
    const so1: Transaction[] = [makeTx({ description: 'CURSO DE INGLES 5/12', amount: 200, type: 'despesa', date: '2026-12-05' })]
    const [r] = detectRecurrences(so1, [ov('CURSO DE INGLES', 'sim', 'Inglês')], T)
    expect(r).toMatchObject({ label: 'Inglês', source: 'confirmada', frequency: 'mensal', occurrences: 1, nextDate: '2027-01-05', status: 'ativa' })
  })
  it("'sim' em hábito (mercado) confirma e usa o total por mês", () => {
    const r = detectRecurrences(txs, [ov('SUPERMERCADO BOM PRECO', 'sim')], T).find((x) => x.key === 'SUPERMERCADO BOM PRECO')!
    expect(r.source).toBe('confirmada')
    expect(r.monthlyAmount).toBeGreaterThan(r.averageAmount * 3)
  })
  it('is_recurring marcado na mão confirma com 2 lançamentos', () => {
    const dois = [
      makeTx({ description: 'Academia', amount: 120, type: 'despesa', date: '2026-11-03', is_recurring: true, source: 'manual' }),
      makeTx({ description: 'Academia', amount: 120, type: 'despesa', date: '2026-12-03', source: 'manual' }),
    ]
    const [r] = detectRecurrences(dois, [], T)
    expect(r).toMatchObject({ source: 'confirmada', kind: 'fixo', label: 'Academia', occurrences: 2 })
    expect(detectRecurrences(dois.map((t) => ({ ...t, is_recurring: false })), [], T)).toEqual([])
  })
});

describe('outras frequências e limites', () => {
  it('semanal (4+ ocorrências, valor estável) e anual (2+)', () => {
    const sem = [1, 8, 15, 22, 29].map((d) => makeTx({ description: 'FEIRA DO BAIRRO', amount: 60, type: 'despesa', date: `2026-10-${String(d).padStart(2, '0')}` }))
    const hoje = '2026-11-02'
    const [s] = detectRecurrences(sem, [], hoje)
    expect(s).toMatchObject({ frequency: 'semanal', status: 'ativa', nextDate: '2026-11-05', dayOfMonth: null })
    expect(s.monthlyAmount).toBe(260)
    const anual = [makeTx({ description: 'SEGURO AUTO', amount: 2400, type: 'despesa', date: '2025-08-20' }), makeTx({ description: 'SEGURO AUTO', amount: 2480, type: 'despesa', date: '2026-08-20' })]
    const [a] = detectRecurrences(anual, [], T)
    expect(a).toMatchObject({ frequency: 'anual', status: 'ativa', nextDate: '2027-08-20' })
    expect(a.monthlyAmount).toBeCloseTo(2440 / 12, 1)
  })
  it('dois lançamentos mensais NÃO bastam sem o dono confirmar; intervalo irregular também não', () => {
    const dois = [makeTx({ description: 'LOJA A', amount: 50, type: 'despesa', date: '2026-10-05' }), makeTx({ description: 'LOJA A', amount: 50, type: 'despesa', date: '2026-11-05' })]
    expect(detectRecurrences(dois, [], T)).toEqual([])
    const irregular = ['2026-06-05', '2026-08-20', '2026-11-02'].map((d) => makeTx({ description: 'LOJA B', amount: 50, type: 'despesa', date: d }))
    expect(detectRecurrences(irregular, [], T)).toEqual([])
  })
  it('valor muito variável (CV acima de 60%) não é recorrente', () => {
    const v = [30, 400, 15, 900].map((a, i) => makeTx({ description: 'LOJA C', amount: a, type: 'despesa', date: `2026-0${i + 6}-10` }))
    expect(detectRecurrences(v, [], T)).toEqual([])
  })
})

describe('upcoming', () => {
  const lista = upcoming(recs, T, 30)
  it('próximas cobranças dos próximos 30 dias, ordenadas por data', () => {
    expect(lista.map((x) => x.date)).toEqual([...lista.map((x) => x.date)].sort())
    const nomes = lista.map((x) => x.key)
    expect(nomes).toContain('LOJA ELETRO TUDO')
    expect(nomes).toContain('NETFLIX.COM')
    expect(nomes).not.toContain('ASSINATURA REVISTA TECH')
    expect(lista.every((x) => x.date >= T && x.date <= '2027-01-14')).toBe(true)
    expect(lista[0]).toMatchObject({ key: 'LOJA ELETRO TUDO', date: '2026-12-18', amount: 250 })
  })
  it('parcelado não passa do número de parcelas que faltam', () => {
    const fake = { ...(recs.find((r) => r.kind === 'parcelado') as Recurrence), remainingInstallments: 1 }
    expect(upcoming([fake], T, 120)).toHaveLength(1)
  })
})

describe('comissão semanal', () => {
  const semana = (i: number) => addDays('2026-11-06', i * 7)
  const comissao = (valores: number[], extra = {}) =>
    valores.map((amount, i) => makeTx({ id: `c${i}`, description: 'Comissão Caju', type: 'receita', category: 'Comissão', amount, date: semana(i), ...extra }))

  it('entrada semanal com valor que varia é detectada', () => {
    const [r] = detectRecurrences(comissao([320, 180, 410, 260, 300]), [], '2026-12-06')
    expect(r).toMatchObject({ frequency: 'semanal', type: 'receita', source: 'detectada', nextDate: '2026-12-11' })
  })
  it('com a marca do dono, duas semanas já bastam', () => {
    const [r] = detectRecurrences(comissao([320, 90], { is_recurring: true }), [], '2026-11-15')
    expect(r).toMatchObject({ frequency: 'semanal', source: 'confirmada', nextDate: '2026-11-20' })
  })
  it('gasto semanal que varia muito não vira recorrente', () => {
    expect(detectRecurrences(comissao([320, 90, 410, 150, 300], { type: 'despesa' }), [], '2026-12-06')).toHaveLength(0)
  })
})

describe('nome do recorrente', () => {
  it('mostra quem recebe, sem "Transferência para"', () => {
    const txs = ['2026-10-05', '2026-11-05', '2026-12-05'].map((date, i) => makeTx({ id: `n${i}`, description: 'Transferência para Escola Modelo LTDA', amount: 300, date, type: 'despesa' }))
    expect(detectRecurrences(txs, [], '2026-12-15')[0].label).toBe('Escola Modelo Ltda')
  })
})

describe('hábito não é conta a vencer', () => {
  const mensal = (category: string, valores: number[], extra = {}) =>
    valores.map((amount, i) => makeTx({ id: `h${i}`, description: '99 Food', type: 'despesa', category, amount, date: `2026-${10 + i}-27`, ...extra }))

  it('comida pedida todo mês, mesmo com valor igual, não vira conta', () => {
    expect(detectRecurrences(mensal('Alimentação', [40, 40, 40]), [], '2026-12-28')).toHaveLength(0)
  })
  it('compra de valor instável em categoria de hábito não vira conta', () => {
    expect(detectRecurrences(mensal('Lazer', [40, 95, 60]), [], '2026-12-28')).toHaveLength(0)
  })
  it('valor estável em categoria de hábito continua valendo, como academia em Saúde', () => {
    expect(detectRecurrences(mensal('Saúde', [99.9, 99.9, 99.9]), [], '2026-12-28')).toHaveLength(1)
  })
  it('se ele confirmar que é recorrente, vale a palavra dele', () => {
    expect(detectRecurrences(mensal('Alimentação', [40, 95, 60], { is_recurring: true }), [], '2026-12-28')).toHaveLength(1)
  })
})
