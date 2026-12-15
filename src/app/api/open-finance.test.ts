// Rotas do Open Finance, do cron e do canal de tempo real, contra o Pluggy simulado e PGlite em memória.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import type { SyncSummary } from '@/types/finance'
import { startSim, type SimCtx } from '../../../tests/pluggy-helper'
import { createTestDb, setDbForTests, type Db } from '@/lib/server/db/client'
import { getRev } from '@/lib/server/changes'
import { accounts, activityLog, bankItems, syncRuns, transactions } from '@/lib/server/db/schema'

import { POST as connectPOST } from './open-finance/connect-token/route'
import { POST as syncPOST } from './open-finance/sync/route'
import { POST as itemsPOST } from './open-finance/items/route'
import { DELETE as itemDELETE } from './open-finance/items/[itemId]/route'
import { GET as cronGET } from './cron/sync/route'
import { GET as eventsGET } from './events/route'
import { POST as txPOST } from './transactions/route'

let ctx: SimCtx
let db: Db

beforeAll(async () => {
  ctx = await startSim()
})
afterAll(async () => {
  setDbForTests(null)
  await ctx.close()
})
beforeEach(async () => {
  await ctx.prepare()
  db = await createTestDb()
  setDbForTests(db)
})
afterEach(() => vi.unstubAllEnvs())

const H = 'http://localhost:3001'
const none = { params: Promise.resolve({}) as Promise<Record<string, never>> }
const itemParams = (itemId: string) => ({ params: Promise.resolve({ itemId }) })

function req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${H}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}
const json = async <T>(r: Response) => (await r.json()) as T
const total = () => ctx.sim.transacoes.length
const countTx = async () => (await db.select().from(transactions)).length

describe('POST /api/open-finance/connect-token', () => {
  it('devolve o token do widget, com e sem itemId', async () => {
    const r = await connectPOST(req('POST', '/api/open-finance/connect-token', {}), none)
    expect(r.status).toBe(200)
    expect(await json(r)).toEqual({ accessToken: 'token-de-conexao-simulado' })
    const r2 = await connectPOST(req('POST', '/api/open-finance/connect-token', { itemId: 'item-itau' }), none)
    expect(r2.status).toBe(200)
    // sem corpo também vale
    const r3 = await connectPOST(new Request(`${H}/api/open-finance/connect-token`, { method: 'POST' }), none)
    expect(r3.status).toBe(200)
  })

  it('sem chaves da Pluggy responde 501 em português', async () => {
    vi.stubEnv('PLUGGY_CLIENT_SECRET', '')
    const r = await connectPOST(req('POST', '/api/open-finance/connect-token', {}), none)
    expect(r.status).toBe(501)
    expect((await json<{ error: string }>(r)).error).toMatch(/Credenciais da Pluggy/)
  })

  it('erro da Pluggy vira 502 com mensagem em português', async () => {
    vi.stubEnv('PLUGGY_API_URL', 'http://127.0.0.1:1')
    const r = await connectPOST(req('POST', '/api/open-finance/connect-token', {}), none)
    expect(r.status).toBe(502)
    expect((await json<{ error: string }>(r)).error).toMatch(/Pluggy/)
  })
})

describe('POST /api/open-finance/sync', () => {
  it('importa, devolve o SyncSummary e a segunda chamada sem force pula', async () => {
    const rev0 = await getRev(db)
    const r = await syncPOST(req('POST', '/api/open-finance/sync', { force: true }), none)
    expect(r.status).toBe(200)
    const s = await json<SyncSummary>(r)
    expect(s).toMatchObject({ skipped: false, imported: total(), reconnect: [], errors: [] })
    expect(await getRev(db)).toBe(rev0 + 1)
    const [e] = await db.select().from(activityLog).where(eq(activityLog.entity, 'sync'))
    expect(e.device).toBe('Importação manual')

    const r2 = await syncPOST(req('POST', '/api/open-finance/sync', {}), none)
    expect(await json<SyncSummary>(r2)).toMatchObject({ skipped: true, imported: 0 })
    const r3 = await syncPOST(new Request(`${H}/api/open-finance/sync`, { method: 'POST' }), none)
    expect((await json<SyncSummary>(r3)).skipped).toBe(true)
    expect(await getRev(db)).toBe(rev0 + 1)
  })

  it('sem corpo e sem force a abertura do app conta como automática', async () => {
    await syncPOST(new Request(`${H}/api/open-finance/sync`, { method: 'POST' }), none)
    const [e] = await db.select().from(activityLog).where(eq(activityLog.entity, 'sync'))
    expect(e.device).toBe('Importação automática')
    expect((await db.select().from(syncRuns))[0].trigger).toBe('auto')
  })

  it('corpo inválido é 400; Origin de outro site é 403; sem chaves é 501', async () => {
    expect((await syncPOST(req('POST', '/api/open-finance/sync', { force: 'sim' }), none)).status).toBe(400)
    expect((await syncPOST(new Request(`${H}/api/open-finance/sync`, { method: 'POST', body: 'xx' }), none)).status).toBe(400)
    expect((await syncPOST(req('POST', '/api/open-finance/sync', { force: true }, { origin: 'https://evil.example' }), none)).status).toBe(403)
    expect(await countTx()).toBe(0)
    vi.stubEnv('PLUGGY_CLIENT_ID', '')
    expect((await syncPOST(req('POST', '/api/open-finance/sync', { force: true }), none)).status).toBe(501)
  })

  it('banco com consentimento vencido aparece em reconnect, sem erro 500', async () => {
    await ctx.control({ loginError: ['item-nubank'] })
    const s = await json<SyncSummary>(await syncPOST(req('POST', '/api/open-finance/sync', { force: true }), none))
    expect(s.reconnect).toEqual(['Nubank'])
    expect(s.imported).toBeGreaterThan(0)
  })
})

