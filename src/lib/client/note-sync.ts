// Uma nota aberta. O texto é um documento Yjs: cada aparelho manda o que o servidor ainda não tem e recebe o que
// falta, e as escritas se somam (não existe "a última gravação ganha").
// Não há fila de pedaços: o servidor diz o que já tem, e a diferença é calculada na hora sobre o documento inteiro.
// Assim um envio perdido, repetido ou fora de ordem se conserta sozinho no próximo.
// Enquanto o servidor não confirma tudo, o documento fica guardado no aparelho, mesmo com o app fechado.
import * as Y from 'yjs'
import { noteText } from '@/lib/domain/note-text'
import { NOTE_FORMAT } from '@/lib/domain/notes'
import { api, ApiError, type NoteSyncInput } from './api'
import { deviceId } from './device'
import type { NotePlace } from '@/types/finance'

export type NoteState = 'loading' | 'ready' | 'offline' | 'gone' | 'refused'

type Create = { folder_id: string | null }

const WAIT_MS = 350 // parou de digitar
const MAX_WAIT_MS = 1200 // digitando sem parar
const KEEP_MS = 250 // guardar no aparelho, sem pesar em cada tecla
const RETRY_MIN_MS = 2000
const RETRY_MAX_MS = 15_000
const KEEPALIVE_MAX = 60_000 // o navegador recusa mais que 64 KB na saída

// uma chave por nota e por aba: duas abas da mesma nota não apagam a escrita uma da outra
const PENDING = 'poupi-nota:'
export const SEEN_KEY = 'poupi-nota-vista'

function to64(u: Uint8Array): string {
  let s = ''
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(u.subarray(i, i + 0x8000)))
  return btoa(s)
}
function from64(b: string): Uint8Array {
  const s = atob(b)
  const u = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i)
  return u
}

interface Kept {
  key: string
  raw: string
  // o documento inteiro, e não só o pedaço novo: se a nota foi apagada no outro aparelho, dá para refazê-la
  state: string
  create?: Create
}

function keptOf(id?: string): Kept[] {
  const out: Kept[] = []
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(id ? `${PENDING}${id}:` : PENDING)) continue
      const raw = localStorage.getItem(key)
      if (!raw) continue
      try {
        const v = JSON.parse(raw) as { state?: unknown; create?: Create }
        if (typeof v.state === 'string') out.push({ key, raw, state: v.state, create: v.create })
      } catch {
        // registro estragado: ignora
      }
    }
  } catch {
    // sem armazenamento
  }
  return out
}

// só apaga se ninguém escreveu mais nada enquanto enviava
function dropKept(list: Kept[]) {
  try {
    for (const k of list) if (localStorage.getItem(k.key) === k.raw) localStorage.removeItem(k.key)
  } catch {
    // sem armazenamento
  }
}

// Escritas que não chegaram ao servidor (app fechado sem internet).
export const hasPendingNotes = () => keptOf().length > 0

export async function sendPendingNotes(except: string | null): Promise<boolean> {
  let sent = false
  for (const k of keptOf()) {
    const id = k.key.slice(PENDING.length).split(':')[0]
    if (id === except) continue
    const send = (create?: Create) => api.notes.sync(id, { by: deviceId(), have: '', update: k.state, create })
    try {
      await send(k.create).catch((e: unknown) => {
        // apagada de vez no outro aparelho, mas com texto novo aqui: a nota volta
        if (e instanceof ApiError && e.status === 404) return send({ folder_id: null })
        throw e
      })
      dropKept([k])
      sent = true
    } catch {
      // segue guardado: tenta de novo na próxima abertura ou quando a internet voltar
    }
  }
  return sent
}

// Notas já abertas nesta visita: reabrir é instantâneo (só na memória)
const opened = new Map<string, Uint8Array>()

export class NoteSession {
  readonly doc = new Y.Doc()
  state: NoteState = 'loading'
  // mensagem do servidor quando ele recusa a gravação
  problem = ''
  // último lugar conhecido do cursor, deste ou de outro aparelho
  place: NotePlace | null = null
  // quando algo mudou aqui pela última vez, vindo de qualquer aparelho
  changedAt = Date.now()

