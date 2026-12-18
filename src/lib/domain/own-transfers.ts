// Pix entre contas do próprio dono. Quando as duas pontas estão no Poupi (saiu do BB, entrou no Nubank), o
// dinheiro só mudou de lugar. Quando uma ponta falta, ele saiu ou veio de uma conta que o Poupi não vê, e
// precisa contar como entrada ou saída: senão a sobra do mês não bate com o saldo.
import type { Transaction } from '@/types/finance'
import { diffDays } from './dates'
import { toCents } from './money'

const MAX_DAYS = 3

const cache = new WeakMap<Transaction[], Map<string, Set<string>>>()

// Ids das transferências do dono sem a outra ponta em nenhuma conta ou carteira do Poupi
export function outsideTransferIds(txs: Transaction[], cards: ReadonlySet<string> = new Set()): Set<string> {
  const key = Array.from(cards).sort().join(',')
  const byCards = cache.get(txs)
  const hit = byCards?.get(key)
  if (hit) return hit

  const list = txs
    .filter((t) => t.nature === 'transferencia' && t.status !== 'agendado' && !(t.account_id && cards.has(t.account_id)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  const used = new Set<string>()
  const out = new Set<string>()
  for (const t of list) {
    if (used.has(t.id)) continue
    const cents = toCents(t.amount)
    let best: Transaction | null = null
    let bestDays = Infinity
    for (const o of list) {
      if (o.id === t.id || used.has(o.id) || o.type === t.type || toCents(o.amount) !== cents) continue
      const days = Math.abs(diffDays(t.date, o.date))
      if (days <= MAX_DAYS && days < bestDays) {
        best = o
        bestDays = days
      }
    }
    if (best) {
      used.add(t.id)
      used.add(best.id)
    } else out.add(t.id)
  }
  const map = byCards ?? new Map<string, Set<string>>()
  map.set(key, out)
  cache.set(txs, map)
  return out
}
