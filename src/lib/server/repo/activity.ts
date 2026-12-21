import { and, count, desc, gte, inArray, lt, sql, type SQL } from 'drizzle-orm'
import type { ActivityEntity, ActivityEntry } from '@/types/finance'
import { addDays } from '@/lib/domain/dates'
import type { Db } from '../db/client'
import { activityLog } from '../db/schema'

export const ACTIVITY_MAX_LIMIT = 200

export interface ActivityQuery {
  limit?: number
  // começa em 1
  page?: number
  before?: Date | null
  // texto procurado na frase ou no aparelho
  q?: string
  // dias em Brasília, inclusive nas duas pontas
  from?: string | null
  to?: string | null
  entities?: ActivityEntity[]
}

// Sem acento e em minúsculas, dos dois lados (o unaccent do Postgres é extensão e nem sempre existe)
export const COM = 'áàâãäéèêëíìîïóòôõöúùûüç'
export const SEM = 'aaaaaeeeeiiiiooooouuuuc'
export const plain = (s: string) => s.toLowerCase().replace(/./g, c => (COM.includes(c) ? SEM[COM.indexOf(c)] : c))

// Brasília não tem horário de verão desde 2019: o dia começa às 03:00 UTC
const dayStart = (day: string) => new Date(`${day}T00:00:00-03:00`)

export async function listActivity(db: Db, opts: ActivityQuery = {}): Promise<{ entries: ActivityEntry[]; total: number }> {
  const limit = Math.min(Math.max(Math.floor(opts.limit ?? 50), 1), ACTIVITY_MAX_LIMIT)
  const page = Math.max(1, Math.floor(opts.page ?? 1))
  const conds: SQL[] = []
  if (opts.before) conds.push(lt(activityLog.at, opts.before))
  if (opts.from) conds.push(gte(activityLog.at, dayStart(opts.from)))
  if (opts.to) conds.push(lt(activityLog.at, dayStart(addDays(opts.to, 1))))
  if (opts.entities && opts.entities.length > 0) conds.push(inArray(activityLog.entity, opts.entities))
  const q = plain((opts.q ?? '').trim())
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, c => `\\${c}`)}%`
    conds.push(sql`translate(lower(${activityLog.summary} || ' ' || coalesce(${activityLog.device}, '')), ${COM}, ${SEM}) like ${like}`)
  }
  const where = conds.length > 0 ? and(...conds) : undefined
  const [rows, [{ n }]] = await Promise.all([
    db
      .select()
      .from(activityLog)
      .where(where)
      .orderBy(desc(activityLog.at), desc(activityLog.id))
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ n: count() }).from(activityLog).where(where),
  ])
  return {
    total: n,
    entries: rows.map(r => ({
      id: r.id,
      at: r.at.toISOString(),
      action: r.action,
      entity: r.entity,
      entity_id: r.entity_id,
      summary: r.summary,
      device: r.device,
    })),
  }
}