  // escritas daqui e quantas delas o servidor confirmou
  private edits = 0
  private confirmed = 0
  // o que o servidor disse ter; null = não se sabe, vai o documento inteiro
  private known: Uint8Array | null = null
  private movedTo: number | null = null
  private create: Create | undefined
  // já se sabe o que a nota tem (sem isso, "vazia" não quer dizer em branco)
  private loaded = false
  private adopted: Kept[]
  private readonly key: string
  private busy: Promise<void> | null = null
  private next: Promise<void> | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private keepTimer: ReturnType<typeof setTimeout> | null = null
  private firstDirty = 0
  private retry = RETRY_MIN_MS
  // o servidor pediu outro formato (nota refeita ou inteira): vale tentar de novo na hora
  private askedAgain = false
  private closed = false
  private listeners = new Set<() => void>()

  constructor(
    readonly id: string,
    // pasta da nota nova; undefined = nota que já existe
    create: Create | undefined,
    private onSaved: () => void,
  ) {
    this.key = `${PENDING}${id}:${crypto.randomUUID()}`
    const memory = opened.get(id)
    if (memory) Y.applyUpdate(this.doc, memory, 'server')
    this.adopted = keptOf(id)
    for (const k of this.adopted) Y.applyUpdate(this.doc, from64(k.state), 'server')
    this.create = create ?? this.adopted.find((k) => k.create)?.create
    // o que estava guardado ainda precisa subir, mesmo que o texto já esteja na memória
    if (this.adopted.length > 0) this.edits = 1
    this.doc.on('update', (_: Uint8Array, origin: unknown) => {
      this.changedAt = Date.now()
      if (origin === 'server') return
      this.edits++
      this.keepSoon()
      this.later()
    })
    this.loaded = !!(memory || this.adopted.length > 0 || create)
    if (this.loaded) this.state = 'ready'
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  snapshot = () => this.state

  private set(state: NoteState) {
    if (this.closed || this.state === state) return
    this.state = state
    for (const l of Array.from(this.listeners)) l()
  }

  private get dirty() {
    return this.edits > this.confirmed
  }
  // nota nova sem texto não vai ao servidor
  private get idle() {
    return !!this.create && !this.dirty
  }

  async start(): Promise<void> {
    if (!this.idle) await this.sync()
  }

  moved(pos: number) {
    if (this.place?.pos === pos && this.place.by === deviceId()) return
    this.place = { pos, at: new Date().toISOString(), by: deviceId() }
    // nota que ainda não nasceu: o lugar vai junto com o primeiro texto
    this.movedTo = pos
    if (!this.create) this.later()
  }

  private keepSoon() {
    this.keepTimer ??= setTimeout(() => this.keep(), KEEP_MS)
  }

  private keep() {
    if (this.keepTimer) clearTimeout(this.keepTimer)
    this.keepTimer = null
    try {
      if (!this.dirty) return localStorage.removeItem(this.key)
      localStorage.setItem(this.key, JSON.stringify({ state: to64(Y.encodeStateAsUpdate(this.doc)), create: this.create }))
      // esta cópia já contém as anteriores
      dropKept(this.adopted)
      this.adopted = []
    } catch {
      // sem espaço no aparelho: o texto segue na memória e no próximo envio
    }
  }

  private later(ms = WAIT_MS) {
    if (this.closed) return
    const now = Date.now()
    if (!this.firstDirty) this.firstDirty = now
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.sync(), ms === WAIT_MS ? Math.max(0, Math.min(WAIT_MS, this.firstDirty + MAX_WAIT_MS - now)) : ms)
  }

  private body(): NoteSyncInput {
    return {
      by: deviceId(),
      have: to64(Y.encodeStateVector(this.doc)),
      ...(this.dirty && { update: to64(Y.encodeStateAsUpdate(this.doc, this.known ?? undefined)) }),
      ...(this.movedTo !== null && { place: { pos: this.movedTo } }),
      ...(this.create && { create: this.create }),
    }
  }

  // Uma conversa por vez. Quem chega no meio dela espera, junto com os outros, por uma única rodada seguinte.
  sync(): Promise<void> {
    if (this.busy) {
      this.next ??= this.busy.then(() => {
        this.next = null
        return this.sync()
      })
      return this.next
    }
    if (this.idle) return Promise.resolve()
    this.busy = this.exchange().finally(() => {
      this.busy = null
    })
    return this.busy
  }

