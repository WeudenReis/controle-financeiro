import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import type { PushDevice, PushInfo, Reminder } from '@/types/finance'
import { NOTE_FIELD } from '@/lib/domain/note-text'
import { NOTE_FORMAT } from '@/lib/domain/notes'
import { getAuthConfig, isPublicPath, signSession } from '@/lib/server/auth'
import * as mudancas from '@/lib/server/changes'
import { createTestDb, getDb, setDbForTests, type Db } from '@/lib/server/db/client'
import { appMeta, notes, pushDevices, reminders } from '@/lib/server/db/schema'
import { settle, takeDue } from '@/lib/server/repo/reminders'

const enviados: { endpoint: string; corpo: Record<string, unknown>; opcoes: Record<string, unknown> }[] = []
const tentativas: string[] = []
let falha: (endpoint: string) => number | null = () => null
// as novas tentativas na mesma chamada não esperam de verdade
vi.mock('node:timers/promises', async (original) => ({ ...(await original<object>()), setTimeout: async () => undefined }))
vi.mock('web-push', async (original) => {
  const real = await original<typeof import('web-push') & { default: typeof import('web-push') }>()
  const sendNotification = async (sub: { endpoint: string }, corpo: string, opcoes: Record<string, unknown>) => {
    tentativas.push(sub.endpoint)
    const status = falha(sub.endpoint)
    if (status === 0) throw new Error('Socket timeout')
    if (status) throw new real.WebPushError('Received unexpected response code', status, {}, '', sub.endpoint)
    enviados.push({ endpoint: sub.endpoint, corpo: JSON.parse(corpo) as Record<string, unknown>, opcoes })
    return { statusCode: 201, body: '', headers: {} }
  }
  return { ...real, sendNotification, default: { ...real.default, sendNotification } }
})

import { GET as atividade } from '../activity/route'
import { POST as tocar } from '../cron/reminders/route'
import { POST as sair } from '../gate/logout/route'
import { DELETE as apagarNota, PATCH as mudarNota } from '../notes/[id]/route'
import { POST as gravarNota } from '../notes/[id]/sync/route'
import { DELETE as desligar, GET as avisos, POST as ligar } from '../push/route'
import { DELETE as desligarOutro } from '../push/[id]/route'
import { POST as testar } from '../push/test/route'
import { GET as rev } from '../rev/route'
import { DELETE as apagar, PUT as mudar } from './[id]/route'
import { DELETE as reabrir, POST as concluir } from './[id]/done/route'
import { POST as adiar } from './[id]/snooze/route'
import { GET as listar, POST as criar } from './route'

const SITE = 'https://poupi.exemplo'
const SEGREDO = 'segredo-do-relogio-de-teste'
const req = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => new Request(SITE + path, { method, headers: { 'content-type': 'application/json', ...headers }, ...(body !== undefined && { body: JSON.stringify(body) }) })
const none = { params: Promise.resolve({}) }
const com = (id: string) => ({ params: Promise.resolve({ id }) })
const json = async <T,>(r: Response | Promise<Response>) => (await (await r).json()) as T
const lista = async () => (await json<{ reminders: Reminder[] }>(listar(req('GET', '/api/reminders'), none))).reminders
const achar = async (id: string) => (await lista()).find((r) => r.id === id)
const minuto = () => Math.floor(Date.now() / 60_000) * 60_000
const daqui = (min: number) => new Date(minuto() + min * 60_000).toISOString()
const bater = (token = SEGREDO) => tocar(req('POST', '/api/cron/reminders', {}, { Authorization: `Bearer ${token}` }), none)
let db: Db

async function novo(extra: Record<string, unknown> = {}) {
  const id = crypto.randomUUID()
  const r = await criar(req('POST', '/api/reminders', { id, text: 'Pagar a luz', at: daqui(0), ...extra }), none)
  return { id, status: r.status, corpo: (await r.json()) as Reminder & { error?: string } }
}

