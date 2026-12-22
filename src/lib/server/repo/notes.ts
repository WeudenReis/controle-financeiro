// Notas: gravação por soma (Yjs), lista, busca, pastas e apagadas.
import { and, asc, desc, eq, isNull, lt, sql } from 'drizzle-orm'
import * as Y from 'yjs'
import type { LastNote, NoteFolder, NotesList, NoteSummary, NoteSyncResult } from '@/types/finance'
import { noteText } from '@/lib/domain/note-text'
import { noteTags } from '@/lib/domain/notes'
import type { Db } from '../db/client'
import { noteFolders, notes } from '../db/schema'
import { HttpError } from '../http'
import { COM, SEM, plain } from './activity'
import { followNote, followStoredNote } from './reminders'

export const TRASH_DAYS = 30
const STATE_MAX = 4_000_000 // base64: cerca de 3 MB por nota
const EXCERPT_MAX = 400
const PREVIEW_MAX = 160

const summary = {
  id: notes.id,
  folder_id: notes.folder_id,
  title: notes.title,
  preview: notes.preview,
  pinned: notes.pinned,
  edited_at: notes.edited_at,
  created_at: notes.created_at,
  deleted_at: notes.deleted_at,
  body: sql<string>`left(${notes.body}, 20000)`,
}

type SummaryRow = { [K in keyof typeof summary]: (typeof notes.$inferSelect)[K] }

const toSummary = ({ body, ...r }: SummaryRow): NoteSummary => ({
  ...r,
  excerpt: body.slice(body.indexOf('\n') + 1 || body.length).slice(0, EXCERPT_MAX),
  tags: noteTags(body),
  edited_at: r.edited_at.toISOString(),
  created_at: r.created_at.toISOString(),
  deleted_at: r.deleted_at ? r.deleted_at.toISOString() : null,
})

// Na busca, a prévia mostra o trecho achado (a não ser que ele já esteja no título).
function found(r: SummaryRow, q: string): SummaryRow {
  const at = plain(r.body).indexOf(q)
  const title = r.body.indexOf('\n')
  if (at < 0 || title < 0 || at < title) return r
  const from = Math.max(r.body.lastIndexOf('\n', at) + 1, at - 24)
  return { ...r, preview: r.body.slice(from, from + PREVIEW_MAX).replace(/\n/g, ' ') }
}

export async function listNotes(db: Db, search = '', now: Date = new Date()): Promise<NotesList> {
  // apagada há mais de 30 dias some de vez
  await db.delete(notes).where(lt(notes.deleted_at, new Date(now.getTime() - TRASH_DAYS * 86_400_000)))
  const q = plain(search.trim())
  const like = `%${q.replace(/[\\%_]/g, c => `\\${c}`)}%`
  const [rows, folders] = await Promise.all([
    db
      .select(summary)
      .from(notes)
      .where(q ? sql`translate(lower(${notes.body}), ${COM}, ${SEM}) like ${like}` : undefined)
      .orderBy(desc(notes.pinned), desc(notes.edited_at), desc(notes.id)),
    db.select({ id: noteFolders.id, name: noteFolders.name }).from(noteFolders).orderBy(asc(noteFolders.name), asc(noteFolders.id)),
  ])
  return { notes: rows.map(r => toSummary(q ? found(r, q) : r)), folders }
}

export async function getNote(db: Db, id: string): Promise<NoteSummary | null> {
  const [row] = await db.select(summary).from(notes).where(eq(notes.id, id))
  return row ? toSummary(row) : null
}

export async function lastNote(db: Db): Promise<LastNote | null> {
  const [row] = await db
    .select({ id: notes.id, at: notes.edited_at, by: notes.edited_by })
    .from(notes)
    .where(isNull(notes.deleted_at))
    .orderBy(desc(notes.edited_at))
    .limit(1)
  return row ? { id: row.id, at: row.at.toISOString(), by: row.by } : null
}

const bytes = (b64: string) => new Uint8Array(Buffer.from(b64, 'base64'))
const text64 = (u: Uint8Array) => Buffer.from(u).toString('base64')

export interface SyncInput {
  by: string
  have: string
  update?: string
  place?: { pos: number }
  create?: { folder_id: string | null }
}

export interface SyncOutcome extends NoteSyncResult {
  created: boolean
  changed: boolean
  // algum lembrete da nota mudou junto (texto, item marcado, linha apagada)
  reminders: boolean
}

