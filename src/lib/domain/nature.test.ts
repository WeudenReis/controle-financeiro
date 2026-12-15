import { describe, expect, it } from 'vitest'
import { classifyNature, countsAsExpense, countsAsIncome, type NatureInput } from './nature'

const base: NatureInput = { description: 'X', type: 'despesa', accountType: 'BANK', hasCreditAccount: true }
const c = (p: Partial<NatureInput>) => classifyNature({ ...base, ...p })

describe('classifyNature', () => {
  it('transferência entre contas do mesmo dono', () => {
    expect(c({ description: 'PIX ENVIADO MESMA TITULARIDADE' })).toBe('transferencia')
    expect(c({ description: 'Transferência entre contas', type: 'receita' })).toBe('transferencia')
    expect(c({ description: 'PIX ENVIADO', pluggyCategory: 'Same person transfer - PIX' })).toBe('transferencia')
    expect(c({ description: 'PIX ENVIADO MARIA', pluggyCategory: 'Transfer - PIX' })).toBe('comum')
  })
  it('pagamento de fatura só é fatura se há cartão conectado', () => {
    expect(c({ description: 'PAGAMENTO FATURA CARTAO' })).toBe('fatura')
    expect(c({ description: 'PAGAMENTO FATURA CARTAO', hasCreditAccount: false })).toBe('comum')
    expect(c({ description: 'PAGTO', pluggyCategory: 'Credit card payment' })).toBe('fatura')
    expect(c({ description: 'PAGTO', pluggyCategory: 'Credit card payment', hasCreditAccount: false })).toBe('comum')
  })
  it('investimento', () => {
    for (const d of ['APLICACAO CDB', 'RESGATE CDB', 'Poupança', 'COMPRA TESOURO DIRETO', 'Cofrinho Nubank', 'Caixinha viagem', 'Porquinho']) {
      expect(c({ description: d })).toBe('investimento')
    }
    expect(c({ description: 'LIQUIDO BMF', pluggyCategory: 'Fixed income' })).toBe('investimento')
    // dividendo é renda de verdade
    expect(c({ description: 'JCP ACOES', type: 'receita', pluggyCategory: 'Proceeds interests and dividends' })).toBe('comum')
  })
  it('conta de cartão: crédito é fatura ou estorno, nunca renda', () => {
    expect(c({ accountType: 'CREDIT', type: 'receita', description: 'PAGAMENTO RECEBIDO' })).toBe('fatura')
    expect(c({ accountType: 'CREDIT', type: 'receita', description: 'Pagamento de fatura' })).toBe('fatura')
    expect(c({ accountType: 'CREDIT', type: 'receita', description: 'ESTORNO LOJA X' })).toBe('estorno')
    expect(c({ accountType: 'CREDIT', type: 'receita', description: 'Crédito loja' })).toBe('estorno')
    expect(c({ accountType: 'CREDIT', type: 'despesa', description: 'LOJA X' })).toBe('comum')
  })
  it('o resto é comum', () => {
    expect(c({ description: 'SUPERMERCADO BOM PRECO' })).toBe('comum')
    expect(c({ description: 'SALARIO EMPRESA', type: 'receita' })).toBe('comum')
  })
  it('countsAsIncome/countsAsExpense: só comum e fora agendados', () => {
    expect(countsAsIncome({ nature: 'comum', type: 'receita', status: 'pago' })).toBe(true)
    expect(countsAsIncome({ nature: 'estorno', type: 'receita', status: 'pago' })).toBe(false)
    expect(countsAsExpense({ nature: 'comum', type: 'despesa', status: 'pendente' })).toBe(true)
    expect(countsAsExpense({ nature: 'comum', type: 'despesa', status: 'agendado' })).toBe(false)
    expect(countsAsExpense({ nature: 'fatura', type: 'despesa', status: 'pago' })).toBe(false)
  })
})
