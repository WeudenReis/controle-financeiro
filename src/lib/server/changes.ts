// Ponto único de registro de mudanças: toda rota que altera dados chama recordChange UMA vez
// por operação. Grava a atividade, sobe o contador `rev` (atômico) e avisa o tempo real.
import { eq, sql } from 'drizzle-orm'
import type { ActivityEntity } from '@/types/finance'
import type { Db } from './db/client'
import { activityLog, appMeta } from './db/schema'
import { notifyChange } from './realtime'

export interface ChangeInput {
  // verbo curto: 'criou', 'alterou', 'apagou', 'importou', 'entrou', 'saiu', 'moveu'...
  action: string
  entity: ActivityEntity
  entity_id?: string | null
  // frase pronta em português, sem travessão
  summary: string
  device?: string | null
  data?: Record<string, unknown> | null
}

const REV_KEY = 'rev'

export async function getRev(db: Db): Promise<number> {
  const [row] = await db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, REV_KEY))
  const n = Number(row?.value ?? 0)
  return Number.isFinite(n) ? n : 0
}

// INSERT ... ON CONFLICT DO UPDATE ... RETURNING: um comando só, atômico no Postgres e no PGlite.
async function bumpRev(db: Db): Promise<number> {
  const [row] = await db
    .insert(appMeta)
    .values({ key: REV_KEY, value: 1 })
    .onConflictDoUpdate({
      target: appMeta.key,
      set: { value: sql`to_jsonb(((${appMeta.value} #>> '{}')::bigint + 1))` },
    })
    .returning({ value: appMeta.value })
  return Number(row.value)
}

// Devolve o novo rev. Falha no aviso de tempo real não derruba a gravação.
export async function recordChange(db: Db, input: ChangeInput): Promise<number> {
  await db.insert(activityLog).values({
    at: new Date(),
    action: input.action,
    entity: input.entity,
    entity_id: input.entity_id ?? null,
    summary: input.summary,
    device: input.device ?? null,
    data: input.data ?? null,
  })
  return announce(db)
}

// Só avisa os aparelhos, sem linha na Atividade: um lembrete que tocou não é algo que alguém fez.
export async function announce(db: Db): Promise<number> {
  const rev = await bumpRev(db)
  try {
    await notifyChange(rev)
  } catch (err) {
    console.error('Falha ao avisar o tempo real:', err instanceof Error ? err.message : 'desconhecido')
  }
  return rev
}

// Aparelho de quem fez a mudança, a partir do User-Agent.
export function deviceFromUserAgent(ua: string | null | undefined): string | null {
  if (!ua) return null
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iPhone'
  if (/Android/i.test(ua)) return 'Android'
  if (/Windows/i.test(ua)) return 'Windows'
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac'
  if (/Linux|X11/i.test(ua)) return 'Linux'
  return null
}

export function deviceFromRequest(req: Request): string | null {
  return deviceFromUserAgent(req.headers.get('user-agent'))
}
