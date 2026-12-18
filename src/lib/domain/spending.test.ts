import { describe, expect, it } from 'vitest'
import type { Transaction } from '@/types/finance'
import { makeTx } from './fixtures'
import { outsideTransferIds } from './own-transfers'
import { peopleFlow, savingTips } from './spending'
import { monthHistory, monthSummary } from './summary'

const out = (description: string, amount: number, date: string, p: Partial<Transaction> = {}) => makeTx({ description, amount, type: 'despesa', date, ...p })
const inn = (description: string, amount: number, date: string, p: Partial<Transaction> = {}) => makeTx({ description, amount, type: 'receita', date, ...p })
const card = new Set(['acc-card'])

describe('Pix para conta própria', () => {
  const salario = inn('Salário', 1000, '2026-12-04', { category: 'Salário' })
  const paraNubank = out('Pix para Titular Teste', 250, '2026-12-16', { nature: 'transferencia' })
  const chegou = inn('Transferência de Titular Teste', 250, '2026-12-17', { nature: 'transferencia', account_id: 'acc-bank-2' })
  const sumiu = out('Pix para Titular Teste', 196, '2026-12-16', { nature: 'transferencia' })
  const veio = inn('Pix de Titular Teste', 80, '2026-12-10', { nature: 'transferencia' })

  it('com as duas pontas no Poupi não conta; sem a outra ponta, sai ou entra', () => {
    const txs = [salario, paraNubank, chegou, sumiu, veio]
    expect(outsideTransferIds(txs)).toEqual(new Set([sumiu.id, veio.id]))
    const s = monthSummary(txs, '2026-12', new Set(), '2026-12-18')
    expect(s).toMatchObject({ income: 1000, received: 1080, paid: 196, ownIn: 80, ownOut: 196, leftover: 884 })
    expect(monthHistory(txs, '2026-12', 1)[0].leftover).toBe(884)
  })

  it('a outra ponta vale até 3 dias e uma vez só', () => {
    const longe = inn('Transferência de Titular Teste', 196, '2026-12-21', { nature: 'transferencia', account_id: 'acc-bank-2' })
    expect(outsideTransferIds([sumiu, longe]).size).toBe(2)
    const perto = inn('Transferência de Titular Teste', 196, '2026-12-18', { nature: 'transferencia', account_id: 'acc-bank-2' })
    const outro = out('Pix para Titular Teste', 196, '2026-12-17', { nature: 'transferencia' })
    expect(outsideTransferIds([sumiu, perto, outro])).toEqual(new Set([outro.id]))
  })

  it('agendado e lançamento do cartão ficam fora', () => {
    expect(outsideTransferIds([out('Pix para Titular Teste', 9, '2026-12-30', { nature: 'transferencia', status: 'agendado' })]).size).toBe(0)
    expect(outsideTransferIds([inn('Valor adicionado', 9, '2026-12-10', { nature: 'transferencia', account_id: 'acc-card' })], card).size).toBe(0)
  })
})

describe('Pix para pessoas', () => {
  it('junta a mesma pessoa com o nome cortado e mostra o que ela devolveu', () => {
    const txs = [
      out('Pix para Fernanda Lima Costa Rib', 77.56, '2026-12-05', { category: 'Pix e transferências' }),
      out('Pix para Fernanda Lima Costa Rib', 41, '2026-12-14', { category: 'Pix e transferências' }),
      out('Pix para Joao Pedro Alves de Souz', 309, '2026-12-04', { category: 'Pix e transferências' }),
      inn('Pix de Fernanda Lima', 22.5, '2026-12-06', { category: 'Outros' }),
      // categoria de verdade já diz o que é: fora
      out('Pix para Faculdade Exemplo', 495.47, '2026-12-04', { category: 'Educação' }),
      out('Pix para Joao Pedro Alves de Souz', 70, '2026-11-30', { category: 'Pix e transferências' }),
      out('Pix Enviado Barbearia do Ze', 30, '2026-12-20', { category: 'Pix e transferências' }),
    ]
    expect(peopleFlow(txs, '2026-12')).toEqual([
      { key: 'JOAO PEDRO ALVES DE SOUZ', name: 'Joao Pedro Alves de Souz', sent: 309, count: 1, back: 0 },
      { key: 'FERNANDA LIMA COSTA RIB', name: 'Fernanda Lima Costa Rib', sent: 118.56, count: 2, back: 22.5 },
      expect.objectContaining({ name: 'Barbearia do Ze', sent: 30 }),
    ])
  })
})

