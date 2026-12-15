// Limite de tentativas de senha por IP, gravado no banco (tabela login_attempts).
// Separado de auth.ts porque aquele roda no edge (middleware) e este precisa do banco.
import { and, count, eq, gte, lt, asc } from 'drizzle-orm'
import type { Db } from './db/client'
import { loginAttempts } from './db/schema'

export const MAX_FAILURES = 5
export const WINDOW_MS = 15 * 60 * 1000

export interface AttemptStatus {
  blocked: boolean
  // segundos até liberar uma nova tentativa (só quando blocked)
  retryAfterS: number
}

export async function getAttemptStatus(db: Db, ip: string, now: Date = new Date()): Promise<AttemptStatus> {
  const since = new Date(now.getTime() - WINDOW_MS)
  const fails = await db
    .select({ at: loginAttempts.at })
    .from(loginAttempts)
    .where(and(eq(loginAttempts.ip, ip), eq(loginAttempts.success, false), gte(loginAttempts.at, since)))
    .orderBy(asc(loginAttempts.at))
  if (fails.length < MAX_FAILURES) return { blocked: false, retryAfterS: 0 }
  // libera quando a falha que tira a contagem de volta abaixo do limite sai da janela
  const pivot = fails[fails.length - MAX_FAILURES]
  const retryAfterS = Math.max(1, Math.ceil((pivot.at.getTime() + WINDOW_MS - now.getTime()) / 1000))
  return { blocked: true, retryAfterS }
}

export async function recordAttempt(db: Db, ip: string, success: boolean, now: Date = new Date()): Promise<void> {
  await db.insert(loginAttempts).values({ ip, success, at: now })
  // faxina: o que tem mais de um dia não serve mais
  await db.delete(loginAttempts).where(lt(loginAttempts.at, new Date(now.getTime() - 24 * 60 * 60 * 1000)))
}

export async function countRecentFailures(db: Db, ip: string, now: Date = new Date()): Promise<number> {
  const since = new Date(now.getTime() - WINDOW_MS)
  const [row] = await db
    .select({ n: count() })
    .from(loginAttempts)
    .where(and(eq(loginAttempts.ip, ip), eq(loginAttempts.success, false), gte(loginAttempts.at, since)))
  return row?.n ?? 0
}

// "daqui a 12 minutos" / "daqui a 40 segundos"
export function waitMessage(retryAfterS: number): string {
  if (retryAfterS < 60) return `${retryAfterS} ${retryAfterS === 1 ? 'segundo' : 'segundos'}`
  const min = Math.ceil(retryAfterS / 60)
  return `${min} ${min === 1 ? 'minuto' : 'minutos'}`
}
