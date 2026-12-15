import { describe, expect, it } from 'vitest'
import { makeTx } from './fixtures'
import { categoryFromMerchant, sameParty } from './merchants'
import { pendingParties } from './organize'
import { applyRules } from './rules'

// nomes inventados
const pix = (id: string, nome: string, amount: number, date: string, extra = {}) =>
  makeTx({ id, description: `Pix para ${nome}`, type: 'despesa', category: 'Pix e transferências', source: 'pluggy', amount, date, ...extra })
const regra = (key: string, category: string) => ({ id: key, key, type: 'despesa' as const, category, nature: null, created_at: '' })

describe('categoria pelo nome de quem recebeu', () => {
  it('reconhece comida, mercado, combustível e o resto', () => {
    const casos: Array<[string, string]> = [
      ["Pix para Mcdonald's", 'Alimentação'], ['Pix para Rei da Pamonha', 'Alimentação'], ['Pix para Sky Gurume', 'Alimentação'], ['Mp *Todayburger', 'Alimentação'],
      ['99 Food Ltda.', 'Alimentação'], ['Pix para Bar do Zeca', 'Alimentação'], ['Pix para Pimpao Mini Mercato', 'Mercado'], ['Auto Posto Central', 'Transporte'],
      ['99 Tecnologia LTDA', 'Transporte'], ['Pix para Shpp Brasil Instituicao D', 'Compras'], ['Ingresso Com', 'Lazer'], ['Pix para Detran Go', 'Impostos e taxas'],
    ]
    for (const [d, c] of casos) expect([d, categoryFromMerchant(d, 'despesa')]).toEqual([d, c])
  })
  it('nome de pessoa não vira categoria', () => {
    for (const d of ['Pix para Maria Barbosa', 'Pix para Marcos Barros', 'Pix para Joana Cafezeiro', 'Pix para Pedro Postigo', 'Pix para Mercado Pago', 'Pix para Ana Lancaster'])
      expect([d, categoryFromMerchant(d, 'despesa')]).toEqual([d, null])
    expect(categoryFromMerchant("Pix de Mcdonald's", 'receita')).toBeNull()
  })
})

describe('mesma pessoa com o nome cortado', () => {
  it('junta o cortado, separa xará e nome curto', () => {
    expect(sameParty('JOANA PEREIRA DIAS MAR', 'JOANA PEREIRA DIAS MARTINS')).toBe(true)
    expect(sameParty('JOANA PERE', 'JOANA PEREIRA DIAS')).toBe(true)
    expect(sameParty('JOANA PEREIRA', 'JOANA PEREZ LIMA')).toBe(false)
    expect(sameParty('JOANA', 'JOANA PEREIRA')).toBe(false)
  })
  it('a regra de uma vale para a outra, só em Pix e transferência', () => {
    const r = [regra('JOANA PEREIRA DIAS MAR', 'Alimentação')]
    expect(applyRules({ description: 'Pix para Joana Pereira Dias Martins', merchant: null, type: 'despesa' }, r).category).toBe('Alimentação')
    expect(applyRules({ description: 'JOANA PEREIRA DIAS MARMORARIA', merchant: null, type: 'despesa' }, r).category).toBeUndefined()
  })
})

describe('o que falta organizar', () => {
  const txs = [
    pix('1', 'Joana Pereira Dias Mar', 14, '2026-12-01'), pix('2', 'Joana Pereira Dias Martins', 20.5, '2026-12-08'), pix('3', 'Carlos Lima Souto', 100, '2026-12-02'),
    pix('4', 'Bruna Teles Prado', 30, '2026-12-03', { category: 'Lazer' }), pix('5', 'Davi Nunes Rocha', 30, '2026-12-03', { category_locked: true }), pix('6', 'Elisa Moura Reis', 9, '2026-12-03', { nature: 'transferencia' }),
  ]
  it('uma linha por pessoa, do maior total para o menor, sem o que já tem destino', () => {
    expect(pendingParties(txs, [], 'despesa').map((p) => [p.label, p.count, p.total, p.min, p.max, p.txId])).toEqual([
      ['Carlos Lima Souto', 1, 100, 100, 100, '3'],
      ['Joana Pereira Dias Martins', 2, 34.5, 14, 20.5, '2'],
    ])
  })
  it('quem já tem regra sai da lista (inclusive "continua como Pix")', () => {
    expect(pendingParties(txs, [regra('CARLOS LIMA SOUTO', 'Pix e transferências')], 'despesa').map((p) => p.label)).toEqual(['Joana Pereira Dias Martins'])
  })
})
