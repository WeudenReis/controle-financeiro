import { and, asc, eq } from 'drizzle-orm'
import type { Category, TransactionType } from '@/types/finance'
import type { Db } from '../db/client'
import { budgets, categories, categoryRules } from '../db/schema'
import { renameCategoryInTransactions } from './transactions'

type Row = typeof categories.$inferSelect

function toCategory(r: Row): Category {
  return { id: r.id, name: r.name, type: r.type, icon: r.icon, is_default: r.is_default }
}

export async function listCategories(db: Db): Promise<Category[]> {
  const rows = await db.select().from(categories).orderBy(asc(categories.type), asc(categories.name))
  return rows.map(toCategory)
}

export async function getCategory(db: Db, id: string): Promise<Category | null> {
  const [row] = await db.select().from(categories).where(eq(categories.id, id))
  return row ? toCategory(row) : null
}

export type CategoryCreateResult = { ok: true; category: Category } | { ok: false; reason: 'duplicate' }

export async function createCategory(
  db: Db,
  input: { name: string; type: TransactionType; icon?: string },
): Promise<CategoryCreateResult> {
  const [row] = await db
    .insert(categories)
    .values({ name: input.name, type: input.type, icon: input.icon || 'DotsThreeCircle', is_default: false })
    .onConflictDoNothing()
    .returning()
  if (!row) return { ok: false, reason: 'duplicate' }
  return { ok: true, category: toCategory(row) }
}

export type CategoryUpdateResult =
  | { ok: true; category: Category }
  | { ok: false; reason: 'not_found' | 'duplicate' | 'protected' }

// Renomear leva junto os lançamentos, o orçamento e as regras que usavam o nome antigo.
export async function updateCategory(
  db: Db,
  id: string,
  patch: { name?: string; icon?: string },
): Promise<CategoryUpdateResult> {
  return db.transaction(async tx => {
    const [cur] = await tx.select().from(categories).where(eq(categories.id, id))
    if (!cur) return { ok: false, reason: 'not_found' } as const
    const newName = patch.name ?? cur.name
    if (newName !== cur.name) {
      if (cur.name === 'Outros') return { ok: false, reason: 'protected' } as const
      const [dup] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.name, newName), eq(categories.type, cur.type)))
      if (dup) return { ok: false, reason: 'duplicate' } as const
    }
    const [row] = await tx
      .update(categories)
      .set({ name: newName, icon: patch.icon ?? cur.icon })
      .where(eq(categories.id, id))
      .returning()
    if (newName !== cur.name) {
      await renameCategoryInTransactions(tx, cur.type, cur.name, newName)
      await tx.update(categoryRules).set({ category: newName }).where(and(eq(categoryRules.type, cur.type), eq(categoryRules.category, cur.name)))
      // orçamento é por nome (sem tipo): só despesa tem orçamento
      if (cur.type === 'despesa') await tx.update(budgets).set({ category: newName }).where(eq(budgets.category, cur.name))
    }
    return { ok: true, category: toCategory(row) } as const
  })
}

export type CategoryDeleteResult = 'ok' | 'not_found' | 'protected'

// "Outros" não se apaga (é para onde vão os lançamentos). Ao apagar, os lançamentos da categoria
// passam para "Outros" do mesmo tipo, o orçamento dela some e as regras perdem a categoria.
export async function deleteCategory(db: Db, id: string): Promise<CategoryDeleteResult> {
  return db.transaction(async tx => {
    const [cur] = await tx.select().from(categories).where(eq(categories.id, id))
    if (!cur) return 'not_found' as const
    if (cur.name === 'Outros') return 'protected' as const
    await renameCategoryInTransactions(tx, cur.type, cur.name, 'Outros')
    await tx.update(categoryRules).set({ category: null }).where(and(eq(categoryRules.type, cur.type), eq(categoryRules.category, cur.name)))
    if (cur.type === 'despesa') await tx.delete(budgets).where(eq(budgets.category, cur.name))
    await tx.delete(categories).where(eq(categories.id, id))
    return 'ok' as const
  })
}
