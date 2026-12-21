// A sessão de nota do aparelho contra o servidor de verdade (syncNote + PGlite); só a rede é simulada.
// Regra única: nenhum texto pode se perder.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { NOTE_FIELD, noteText } from '@/lib/domain/note-text'
import { createTestDb, type Db } from '@/lib/server/db/client'
import { destroyNote, listNotes, patchNote, syncNote } from '@/lib/server/repo/notes'
import { NoteSession, sendPendingNotes } from './note-sync'

const store = new Map<string, string>()
vi.stubGlobal(
  'localStorage',
  new Proxy({} as Record<string, unknown>, {
    ownKeys: () => Array.from(store.keys()),
    getOwnPropertyDescriptor: (_, k) => (store.has(String(k)) ? { enumerable: true, configurable: true, value: store.get(String(k)) } : undefined),
    get: (_, k) =>
      ({ getItem: (x: string) => store.get(x) ?? null, setItem: (x: string, v: string) => void store.set(x, v), removeItem: (x: string) => void store.delete(x) })[String(k)],
  }),
)
const kept = () => Array.from(store.keys()).filter((k) => k.startsWith('poupi-nota:'))

let db: Db
let ID = ''
let online = true
let latency = () => 0
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

vi.stubGlobal('fetch', async (url: string, init: { method: string; body: string }) => {
  if (!online) throw new TypeError('offline')
  const id = url.split('/')[3].split('?')[0]
  await sleep(latency() / 2)
  if (init.method === 'DELETE') return new Response('{}', { status: (await destroyNote(db, id, url.endsWith('?vazia=1'))) === 'ok' ? 200 : 409 })
  try {
    const r = await syncNote(db, id, JSON.parse(init.body))
    await sleep(latency() / 2)
    return new Response(JSON.stringify(r), { status: 200 })
  } catch (e) {
    const err = e as Error & { status?: number }
    return new Response(JSON.stringify({ error: err.message }), { status: err.status ?? 500 })
  }
})

beforeEach(async () => {
  db = await createTestDb()
  ID = crypto.randomUUID()
  store.clear()
  online = true
  latency = () => 0
})

function typer(s: { doc: Y.Doc }) {
  const root = s.doc.getXmlFragment(NOTE_FIELD)
  if (root.length === 0) {
    const p = new Y.XmlElement('paragraph')
    p.insert(0, [new Y.XmlText('')])
    root.insert(0, [p])
  }
  const t = (root.get(0) as Y.XmlElement).get(0) as Y.XmlText
  return Object.assign((c: string) => t.insert(t.length, c), { clear: () => t.delete(0, t.length) })
}
async function onServer(): Promise<string> {
  const d = new Y.Doc()
  Y.applyUpdate(d, new Uint8Array(Buffer.from((await syncNote(db, ID, { by: 'leitor-xx', have: '' })).update, 'base64')))
  return noteText(d).body
}
async function open(create = false) {
  const s = new NoteSession(ID, create ? { folder_id: null } : undefined, () => {})
  await s.start()
  return s
}
// app fechado à força: some tudo da memória, fica só o que está no aparelho
function kill(s: NoteSession) {
  const x = s as unknown as { keep(): void; closed: boolean; timer: ReturnType<typeof setTimeout> | null }
  x.keep()
  x.closed = true
  if (x.timer) clearTimeout(x.timer)
}