// Uma nota como o editor grava: título e uma checklist com o lembrete no parágrafo do item
function documento(linhas: { texto: string; id?: string; marcado?: boolean; solta?: boolean }[]) {
  const doc = new Y.Doc()
  const raiz = doc.getXmlFragment(NOTE_FIELD)
  const paragrafo = (texto: string, id?: string) => {
    const p = new Y.XmlElement('paragraph')
    p.insert(0, [new Y.XmlText(texto)])
    if (id) p.setAttribute('lembrete', id)
    return p
  }
  raiz.push([paragrafo('Compras')])
  const itens = new Y.XmlElement('taskList')
  for (const l of linhas) {
    if (l.solta) {
      raiz.push([paragrafo(l.texto, l.id)])
      continue
    }
    const item = new Y.XmlElement('taskItem')
    item.setAttribute('checked', !!l.marcado as unknown as string)
    item.push([paragrafo(l.texto, l.id)])
    itens.push([item])
  }
  raiz.push([itens])
  return doc
}
const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64')
const subir = (nota: string, doc: Y.Doc, create = false) =>
  gravarNota(req('POST', `/api/notes/${nota}/sync`, { by: 'aparelho-teste', format: NOTE_FORMAT, have: '', update: b64(Y.encodeStateAsUpdate(doc)), ...(create && { create: { folder_id: null } }) }), com(nota))
async function baixar(nota: string) {
  const { update } = await json<{ update: string }>(gravarNota(req('POST', `/api/notes/${nota}/sync`, { by: 'aparelho-teste', format: NOTE_FORMAT, have: '' }), com(nota)))
  const doc = new Y.Doc()
  Y.applyUpdate(doc, new Uint8Array(Buffer.from(update, 'base64')))
  return doc
}
const elementos = (doc: Y.Doc, nome: string) => Array.from(doc.getXmlFragment(NOTE_FIELD).createTreeWalker((n) => (n as Y.XmlElement).nodeName === nome)) as Y.XmlElement[]

const chaves = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) }
const APPLE = 'https://web.push.apple.com/abc'
const GOOGLE = 'https://fcm.googleapis.com/fcm/send/xyz'
const ligarAparelho = (endpoint: string, ua = 'iPhone', extra = {}) => ligar(req('POST', '/api/push', { endpoint, keys: chaves, ...extra }, { 'user-agent': ua }), none)

beforeAll(async () => {
  vi.stubEnv('APP_PASSWORD', '')
  vi.stubEnv('CRON_SECRET', SEGREDO)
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
  tentativas.length = 0
  falha = () => null
  await db.delete(reminders)
  await db.delete(notes)
  await db.delete(pushDevices)
})

