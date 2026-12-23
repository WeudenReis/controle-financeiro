import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PushInfo } from '@/types/finance'
import { createTestDb, setDbForTests, type Db } from './db/client'
import { appMeta, planItems, planMarks, pushDevices, transactions } from './db/schema'

const enviados: { title: string; body: string; navigate: string; tag: string }[] = []
const validades: number[] = []
let falha: (endpoint: string) => number | null = () => null
let durante: () => Promise<unknown> = async () => undefined
vi.mock('node:timers/promises', async (original) => ({ ...(await original<object>()), setTimeout: async () => undefined }))
vi.mock('web-push', async (original) => {
  const real = await original<typeof import('web-push') & { default: typeof import('web-push') }>()
  const sendNotification = async (sub: { endpoint: string }, corpo: string, opcoes: { TTL: number }) => {
    await durante()
    const status = falha(sub.endpoint)
    if (status !== null) throw new real.WebPushError('Received unexpected response code', status, {}, '', 'x')
    enviados.push((JSON.parse(corpo) as { notification: (typeof enviados)[number] }).notification)
    validades.push(opcoes.TTL)
    return { statusCode: 201, body: '', headers: {} }
  }
  return { ...real, sendNotification, default: { ...real.default, sendNotification } }
})

import { POST as tocar } from '@/app/api/cron/reminders/route'
import { PUT as gravar } from '@/app/api/push/bills/route'
import { GET as avisos } from '@/app/api/push/route'
import { getBillNotices, ringBills, saveBillNotices } from './bill-notices'
import { createPlanItem, setPlanMark } from './repo/plan'
import { changeVault } from './repo/settings'
import * as fotografia from './repo/snapshot'

