import { describe, expect, it } from 'vitest'
import { categoryFromDescription, classifyNature, countsAsExpense, countsAsIncome, type NatureInput } from './nature'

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

describe('textos reais do cartão e das faturas', () => {
  const nu = { hasCreditAccount: true, creditBanks: ['Nubank'] }
  const cartao = (description: string, type: 'receita' | 'despesa') => classifyNature({ description, type, accountType: 'CREDIT', ...nu })
  const conta = (description: string, type: 'receita' | 'despesa', pluggyCategory?: string) =>
    classifyNature({ description, type, accountType: 'BANK', pluggyCategory, ...nu })

  it('rotativo, atraso e parcelamento da fatura são a mesma dívida mudando de nome', () => {
    for (const d of ['Saldo em rotativo', 'Saldo em atraso', 'Parcelamento de Fatura']) expect(cartao(d, 'despesa')).toBe('fatura')
    for (const d of ['Crédito de rotativo', 'Crédito de atraso', 'Crédito de parcelamento', 'Encerramento de dívida']) expect(cartao(d, 'receita')).toBe('fatura')
  })
  it('juros, multa e IOF são gasto, na categoria própria', () => {
    for (const d of ['Juros de rotativo', 'Multa de atraso', 'IOF de atraso', 'Juros de atraso de pagamento de pix']) {
      expect(cartao(d, 'despesa')).toBe('comum')
      expect(categoryFromDescription(d, 'despesa')).toBe('Juros e multas')
    }
  })
  it('estorno de compra continua estorno', () => {
    expect(cartao('Estorno de "Loja Qualquer"', 'receita')).toBe('estorno')
  })
  it('fatura do cartão conectado não conta; de outro cartão conta, seja qual for a categoria da Pluggy', () => {
    expect(conta('PIX - ENVIADO 14/12 10:00 NU PAGAMENTOS S/A', 'despesa', 'Investments')).toBe('fatura')
    expect(conta('Pagamento de fatura', 'despesa')).toBe('fatura')
    for (const cat of ['Credit card payment', 'Investments', 'Transfers']) {
      expect(conta('PAG BOLETO      ADM CARTAO DE CRED LOJA AZUL LTDA', 'despesa', cat)).toBe('comum')
    }
    expect(categoryFromDescription('PAG BOLETO ADM CARTAO DE CRED LOJA AZUL LTDA', 'despesa')).toBe('Cartão de crédito')
  })
  it('Pix rejeitado que voltou não é renda', () => {
    expect(conta('PIX - REJEITADO 10/12 Erro. Tempo excedido', 'receita', 'Transfer - PIX')).toBe('estorno')
  })
})
