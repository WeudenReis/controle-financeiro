// Avisos das contas: a hora escolhida, guardada em `app_meta`, e a conferência que o relógio faz uma vez por dia.
import { and, eq, sql } from 'drizzle-orm'
import type { BillNoticeSettings } from '@/types/finance'
import { billNotices, nextCheck, secondsLeft, tooLate, type BillNotice } from '@/lib/domain/bill-notices'
import { addDays, monthKey, todayBR } from '@/lib/domain/dates'
import { instant } from '@/lib/domain/reminders'
import type { Db } from './db/client'
import { appMeta } from './db/schema'
import { sendToAll, type SendResult } from './push'
import { buildSnapshot } from './repo/snapshot'

// o relógio do banco também lê esta chave (drizzle/relogio-lembretes.sql)
const KEY = 'bill_notices'
const DEFAULT: BillNoticeSettings = { on: true, time: '09:00' }
// Quem pegou a conferência tem este tempo para avisar. Se cair no meio, ela vence de novo.
const LEASE_MS = 90_000
// por quanto tempo insiste com o serviço de notificação fora do ar; menos se outro aparelho já recebeu, que recebe de novo
const RETRY_FOR_MS = 15 * 60_000
const RETRY_SOME_MS = 3 * 60_000

interface Stored extends BillNoticeSettings {
  next_at: string
  // dia em que já avisou: mudar a hora depois disso não repete
  last?: string
  // mês em que já avisou para guardar: esse aviso é um só
  saved?: string
  // até quando as retiradas do cofre já foram conferidas
  vault_at?: string
}

const row = eq(appMeta.key, KEY)
const next = (time: string, now: Date) => nextCheck(time, todayBR(now), now).toISOString()

export async function getBillNotices(db: Db): Promise<BillNoticeSettings> {
  const [r] = await db.select({ value: appMeta.value }).from(appMeta).where(row)
  const v = r?.value as Stored | undefined
  return v ? { on: v.on, time: v.time } : DEFAULT
}

export async function saveBillNotices(db: Db, input: BillNoticeSettings, now: Date = new Date()): Promise<BillNoticeSettings> {
  const value = { ...input, next_at: next(input.time, now) }
  await db
    .insert(appMeta)
    .values({ key: KEY, value })
    .onConflictDoUpdate({ target: appMeta.key, set: merge(value) })
  return input
}

// Está na hora? Duas chamadas ao mesmo tempo não pegam a mesma conferência.
async function take(db: Db, now: Date): Promise<{ due: Date; stored: Stored; lease: string } | null> {
  return db.transaction(async (t) => {
    const [r] = await t.select({ value: appMeta.value }).from(appMeta).where(row).for('update')
    const stored = r?.value as Stored | undefined
    if (!stored) {
      await t.insert(appMeta).values({ key: KEY, value: { ...DEFAULT, next_at: next(DEFAULT.time, now) } }).onConflictDoNothing()
      return null
    }
    if (Date.parse(stored.next_at) > now.getTime()) return null
    // desligado, já avisou hoje, ou o relógio ficou parado e a hora passou longe: fica para o próximo dia
    const today = instant(todayBR(now), stored.time)
    const skip = !stored.on || stored.last === todayBR(now) || today > now || tooLate(today, now)
    const lease = skip ? next(stored.time, now) : new Date(now.getTime() + LEASE_MS).toISOString()
    await t.update(appMeta).set({ value: { ...stored, next_at: lease } }).where(row)
    return skip ? null : { due: today, stored, lease }
  })
}

function send(db: Db, n: BillNotice, site: string, ttl: number): Promise<SendResult> {
  return sendToAll(db, { title: n.title, body: n.body, url: site + n.path, tag: `contas-${n.topic}`, ttl })
}

const merge = (value: Partial<Stored>) => ({ value: sql`${appMeta.value} || ${JSON.stringify(value)}::jsonb` })

// Quantos avisos saíram.
export async function ringBills(db: Db, site: string, now: Date = new Date()): Promise<number> {
  const got = await take(db, now)
  if (!got) return 0
  const { stored, due, lease } = got
  const today = todayBR(now)
  const month = monthKey(today)
  const seen = { from: stored.vault_at ? new Date(stored.vault_at) : instant(addDays(today, -1), stored.time), to: now }
  const list = billNotices(await buildSnapshot(db), today, seen).filter((n) => n.topic !== 'guardar' || stored.saved !== month)
  const results = await Promise.all(list.map((n) => send(db, n, site, secondsLeft(today, now))))
  const sent = results.reduce((s, r) => s + r.sent, 0)
  const again = results.some((r) => r.failed > 0) && now.getTime() - due.getTime() < (sent > 0 ? RETRY_SOME_MS : RETRY_FOR_MS)
  if (sent > 0 && !again) {
    const told = list.some((n, i) => n.topic === 'guardar' && results[i].sent > 0)
    await db.update(appMeta).set(merge({ last: today, ...(told && { saved: month }) })).where(row)
  }
  // ninguém recebeu o do cofre: amanhã confere de novo desde o mesmo ponto
  const lost = list.some((n, i) => n.topic === 'cofre' && results[i].sent === 0 && results[i].failed > 0)
  if (!again) await db.update(appMeta).set(merge({ vault_at: (lost ? seen.from : now).toISOString() })).where(row)
  // mudou a hora ou desligou nesse meio tempo: vale o que ele escolheu
  await db
    .update(appMeta)
    .set(merge({ next_at: again ? new Date(now.getTime() + 30_000).toISOString() : next(stored.time, now) }))
    .where(and(row, sql`${appMeta.value} ->> 'next_at' = ${lease}`))
  return sent
}
