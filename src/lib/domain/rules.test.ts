import { describe, expect, it } from 'vitest'
import type { CategoryRule } from '@/types/finance'
import { applyRules } from './rules'

const rule = (p: Partial<CategoryRule>): CategoryRule => ({
  id: 'r', key: 'IFOOD', type: 'despesa', category: 'Restaurantes', nature: null, created_at: '', ...p,
})

describe('applyRules', () => {
  it('acha pela chave normalizada e pelo mesmo tipo', () => {
    const rules = [rule({}), rule({ id: 'r2', key: 'FREELA', type: 'receita', category: 'Freelance', nature: 'comum' })]
    expect(applyRules({ description: 'IFD*PIZZARIA 12/11', merchant: null, type: 'despesa' }, rules)).toEqual({ category: 'Restaurantes' })
    expect(applyRules({ description: 'Freela', merchant: null, type: 'receita' }, rules)).toEqual({ category: 'Freelance', nature: 'comum' })
    expect(applyRules({ description: 'IFD*PIZZARIA', merchant: null, type: 'receita' }, rules)).toEqual({})
    expect(applyRules({ description: 'Outro lugar', merchant: null, type: 'despesa' }, rules)).toEqual({})
  })
})