describe('banco: registrar e desconectar', () => {
  beforeEach(() => {
    // nenhum banco vem do ambiente: quem registra é a rota
    vi.stubEnv('PLUGGY_ITEM_IDS', 'item-itau:Itaú')
  })

  it('POST /items registra o banco e importa só ele', async () => {
    vi.stubEnv('PLUGGY_ITEM_IDS', '')
    const rev0 = await getRev(db)
    const r = await itemsPOST(req('POST', '/api/open-finance/items', { itemId: 'item-nubank', name: 'Nubank' }), none)
    expect(r.status).toBe(200)
    const s = await json<SyncSummary>(r)
    expect(s.imported).toBeGreaterThan(0)
    expect((await db.select().from(bankItems)).map(b => [b.item_id, b.name, b.status])).toEqual([['item-nubank', 'Nubank', 'ok']])
    expect(new Set((await db.select().from(accounts)).map(a => a.bank_name))).toEqual(new Set(['Nubank']))
    expect(await getRev(db)).toBe(rev0 + 1)
  })

  it('valida o corpo (400) e confere Origin (403)', async () => {
    expect((await itemsPOST(req('POST', '/api/open-finance/items', { itemId: '', name: 'X' }), none)).status).toBe(400)
    expect((await itemsPOST(req('POST', '/api/open-finance/items', { itemId: 'a/b', name: 'X' }), none)).status).toBe(400)
    expect((await itemsPOST(req('POST', '/api/open-finance/items', { itemId: 'item-itau' }), none)).status).toBe(400)
    expect((await itemsPOST(req('POST', '/api/open-finance/items', { itemId: 'item-itau', name: 'Itaú' }, { origin: 'https://evil.example' }), none)).status).toBe(403)
    expect(await db.select().from(bankItems)).toHaveLength(0)
  })

  it('DELETE sem purge: lançamentos ficam, contas e banco saem, e o banco não volta sozinho', async () => {
    await syncPOST(req('POST', '/api/open-finance/sync', { force: true }), none)
    const antes = await countTx()
    const rev = await getRev(db)
    const r = await itemDELETE(req('DELETE', '/api/open-finance/items/item-itau'), itemParams('item-itau'))
    expect(r.status).toBe(200)
    expect(await countTx()).toBe(antes)
    expect((await db.select().from(accounts).where(eq(accounts.item_id, 'item-itau'))).length).toBe(0)
    expect((await db.select().from(bankItems).where(eq(bankItems.item_id, 'item-itau'))).length).toBe(0)
    const orfaos = await db.select().from(transactions).where(eq(transactions.source, 'pluggy'))
    expect(orfaos.some(t => t.account_id === null)).toBe(true)
    expect(await getRev(db)).toBe(rev + 1)
    const [e] = await db.select().from(activityLog).where(eq(activityLog.entity, 'bank'))
    expect(e.summary).toBe('Banco Itaú desconectado')

    // ainda está em PLUGGY_ITEM_IDS, mas foi desconectado: a próxima importação não o traz de volta
    await syncPOST(req('POST', '/api/open-finance/sync', { force: true }), none)
    expect((await db.select().from(bankItems).where(eq(bankItems.item_id, 'item-itau'))).length).toBe(0)

    // conectar de novo pelo widget traz de volta
    await itemsPOST(req('POST', '/api/open-finance/items', { itemId: 'item-itau', name: 'Itaú' }), none)
    expect((await db.select().from(bankItems).where(eq(bankItems.item_id, 'item-itau'))).length).toBe(1)
    expect((await db.select().from(accounts).where(eq(accounts.item_id, 'item-itau'))).length).toBe(1)
    // e os lançamentos antigos reencontram a conta, sem duplicar
    expect(await countTx()).toBe(antes)
  })

  it('DELETE com ?purge=1 apaga também os lançamentos importados daquele banco', async () => {
    await syncPOST(req('POST', '/api/open-finance/sync', { force: true }), none)
    const itauTx = ctx.sim.transacoes.filter(t => t.accountId === 'acc-itau-cc').length
    const antes = await countTx()
    const r = await itemDELETE(req('DELETE', '/api/open-finance/items/item-itau?purge=1'), itemParams('item-itau'))
    expect(await json(r)).toEqual({ ok: true, purged: itauTx })
    expect(await countTx()).toBe(antes - itauTx)
    const [e] = await db.select().from(activityLog).where(eq(activityLog.entity, 'bank'))
    expect(e.summary).toBe('Banco Itaú desconectado e lançamentos importados apagados')
  })

  it('purge solta o lançamento manual que tinha sido unido ao do banco, sem apagá-lo', async () => {
    const hoje = ctx.sim.estado.hoje
    await db.insert(transactions).values({ description: 'Meu aluguel', amount_cents: 185000, type: 'despesa', category: 'Moradia', date: hoje.slice(0, 7) + '-10', source: 'manual' })
    await syncPOST(req('POST', '/api/open-finance/sync', { force: true }), none)
    const [m] = await db.select().from(transactions).where(eq(transactions.description, 'Meu aluguel'))
    expect(m.external_id).not.toBeNull()
    await itemDELETE(req('DELETE', '/api/open-finance/items/item-itau?purge=1'), itemParams('item-itau'))
    const [depois] = await db.select().from(transactions).where(eq(transactions.id, m.id))
    expect(depois).toMatchObject({ external_id: null, account_id: null, source: 'manual', description: 'Meu aluguel' })
  })

  it('banco que não existe é 404 e não sobe o rev', async () => {
    const rev = await getRev(db)
    expect((await itemDELETE(req('DELETE', '/api/open-finance/items/nada'), itemParams('nada'))).status).toBe(404)
    expect(await getRev(db)).toBe(rev)
    expect((await itemDELETE(req('DELETE', '/api/open-finance/items/item-itau', undefined, { origin: 'https://evil.example' }), itemParams('item-itau'))).status).toBe(403)
  })
})

