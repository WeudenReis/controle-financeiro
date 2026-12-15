import { describe, expect, it } from 'vitest'
import { parseAmountCents as p } from './shortcut-amount'

describe('valor que chega do Atalho do iPhone', () => {
  it('entende os formatos possíveis', () => {
    const casos: Array<[unknown, number]> = [['R$ 45,90', 4590], ['R$ 45,90', 4590], ['45,9', 4590], ['45.9', 4590], ['BRL 45.90', 4590], ['R$ 1.234,56', 123456], ['$1,234.56', 123456], ['1.234', 123400], ['45', 4500], ['-R$ 12,00', 1200], [45.9, 4590], [0.29, 29]]
    for (const [raw, cents] of casos) expect([raw, p(raw)]).toEqual([raw, cents])
  })
  it('sem valor legível devolve null', () => {
    for (const raw of ['', null, undefined, 'R$', 'Posto', 0, '0,00', NaN]) expect(p(raw)).toBeNull()
  })
})
