import type { Transaction, TransactionType } from '@/types/finance'
import { diffDays } from './dates'
import { toCents } from './money'

// Acha o lançamento manual que o banco acabou de trazer (mesmo tipo e valor, até 3 dias).
// Havendo mais de um, o de data mais próxima. Registrado em outra conta, não é o mesmo.
export function findManualMatch(
  imported: { type: TransactionType; amount: number; date: string; account_id?: string },
  manuals: Transaction[],
): Transaction | null {
  const cents = toCents(imported.amount)
  let best: Transaction | null = null
  let bestDiff = Infinity
  for (const m of manuals) {
    if (m.external_id) continue
    if (m.account_id && imported.account_id && m.account_id !== imported.account_id) continue
    if (m.type !== imported.type || toCents(m.amount) !== cents) continue
    const d = Math.abs(diffDays(m.date, imported.date))
    if (d <= 3 && d < bestDiff) {
      best = m
      bestDiff = d
    }
  }
  return best
}
