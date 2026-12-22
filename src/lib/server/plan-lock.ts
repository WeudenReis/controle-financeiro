import { sql } from 'drizzle-orm'
import type { Db } from './db/client'

// número qualquer, fixo, para o advisory lock do Postgres
const PLAN_LOCK = 727_402

// Ligar, desligar, abater e apagar mexem nos mesmos pagamentos de dívida: um de cada vez
export async function planLocked<T>(db: Db, run: (t: Db) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const t = tx as unknown as Db
    await t.execute(sql`select pg_advisory_xact_lock(${PLAN_LOCK})`)
    return run(t)
  })
}
