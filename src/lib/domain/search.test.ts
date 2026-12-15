import { describe, expect, it } from 'vitest'
import { pageWindow } from '@/lib/client/paging'
import { inPeriod, matchesQuery, parseQuery } from './search'

const tx = { description: 'Pão de Açúcar', merchant: null, category: 'Mercado', notes: 'festa da Ana', amount: 1245.9, date: '2026-12-05' }
const acha = (q: string) => matchesQuery(tx, parseQuery(q))

describe('busca de lançamentos', () => {
  it('por nome, categoria ou observação, sem ligar para acento e maiúscula', () => {
    for (const q of ['', 'pao', 'AÇUCAR', 'mercado', 'festa', 'pao mercado']) expect(acha(q)).toBe(true)
    expect(acha('pao farmacia')).toBe(false)
  })
  it('por data, com ou sem ano, com um ou dois dígitos', () => {
    for (const q of ['05/12', '5/12', '5-12', '05/12/2026', '5/12/26', 'mercado 5/12']) expect(acha(q)).toBe(true)
    for (const q of ['06/12', '05/11', '05/12/2025']) expect(acha(q)).toBe(false)
    expect(parseQuery('mercado 5/12').hasDate).toBe(true)
    expect(parseQuery('mercado').hasDate).toBe(false)
  })
  it('por valor', () => {
    for (const q of ['1245,90', '1.245,90', 'R$ 1.245,90', '1245,9', '1245']) expect(acha(q)).toBe(true)
    for (const q of ['245', '1245,91', '1246']) expect(acha(q)).toBe(false)
  })
  it('período com as duas pontas, uma só ou nenhuma', () => {
    expect(inPeriod('2026-12-05', { from: '2026-12-05', to: '2026-12-05' })).toBe(true)
    expect(inPeriod('2026-12-05', { from: '2026-12-06', to: null })).toBe(false)
    expect(inPeriod('2026-12-05', { from: null, to: null })).toBe(true)
  })
})

describe('números de página', () => {
  it('mostra tudo quando cabe e encurta o meio quando não', () => {
    expect(pageWindow(1, 3)).toEqual([1, 2, 3])
    expect(pageWindow(1, 34)).toEqual([1, 2, 3, 4, 5, null, 34])
    expect(pageWindow(10, 34)).toEqual([1, null, 9, 10, 11, null, 34])
    expect(pageWindow(34, 34)).toEqual([1, null, 30, 31, 32, 33, 34])
    expect(pageWindow(4, 8)).toEqual([1, 2, 3, 4, 5, null, 8])
  })
  it('nunca repete nem pula a página atual', () => {
    for (let pages = 1; pages <= 12; pages++)
      for (let p = 1; p <= pages; p++) {
        const nums = pageWindow(p, pages).filter((x): x is number => x !== null)
        expect(nums).toContain(p)
        expect(new Set(nums).size).toBe(nums.length)
      }
  })
})
