import { describe, expect, it } from 'vitest'
import { makeTx } from './fixtures'
import { findManualMatch } from './reconcile'

const manual = (p: { id: string; amount: number; date: string; type?: 'receita' | 'despesa'; external_id?: string | null }) =>
  makeTx({ id: p.id, description: 'manual', amount: p.amount, type: p.type ?? 'despesa', date: p.date, source: 'manual', external_id: p.external_id ?? null })

describe('findManualMatch', () => {
  const imported = { type: 'despesa' as const, amount: 59.9, date: '2026-12-10' }
  it('acha mesmo tipo, valor e até 3 dias', () => {
    expect(findManualMatch(imported, [manual({ id: 'a', amount: 59.9, date: '2026-12-13' })])?.id).toBe('a')
    expect(findManualMatch(imported, [manual({ id: 'a', amount: 59.9, date: '2026-12-07' })])?.id).toBe('a')
  })
  it('não acha quando algo difere', () => {
    expect(findManualMatch(imported, [manual({ id: 'a', amount: 59.9, date: '2026-12-14' })])).toBeNull()
    expect(findManualMatch(imported, [manual({ id: 'a', amount: 59.91, date: '2026-12-10' })])).toBeNull()
    expect(findManualMatch(imported, [manual({ id: 'a', amount: 59.9, date: '2026-12-10', type: 'receita' })])).toBeNull()
    expect(findManualMatch(imported, [manual({ id: 'a', amount: 59.9, date: '2026-12-10', external_id: 'x' })])).toBeNull()
    expect(findManualMatch(imported, [])).toBeNull()
  })
  it('com mais de um, escolhe a data mais próxima; valor em centavos (0,1 + 0,2)', () => {
    const found = findManualMatch(imported, [
      manual({ id: 'longe', amount: 59.9, date: '2026-12-13' }),
      manual({ id: 'perto', amount: 59.9, date: '2026-12-11' }),
    ])
    expect(found?.id).toBe('perto')
    expect(findManualMatch({ type: 'despesa', amount: 0.1 + 0.2, date: '2026-12-10' }, [manual({ id: 'c', amount: 0.3, date: '2026-12-10' })])?.id).toBe('c')
  })
})