describe('GET /api/cron/sync', () => {
  it('sem CRON_SECRET configurado responde 503 e não importa', async () => {
    vi.stubEnv('CRON_SECRET', '')
    const r = await cronGET(req('GET', '/api/cron/sync', undefined, { authorization: 'Bearer qualquer' }), none)
    expect(r.status).toBe(503)
    expect(await countTx()).toBe(0)
  })

  it('sem cabeçalho, com segredo errado ou formato errado responde 401', async () => {
    vi.stubEnv('CRON_SECRET', 'segredo-do-cron-123')
    for (const h of [undefined, 'Bearer errado', 'Bearer segredo-do-cron-1234', 'segredo-do-cron-123', 'Basic segredo-do-cron-123', 'Bearer ']) {
      const r = await cronGET(req('GET', '/api/cron/sync', undefined, h ? { authorization: h } : {}), none)
      expect(r.status).toBe(401)
    }
    expect(await countTx()).toBe(0)
    expect(await db.select().from(syncRuns)).toHaveLength(0)
  })

  it('com o segredo certo importa (force + refresh) e registra o gatilho cron', async () => {
    vi.stubEnv('CRON_SECRET', 'segredo-do-cron-123')
    // mesmo com uma rodada boa há pouco tempo, o cron roda
    await syncPOST(req('POST', '/api/open-finance/sync', {}), none)
    // os dois bancos do simulado são do Meu Pluggy; um deles passa a ser de conexão direta
    await db.update(bankItems).set({ connector_name: 'Itaú' }).where(eq(bankItems.item_id, 'item-itau'))
    const antes = (await ctx.control()).chamadas['PATCH /items/:id'] ?? 0
    const r = await cronGET(req('GET', '/api/cron/sync', undefined, { authorization: 'Bearer segredo-do-cron-123' }), none)
    expect(r.status).toBe(200)
    expect(await json<SyncSummary>(r)).toMatchObject({ skipped: false, errors: [] })
    const runs = await db.select().from(syncRuns)
    expect(runs.map(x => x.trigger).sort()).toEqual(['auto', 'cron'])
    // só o banco de conexão direta recebe o pedido: o Meu Pluggy se atualiza sozinho
    expect((await ctx.control()).chamadas['PATCH /items/:id']).toBe(antes + 1)
  })
})