// Soma o que o aparelho escreveu ao que está guardado e devolve o que falta nele.
// A linha fica travada durante a soma: dois aparelhos gravando no mesmo instante não se perdem.
// Mandar a mesma escrita duas vezes não muda nada (é assim que o aparelho pode tentar de novo sem medo).
export async function syncNote(db: Db, id: string, input: SyncInput, now: Date = new Date()): Promise<SyncOutcome> {
  return db.transaction(async t => {
    const doc = new Y.Doc()
    try {
      let created = false
      let [row] = await t.select().from(notes).where(eq(notes.id, id)).for('update')
      if (!row) {
        if (!input.create) throw new HttpError(404, 'Esta nota foi apagada.')
        const folder = input.create.folder_id
        const known = folder ? (await t.select({ id: noteFolders.id }).from(noteFolders).where(eq(noteFolders.id, folder))).length > 0 : false
        const inserted = await t
          .insert(notes)
          .values({ id, folder_id: known ? folder : null, state: '', edited_at: now, created_at: now, edited_by: input.by })
          .onConflictDoNothing()
          .returning({ id: notes.id })
        created = inserted.length > 0
        ;[row] = await t.select().from(notes).where(eq(notes.id, id)).for('update')
      }
      if (row.state) Y.applyUpdate(doc, bytes(row.state))

      let changed = false
      doc.on('update', () => {
        changed = true
      })
      let missing: Uint8Array
      try {
        if (input.update) Y.applyUpdate(doc, bytes(input.update))
        missing = Y.encodeStateAsUpdate(doc, input.have ? bytes(input.have) : undefined)
      } catch {
        throw new HttpError(400, 'Dados da nota inválidos.')
      }

      // Falta um pedaço anterior: o Yjs guardaria isto de lado, sem gravar. Quem mandou precisa saber e reenviar tudo.
      if (doc.store.pendingStructs || doc.store.pendingDs) throw new HttpError(409, 'Faltou uma parte da nota. Reenvie inteira.')

      const set: Partial<typeof notes.$inferInsert> = {}
      if (changed) {
        const state = text64(Y.encodeStateAsUpdate(doc))
        if (state.length > STATE_MAX) throw new HttpError(413, 'A nota ficou grande demais. Continue em outra.')
        Object.assign(set, { state, ...noteText(doc), version: row.version + 1, edited_at: now, edited_by: input.by })
      }
      const place = input.place ? { pos: input.place.pos, at: now.toISOString(), by: input.by } : row.place
      if (input.place) set.place = place
      if (Object.keys(set).length > 0) await t.update(notes).set(set).where(eq(notes.id, id))
      const reminders = changed && (await followNote(t as unknown as Db, id, doc, !!row.deleted_at, now))
      return { reminders, update: text64(missing), have: text64(Y.encodeStateVector(doc)), version: changed ? row.version + 1 : row.version, place, created, changed }
    } finally {
      doc.destroy()
    }
  })
}

export async function patchNote(db: Db, id: string, patch: { pinned?: boolean; folder_id?: string | null; deleted?: boolean }): Promise<NoteSummary | null> {
  const set: Partial<typeof notes.$inferInsert> = {}
  if (patch.pinned !== undefined) set.pinned = patch.pinned
  if (patch.folder_id !== undefined) set.folder_id = patch.folder_id
  if (patch.deleted !== undefined) set.deleted_at = patch.deleted ? new Date() : null
  if (patch.deleted) set.pinned = false // nas apagadas a ordem é só por data
  const [row] = await db.update(notes).set(set).where(eq(notes.id, id)).returning(summary)
  // lembrete de nota apagada não toca; recuperada, ele volta
  if (row && patch.deleted !== undefined) await followStoredNote(db, id)
  return row ? toSummary(row) : null
}

// De vez: só o que já está nas apagadas, ou nota que ficou sem texto nenhum.
// `blankOnly`: a limpeza automática de nota em branco nunca leva uma que tem texto, nem das apagadas.
export async function destroyNote(db: Db, id: string, blankOnly = false): Promise<'ok' | 'not_found' | 'in_use'> {
  const gone = await db.delete(notes).where(and(eq(notes.id, id), blankOnly ? eq(notes.body, '') : sql`(${notes.deleted_at} is not null or ${notes.body} = '')`)).returning({ id: notes.id })
  if (gone.length > 0) return 'ok'
  return (await getNote(db, id)) ? 'in_use' : 'not_found'
}

export async function getFolder(db: Db, id: string): Promise<NoteFolder | null> {
  const [row] = await db.select({ id: noteFolders.id, name: noteFolders.name }).from(noteFolders).where(eq(noteFolders.id, id))
  return row ?? null
}

export async function createFolder(db: Db, name: string): Promise<NoteFolder> {
  const [row] = await db.insert(noteFolders).values({ name }).returning({ id: noteFolders.id, name: noteFolders.name })
  return row
}

export async function renameFolder(db: Db, id: string, name: string): Promise<NoteFolder | null> {
  const [row] = await db.update(noteFolders).set({ name }).where(eq(noteFolders.id, id)).returning({ id: noteFolders.id, name: noteFolders.name })
  return row ?? null
}

// As notas da pasta continuam, sem pasta.
export async function deleteFolder(db: Db, id: string): Promise<boolean> {
  return (await db.delete(noteFolders).where(eq(noteFolders.id, id)).returning({ id: noteFolders.id })).length > 0
}
