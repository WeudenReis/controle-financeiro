import { asc, eq } from 'drizzle-orm'
import type { Budget } from '@/types/finance'
import { fromCents, toCents } from '@/lib/domain/money'
import type { Db } from '../db/client'
import { budgets } from '../db/schema'

export async function listBudgets(db: Db): Promise<Budget[]> {
  const rows = await db.select().from(budgets).orderBy(asc(budgets.category))
  return rows.map(r => ({ category: r.category, limit: fromCents(r.limit_cents) }))
}

// limite 0 (ou menor) apaga o orçamento da categoria
export async function setBudget(db: Db, category: string, limit: number): Promise<Budget | null> {
  const cents = toCents(limit)
  if (cents <= 0) {
    await db.delete(budgets).where(eq(budgets.category, category))
    return null
  }
  await db
    .insert(budgets)
    .values({ category, limit_cents: cents })
    .onConflictDoUpdate({ target: budgets.category, set: { limit_cents: cents } })
  return { category, limit: fromCents(cents) }
}