describe('criar e tocar', () => {
  it('toca na hora em todos os aparelhos, uma vez, e abre na nota certa', async () => {
    await ligarAparelho(APPLE)
    await ligarAparelho(GOOGLE, 'X11; Linux')
    const { id, status } = await novo()
    expect(status).toBe(201)
    expect(await json(bater())).toMatchObject({ rung: 1, sent: 2 })
    expect(enviados.map((e) => e.endpoint).sort()).toEqual([GOOGLE, APPLE])
    const { corpo, opcoes } = enviados[0]
    // regras do leitor de avisos do iPhone: tipo errado em qualquer campo descarta o aviso inteiro
    const n = corpo.notification as Record<string, unknown>
    expect(corpo.web_push).toBe(8030)
    expect(n).toMatchObject({ title: 'Pagar a luz', navigate: `${SITE}/notes?lembrete=${id}`, tag: id, silent: false, lang: 'pt-BR' })
    expect(['title', 'body', 'navigate', 'tag', 'lang'].every((k) => typeof n[k] === 'string')).toBe(true)
    expect(n.body).toMatch(/^Hoje, \d\d:\d\d$/)
    expect(corpo.app_badge).toBe(1)
    expect(corpo).not.toHaveProperty('mutable')
    expect(opcoes).toMatchObject({ urgency: 'high', topic: id.replace(/-/g, '').length === 32 ? id.slice(0, 32) : '' })
    expect((opcoes.vapidDetails as { subject: string }).subject).toBe(SITE)
    // chamado de novo no mesmo minuto: nada
    expect(await json(bater())).toMatchObject({ rung: 0, sent: 0 })
    expect((await achar(id))?.due_at).not.toBeNull()
  })

  it('duas batidas ao mesmo tempo não avisam duas vezes', async () => {
    await ligarAparelho(APPLE)
    await novo()
    await novo({ text: 'Outro' })
    await Promise.all([bater(), bater(), bater()])
    expect(enviados).toHaveLength(2)
  })

  it('o relógio exige o segredo: o do servidor ou o que nasceu no banco', async () => {
    expect(isPublicPath('/api/cron/reminders')).toBe(true)
    expect((await bater('errado')).status).toBe(401)
    expect((await tocar(req('POST', '/api/cron/reminders'), none)).status).toBe(401)
    // a migração já deixa um pronto, comprido e só dele
    const [{ value }] = await db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, 'reminders_clock'))
    const { token } = value as { token: string }
    expect(token).toMatch(/^[0-9a-f]{64}$/)
    expect((await bater(token)).status).toBe(200)
    expect((await bater(token.slice(0, 63))).status).toBe(401)
    // segredo curto ou vazio nunca vale
    await db.update(appMeta).set({ value: { token: '' } }).where(eq(appMeta.key, 'reminders_clock'))
    expect((await bater('')).status).toBe(401)
    vi.stubEnv('CRON_SECRET', '')
    expect((await bater('')).status).toBe(401)
    vi.stubEnv('CRON_SECRET', SEGREDO)
  })

  it('recusa o que nunca tocaria ou tocaria demais', async () => {
    const erro = async (e: Record<string, unknown>) => (await novo(e)).corpo.error
    expect(await erro({ at: daqui(-10) })).toMatch(/ainda não passou/)
    expect(await erro({ every: 1, unit: 'minute' })).toMatch(/5 minutos/)
    expect(await erro({ every: 1, unit: 'day', at: daqui(-3000), until: '2020-01-01' })).toMatch(/nunca tocaria/)
    expect(await erro({ text: '   ' })).toMatch(/o que lembrar/)
    expect(await erro({ insist: 3 })).toBeTruthy()
    expect(await erro({ note_id: crypto.randomUUID() })).toMatch(/ainda não foi salva/)
    expect(await lista()).toEqual([])
  })

  it('guarda só o que vale para o tipo escolhido', async () => {
    const { corpo } = await novo({ every: 1, unit: 'day', weekdays: [1], from: '08:00', to: '22:00', alarm: true, insist: 10 })
    expect(corpo).toMatchObject({ weekdays: [], from: null, to: null, insist: null, alarm: true })
    const { corpo: solto } = await novo({ every: 3, unit: null, until: '2030-01-01' })
    expect(solto).toMatchObject({ every: null, unit: null, until: null })
  })
})

