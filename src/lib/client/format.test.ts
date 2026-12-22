import { describe, expect, it } from 'vitest'
import { dayHeading, longDay } from './format'

describe('datas na tela', () => {
  it('o dia por extenso, sem "-feira"', () => {
    expect(longDay('2026-12-22')).toBe('Terça, 22 de dezembro')
    expect(longDay('2026-12-27')).toBe('Domingo, 27 de dezembro')
    expect(longDay('2027-01-01')).toBe('Sexta, 1 de janeiro')
  })
  it('perto de hoje vira palavra', () => {
    expect(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'].map((d) => dayHeading(d, '2026-12-22'))).toEqual(['Ontem', 'Hoje', 'Amanhã', 'Qui, 24 dez'])
  })
})