describe('GET /api/events (SSE)', () => {
  async function lerAte(reader: ReadableStreamDefaultReader<Uint8Array>, buf: { text: string }, regex: RegExp, ms = 3000): Promise<void> {
    const dec = new TextDecoder()
    const fim = Date.now() + ms
    while (!regex.test(buf.text)) {
      const restante = fim - Date.now()
      if (restante <= 0) throw new Error(`Não chegou ${regex} em ${ms} ms. Recebido: ${JSON.stringify(buf.text)}`)
      const r = await Promise.race([reader.read(), new Promise<null>(res => setTimeout(() => res(null), restante))])
      if (r === null) continue
      if (r.done) throw new Error('Fluxo fechou antes da hora')
      buf.text += dec.decode(r.value)
    }
  }

  it('cabeçalhos de SSE, rev atual ao conectar e aviso quando outra rota grava', async () => {
    const ac = new AbortController()
    const res = await eventsGET(new Request(`${H}/api/events`, { signal: ac.signal }), none)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toMatch(/^text\/event-stream/)
    expect(res.headers.get('cache-control')).toMatch(/no-cache|no-store/)
    expect(res.headers.get('x-accel-buffering')).toBe('no')
    const reader = res.body!.getReader()
    const buf = { text: '' }
    const rev0 = await getRev(db)
    await lerAte(reader, buf, new RegExp(`event: rev\\ndata: {"rev":${rev0}}\\n\\n`))

    const w = await txPOST(req('POST', '/api/transactions', { description: 'Padaria', amount: 12.5, type: 'despesa', category: 'Mercado', date: '2026-12-14' }), none)
    expect(w.status).toBe(201)
    await lerAte(reader, buf, new RegExp(`event: rev\\ndata: {"rev":${rev0 + 1}}\\n\\n`))
    // o aviso não leva dado financeiro
    expect(buf.text).not.toMatch(/Padaria|12\.5|Mercado/)
    ac.abort()
  })

  it('a importação também avisa (uma vez por rodada) e dois navegadores recebem', async () => {
    const a = new AbortController()
    const b = new AbortController()
    const [ra, rb] = await Promise.all([
      eventsGET(new Request(`${H}/api/events`, { signal: a.signal }), none),
      eventsGET(new Request(`${H}/api/events`, { signal: b.signal }), none),
    ])
    const rdA = ra.body!.getReader()
    const rdB = rb.body!.getReader()
    const bufA = { text: '' }
    const bufB = { text: '' }
    const rev0 = await getRev(db)
    await Promise.all([lerAte(rdA, bufA, /event: rev/), lerAte(rdB, bufB, /event: rev/)])
    await syncPOST(req('POST', '/api/open-finance/sync', { force: true }), none)
    const re = new RegExp(`data: {"rev":${rev0 + 1}}`)
    await Promise.all([lerAte(rdA, bufA, re), lerAte(rdB, bufB, re)])
    a.abort()
    b.abort()
  })

  it('desconectar encerra o fluxo e para de ouvir', async () => {
    const { subscribe } = await import('@/lib/server/realtime')
    const ac = new AbortController()
    const res = await eventsGET(new Request(`${H}/api/events`, { signal: ac.signal }), none)
    const reader = res.body!.getReader()
    const buf = { text: '' }
    await lerAte(reader, buf, /event: rev/)
    ac.abort()
    // o fluxo fecha
    let fechou = false
    for (let i = 0; i < 20 && !fechou; i++) {
      const r = await Promise.race([reader.read(), new Promise<null>(res => setTimeout(() => res(null), 100))])
      if (r && r.done) fechou = true
    }
    expect(fechou).toBe(true)
    // gravar depois não quebra nada
    const probe = vi.fn()
    const off = subscribe(probe)
    const w = await txPOST(req('POST', '/api/transactions', { description: 'Depois', amount: 1, type: 'despesa', category: 'Mercado', date: '2026-12-14' }), none)
    expect(w.status).toBe(201)
    off()
    expect(probe).toHaveBeenCalledTimes(1)
  })

  it('manda ": ping" a cada 25 s', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      const ac = new AbortController()
      const res = await eventsGET(new Request(`${H}/api/events`, { signal: ac.signal }), none)
      const reader = res.body!.getReader()
      const buf = { text: '' }
      await lerAte(reader, buf, /event: rev/)
      expect(buf.text).not.toContain(': ping')
      vi.advanceTimersByTime(25_000)
      await lerAte(reader, buf, /: ping\n\n/)
      ac.abort()
    } finally {
      vi.useRealTimers()
    }
  })
})
