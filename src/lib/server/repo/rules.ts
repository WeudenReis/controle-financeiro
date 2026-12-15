import { asc } from 'drizzle-orm'
import type { CategoryRule, TransactionNature, TransactionPatch, TransactionType } from '@/types/finance'
import { isPersonTransfer, sameParty } from '@/lib/domain/merchants'
import { normalizeDescription } from '@/lib/domain/normalize'
import type { Db } from '../db/client'
import { categoryRules } from '../db/schema'
import { applyToIds, getTransaction, listByType, updateTransaction } from './transactions'

type Row = typeof categoryRules.$inferSelect

function toRule(r: Row): CategoryRule {
  return { id: r.id, key: r.key, type: r.type, category: r.category, nature: r.nature, created_at: r.created_at.toISOString() }
}

export async function listRules(db: Db): Promise<CategoryRule[]> {
  const rows = await db.select().from(categoryRules).orderBy(asc(categoryRules.created_at), asc(categoryRules.id))
  return rows.map(toRule)
}

// Cria ou atualiza a regra (key + type). Campo não informado (undefined) mantém o que já estava.
export async function upsertRule(
  db: Db,
  input: { key: string; type: TransactionType; category?: string; nature?: TransactionNature },
): Promise<CategoryRule> {
  const set: Partial<typeof categoryRules.$inferInsert> = {}
  if (input.category !== undefined) set.category = input.category
  if (input.nature !== undefined) set.nature = input.nature
  const insert = db
    .insert(categoryRules)
    .values({ key: input.key, type: input.type, category: input.category ?? null, nature: input.nature ?? null })
  const [row] =
    Object.keys(set).length > 0
      ? await insert.onConflictDoUpdate({ target: [categoryRules.key, categoryRules.type], set }).returning()
      : await insert.onConflictDoNothing().returning()
  if (row) return toRule(row)
  const all = await listRules(db)
  const found = all.find(r => r.key === input.key && r.type === input.type)
  if (!found) throw new Error('Regra não encontrada depois de gravar.')
  return found
}

type Party = { description: string; merchant: string | null }

// Mesmo lugar, ou a mesma pessoa com o nome cortado pelo banco
export function isSimilar(a: Party, b: Party): boolean {
  const [ka, kb] = [normalizeDescription(a.description, a.merchant), normalizeDescription(b.description, b.merchant)]
  return ka === kb || (isPersonTransfer(a.description) && isPersonTransfer(b.description) && sameParty(ka, kb))
}

export interface CategorizeInput {
  category?: string
  nature?: TransactionNature
  apply_to_similar: boolean
}

// Altera o lançamento (travando o que foi escolhido) e, se pedido, grava a regra
// (key = descrição normalizada) e aplica aos lançamentos do mesmo tipo com a mesma chave
// que NÃO estejam travados (categoria só nos de categoria destravada, natureza só nos de natureza
// destravada). Devolve null se o lançamento não existe; `updated` conta este e os parecidos.
export async function categorizeTransaction(
  db: Db,
  id: string,
  input: CategorizeInput,
): Promise<{ updated: number } | null> {
  const tx = await getTransaction(db, id)
  if (!tx) return null
  const patch: TransactionPatch = {}
  if (input.category !== undefined) patch.category = input.category
  if (input.nature !== undefined) patch.nature = input.nature
  await updateTransaction(db, id, patch)
  let updated = 1
  if (input.apply_to_similar && (input.category !== undefined || input.nature !== undefined)) {
    const key = normalizeDescription(tx.description, tx.merchant)
    await upsertRule(db, { key, type: tx.type, category: input.category, nature: input.nature })
    const candidates = (await listByType(db, tx.type)).filter(
      c => c.id !== id && isSimilar(tx, c),
    )
    const catIds = input.category !== undefined ? candidates.filter(c => !c.category_locked).map(c => c.id) : []
    const natIds = input.nature !== undefined ? candidates.filter(c => !c.nature_locked).map(c => c.id) : []
    await applyToIds(db, catIds, { category: input.category })
    await applyToIds(db, natIds, { nature: input.nature })
    updated += new Set([...catIds, ...natIds]).size
  }
  return { updated }
}
