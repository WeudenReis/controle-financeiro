import { asc, eq, max } from 'drizzle-orm'
import type { Board, BoardCard, BoardColumn, CardLabel } from '@/types/finance'
import { fromCents, toCents } from '@/lib/domain/money'
import type { Db } from '../db/client'
import { boardCards, boardColumns, boards } from '../db/schema'

type CardRow = typeof boardCards.$inferSelect

export function toCard(r: CardRow): BoardCard {
  return {
    id: r.id,
    column_id: r.column_id,
    title: r.title,
    notes: r.notes,
    amount: r.amount_cents === null ? null : fromCents(r.amount_cents),
    due_date: r.due_date,
    label: r.label,
    goal_id: r.goal_id,
    position: r.position,
    created_at: r.created_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
  }
}

export async function listBoards(db: Db): Promise<Board[]> {
  const [bs, cols, cards] = await Promise.all([
    db.select().from(boards).orderBy(asc(boards.position), asc(boards.id)),
    db.select().from(boardColumns).orderBy(asc(boardColumns.position), asc(boardColumns.id)),
    db.select().from(boardCards).orderBy(asc(boardCards.position), asc(boardCards.created_at), asc(boardCards.id)),
  ])
  return bs.map(b => ({
    id: b.id,
    name: b.name,
    position: b.position,
    columns: cols
      .filter(c => c.board_id === b.id)
      .map<BoardColumn>(c => ({
        id: c.id,
        board_id: c.board_id,
        name: c.name,
        position: c.position,
        cards: cards.filter(k => k.column_id === c.id).map(toCard),
      })),
  }))
}

export async function getBoard(db: Db, id: string): Promise<{ id: string; name: string; position: number } | null> {
  const [b] = await db.select().from(boards).where(eq(boards.id, id))
  return b ?? null
}

export async function getColumn(db: Db, id: string) {
  const [c] = await db.select().from(boardColumns).where(eq(boardColumns.id, id))
  return c ?? null
}

export async function getCard(db: Db, id: string): Promise<BoardCard | null> {
  const [c] = await db.select().from(boardCards).where(eq(boardCards.id, id))
  return c ? toCard(c) : null
}

export async function createBoard(db: Db, name: string) {
  const [m] = await db.select({ v: max(boards.position) }).from(boards)
  const [b] = await db
    .insert(boards)
    .values({ name, position: (m?.v ?? -1) + 1 })
    .returning()
  return b
}

export async function renameBoard(db: Db, id: string, patch: { name?: string; position?: number }) {
  const set: Partial<typeof boards.$inferInsert> = {}
  if (patch.name !== undefined) set.name = patch.name
  if (patch.position !== undefined) set.position = patch.position
  const [b] = await db.update(boards).set(set).where(eq(boards.id, id)).returning()
  return b ?? null
}

// 'last' = é o último quadro (não pode apagar)
export async function deleteBoard(db: Db, id: string): Promise<'ok' | 'not_found' | 'last'> {
  const all = await db.select({ id: boards.id }).from(boards)
  if (!all.some(b => b.id === id)) return 'not_found'
  if (all.length <= 1) return 'last'
  await db.delete(boards).where(eq(boards.id, id))
  return 'ok'
}

export async function createColumn(db: Db, boardId: string, name: string) {
  const [m] = await db.select({ v: max(boardColumns.position) }).from(boardColumns).where(eq(boardColumns.board_id, boardId))
  const [c] = await db
    .insert(boardColumns)
    .values({ board_id: boardId, name, position: (m?.v ?? -1) + 1 })
    .returning()
  return c
}

export async function updateColumn(db: Db, id: string, patch: { name?: string; position?: number }) {
  const set: Partial<typeof boardColumns.$inferInsert> = {}
  if (patch.name !== undefined) set.name = patch.name
  if (patch.position !== undefined) set.position = patch.position
  const [c] = await db.update(boardColumns).set(set).where(eq(boardColumns.id, id)).returning()
  return c ?? null
}

// Apaga a coluna e os cartões dela (cascata). 'last' = última coluna do quadro.
export async function deleteColumn(db: Db, id: string): Promise<{ result: 'ok' | 'not_found' | 'last'; cards: number }> {
  const col = await getColumn(db, id)
  if (!col) return { result: 'not_found', cards: 0 }
  const siblings = await db.select({ id: boardColumns.id }).from(boardColumns).where(eq(boardColumns.board_id, col.board_id))
  if (siblings.length <= 1) return { result: 'last', cards: 0 }
  const cards = await db.select({ id: boardCards.id }).from(boardCards).where(eq(boardCards.column_id, id))
  await db.delete(boardColumns).where(eq(boardColumns.id, id))
  return { result: 'ok', cards: cards.length }
}

export interface CardInput {
  column_id: string
  title: string
  notes?: string | null
  amount?: number | null
  due_date?: string | null
  label?: CardLabel | null
  goal_id?: string | null
}

async function nextPosition(db: Db, columnId: string): Promise<number> {
  const [m] = await db.select({ v: max(boardCards.position) }).from(boardCards).where(eq(boardCards.column_id, columnId))
  return (m?.v ?? -1) + 1
}

export async function createCard(db: Db, input: CardInput): Promise<BoardCard> {
  const [row] = await db
    .insert(boardCards)
    .values({
      column_id: input.column_id,
      title: input.title,
      notes: input.notes ?? null,
      amount_cents: input.amount == null ? null : toCents(input.amount),
      due_date: input.due_date ?? null,
      label: input.label ?? null,
      goal_id: input.goal_id ?? null,
      position: await nextPosition(db, input.column_id),
    })
    .returning()
  return toCard(row)
}

export type CardPatch = Partial<Omit<CardInput, 'title'>> & { title?: string; position?: number }

// Mover = mandar column_id e/ou position. Trocou de coluna sem position: vai para o fim da nova coluna.
export async function updateCard(db: Db, id: string, patch: CardPatch): Promise<BoardCard | null> {
  const cur = await getCard(db, id)
  if (!cur) return null
  const set: Partial<typeof boardCards.$inferInsert> = { updated_at: new Date() }
  if (patch.title !== undefined) set.title = patch.title
  if (patch.notes !== undefined) set.notes = patch.notes
  if (patch.amount !== undefined) set.amount_cents = patch.amount === null ? null : toCents(patch.amount)
  if (patch.due_date !== undefined) set.due_date = patch.due_date
  if (patch.label !== undefined) set.label = patch.label
  if (patch.goal_id !== undefined) set.goal_id = patch.goal_id
  if (patch.column_id !== undefined && patch.column_id !== cur.column_id) {
    set.column_id = patch.column_id
    if (patch.position === undefined) set.position = await nextPosition(db, patch.column_id)
  }
  if (patch.position !== undefined) set.position = patch.position
  const [row] = await db.update(boardCards).set(set).where(eq(boardCards.id, id)).returning()
  return row ? toCard(row) : null
}

export async function deleteCard(db: Db, id: string): Promise<boolean> {
  const rows = await db.delete(boardCards).where(eq(boardCards.id, id)).returning({ id: boardCards.id })
  return rows.length > 0
}

