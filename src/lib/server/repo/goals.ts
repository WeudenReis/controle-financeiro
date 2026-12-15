import { and, asc, eq } from 'drizzle-orm'
import type { Goal, GoalContribution, GoalInput } from '@/types/finance'
import { todayBR } from '@/lib/domain/dates'
import { fromCents, toCents } from '@/lib/domain/money'
import type { Db } from '../db/client'
import { goalContributions, goals } from '../db/schema'

type GoalRow = typeof goals.$inferSelect
type ContribRow = typeof goalContributions.$inferSelect

function toContribution(r: ContribRow): GoalContribution {
  return { id: r.id, goal_id: r.goal_id, amount: fromCents(r.amount_cents), date: r.date, note: r.note }
}

function toGoal(r: GoalRow, contributions: ContribRow[]): Goal {
  return {
    id: r.id,
    name: r.name,
    target: fromCents(r.target_cents),
    deadline: r.deadline,
    icon: r.icon,
    created_at: r.created_at.toISOString(),
    archived_at: r.archived_at ? r.archived_at.toISOString() : null,
    contributions: contributions.map(toContribution),
  }
}

export async function listGoals(db: Db): Promise<Goal[]> {
  const [gs, cs] = await Promise.all([
    db.select().from(goals).orderBy(asc(goals.created_at), asc(goals.id)),
    db.select().from(goalContributions).orderBy(asc(goalContributions.date), asc(goalContributions.id)),
  ])
  return gs.map(g => toGoal(g, cs.filter(c => c.goal_id === g.id)))
}

export async function getGoal(db: Db, id: string): Promise<Goal | null> {
  const [g] = await db.select().from(goals).where(eq(goals.id, id))
  if (!g) return null
  const cs = await db
    .select()
    .from(goalContributions)
    .where(eq(goalContributions.goal_id, id))
    .orderBy(asc(goalContributions.date), asc(goalContributions.id))
  return toGoal(g, cs)
}

export async function createGoal(db: Db, input: GoalInput): Promise<Goal> {
  const [row] = await db
    .insert(goals)
    .values({
      name: input.name,
      target_cents: toCents(input.target),
      deadline: input.deadline ?? null,
      ...(input.icon ? { icon: input.icon } : {}),
    })
    .returning()
  return toGoal(row, [])
}

export interface GoalPatch {
  name?: string
  target?: number
  deadline?: string | null
  icon?: string
  // true arquiva (grava archived_at agora); false reativa
  archived?: boolean
}

export async function updateGoal(db: Db, id: string, patch: GoalPatch): Promise<Goal | null> {
  const set: Partial<typeof goals.$inferInsert> = {}
  if (patch.name !== undefined) set.name = patch.name
  if (patch.target !== undefined) set.target_cents = toCents(patch.target)
  if (patch.deadline !== undefined) set.deadline = patch.deadline
  if (patch.icon !== undefined) set.icon = patch.icon
  if (patch.archived !== undefined) set.archived_at = patch.archived ? new Date() : null
  if (Object.keys(set).length > 0) {
    const updated = await db.update(goals).set(set).where(eq(goals.id, id)).returning({ id: goals.id })
    if (updated.length === 0) return null
  }
  return getGoal(db, id)
}

// Apaga a meta; os aportes saem junto (cascata no banco).
export async function deleteGoal(db: Db, id: string): Promise<boolean> {
  const rows = await db.delete(goals).where(eq(goals.id, id)).returning({ id: goals.id })
  return rows.length > 0
}

export async function addContribution(
  db: Db,
  goalId: string,
  input: { amount: number; date?: string; note?: string | null },
): Promise<GoalContribution | null> {
  const [g] = await db.select({ id: goals.id }).from(goals).where(eq(goals.id, goalId))
  if (!g) return null
  const [row] = await db
    .insert(goalContributions)
    .values({
      goal_id: goalId,
      amount_cents: toCents(input.amount),
      date: input.date ?? todayBR(),
      note: input.note ?? null,
    })
    .returning()
  return toContribution(row)
}

export async function deleteContribution(db: Db, goalId: string, contributionId: string): Promise<boolean> {
  const rows = await db
    .delete(goalContributions)
    .where(and(eq(goalContributions.goal_id, goalId), eq(goalContributions.id, contributionId)))
    .returning({ id: goalContributions.id })
  return rows.length > 0
}
