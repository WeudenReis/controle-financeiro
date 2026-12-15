import { describe, expect, it } from 'vitest'
import { addMonthsToDate, dateInMonth, daysInMonth, isoToBRDate, monthKey, pluggyDateToBR, todayBR } from './dates'

describe('datas no fuso de Brasília', () => {
  it('lançamento das 22h de Brasília (01:30Z do dia seguinte) cai no dia certo', () => {
    expect(isoToBRDate('2026-07-01T01:30:00.000Z')).toBe('2026-06-30')
    expect(isoToBRDate('2026-07-01T03:00:00.000Z')).toBe('2026-07-01')
    expect(todayBR(new Date('2026-07-01T01:30:00.000Z'))).toBe('2026-06-30')
  })
  it('pluggyDateToBR: meia-noite UTC é só o dia escrito', () => {
    expect(pluggyDateToBR('2020-10-15T00:00:00.000Z')).toBe('2020-10-15')
    expect(pluggyDateToBR('2020-10-15T00:00:00Z')).toBe('2020-10-15')
    expect(pluggyDateToBR('2026-07-02T01:30:00.000Z')).toBe('2026-07-01')
    expect(pluggyDateToBR('2026-07-01T03:00:00.000Z')).toBe('2026-07-01')
    expect(pluggyDateToBR('2026-07-01')).toBe('2026-07-01')
  })
  it('auxiliares de calendário', () => {
    expect(daysInMonth('2028-02')).toBe(29)
    expect(dateInMonth('2026-02', 31)).toBe('2026-02-28')
    expect(addMonthsToDate('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonthsToDate('2026-12-15', 12)).toBe('2027-12-15')
    expect(monthKey('2026-12-15')).toBe('2026-12')
  })
})
