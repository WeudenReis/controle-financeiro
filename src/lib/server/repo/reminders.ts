// Lembretes: criar, concluir, adiar, acompanhar a linha da nota e tocar na hora.
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, lte, or } from 'drizzle-orm'
import * as Y from 'yjs'
import type { Reminder, ReminderInput } from '@/types/finance'
import { markedLines, noteText, setMarked, type MarkedLine } from '@/lib/domain/note-text'
import { begin, finish, REMINDER_TEXT_MAX as TEXT_MAX, resume, ring, snooze, type ReminderState } from '@/lib/domain/reminders'
import type { Db } from '../db/client'
import { notes, reminders } from '../db/schema'
import { HttpError } from '../http'

const DONE_SHOWN = 200
const PAST = 'Escolha um horário que ainda não passou.'

type Row = typeof reminders.$inferSelect
type Change = Partial<typeof reminders.$inferInsert>

const iso = (d: Date | null) => d?.toISOString() ?? null
const date = (s: string | null) => (s ? new Date(s) : null)

function toReminder(r: Row, noteTitle: string | null): Reminder {
  const { created_at: _, ...rest } = r
  return { ...rest, at: r.at.toISOString(), next_at: iso(r.next_at), due_at: iso(r.due_at), ring_at: iso(r.ring_at), done_at: iso(r.done_at), hold: r.hold ?? null, note_title: noteTitle }
}

const ruleOf = (r: Row) => ({ at: r.at.toISOString(), every: r.every, unit: r.unit, weekdays: r.weekdays, from: r.from, to: r.to, until: r.until, alarm: r.alarm, insist: r.insist })
const stateOf = (r: Row): ReminderState => ({ next_at: iso(r.next_at), due_at: iso(r.due_at), ring_at: iso(r.ring_at), done_at: iso(r.done_at), rings: r.rings })
const toRow = (s: ReminderState): Change => ({ next_at: date(s.next_at), due_at: date(s.due_at), ring_at: date(s.ring_at), done_at: date(s.done_at), rings: s.rings })

const withNote = (db: Db) => db.select({ r: reminders, title: notes.title }).from(reminders).leftJoin(notes, eq(notes.id, reminders.note_id))

// O que está em aberto e os últimos concluídos. Preso a uma linha apagada não aparece (volta se a linha voltar).
export async function listReminders(db: Db): Promise<Reminder[]> {
  const kept = or(isNull(reminders.hold), eq(reminders.hold, 'done'))
  const [open, done] = await Promise.all([
    withNote(db).where(and(kept, isNull(reminders.done_at))).orderBy(asc(reminders.at), asc(reminders.id)),
    withNote(db).where(and(kept, isNotNull(reminders.done_at))).orderBy(desc(reminders.done_at), asc(reminders.id)).limit(DONE_SHOWN),
  ])
  return [...open, ...done].map(x => toReminder(x.r, x.title))
}

export async function getReminder(db: Db, id: string): Promise<Reminder | null> {
  const [x] = await withNote(db).where(eq(reminders.id, id))
  return x ? toReminder(x.r, x.title) : null
}

// ── Ligação com a nota ──
function open(state: string): Y.Doc {
  const doc = new Y.Doc()
  if (state) Y.applyUpdate(doc, new Uint8Array(Buffer.from(state, 'base64')))
  return doc
}

type Hold = Row['hold']
function holdOf(r: Pick<Row, 'id' | 'line'>, lines: Map<string, MarkedLine>, deleted: boolean): Hold {
  if (deleted) return 'gone'
  if (!r.line) return null
  const line = lines.get(r.id)
  return !line ? 'gone' : line.checked ? 'done' : null
}

// Parou (item marcado, linha ou nota apagada) ou voltou. Parado não toca, mas guarda a hora: se voltar antes dela, ainda vale.
function holdChange(r: Row, hold: Hold, now: Date): Change {
  if (hold) return { hold, ...(hold === 'done' && !r.done_at && { done_at: now, due_at: null, rings: 0 }) }
  // voltou uma linha que já estava concluída quando sumiu: continua concluída
  if (r.hold === 'gone' && r.done_at) return { hold: null }
  return { hold: null, ...toRow(resume(ruleOf(r), stateOf(r), now)) }
}

// A nota mudou: o texto do lembrete acompanha a linha, e ele para ou volta junto com ela.
export async function followNote(db: Db, noteId: string, doc: Y.Doc, deleted: boolean, now: Date = new Date()): Promise<boolean> {
  const rows = await db.select().from(reminders).where(eq(reminders.note_id, noteId)).for('update')
  const lines = markedLines(doc)
  // linha recortada de outra nota e colada aqui: o lembrete, que parou lá, vem junto
  const strange = [...lines.keys()].filter(id => !rows.some(r => r.id === id))
  if (strange.length > 0) rows.push(...(await db.select().from(reminders).where(and(inArray(reminders.id, strange), eq(reminders.line, true), eq(reminders.hold, 'gone'))).for('update')))
  let changed = false
  for (const r of rows) {
    const set: Change = r.note_id === noteId ? {} : { note_id: noteId }
    const text = r.line ? lines.get(r.id)?.text.slice(0, TEXT_MAX) : undefined
    if (text && text !== r.text) set.text = text
    const hold = holdOf(r, lines, deleted)
    if (hold !== r.hold) Object.assign(set, holdChange(r, hold, now))
    if (Object.keys(set).length === 0) continue
    changed = true
    await db.update(reminders).set(set).where(eq(reminders.id, r.id))
  }
  return changed
}

