// O que falta organizar: para quem foi (ou de quem veio) o dinheiro que o banco só chama de "Pix".
// Uma linha por pessoa ou loja, juntando os nomes cortados.
import type { CategoryRule, Transaction, TransactionType } from '@/types/finance'
import { isPersonTransfer, sameParty } from './merchants'
import { fromCents, toCents } from './money'
import { normalizeDescription } from './normalize'

const PENDING: Record<TransactionType, string[]> = {
  despesa: ['Pix e transferências', 'Serviços', 'Outros'],
  receita: ['Pix e transferências', 'Outros'],
}

export interface PendingParty {
  key: string
  label: string
  // um lançamento do grupo: categorizar este com "aplicar aos parecidos" resolve todos
  txId: string
  count: number
  total: number
  min: number
  max: number
  lastDate: string
}

// Veio do banco ou do Atalho do iPhone (compra de carteira com o nome do lugar). O que ele digitou já tem destino.
function fromMachine(t: Transaction): boolean {
  return t.source === 'pluggy' || (t.wallet_id !== null && t.merchant !== null)
}

function nameOf(t: Transaction): string {
  return t.description.replace(/^(?:Pix|Transferência) (?:para|de) /, '')
}

export function pendingParties(txs: Transaction[], rules: CategoryRule[], type: TransactionType): PendingParty[] {
  const own = rules.filter((r) => r.type === type)
  const groups: { key: string; person: boolean; items: Transaction[] }[] = []
  const open = txs
    .filter((t) => t.type === type && t.nature === 'comum' && t.status !== 'agendado' && fromMachine(t) && !t.category_locked && PENDING[type].includes(t.category))
    .map((t) => ({ t, key: normalizeDescription(t.description, t.merchant), person: isPersonTransfer(t.description) }))
    // chave curta primeiro: as mais longas entram no grupo dela
    .sort((a, b) => a.key.length - b.key.length)
  for (const { t, key, person } of open) {
    if (own.some((r) => r.key === key || (person && sameParty(r.key, key)))) continue
    const g = groups.find((x) => x.key === key || (person && x.person && sameParty(x.key, key)))
    if (g) g.items.push(t)
    else groups.push({ key, person, items: [t] })
  }
  return groups
    .map((g) => {
      const cents = g.items.map((t) => toCents(t.amount))
      const last = g.items.reduce((a, b) => (b.date > a.date ? b : a))
      return {
        key: g.key,
        label: g.items.map(nameOf).sort((a, b) => b.length - a.length)[0],
        txId: last.id,
        count: g.items.length,
        total: fromCents(cents.reduce((s, c) => s + c, 0)),
        min: fromCents(Math.min(...cents)),
        max: fromCents(Math.max(...cents)),
        lastDate: last.date,
      }
    })
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label))
}