describe('concluir, adiar, reabrir', () => {
  it('uma vez: conclui e reabre atrasado', async () => {
    const { id } = await novo()
    await bater()
    expect((await concluir(req('POST', `/api/reminders/${id}/done`), com(id))).status).toBe(200)
    expect(await achar(id)).toMatchObject({ due_at: null })
    expect((await achar(id))?.done_at).not.toBeNull()
    expect(await json(bater())).toMatchObject({ rung: 0 })
    await reabrir(req('DELETE', `/api/reminders/${id}/done`), com(id))
    expect(await achar(id)).toMatchObject({ done_at: null, ring_at: null })
    expect((await achar(id))?.due_at).not.toBeNull()
  })

  it('repetido: conclui só este, e concluir duas vezes não pula o próximo', async () => {
    const { id } = await novo({ every: 1, unit: 'day' })
    await bater()
    await concluir(req('POST', `/api/reminders/${id}/done`), com(id))
    expect((await achar(id))?.ring_at).toBe(daqui(1440))
    // o botão de uma notificação que ficou na tela só conclui o que tocou
    await concluir(req('POST', `/api/reminders/${id}/done?tocou=1`), com(id))
    expect((await achar(id))?.ring_at).toBe(daqui(1440))
    // no app, concluir antes da hora pula o próximo
    await concluir(req('POST', `/api/reminders/${id}/done`), com(id))
    expect((await achar(id))?.ring_at).toBe(daqui(2880))
    // dois toques, ou o PC e o celular juntos: o segundo ainda mostrava a hora antiga e não pula mais um
    const visto = encodeURIComponent(daqui(2880))
    await Promise.all([1, 2].map(() => concluir(req('POST', `/api/reminders/${id}/done?visto=${visto}`), com(id))))
    expect((await achar(id))?.ring_at).toBe(daqui(4320))
  })

  it('repetição que já terminou reabre como atrasada, sem hora fantasma', async () => {
    const { id } = await novo({ every: 1, unit: 'day', until: new Date(minuto() - 3 * 3_600_000).toISOString().slice(0, 10) })
    await bater()
    await concluir(req('POST', `/api/reminders/${id}/done`), com(id))
    expect((await achar(id))?.done_at).not.toBeNull()
    await reabrir(req('DELETE', `/api/reminders/${id}/done`), com(id))
    expect(await achar(id)).toMatchObject({ done_at: null, next_at: null, due_at: expect.any(String) })
  })

  it('adiar toca de novo na hora marcada', async () => {
    const { id } = await novo()
    await bater()
    expect((await adiar(req('POST', `/api/reminders/${id}/snooze`, { until: daqui(-1) }), com(id))).status).toBe(400)
    await adiar(req('POST', `/api/reminders/${id}/snooze`, { until: daqui(10) }), com(id))
    expect(await achar(id)).toMatchObject({ ring_at: daqui(10) })
    expect(await json(bater())).toMatchObject({ rung: 0 })
    await db.update(reminders).set({ ring_at: new Date(daqui(0)) })
    expect(await json(bater())).toMatchObject({ rung: 1 })
    // adiado, concluído e reaberto antes da hora: ainda toca na hora adiada
    await adiar(req('POST', `/api/reminders/${id}/snooze`, { until: daqui(20) }), com(id))
    await concluir(req('POST', `/api/reminders/${id}/done`), com(id))
    await reabrir(req('DELETE', `/api/reminders/${id}/done`), com(id))
    expect(await achar(id)).toMatchObject({ ring_at: daqui(20), done_at: null })
  })

  it('mudar zera o andamento; apagar some; id desconhecido é 404', async () => {
    const { id } = await novo()
    await bater()
    const r = await json<Reminder>(mudar(req('PUT', `/api/reminders/${id}`, { text: 'Pagar a água', at: daqui(60), every: 2, unit: 'hour', from: '08:00', to: '20:00' }), com(id)))
    expect(r).toMatchObject({ text: 'Pagar a água', due_at: null, every: 2, from: '08:00' })
    expect((await apagar(req('DELETE', `/api/reminders/${id}`), com(id))).status).toBe(200)
    expect(await lista()).toEqual([])
    for (const f of [concluir, reabrir, apagar]) expect((await f(req('POST', '/x'), com(id))).status).toBe(404)
    const log = JSON.stringify(await json(atividade(req('GET', '/api/activity?entities=reminder'), none)))
    expect(log).toContain('Lembrete Pagar a luz criado')
    expect(log).toContain('Lembrete Pagar a água alterado')
  })
})

