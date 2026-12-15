import { asc, eq } from 'drizzle-orm'
import type { RecurrenceOverride } from '@/types/finance'
import type { Db } from '../db/client'
import { recurrenceOverrides } from '../db/schema'

export async function listRecurrenceOverrides(db: Db): Promise<RecurrenceOverride[]> {
  const rows = await db.select().from(recurrenceOverrides).orderBy(asc(recurrenceOverrides.key))
  return rows.map(r => ({ key: r.key, decision: r.decision, label: r.label }))
}

// decision null apaga a decisão do dono (volta para a detecção automática). Devolve a decisão gravada ou null.
export async function setRecurrenceDecision(
  db: Db,
  input: { key: string; decision: 'sim' | 'nao' | null; label?: string | null },
): Promise<RecurrenceOverride | null> {
  if (input.decision === null) {
    await db.delete(recurrenceOverrides).where(eq(recurrenceOverrides.key, input.key))
    return null
  }
  const label = input.label ?? null
  await db
    .insert(recurrenceOverrides)
    .values({ key: input.key, decision: input.decision, label })
    .onConflictDoUpdate({ target: recurrenceOverrides.key, set: { decision: input.decision, label } })
  return { key: input.key, decision: input.decision, label }
}
