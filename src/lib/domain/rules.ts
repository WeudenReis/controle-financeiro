import type { CategoryRule, Transaction, TransactionNature } from '@/types/finance'
import { normalizeDescription } from './normalize'

// Regra criada pelo dono ("aplicar aos parecidos"): mesma chave e mesmo tipo
export function applyRules(
  tx: Pick<Transaction, 'description' | 'merchant' | 'type'>,
  rules: CategoryRule[],
): { category?: string; nature?: TransactionNature } {
  const key = normalizeDescription(tx.description, tx.merchant)
  const rule = rules.find((r) => r.key === key && r.type === tx.type)
  if (!rule) return {}
  const out: { category?: string; nature?: TransactionNature } = {}
  if (rule.category) out.category = rule.category
  if (rule.nature) out.nature = rule.nature
  return out
}
