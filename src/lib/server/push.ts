// Notificações nos aparelhos dele (Web Push). O texto vai cifrado de ponta a ponta: a Apple e o Google só entregam.
import { and, asc, eq, ne } from 'drizzle-orm'
import { setTimeout as sleep } from 'node:timers/promises'
import webpush, { WebPushError } from 'web-push'
import type { PushDevice, PushInfo } from '@/types/finance'
import { lockNow } from './access-code'
import type { Db } from './db/client'
import { appMeta, pushDevices } from './db/schema'

const KEY = 'push_keys'
// tudo cabe nos 25 s que o relógio espera pela resposta
const TIMEOUT_MS = 6000
const TRY_AGAIN_MS = [1500, 4000]

interface Keys {
  publicKey: string
  privateKey: string
}

// O par de chaves nasce aqui na primeira vez e não sai do banco: não há nada para copiar em lugar nenhum.
async function keys(db: Db): Promise<Keys> {
  const read = async () => (await db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, KEY)))[0]?.value as Keys | undefined
  const known = await read()
  if (known?.privateKey) return known
  await db.insert(appMeta).values({ key: KEY, value: webpush.generateVAPIDKeys() }).onConflictDoNothing()
  return (await read())!
}

type Row = typeof pushDevices.$inferSelect
const toDevice = (r: Row): PushDevice => ({ id: r.id, name: r.name, created_at: r.created_at.toISOString(), sent_at: r.sent_at?.toISOString() ?? null, error: r.error })

// só os ligados com a senha de hoje
const listed = (db: Db) => db.select().from(pushDevices).where(eq(pushDevices.lock, lockNow())).orderBy(asc(pushDevices.created_at), asc(pushDevices.id))

export async function getDevices(db: Db): Promise<Pick<PushInfo, 'key' | 'devices'>> {
  return { key: (await keys(db)).publicKey, devices: (await listed(db)).map(toDevice) }
}

export interface DeviceInput {
  endpoint: string
  keys: { p256dh: string; auth: string }
  // o endereço anterior deste mesmo aparelho, quando o navegador trocou
  old?: string
}

export async function saveDevice(db: Db, input: DeviceInput, name: string): Promise<{ device: PushDevice; fresh: boolean }> {
  const lock = lockNow()
  await db.delete(pushDevices).where(ne(pushDevices.lock, lock))
  const replaced = input.old && input.old !== input.endpoint ? await db.delete(pushDevices).where(eq(pushDevices.endpoint, input.old)).returning({ id: pushDevices.id }) : []
  const [before] = await db.select({ id: pushDevices.id }).from(pushDevices).where(eq(pushDevices.endpoint, input.endpoint))
  const values = { endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth, name, lock, error: null }
  const [row] = await db.insert(pushDevices).values(values).onConflictDoUpdate({ target: pushDevices.endpoint, set: values }).returning()
  return { device: toDevice(row), fresh: !before && replaced.length === 0 }
}

export async function removeDevice(db: Db, by: { id: string } | { endpoint: string }): Promise<PushDevice | null> {
  const [row] = await db.delete(pushDevices).where('id' in by ? eq(pushDevices.id, by.id) : eq(pushDevices.endpoint, by.endpoint)).returning()
  return row ? toDevice(row) : null
}

export async function removeAllDevices(db: Db): Promise<void> {
  await db.delete(pushDevices)
}

export interface Notice {
  title: string
  body: string
  // endereço completo que abre ao tocar
  url: string
  // mesmo assunto: o aviso novo toma o lugar do anterior (e do que ainda não chegou)
  tag: string
  // por quanto tempo ainda faz sentido entregar
  ttl: number
  badge?: number
  data?: Record<string, unknown>
}

// Formato "declarativo" (iPhone com iOS 18.4 ou mais novo): o sistema mostra o aviso mesmo se o service worker falhar.
// No resto, o service worker lê este mesmo JSON. Campo do tipo errado faz o iPhone descartar tudo.
export function payloadOf(n: Notice) {
  return {
    web_push: 8030,
    notification: { title: n.title, body: n.body, navigate: n.url, tag: n.tag, lang: 'pt-BR', silent: false, data: n.data ?? {} },
    ...(n.badge !== undefined && { app_badge: n.badge }),
  }
}

export interface SendResult {
  sent: number
  // falhas que podem passar sozinhas (rede, serviço fora do ar), depois de tentar de novo aqui mesmo
  failed: number
}

export async function sendToAll(db: Db, notice: Notice, now: Date = new Date()): Promise<SendResult> {
  const devices = await listed(db)
  if (devices.length === 0) return { sent: 0, failed: 0 }
  const { publicKey, privateKey } = await keys(db)
  const site = new URL(notice.url)
  const vapidDetails = { subject: site.protocol === 'https:' ? site.origin : 'https://localhost.invalid', publicKey, privateKey }
  const body = JSON.stringify(payloadOf(notice))
  const send = async (d: Row): Promise<'sent' | 'gone' | 'failed' | 'refused'> => {
    try {
      await webpush.sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, body, { vapidDetails, TTL: notice.ttl, urgency: 'high', topic: notice.tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32), timeout: TIMEOUT_MS })
      await db.update(pushDevices).set({ sent_at: now, error: null }).where(eq(pushDevices.id, d.id))
      return 'sent'
    } catch (err) {
      const status = err instanceof WebPushError ? err.statusCode : 0
      // o aparelho desinstalou o app ou tirou a permissão
      if (status === 404 || status === 410) {
        await db.delete(pushDevices).where(and(eq(pushDevices.id, d.id), eq(pushDevices.endpoint, d.endpoint)))
        return 'gone'
      }
      const error = status ? `O serviço de notificação recusou (${status}).` : 'Sem resposta do serviço de notificação.'
      // o erro cru traz o endereço secreto do aparelho: não vai para o log
      console.error(`Aviso não entregue (${d.name}):`, error)
      await db.update(pushDevices).set({ error }).where(eq(pushDevices.id, d.id))
      return status === 0 || status === 429 || status >= 500 ? 'failed' : 'refused'
    }
  }
  const results = await Promise.all(
    devices.map(async (d) => {
      let out = await send(d)
      for (const wait of TRY_AGAIN_MS) {
        if (out !== 'failed') break
        await sleep(wait)
        out = await send(d)
      }
      return out
    }),
  )
  return { sent: results.filter((r) => r === 'sent').length, failed: results.filter((r) => r === 'failed').length }
}