describe('NoteSession', () => {
  it('rede lenta e irregular: todas as letras chegam, com avisos no meio', async () => {
    latency = () => 1200 + Math.random() * 300
    const s = await open(true)
    const type = typer(s)
    const text = Array.from({ length: 60 }, (_, i) => String.fromCharCode(97 + (i % 26))).join('')
    for (const c of text) {
      type(c)
      if (Math.random() < 0.3) void s.sync()
      await sleep(40)
    }
    await s.sync()
    await s.sync()
    expect(await onServer()).toBe(text)
    expect(kept()).toEqual([])
    await s.close()
  })

  it('escreveu sem internet, voltou à lista e reabriu: tudo sobe quando a rede volta', async () => {
    const a = await open(true)
    typer(a)('base')
    await a.sync()
    online = false
    typer(a)(' offline')
    await a.close()
    const b = await open()
    typer(b)(' e continuei')
    online = true
    await b.sync()
    expect(await onServer()).toBe('base offline e continuei')
    expect(kept()).toEqual([])
    await b.close()
  })

  it('app fechado sem internet: o texto sobe na próxima abertura, sem abrir a nota', async () => {
    const a = await open(true)
    typer(a)('base')
    await a.sync()
    online = false
    typer(a)(' guardado')
    kill(a)
    expect(await sendPendingNotes(null)).toBe(false)
    expect(kept()).toHaveLength(1)
    online = true
    expect(await sendPendingNotes(null)).toBe(true)
    expect(await onServer()).toBe('base guardado')
    expect(kept()).toEqual([])
  })

  it('apagada de vez no outro aparelho: com texto novo aqui a nota volta inteira; sem texto novo, some', async () => {
    const drop = async () => {
      await patchNote(db, ID, { deleted: true })
      expect(await destroyNote(db, ID)).toBe('ok')
    }
    const a = await open(true)
    typer(a)('base')
    await a.sync()
    // aberta
    online = false
    typer(a)(' novo')
    await drop()
    online = true
    await a.sync()
    await a.sync()
    expect(await onServer()).toBe('base novo')
    // fechada
    online = false
    typer(a)(' fechado')
    kill(a)
    await drop()
    online = true
    await sendPendingNotes(null)
    expect(await onServer()).toBe('base novo fechado')
    // sem nada por enviar
    const b = await open()
    await drop()
    await b.sync()
    expect(b.state).toBe('gone')
    expect((await listNotes(db)).notes).toHaveLength(0)
  })

  it('duas abas sem internet na mesma nota: o texto das duas chega', async () => {
    const a = await open(true)
    typer(a)('base')
    await a.sync()
    const b = await open()
    online = false
    typer(a)(' ABA1')
    typer(b)(' ABA2')
    kill(a)
    kill(b)
    online = true
    await sendPendingNotes(null)
    const body = await onServer()
    expect(body).toContain('ABA1')
    expect(body).toContain('ABA2')
  })

  it('servidor que voltou para um estado antigo recebe a nota inteira de novo', async () => {
    const a = await open(true)
    typer(a)('um')
    await a.sync()
    typer(a)(' dois')
    await a.sync()
    // outra nota nasce com o mesmo código e só o comecinho: a base do próximo envio não existe lá
    await patchNote(db, ID, { deleted: true })
    await destroyNote(db, ID)
    await syncNote(db, ID, { by: 'leitor-xx', have: '', create: { folder_id: null } })
    typer(a)(' três')
    await a.sync()
    await a.sync()
    expect(await onServer()).toBe('um dois três')
    await a.close()
  })

  it('nota esvaziada sai da lista; a que outro aparelho escreveu no meio fica', async () => {
    const a = await open(true)
    typer(a)('rascunho')
    await a.sync()
    typer(a).clear()
    await a.close()
    expect((await listNotes(db)).notes).toHaveLength(0)

    ID = crypto.randomUUID()
    const b = await open(true)
    typer(b)('x')
    await b.sync()
    const c = await open()
    typer(c)(' do outro')
    await c.sync()
    typer(b).clear()
    await b.close()
    expect(await onServer()).toContain('do outro')
    await c.close()
  })

  it('fechar a nota logo depois de ela ser apagada no outro aparelho: o texto novo não fica parado aqui', async () => {
    const a = await open(true)
    typer(a)('base')
    await a.sync()
    typer(a)(' novo')
    await patchNote(db, ID, { deleted: true })
    await destroyNote(db, ID)
    await a.close()
    expect(await onServer()).toBe('base novo')
    expect(kept()).toEqual([])
  })

  it('app foi para o fundo e o envio chegou: não ressuscita nota apagada depois', async () => {
    const a = await open(true)
    typer(a)('segredo')
    await a.sync()
    typer(a)(' fim')
    a.leave()
    await sleep(100)
    expect(await onServer()).toBe('segredo fim')
    expect(kept()).toEqual([])
  })

  it('aparelho sem espaço: ao reabrir, o que só estava na memória sobe', async () => {
    const a = await open(true)
    typer(a)('base')
    await a.sync()
    online = false
    typer(a)(' offline')
    await a.close()
    store.clear() // é como se não tivesse cabido
    online = true
    const b = await open()
    await b.sync()
    expect(await onServer()).toBe('base offline')
    await b.close()
  })

  it('abrir e fechar várias vezes sem internet guarda uma cópia só', async () => {
    const a = await open(true)
    typer(a)('base')
    await a.sync()
    online = false
    typer(a)(' x')
    await a.close()
    for (let i = 0; i < 5; i++) await (await open()).close()
    expect(kept()).toHaveLength(1)
  })

  it('fechar uma nota em branco não apaga de vez a que o outro aparelho escreveu e mandou para as apagadas', async () => {
    const a = await open(true)
    typer(a)('x')
    await a.sync()
    typer(a).clear()
    await a.sync()
    const b = await open()
    typer(b)('texto do outro')
    await b.sync()
    await patchNote(db, ID, { deleted: true })
    await a.close()
    expect((await listNotes(db)).notes).toHaveLength(1)
    await b.close()
  })

  it('sair de uma nota que nem carregou (sem internet) não apaga nada', async () => {
    await syncNote(db, ID, { by: 'leitor-xx', have: '', create: { folder_id: null } })
    await patchNote(db, ID, { deleted: true })
    online = false
    const a = await open()
    expect(a.state).toBe('offline')
    online = true
    await a.close()
    expect((await listNotes(db)).notes).toHaveLength(1)
  })
})