describe('onde dá para economizar', () => {
  const kinds = (txs: Transaction[], month = '2026-12') => savingTips(txs, month).map((t) => [t.kind, t.amount, t.note])

  it('juros e multas dos últimos 3 meses', () => {
    const txs = [
      out('Juros de atraso', 24.89, '2026-12-04', { account_id: 'acc-card', category: 'Juros e multas' }),
      out('Multa de atraso', 5.01, '2026-11-04', { account_id: 'acc-card', category: 'Outros' }),
      out('Juros de atraso', 90, '2026-08-04', { category: 'Juros e multas' }),
    ]
    expect(kinds(txs)).toEqual([['juros', 29.9, 'Em 2 meses. Some com as contas pagas em dia.']])
  })

  it('fatura parcelada mostra os juros', () => {
    const txs = [
      inn('Crédito de parcelamento', 172.98, '2026-12-04', { nature: 'fatura', account_id: 'acc-card' }),
      ...[1, 2, 3].map((n) => out('Parcelamento de Fatura', 84.21, `2026-${n === 1 ? '12-04' : n === 2 ? '12-09' : '01-16'}`.replace('2026-01', '2027-01'), { nature: 'fatura', account_id: 'acc-card', installment_number: n, installment_total: 3, status: n === 3 ? 'agendado' : 'pago' })),
    ]
    expect(kinds(txs)).toEqual([['parcelamento', 79.65, 'De juros para parcelar R$ 172,98 em 3 vezes.']])
  })

  it('delivery e corridas pela média por mês; Uber Eats é delivery, não corrida', () => {
    const txs = [
      out('Pix para Mcdonald\'s', 72.4, '2026-12-16', { category: 'Alimentação' }),
      out('99 Food', 60, '2026-11-10', { category: 'Alimentação' }),
      out('UBER EATS', 30, '2026-11-11', { category: 'Alimentação' }),
      out('Uber do Brasil Tecnologia', 40, '2026-11-12', { category: 'Transporte' }),
      out('Mercado Alianca', 300, '2026-10-02', { category: 'Mercado' }),
    ]
    expect(kinds(txs)).toEqual([
      ['delivery', 54.13, 'Por mês. Pela metade, sobram R$ 27,07.'],
      ['corridas', 13.33, 'Por mês. Pela metade, sobram R$ 6,67.'],
    ])
  })

  it('gastos pequenos só com 8 ou mais no mês, sem os fixos e sem juros', () => {
    const small = Array.from({ length: 8 }, (_, i) => out('Pix para Carlos', 11, `2026-12-${String(i + 1).padStart(2, '0')}`))
    const fixo = out('Spotify', 21.9, '2026-12-10', { category: 'Assinaturas', id: 'fixo' })
    const juros = out('IOF', 0.03, '2026-12-04', { category: 'Juros e multas' })
    const tips = savingTips([...small, fixo, juros], '2026-12', new Set(['fixo']))
    expect(tips.find((t) => t.kind === 'pequenos')).toEqual({ kind: 'pequenos', title: 'Gastos pequenos', amount: 88, note: '8 de até R$ 25,00 em dezembro.' })
    expect(savingTips(small.slice(1), '2026-12').some((t) => t.kind === 'pequenos')).toBe(false)
  })

  it('sem gasto no período, nada', () => {
    expect(savingTips([inn('Salário', 1000, '2026-12-04')], '2026-12')).toEqual([])
  })
})