describe('preso a uma linha da nota', () => {
  const nota = async (linhas: Parameters<typeof documento>[0], extra: Record<string, unknown> = {}) => {
    const n = crypto.randomUUID()
    const doc = documento(linhas)
    expect((await subir(n, doc, true)).status).toBe(200)
    const id = linhas.find((l) => l.id)!.id!
    const r = await criar(req('POST', '/api/reminders', { id, note_id: n, line: true, text: 'texto do aparelho', at: daqui(0), ...extra }), none)
    expect(r.status).toBe(201)
    return { n, doc, id }
  }

  it('o texto do lembrete é o da linha, e acompanha a edição', async () => {
    const { n, doc, id } = await nota([{ texto: 'Comprar leite', id: crypto.randomUUID() }])
    expect(await achar(id)).toMatchObject({ text: 'Comprar leite', note_title: 'Compras', line: true })
    const p = elementos(doc, 'paragraph').find((e) => e.getAttribute('lembrete') === id)!
    ;(p.get(0) as Y.XmlText).insert(13, ' integral')
    await subir(n, doc)
    expect((await achar(id))?.text).toBe('Comprar leite integral')
    await ligarAparelho(APPLE)
    await bater()
    expect((enviados[0].corpo.notification as { navigate: string; body: string }).navigate).toBe(`${SITE}/notes?n=${n}&lembrete=${id}`)
    expect((enviados[0].corpo.notification as { body: string }).body).toMatch(/Nota: Compras$/)
  })

  it('marcar o item cala o lembrete; desmarcar traz de volta', async () => {
    const { n, doc, id } = await nota([{ texto: 'Comprar leite', id: crypto.randomUUID() }], { at: daqui(30) })
    const item = elementos(doc, 'taskItem')[0]
    item.setAttribute('checked', true as unknown as string)
    await subir(n, doc)
    expect(await achar(id)).toMatchObject({ hold: 'done', done_at: expect.any(String) })
    item.setAttribute('checked', false as unknown as string)
    await subir(n, doc)
    expect(await achar(id)).toMatchObject({ hold: null, ring_at: daqui(30), done_at: null })
  })

  it('concluir pela notificação marca o item na nota, sem mexer na data dela', async () => {
    const { n, id } = await nota([{ texto: 'Comprar leite', id: crypto.randomUUID() }, { texto: 'Pão' }])
    const [antes] = await db.select().from(notes)
    await bater()
    await concluir(req('POST', `/api/reminders/${id}/done`), com(id))
    const marcados = () => baixar(n).then((d) => elementos(d, 'taskItem').map((e) => e.getAttribute('checked') as unknown))
    expect(await marcados()).toEqual([true, false])
    const [depois] = await db.select().from(notes)
    expect([depois.version, depois.edited_at.getTime()]).toEqual([antes.version + 1, antes.edited_at.getTime()])
    expect(await achar(id)).toMatchObject({ hold: 'done' })
    await reabrir(req('DELETE', `/api/reminders/${id}/done`), com(id))
    expect(await marcados()).toEqual([false, false])
    expect(await achar(id)).toMatchObject({ hold: null, done_at: null })
  })

  it('repetido num item: concluir não marca o item', async () => {
    const { n, id } = await nota([{ texto: 'Regar', id: crypto.randomUUID() }], { every: 1, unit: 'day' })
    await bater()
    await concluir(req('POST', `/api/reminders/${id}/done`), com(id))
    expect(elementos(await baixar(n), 'taskItem')[0].getAttribute('checked')).toBe(false)
    expect((await achar(id))?.ring_at).toBe(daqui(1440))
  })

  it('linha apagada não toca; desfazer traz de volta; concluído continua concluído', async () => {
    const id = crypto.randomUUID()
    const { n, doc } = await nota([{ texto: 'Ligar para o banco', id, solta: true }])
    const raiz = doc.getXmlFragment(NOTE_FIELD)
    const desfazer = new Y.UndoManager(raiz)
    raiz.delete(1, 1)
    await subir(n, doc)
    expect(await achar(id)).toBeUndefined()
    expect(await json(bater())).toMatchObject({ rung: 0 })
    desfazer.undo()
    await subir(n, doc)
    // a hora passou enquanto a linha não existia: fica esperando, sem tocar de surpresa
    expect((await achar(id))?.ring_at ?? null).toBeNull()
    expect((await achar(id))?.due_at).not.toBeNull()
    await concluir(req('POST', `/api/reminders/${id}/done`), com(id))
    desfazer.redo()
    await subir(n, doc)
    desfazer.undo()
    await subir(n, doc)
    expect((await achar(id))?.done_at).not.toBeNull()
  })

  it('nota apagada cala, recuperada volta, apagada de vez leva junto', async () => {
    const { n, id } = await nota([{ texto: 'Comprar leite', id: crypto.randomUUID() }], { at: daqui(30) })
    const inteira = await novo({ note_id: n, text: 'Rever a lista', at: daqui(20) })
    await mudarNota(req('PATCH', `/api/notes/${n}`, { deleted: true }), com(n))
    expect(await lista()).toEqual([])
    await mudarNota(req('PATCH', `/api/notes/${n}`, { deleted: false }), com(n))
    expect((await lista()).map((r) => [r.id, r.ring_at]).sort()).toEqual([[id, daqui(30)], [inteira.id, daqui(20)]].sort())
    await mudarNota(req('PATCH', `/api/notes/${n}`, { deleted: true }), com(n))
    await apagarNota(req('DELETE', `/api/notes/${n}`), com(n))
    expect(await db.select().from(reminders)).toEqual([])
  })

  it('adiado no item: marcar sem querer e desmarcar não perde a hora adiada', async () => {
    const { n, doc, id } = await nota([{ texto: 'Comprar leite', id: crypto.randomUUID() }])
    await bater()
    await adiar(req('POST', `/api/reminders/${id}/snooze`, { until: daqui(30) }), com(id))
    const item = elementos(doc, 'taskItem')[0]
    for (const marcado of [true, false]) {
      item.setAttribute('checked', marcado as unknown as string)
      await subir(n, doc)
    }
    expect(await achar(id)).toMatchObject({ hold: null, done_at: null, ring_at: daqui(30) })
  })

  it('linha recortada para outra nota leva o lembrete', async () => {
    const { n, doc, id } = await nota([{ texto: 'Ligar para o banco', id: crypto.randomUUID(), solta: true }], { at: daqui(30) })
    doc.getXmlFragment(NOTE_FIELD).delete(1, 1)
    await subir(n, doc)
    expect(await achar(id)).toBeUndefined()
    const outra = crypto.randomUUID()
    await subir(outra, documento([{ texto: 'Ligar para o banco', id, solta: true }]), true)
    expect(await achar(id)).toMatchObject({ note_id: outra, hold: null, ring_at: daqui(30) })
    // a nota antiga, gravada de novo, não puxa nem cala o que já não é dela
    ;(elementos(doc, 'paragraph')[0].get(0) as Y.XmlText).insert(0, 'As ')
    await subir(n, doc)
    expect(await achar(id)).toMatchObject({ note_id: outra, hold: null })
  })

  it('linha comprida aceita lembrete, com o texto cortado', async () => {
    const { id } = await nota([{ texto: 'a'.repeat(900), id: crypto.randomUUID(), solta: true }], { at: daqui(30) })
    expect((await achar(id))?.text).toHaveLength(300)
  })

  it('digitar numa nota com lembrete não acorda os outros aparelhos à toa', async () => {
    const { n, doc } = await nota([{ texto: 'Comprar leite', id: crypto.randomUUID() }, { texto: 'Pão' }], { at: daqui(30) })
    const agora = async () => (await json<{ rev: number }>(rev(req('GET', '/api/rev'), none))).rev
    const antes = await agora()
    ;(elementos(doc, 'paragraph')[2].get(0) as Y.XmlText).insert(3, ' francês')
    await subir(n, doc)
    expect(await agora()).toBe(antes)
  })
})

