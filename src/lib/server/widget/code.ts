// Código do widget do iPhone: só serve para baixar o desenho. Gerar outro ou desligar invalida o anterior.
import { and, eq, sql } from 'drizzle-orm'
import type { WidgetInfo } from '@/types/finance'
import { hashOf, matches, newCode } from '../access-code'
import { getAuthConfig } from '../auth'
import { recordChange } from '../changes'
import type { Db } from '../db/client'
import { appMeta } from '../db/schema'

const KEY = 'widget'
// o iPhone busca várias vezes por hora; não precisa gravar todas
const SEEN_EVERY_MS = 10 * 60_000

interface Stored extends WidgetInfo {
  hash: string
  // senha com que foi gerado: trocar a senha desliga o widget, como derruba as sessões
  lock: string
}

function lockNow(): string {
  const cfg = getAuthConfig()
  return hashOf(cfg.mode === 'protected' ? cfg.secret : cfg.mode)
}

async function read(db: Db): Promise<Stored | null> {
  const [row] = await db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, KEY))
  const v = row?.value as Stored | null | undefined
  return v && typeof v === 'object' && typeof v.hash === 'string' && v.lock === lockNow() ? v : null
}

async function write(db: Db, value: Stored): Promise<void> {
  await db.insert(appMeta).values({ key: KEY, value }).onConflictDoUpdate({ target: appMeta.key, set: { value } })
}

export async function getWidgetInfo(db: Db): Promise<WidgetInfo | null> {
  const s = await read(db)
  return s && { created_at: s.created_at, seen_at: s.seen_at }
}

export async function createWidgetCode(db: Db): Promise<string> {
  const code = newCode()
  await write(db, { hash: hashOf(code), lock: lockNow(), created_at: new Date().toISOString(), seen_at: null })
  return code
}

export async function removeWidget(db: Db): Promise<void> {
  await db.delete(appMeta).where(eq(appMeta.key, KEY))
}

// Confere o código e anota que o iPhone buscou. O primeiro contato aparece na Atividade e avisa a tela aberta.
export async function widgetAccess(db: Db, code: string, now: Date = new Date()): Promise<boolean> {
  const s = await read(db)
  if (!s || !matches(code, s.hash)) return false
  if (!s.seen_at || now.getTime() - Date.parse(s.seen_at) >= SEEN_EVERY_MS) {
    // só a linha deste código: se ele desligou ou trocou agora, não volta
    await db.update(appMeta).set({ value: { ...s, seen_at: now.toISOString() } }).where(and(eq(appMeta.key, KEY), sql`${appMeta.value} ->> 'hash' = ${s.hash}`))
    if (!s.seen_at) await recordChange(db, { action: 'avisou', entity: 'settings', summary: 'Widget do iPhone conectado', device: 'iPhone' })
  }
  return true
}