const SITE = 'https://poupi.exemplo'
const KEY = 'bill_notices'
// hora de Brasília
const em = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`)
const none = { params: Promise.resolve({}) }
let db: Db
const guardado = async () => (await db.select().from(appMeta).where(eq(appMeta.key, KEY)))[0]?.value as { on: boolean; time: string; next_at: string; saved?: string } | undefined
const bater = (agora: Date) => ringBills(db, SITE, agora)
const conta = (name: string, amount: number, over = {}) => createPlanItem(db, { kind: 'conta', name, amount, moment: 'comissao', match: [], match_amount: null, varies: false, from_month: '2026-01', until_month: null, debt_id: null, ...over })

beforeAll(async () => {
  vi.stubEnv('APP_PASSWORD', '')
  vi.stubEnv('CRON_SECRET', 'segredo-do-relogio-de-teste')
  db = await createTestDb()
  setDbForTests(db)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterAll(() => {
  setDbForTests(null)
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})
beforeEach(async () => {
  enviados.length = 0
  validades.length = 0
  falha = () => null
  durante = async () => undefined
  await db.delete(planMarks)
  await db.delete(planItems)
  await db.delete(appMeta).where(eq(appMeta.key, KEY))
  await db.delete(pushDevices)
  await db.insert(pushDevices).values({ endpoint: 'https://web.push.apple.com/abc', p256dh: 'B'.repeat(87), auth: 'a'.repeat(22), name: 'iPhone', lock: (await import('./access-code')).lockNow() })
})

describe('aviso das contas', () => {
  it('a primeira batida só grava a hora; na hora marcada avisa uma vez e marca o dia seguinte', async () => {
    await conta('Internet', 99.9)
    expect(await bater(em('2026-12-18', '14:00'))).toBe(0)
    expect(await guardado()).toMatchObject({ on: true, time: '09:00', next_at: em('2026-12-19', '09:00').toISOString() })
    expect(await bater(em('2026-12-19', '08:59'))).toBe(0)
    expect(await bater(em('2026-12-19', '09:00'))).toBe(1)
    expect(enviados[0]).toMatchObject({ title: 'Amanhã vence: Internet', navigate: `${SITE}/plan`, tag: 'contas-amanha' })
    expect((await guardado())!.next_at).toBe(em('2026-12-20', '09:00').toISOString())
    expect(await bater(em('2026-12-19', '09:01'))).toBe(0)
    expect(enviados).toHaveLength(1)
  })

  it('mudar a hora depois do aviso não repete no mesmo dia; antes dele, vale a nova', async () => {
    await conta('Internet', 99.9)
    await saveBillNotices(db, { on: true, time: '09:00' }, em('2026-12-18', '10:00'))
    await saveBillNotices(db, { on: true, time: '08:00' }, em('2026-12-19', '07:00'))
    expect(await bater(em('2026-12-19', '08:00'))).toBe(1)
    await saveBillNotices(db, { on: true, time: '12:00' }, em('2026-12-19', '08:05'))
    expect(await bater(em('2026-12-19', '12:00'))).toBe(0)
    expect(await bater(em('2026-12-20', '12:00'))).toBe(1)
    expect(enviados.map((n) => n.title)).toEqual(['Amanhã vence: Internet', 'Hoje vence: Internet'])
    // de noite, "amanhã" não pode chegar já no dia
    expect(validades).toEqual([16 * 3600, 12 * 3600])
  })

  it('um aparelho recebeu e o outro não: insiste por três minutos', async () => {
    await conta('Internet', 99.9)
    await db.insert(pushDevices).values({ endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: 'B'.repeat(87), auth: 'a'.repeat(22), name: 'Linux', lock: (await import('./access-code')).lockNow() })
    await saveBillNotices(db, { on: true, time: '09:00' }, em('2026-12-18', '10:00'))
    falha = (e) => (e.includes('apple') ? 503 : null)
    expect(await bater(em('2026-12-19', '09:00'))).toBe(1)
    falha = () => null
    expect(await bater(em('2026-12-19', '09:01'))).toBe(2)
    expect((await guardado())!.next_at).toBe(em('2026-12-20', '09:00').toISOString())
    falha = (e) => (e.includes('apple') ? 503 : null)
    expect(await bater(em('2026-12-20', '09:00'))).toBe(1)
    expect(await bater(em('2026-12-20', '09:03'))).toBe(1)
    expect((await guardado())!.next_at).toBe(em('2026-12-21', '09:00').toISOString())
  })

  it('duas batidas ao mesmo tempo avisam uma vez', async () => {
    await conta('Internet', 99.9)
    await saveBillNotices(db, { on: true, time: '09:00' }, em('2026-12-18', '10:00'))
    const agora = em('2026-12-19', '09:00')
    expect((await Promise.all([bater(agora), bater(agora)])).sort()).toEqual([0, 1])
  })

  it('desligado, ou com o relógio parado por horas, espera o dia seguinte', async () => {
    await conta('Internet', 99.9)
    await saveBillNotices(db, { on: false, time: '09:00' }, em('2026-12-18', '10:00'))
    expect(await bater(em('2026-12-19', '09:00'))).toBe(0)
    expect((await guardado())!.next_at).toBe(em('2026-12-20', '09:00').toISOString())
    await saveBillNotices(db, { on: true, time: '09:00' }, em('2026-12-18', '10:00'))
    expect(await bater(em('2026-12-19', '23:00'))).toBe(0)
    expect((await guardado())!.next_at).toBe(em('2026-12-20', '09:00').toISOString())
    // parado desde ontem e de volta de madrugada: o de hoje ainda sai na hora certa
    await saveBillNotices(db, { on: true, time: '09:00' }, em('2026-12-17', '10:00'))
    expect(await bater(em('2026-12-19', '03:00'))).toBe(0)
    expect((await guardado())!.next_at).toBe(em('2026-12-19', '09:00').toISOString())
    expect(await bater(em('2026-12-19', '09:02'))).toBe(1)
  })

  it('serviço fora do ar tenta no próximo minuto, por quinze; caiu no meio, vence de novo', async () => {
    await conta('Internet', 99.9)
    await saveBillNotices(db, { on: true, time: '09:00' }, em('2026-12-18', '10:00'))
    falha = () => 503
    expect(await bater(em('2026-12-19', '09:00'))).toBe(0)
    expect(Date.parse((await guardado())!.next_at)).toBe(em('2026-12-19', '09:00').getTime() + 30_000)
    expect(await bater(em('2026-12-19', '09:16'))).toBe(0)
    expect((await guardado())!.next_at).toBe(em('2026-12-20', '09:00').toISOString())

    falha = () => null
    await saveBillNotices(db, { on: true, time: '09:00' }, em('2026-12-18', '10:00'))
    const quebra = vi.spyOn(fotografia, 'buildSnapshot').mockRejectedValueOnce(new Error('banco fora'))
    await expect(bater(em('2026-12-19', '09:00'))).rejects.toThrow('banco fora')
    quebra.mockRestore()
    expect(await bater(em('2026-12-19', '09:01'))).toBe(0)
    expect(await bater(em('2026-12-19', '09:02'))).toBe(1)
  })

  it('guardar na caixinha avisa uma vez por mês', async () => {
    const [comissao, internet] = [await conta('Comissão', 1000, { kind: 'entrada' }), await conta('Internet', 100)]
    for (const i of [comissao, internet]) await setPlanMark(db, { item_id: i.id, month: '2026-12', state: 'pago' })
    await saveBillNotices(db, { on: true, time: '09:00' }, em('2026-12-17', '10:00'))
    // ninguém recebeu: tenta de novo no outro dia
    falha = () => 400
    expect(await bater(em('2026-12-18', '09:00'))).toBe(0)
    falha = () => null
    expect(await bater(em('2026-12-19', '09:00'))).toBe(1)
    expect(enviados.map((n) => n.title.replace(/\u00a0/g, ' '))).toEqual(['Guarde R$ 700,00 na caixinha'])
    expect(await bater(em('2026-12-20', '09:00'))).toBe(0)
    expect((await guardado())!.saved).toBe('2026-12')
    // mudar a hora não esquece que já avisou
    await saveBillNotices(db, { on: true, time: '10:00' }, em('2026-12-20', '12:00'))
    expect(await bater(em('2026-12-21', '10:00'))).toBe(0)
  })

  it('mudou a hora enquanto avisava: vale a nova, sem repetir hoje', async () => {
    const comissao = await conta('Comissão', 1000, { kind: 'entrada' })
    await setPlanMark(db, { item_id: comissao.id, month: '2026-12', state: 'pago' })
    await saveBillNotices(db, { on: true, time: '09:00' }, em('2026-12-18', '10:00'))
    durante = () => saveBillNotices(db, { on: true, time: '20:00' }, em('2026-12-19', '09:00'))
    expect(await bater(em('2026-12-19', '09:00'))).toBe(1)
    expect(await guardado()).toMatchObject({ time: '20:00', next_at: em('2026-12-19', '20:00').toISOString(), last: '2026-12-19', saved: '2026-12' })
    durante = async () => undefined
    expect(await bater(em('2026-12-19', '20:00'))).toBe(0)
    expect((await guardado())!.next_at).toBe(em('2026-12-20', '20:00').toISOString())
  })

  it('Ajustes: começa ligado às 9h, grava, recusa hora torta', async () => {
    const put = (body: unknown) => gravar(new Request(`${SITE}/api/push/bills`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), none)
    const ler = async () => ((await (await avisos(new Request(`${SITE}/api/push`), none)).json()) as PushInfo).bills
    expect(await ler()).toEqual({ on: true, time: '09:00' })
    expect((await put({ on: false, time: '07:30' })).status).toBe(200)
    expect(await ler()).toEqual({ on: false, time: '07:30' })
    expect(await getBillNotices(db)).toEqual({ on: false, time: '07:30' })
    for (const ruim of [{ on: true, time: '25:00' }, { on: true }, { time: '09:00' }]) expect((await put(ruim)).status).toBe(400)
  })

  it('erro nas contas não cala os lembretes', async () => {
    await saveBillNotices(db, { on: true, time: '09:00' }, new Date('2020-01-01T12:00:00Z'))
    await db.update(appMeta).set({ value: { on: true, time: 'x', next_at: '2020-01-01T00:00:00.000Z' } }).where(eq(appMeta.key, KEY))
    const r = await tocar(new Request(`${SITE}/api/cron/reminders`, { method: 'POST', headers: { authorization: 'Bearer segredo-do-relogio-de-teste' } }), none)
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ rung: 0, sent: 0, bills: 0 })
  })
})

describe('aviso do cofre, de uma conferência à outra', () => {
  // o banco trouxe a retirada nesta hora
  const saiu = (date: string, visto: Date) => db.insert(transactions).values({ description: 'Resgate RDB', amount_cents: 12000, type: 'receita', category: 'Outros', date, nature: 'investimento', source: 'pluggy', created_at: visto })
  const titulos = () => enviados.map((n) => n.title)
  beforeEach(async () => {
    await db.delete(transactions)
    await changeVault(db, () => ({ since: '2026-12-01', ok: [] }))
  })
  afterAll(async () => {
    await db.delete(transactions)
    await changeVault(db, () => ({ since: null, ok: [] }))
  })

  it('trocar para uma hora mais cedo não repete o mesmo aviso', async () => {
    await saveBillNotices(db, { on: true, time: '21:00' }, em('2026-12-10', '10:00'))
    await saiu('2026-12-10', em('2026-12-10', '19:20'))
    expect(await bater(em('2026-12-10', '21:00'))).toBe(1)
    await saveBillNotices(db, { on: true, time: '09:00' }, em('2026-12-10', '21:30'))
    expect(await bater(em('2026-12-11', '09:00'))).toBe(0)
    expect(titulos()).toEqual(['Saíram R$ 120,00 do cofre'])
  })

  it('trocar para uma hora mais tarde não perde a retirada que chegou no meio', async () => {
    await saveBillNotices(db, { on: true, time: '09:00' }, em('2026-12-08', '10:00'))
    await saiu('2026-12-08', em('2026-12-08', '19:20'))
    expect(await bater(em('2026-12-09', '09:00'))).toBe(1)
    await saveBillNotices(db, { on: true, time: '21:00' }, em('2026-12-09', '10:00'))
    await saiu('2026-12-09', em('2026-12-09', '19:20'))
    expect(await bater(em('2026-12-09', '21:00'))).toBe(0)
    expect(await bater(em('2026-12-10', '21:00'))).toBe(1)
    expect(titulos()).toEqual(['Saíram R$ 120,00 do cofre', 'Saíram R$ 120,00 do cofre'])
  })

  it('relógio atrasado ou parado um dia: nem repete, nem perde', async () => {
    await saveBillNotices(db, { on: true, time: '09:00' }, em('2026-12-08', '10:00'))
    await saiu('2026-12-09', em('2026-12-09', '10:30'))
    expect(await bater(em('2026-12-09', '11:00'))).toBe(1)
    expect(await bater(em('2026-12-10', '09:00'))).toBe(0)
    await saiu('2026-12-10', em('2026-12-10', '19:20'))
    // voltou só às 16h: passou da hora, fica para o dia seguinte
    expect(await bater(em('2026-12-11', '16:00'))).toBe(0)
    expect(await bater(em('2026-12-12', '09:00'))).toBe(1)
    expect(titulos()).toHaveLength(2)
  })

  it('serviço de notificação fora do ar: tenta de novo no dia seguinte', async () => {
    await saveBillNotices(db, { on: true, time: '09:00' }, em('2026-12-08', '10:00'))
    await saiu('2026-12-08', em('2026-12-08', '19:20'))
    falha = () => 503
    for (const m of ['00', '01', '16']) expect(await bater(em('2026-12-09', `09:${m}`))).toBe(0)
    falha = () => null
    expect(await bater(em('2026-12-10', '09:00'))).toBe(1)
    expect(await bater(em('2026-12-11', '09:00'))).toBe(0)
  })
})
