import { desc, lt } from 'drizzle-orm'
import type { ActivityEntry } from '@/types/finance'
import type { Db } from '../db/client'
import { activityLog } from '../db/schema'

export const ACTIVITY_MAX_LIMIT = 200

export async function listActivity(
  db: Db,
  opts: { limit?: number; before?: Date | null } = {},
): Promise<ActivityEntry[]> {
  const limit = Math.min(Math.max(Math.floor(opts.limit ?? 50), 1), ACTIVITY_MAX_LIMIT)
  const q = db.select().from(activityLog)
  const rows = await (opts.before ? q.where(lt(activityLog.at, opts.before)) : q)
    .orderBy(desc(activityLog.at), desc(activityLog.id))
    .limit(limit)
  return rows.map(r => ({
    id: r.id,
    at: r.at.toISOString(),
    action: r.action,
    entity: r.entity,
    entity_id: r.entity_id,
    summary: r.summary,
    device: r.device,
  }))
}