describe('aparelhos', () => {
  const info = () => json<PushInfo>(avisos(req('GET', '/api/push'), none))

  it('liga, atualiza o endereço sem duplicar e desliga; a chave é sempre a mesma', async () => {
    const primeira = (await info()).key
    expect(primeira).toMatch(/^[\w-]{80,}$/)
    expect((await ligarAparelho(APPLE)).status).toBe(201)
    expect((await ligarAparelho(APPLE)).status).toBe(200)
    expect((await ligarAparelho(`${APPLE}2`, 'iPhone', { old: APPLE })).status).toBe(200)
    const agora = await info()
    expect(agora.key).toBe(primeira)
    expect(agora.devices.map((d) => d.name)).toEqual(['iPhone'])
    // nada de endereço nem chave privada na resposta
    expect(JSON.stringify(agora)).not.toMatch(/apple|private|p256dh/i)
    expect((await desligar(req('DELETE', '/api/push', { endpoint: `${APPLE}2` }), none)).status).toBe(200)
    const outro = await json<PushDevice>(ligarAparelho(GOOGLE, 'Linux'))
    expect((await desligarOutro(req('DELETE', `/api/push/${outro.id}`), com(outro.id))).status).toBe(200)
    expect((await info()).devices).toEqual([])
  })

  it('só aceita serviço de notificação conhecido', async () => {
    for (const e of ['http://web.push.apple.com/a', 'https://exemplo.com/push', 'https://fcm.googleapis.com.exemplo.com/x', 'https://fcm.googleapis.com:8443/x', 'https://127.0.0.1/x', 'https://a@exemplo.com/fcm.googleapis.com', 'nada']) expect((await ligarAparelho(e)).status).toBe(400)
    for (const e of ['https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-by3p.notify.windows.com/w/?token=x']) expect((await ligarAparelho(e)).status).toBe(201)
  })

  it('aparelho que desinstalou sai da lista; falha passageira tenta no minuto seguinte', async () => {
    await ligarAparelho(APPLE)
    await ligarAparelho(GOOGLE, 'Linux')
    falha = (e) => (e === APPLE ? 410 : null)
    await novo()
    expect(await json(bater())).toMatchObject({ rung: 1, sent: 1 })
    expect((await info()).devices.map((d) => d.name)).toEqual(['Linux'])
    falha = () => 0
    const { id } = await novo({ text: 'Dois' })
    expect(await json(bater())).toMatchObject({ rung: 1, sent: 0 })
    // três tentativas na hora, antes de deixar para o minuto seguinte
    expect(tentativas.filter((e) => e === GOOGLE)).toHaveLength(1 + 3)
    expect((await info()).devices[0].error).toMatch(/Sem resposta/)
    const r = await achar(id)
    expect(Date.parse(r!.ring_at!) - Date.now()).toBeLessThanOrEqual(30_000)
    falha = () => null
    await db.update(reminders).set({ ring_at: new Date(Date.now() - 1) })
    expect((await json<{ sent: number }>(bater())).sent).toBeGreaterThan(0)
    expect((await info()).devices[0].error).toBeNull()
  })

  it('falha só no iPhone: tenta de novo mesmo com o PC avisado, e desiste logo', async () => {
    await ligarAparelho(APPLE)
    await ligarAparelho(GOOGLE, 'Linux')
    falha = (e) => (e === APPLE ? 503 : null)
    const { id } = await novo()
    expect(await json(bater())).toMatchObject({ rung: 1, sent: 1 })
    expect((await achar(id))?.ring_at).not.toBeNull()
    // com um aparelho já avisado, insiste por 3 minutos, não por 15
    await db.update(reminders).set({ due_at: new Date(Date.now() - 4 * 60_000), ring_at: new Date(Date.now() - 1) })
    await bater()
    expect((await achar(id))?.ring_at).toBeNull()
  })

  it('caiu no meio do envio: o aviso sai na batida seguinte', async () => {
    await ligarAparelho(APPLE)
    const { id } = await novo()
    // a função morre depois de pegar o lembrete e antes de avisar
    const [pego] = await takeDue(db)
    expect(pego.reminder.id).toBe(id)
    expect(await json(bater())).toMatchObject({ rung: 0 })
    await db.update(reminders).set({ ring_at: new Date(Date.now() - 1) })
    expect(await json(bater())).toMatchObject({ rung: 1, sent: 1 })
    expect(await json(bater())).toMatchObject({ rung: 0 })
  })

  it('contar os atrasados ou avisar as telas falhou: a notificação sai do mesmo jeito', async () => {
    await ligarAparelho(APPLE)
    const { id } = await novo()
    const tela = vi.spyOn(mudancas, 'announce').mockRejectedValue(new Error('banco ocupado'))
    expect(await json(bater())).toMatchObject({ rung: 1, sent: 1 })
    expect(tela).toHaveBeenCalled()
    tela.mockRestore()
    expect(await achar(id)).toMatchObject({ ring_at: null, due_at: expect.any(String) })
  })

  it('concluído enquanto o aviso saía: não volta a tocar', async () => {
    await ligarAparelho(APPLE)
    const { id } = await novo({ insist: 5 })
    const [pego] = await takeDue(db)
    await concluir(req('POST', `/api/reminders/${id}/done`), com(id))
    await settle(db, pego, true)
    expect((await achar(id))?.done_at).not.toBeNull()
    await db.update(reminders).set({ ring_at: new Date(Date.now() - 1) })
    expect(await json(bater())).toMatchObject({ rung: 0 })
  })

  it('o teste chega, e quem não ligou nenhum aparelho não vê erro', async () => {
    expect(await json(testar(req('POST', '/api/push/test'), none))).toEqual({ sent: 0, failed: 0 })
    await ligarAparelho(APPLE)
    expect(await json(testar(req('POST', '/api/push/test'), none))).toEqual({ sent: 1, failed: 0 })
  })

  it('sem sessão nada abre; sair de todos ou trocar a senha desliga os avisos', async () => {
    vi.stubEnv('APP_PASSWORD', 'senha-certa')
    vi.stubEnv('SESSION_SECRET', 's'.repeat(40))
    for (const [f, r] of [[listar, req('GET', '/api/reminders')], [criar, req('POST', '/api/reminders', {})], [avisos, req('GET', '/api/push')], [ligar, req('POST', '/api/push', {})], [testar, req('POST', '/api/push/test')]] as const) expect((await f(r, none)).status).toBe(401)
    const cookie = async () => ({ Cookie: `poupi_session=${await signSession((getAuthConfig() as { secret: string }).secret)}` })
    const ligado = async () => (await json<PushInfo>(avisos(req('GET', '/api/push', undefined, await cookie()), none))).devices.length
    await ligar(req('POST', '/api/push', { endpoint: APPLE, keys: chaves }, await cookie()), none)
    expect(await ligado()).toBe(1)
    // senha nova: o aparelho ligado com a antiga não recebe mais
    vi.stubEnv('APP_PASSWORD', 'senha-nova')
    expect(await ligado()).toBe(0)
    await novoComo(await cookie())
    await bater()
    expect(enviados).toEqual([])
    await ligar(req('POST', '/api/push', { endpoint: APPLE, keys: chaves }, await cookie()), none)
    expect(await db.select().from(pushDevices)).toHaveLength(1)
    await sair(req('POST', '/api/gate/logout?all=1', undefined, await cookie()), none)
    expect(await db.select().from(pushDevices)).toEqual([])
    vi.stubEnv('APP_PASSWORD', '')
  })
})
const novoComo = (h: Record<string, string>) => criar(req('POST', '/api/reminders', { id: crypto.randomUUID(), text: 'Luz', at: daqui(0) }, h), none)

it('o banco de teste é o mesmo que as rotas usam', async () => expect(await getDb()).toBe(db))