  private async exchange(): Promise<void> {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.firstDirty = 0
    const { edits, movedTo } = this
    const wrote = this.dirty
    this.askedAgain = false
    try {
      const r = await api.notes.sync(this.id, this.body())
      Y.applyUpdate(this.doc, from64(r.update), 'server')
      this.known = from64(r.have)
      this.confirmed = edits
      // tem texto aqui que ele não tem (faltou espaço no aparelho numa visita anterior): conta como escrita
      if (!this.dirty && this.ahead(this.known)) this.edits++
      this.create = undefined
      this.loaded = true
      if (this.movedTo === movedTo) this.movedTo = null
      dropKept(this.adopted)
      this.adopted = []
      this.keep()
      if (r.place && (!this.place || r.place.at > this.place.at)) this.place = r.place
      this.retry = RETRY_MIN_MS
      try {
        localStorage.setItem(SEEN_KEY, new Date().toISOString())
      } catch {
        // sem armazenamento: no máximo a nota volta a abrir sozinha
      }
      this.set('ready')
      if (wrote) this.onSaved()
      if (this.dirty) this.later()
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0
      if (status === 404) {
        if (!this.dirty) return this.set('gone')
        // apagada de vez no outro aparelho, mas com texto novo aqui: a nota volta, inteira
        this.known = null
        this.create = { folder_id: null }
        this.askedAgain = true
        this.keep()
        this.later()
        return
      }
      if (status === 409) {
        // o servidor não tem a base do que foi mandado: vai o documento inteiro
        this.known = null
        this.askedAgain = true
        this.later()
        return
      }
      this.keep()
      if (status === 400 || status === 413) {
        this.problem = e instanceof Error ? e.message : ''
        this.set('refused')
        return
      }
      this.set('offline')
      this.later(this.retry)
      this.retry = Math.min(this.retry * 2, RETRY_MAX_MS)
    }
  }

  private ahead(known: Uint8Array): boolean {
    const theirs = Y.decodeStateVector(known)
    return Array.from(Y.decodeStateVector(Y.encodeStateVector(this.doc))).some(([client, clock]) => clock > (theirs.get(client) ?? 0))
  }

  // App indo para o fundo: guarda aqui e manda sem esperar resposta. Repetir o envio depois não duplica nada.
  leave() {
    this.keep()
    if (this.idle || (!this.dirty && this.movedTo === null)) return
    const body = JSON.stringify({ ...this.body(), format: NOTE_FORMAT })
    if (body.length > KEEPALIVE_MAX) return void this.sync()
    const { key } = this
    const raw = keptOf(this.id).find((k) => k.key === key)
    void fetch(`/api/notes/${this.id}/sync`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).then(
      // chegou: a cópia guardada não precisa subir de novo quando o app reabrir
      (r) => r.ok && raw && dropKept([raw]),
      () => undefined,
    )
  }

  // A nota inteira, com o que ainda não subiu; null = ainda não se sabe o que ela tem.
  copy(): string | null {
    return this.loaded ? to64(Y.encodeStateAsUpdate(this.doc)) : null
  }

  isEmpty(): boolean {
    return noteText(this.doc).body === ''
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    if (this.timer) clearTimeout(this.timer)
    this.keep()
    this.listeners.clear()
    if (this.loaded && this.state !== 'gone' && !this.isEmpty()) opened.set(this.id, Y.encodeStateAsUpdate(this.doc))
    else opened.delete(this.id)
    try {
      if (this.busy || this.dirty || this.movedTo !== null) await this.sync()
      if (this.dirty && this.askedAgain) await this.sync()
      // nota em branco não fica na lista (o servidor só aceita tirar se lá também estiver em branco)
      if (this.loaded && this.state !== 'gone' && this.isEmpty()) {
        if (this.create) this.discard()
        else if (!this.dirty) await api.notes.remove(this.id, true).catch(() => undefined)
        this.onSaved()
      }
    } finally {
      this.doc.destroy()
    }
  }

  // nota nova que terminou sem texto: não há o que guardar
  private discard() {
    this.confirmed = this.edits
    this.keep()
    dropKept(this.adopted)
  }
}