// O mesmo, sem o texto na mão (nota apagada ou recuperada).
export async function followStoredNote(db: Db, noteId: string, now: Date = new Date()): Promise<boolean> {
  return db.transaction(async t => {
    const tx = t as unknown as Db
    const [note] = await tx.select({ state: notes.state, deleted_at: notes.deleted_at }).from(notes).where(eq(notes.id, noteId)).for('update')
    if (!note) return false
    const doc = open(note.state)
    try {
      return await followNote(tx, noteId, doc, !!note.deleted_at, now)
    } finally {
      doc.destroy()
    }
  })
}

// Nota que o servidor alterou: as telas abertas precisam buscar.
export interface NoteTouched {
  id: string
  version: number
}

// Marca ou desmarca o item da checklist em que o lembrete está. A data de edição não muda: ninguém escreveu nela.
async function checkInNote(tx: Db, r: Row, checked: boolean): Promise<NoteTouched | null> {
  if (!r.line || !r.note_id) return null
  const [note] = await tx.select({ state: notes.state, version: notes.version }).from(notes).where(eq(notes.id, r.note_id)).for('update')
  if (!note) return null
  const doc = open(note.state)
  try {
    if (!setMarked(doc, r.id, checked)) return null
    const version = note.version + 1
    await tx.update(notes).set({ state: Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64'), ...noteText(doc), version }).where(eq(notes.id, r.note_id))
    return { id: r.note_id, version }
  } finally {
    doc.destroy()
  }
}

// ── O que ele faz ──
type Fields = Omit<ReminderInput, 'note_id' | 'line'>
const fieldsRow = (f: Fields) => ({ at: new Date(f.at), every: f.every, unit: f.unit, weekdays: f.weekdays, from: f.from, to: f.to, until: f.until, alarm: f.alarm, insist: f.insist })

export async function createReminder(db: Db, input: ReminderInput & { id: string }, now: Date = new Date()): Promise<Reminder> {
  const state = begin(input, now)
  if (!state) throw new HttpError(400, input.every ? 'Com essa repetição ele nunca tocaria. Confira o horário e o último dia.' : PAST)
  await db.transaction(async t => {
    const tx = t as unknown as Db
    let hold: Hold = null
    let text = input.text
    if (input.note_id) {
      const [note] = await tx.select({ state: notes.state, deleted_at: notes.deleted_at }).from(notes).where(eq(notes.id, input.note_id)).for('update')
      if (!note || note.deleted_at) throw new HttpError(400, 'Esta nota ainda não foi salva. Tente de novo em instantes.')
      if (input.line) {
        const doc = open(note.state)
        const lines = markedLines(doc)
        doc.destroy()
        hold = holdOf({ id: input.id, line: true }, lines, false)
        text = lines.get(input.id)?.text.slice(0, TEXT_MAX) || text
      }
    }
    const made = await tx
      .insert(reminders)
      .values({ id: input.id, note_id: input.note_id, line: input.line && !!input.note_id, text, ...fieldsRow(input), ...toRow(state), hold })
      .onConflictDoNothing()
      .returning({ id: reminders.id })
    if (made.length === 0) throw new HttpError(409, 'Este lembrete já existe.')
  })
  return (await getReminder(db, input.id))!
}

export interface ReminderOutcome {
  reminder: Reminder
  note: NoteTouched | null
}

// Uma ação sobre o lembrete travado: devolve o que gravar e se o item da checklist muda junto.
async function act(db: Db, id: string, f: (r: Row) => { set: Change; check?: boolean }): Promise<ReminderOutcome | null> {
  const note = await db.transaction(async t => {
    const tx = t as unknown as Db
    // a nota é travada antes do lembrete, na mesma ordem de quem grava a nota: um não espera o outro
    const [link] = await tx.select({ note_id: reminders.note_id }).from(reminders).where(eq(reminders.id, id))
    if (!link) return undefined
    if (link.note_id) await tx.select({ id: notes.id }).from(notes).where(eq(notes.id, link.note_id)).for('update')
    const [r] = await tx.select().from(reminders).where(eq(reminders.id, id)).for('update')
    if (!r) return undefined
    const { set, check } = f(r)
    const touched = check === undefined ? null : await checkInNote(tx, r, check)
    // item marcado: o lembrete fica parado pela nota, e desmarcar lá traz ele de volta
    if (touched) Object.assign(set, { hold: check ? 'done' : null })
    await tx.update(reminders).set(set).where(eq(reminders.id, id))
    return touched
  })
  if (note === undefined) return null
  const reminder = await getReminder(db, id)
  return reminder && { reminder, note }
}

export async function updateReminder(db: Db, id: string, input: Fields, now: Date = new Date()): Promise<ReminderOutcome | null> {
  const state = begin(input, now)
  if (!state) throw new HttpError(400, input.every ? 'Com essa repetição ele nunca tocaria. Confira o horário e o último dia.' : PAST)
  return act(db, id, r => ({
    // o texto preso a uma linha se muda na nota
    set: { ...fieldsRow(input), ...toRow(state), ...(!r.line && { text: input.text }) },
    ...(r.hold === 'done' && { check: false }),
  }))
}

// `rung`: veio do botão da notificação, que pode ser antiga: só conclui o que tocou, sem pular o próximo.
// `seen`: a hora que a tela mostrava; se já é outra, alguém concluiu antes e não há o que fazer.
export async function finishReminder(db: Db, id: string, { rung = false, seen = null }: { rung?: boolean; seen?: string | null } = {}, now: Date = new Date()): Promise<ReminderOutcome | null> {
  return act(db, id, r => {
    const old = seen !== null && seen !== iso(r.due_at ?? r.next_at)
    if (r.done_at || r.hold || old || (rung && !r.due_at)) return { set: { rings: r.rings } }
    const s = finish(ruleOf(r), stateOf(r), now)
    return { set: toRow(s), ...(s.done_at && { check: true }) }
  })
}

export async function reopenReminder(db: Db, id: string, now: Date = new Date()): Promise<ReminderOutcome | null> {
  return act(db, id, r => (r.hold === 'gone' ? { set: { rings: 0 } } : { set: toRow(resume(ruleOf(r), stateOf(r), now)), ...(r.hold === 'done' && { check: false }) }))
}

export async function snoozeReminder(db: Db, id: string, until: Date, now: Date = new Date()): Promise<ReminderOutcome | null> {
  if (until <= now) throw new HttpError(400, PAST)
  return act(db, id, r => (r.hold === 'gone' ? { set: { rings: 0 } } : { set: toRow(snooze(stateOf(r), until, now)), ...(r.hold === 'done' && { check: false }) }))
}

export async function deleteReminder(db: Db, id: string): Promise<boolean> {
  return (await db.delete(reminders).where(eq(reminders.id, id)).returning({ id: reminders.id })).length > 0
}

// ── O relógio ──
const BATCH = 50
// Quem pegou o lembrete tem este tempo para avisar. Se cair no meio, ele vence de novo e o aviso sai na batida seguinte.
const LEASE_MS = 90_000

export interface Rung {
  // já com o próximo horário
  reminder: Reminder
  lease: Date
}

// O que venceu. Duas chamadas ao mesmo tempo não pegam o mesmo lembrete. Depois de avisar, chame `settle`.
export async function takeDue(db: Db, now: Date = new Date()): Promise<Rung[]> {
  const lease = new Date(now.getTime() + LEASE_MS)
  const next = await db.transaction(async t => {
    const tx = t as unknown as Db
    const due = and(lte(reminders.ring_at, now), isNull(reminders.hold), isNull(reminders.done_at))
    const rows = await tx.select().from(reminders).where(due).orderBy(asc(reminders.ring_at)).limit(BATCH).for('update', { skipLocked: true })
    const after = new Map<string, string | null>()
    for (const r of rows) {
      const state = ring(ruleOf(r), stateOf(r), now)
      after.set(r.id, state.ring_at)
      await tx.update(reminders).set({ ...toRow(state), ring_at: lease }).where(eq(reminders.id, r.id))
    }
    return after
  })
  if (next.size === 0) return []
  const rows = await withNote(db).where(inArray(reminders.id, [...next.keys()]))
  return rows.map(x => ({ reminder: { ...toReminder(x.r, x.title), ring_at: next.get(x.r.id) ?? null }, lease }))
}

// Avisado: vale o próximo horário. `retry`: algum aparelho ficou sem o aviso por falha passageira, tenta no próximo minuto.
// Se ele mudou nesse meio tempo (concluído, adiado), fica como está.
export async function settle(db: Db, { reminder: r, lease }: Rung, retry: boolean, now: Date = new Date()): Promise<void> {
  const times = [date(r.ring_at), retry ? new Date(now.getTime() + 30_000) : null].filter((d): d is Date => d !== null)
  const ring_at = times.length > 0 ? new Date(Math.min(...times.map(Number))) : null
  await db.update(reminders).set({ ring_at }).where(and(eq(reminders.id, r.id), eq(reminders.ring_at, lease)))
}

export async function countDue(db: Db): Promise<number> {
  const [row] = await db.select({ n: count() }).from(reminders).where(and(isNotNull(reminders.due_at), isNull(reminders.done_at), isNull(reminders.hold)))
  return row.n
}
