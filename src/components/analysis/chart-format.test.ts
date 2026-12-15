import { describe, expect, it } from 'vitest'
import { abbrevBRL } from './chart-format'

describe('abbrevBRL', () => {
  it('abrevia em mil e mi com vírgula', () => {
    expect(abbrevBRL(0)).toBe('0')
    expect(abbrevBRL(850)).toBe('850')
    expect(abbrevBRL(6200)).toBe('6,2 mil')
    expect(abbrevBRL(6000)).toBe('6 mil')
    expect(abbrevBRL(12500)).toBe('12,5 mil')
    expect(abbrevBRL(1_300_000)).toBe('1,3 mi')
  })
})
