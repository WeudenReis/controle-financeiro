// "Sair de todos os aparelhos". A sessão é um cookie assinado (o middleware não fala com o banco), então
// a revogação é uma data: sessão criada até ela não abre mais nenhuma rota de dados.
import { eq } from 'drizzle-orm'
import type { Db } from './db/client'
import { appMeta } from './db/schema'

const KEY = 'sessions_revoked_at'

export async function revokeAllSessions(db: Db, nowMs: number = Date.now()): Promise<void> {
  const value = Math.floor(nowMs / 1000)
  await db.insert(appMeta).values({ key: KEY, value }).onConflictDoUpdate({ target: appMeta.key, set: { value } })
}

export async function isRevoked(db: Db, iat: number): Promise<boolean> {
  const [row] = await db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, KEY))
  return typeof row?.value === 'number' && iat <= row.value
}
