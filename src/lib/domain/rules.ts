import type { CategoryRule, Transaction, TransactionNature } from '@/types/finance'
import { isPersonTransfer, sameParty } from './merchants'
import { normalizeDescription } from './normalize'

// Regra criada pelo dono ("aplicar aos parecidos"): mesma chave e mesmo tipo
export function applyRules(
  tx: Pick<Transaction, 'description' | 'merchant' | 'type'>,
  rules: CategoryRule[],
): { category?: string; nature?: TransactionNature } {
  const key = normalizeDescription(tx.description, tx.merchant)
  const own = rules.filter((r) => r.type === tx.type)
  // chave igual ganha; em Pix e transferência vale também a mesma pessoa com o nome cortado
  const rule = own.find((r) => r.key === key) ?? (isPersonTransfer(tx.description) ? own.find((r) => sameParty(r.key, key)) : undefined)
  if (!rule) return {}
  const out: { category?: string; nature?: TransactionNature } = {}
  if (rule.category) out.category = rule.category
  if (rule.nature) out.nature = rule.nature
  return out
}
