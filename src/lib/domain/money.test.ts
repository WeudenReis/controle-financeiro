import { afterEach, describe, expect, it } from 'vitest'
import { abbrevBRL } from '@/components/analysis/chart-format'
import { COVERED, coverText, formatBRL, plainBRL, setCovered } from './money'

afterEach(() => setCovered(false))

describe('modo discreto', () => {
  it('cobre o que aparece na tela, do mesmo jeito para qualquer valor', () => {
    expect(formatBRL(1234.5)).toBe('R$ 1.234,50')
    setCovered(true)
    for (const v of [0, 1, 1234.5, -98765]) expect(formatBRL(v)).toBe(COVERED)
    expect(abbrevBRL(6200)).not.toMatch(/\d/)
    setCovered(false)
    expect(formatBRL(1234.5)).toBe('R$ 1.234,50')
  })

  it('cobre o valor que já vem escrito no texto', () => {
    const texto = 'Saldo da carteira Caju corrigido de R$ 1.118,64 para R$\u00a020 no dia 12'
    expect(coverText(texto)).toBe(texto)
    setCovered(true)
    expect(coverText(texto)).toBe(`Saldo da carteira Caju corrigido de ${COVERED} para ${COVERED} no dia 12`)
  })

  it('arquivo exportado, campo de edição e busca continuam com o valor de verdade', () => {
    setCovered(true)
    expect(plainBRL(1234.5)).toBe('R$ 1.234,50')
  })
})
