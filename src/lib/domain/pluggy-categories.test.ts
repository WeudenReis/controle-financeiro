import { describe, expect, it } from 'vitest'
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES } from '@/lib/server/db/seed'
import { mapPluggyCategory } from './pluggy-categories'

describe('mapPluggyCategory', () => {
  it('leva as categorias de gasto da Pluggy para as do app', () => {
    expect(mapPluggyCategory('Groceries', 'despesa')).toBe('Mercado')
    expect(mapPluggyCategory('Food delivery', 'despesa')).toBe('Alimentação')
    expect(mapPluggyCategory('Eating out', 'despesa')).toBe('Alimentação')
    expect(mapPluggyCategory('Rent', 'despesa')).toBe('Moradia')
    expect(mapPluggyCategory('Electricity', 'despesa')).toBe('Contas de casa')
    expect(mapPluggyCategory('Internet', 'despesa')).toBe('Contas de casa')
    expect(mapPluggyCategory('Taxi and ride-hailing', 'despesa')).toBe('Transporte')
    expect(mapPluggyCategory('Gas stations', 'despesa')).toBe('Transporte')
    expect(mapPluggyCategory('Pharmacy', 'despesa')).toBe('Saúde')
    expect(mapPluggyCategory('Video streaming', 'despesa')).toBe('Assinaturas')
    expect(mapPluggyCategory('Electronics', 'despesa')).toBe('Compras')
    expect(mapPluggyCategory('Account fees', 'despesa')).toBe('Impostos e taxas')
    expect(mapPluggyCategory('Credit card payment', 'despesa')).toBe('Cartão de crédito')
  })

  it('leva as categorias de entrada para as do app', () => {
    expect(mapPluggyCategory('Salary', 'receita')).toBe('Salário')
    expect(mapPluggyCategory('Non-recurring income', 'receita')).toBe('Renda extra')
    expect(mapPluggyCategory('Proceeds interests and dividends', 'receita')).toBe('Investimentos')
    expect(mapPluggyCategory('Cashback', 'receita')).toBe('Reembolso')
  })

  it('Pix e transferências viram uma categoria só, nos dois sentidos', () => {
    expect(mapPluggyCategory('Transfer - PIX', 'despesa')).toBe('Pix e transferências')
    expect(mapPluggyCategory('Transfer - TED', 'receita')).toBe('Pix e transferências')
    expect(mapPluggyCategory('Same person transfer - PIX', 'despesa')).toBe('Pix e transferências')
    expect(mapPluggyCategory('Transfers', 'receita')).toBe('Pix e transferências')
  })

  it('estorno (entrada com categoria de compra) fica na categoria da compra', () => {
    expect(mapPluggyCategory('Online shopping', 'receita')).toBe('Compras')
  })

  it('ignora maiúsculas e espaços, e devolve null para o que não conhece', () => {
    expect(mapPluggyCategory('  GROCERIES ', 'despesa')).toBe('Mercado')
    expect(mapPluggyCategory('Categoria que não existe', 'despesa')).toBeNull()
    expect(mapPluggyCategory(null, 'despesa')).toBeNull()
    expect(mapPluggyCategory('', 'receita')).toBeNull()
  })

  it('todo destino existe na semente de categorias do tipo certo', () => {
    const despesa = new Set(DEFAULT_EXPENSE_CATEGORIES.map(([n]) => n))
    const receita = new Set(DEFAULT_INCOME_CATEGORIES.map(([n]) => n))
    const nomes = [
      'Groceries', 'Eating out', 'Rent', 'Utilities', 'Transportation', 'Healthcare', 'Education', 'Leisure',
      'Clothing', 'Digital services', 'Shopping', 'Credit card payment', 'Taxes', 'Transfer - PIX',
    ]
    for (const n of nomes) expect(despesa.has(mapPluggyCategory(n, 'despesa') as string)).toBe(true)
    for (const n of ['Salary', 'Income', 'Investments', 'Cashback', 'Transfer - PIX']) {
      expect(receita.has(mapPluggyCategory(n, 'receita') as string)).toBe(true)
    }
  })
})
