// Lançamentos. No banco: centavos. Na borda (API): reais, como em src/types/finance.ts.
import { and, desc, eq, gte, inArray } from 'drizzle-orm'
import type { Transaction, TransactionInput, TransactionNature, TransactionPatch, TransactionType } from '@/types/finance'
import { addMonths, monthKey, todayBR } from '@/lib/domain/dates'
import { fromCents, toCents } from '@/lib/domain/money'
import type { Db } from '../db/client'
import { transactions } from '../db/schema'

type Row = typeof transactions.$inferSelect

export function toTransaction(r: Row): Transaction {
  return {
    id: r.id,
    description: r.description,
    amount: fromCents(r.amount_cents),
    type: r.type,
    category: r.category,
    date: r.date,
    status: r.status,
    nature: r.nature,
    source: r.source,
    notes: r.notes,
    merchant: r.merchant,
    account_id: r.account_id,
    external_id: r.external_id,
    installment_number: r.installment_number,
    installment_total: r.installment_total,
    category_locked: r.category_locked,
    nature_locked: r.nature_locked,
    is_recurring: r.is_recurring,
    wallet_id: r.wallet_id,
    created_at: r.created_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
  }
}

// Lançamentos dos últimos 24 meses (do dia 1 do mês de 24 meses atrás até hoje em diante),
// do mais novo para o mais velho.
export async function listRecentTransactions(db: Db, today: string = todayBR()): Promise<Transaction[]> {
  const since = `${addMonths(monthKey(today), -24)}-01`
  const rows = await db
    .select()
    .from(transactions)
    .where(gte(transactions.date, since))
    .orderBy(desc(transactions.date), desc(transactions.created_at), desc(transactions.id))
  return rows.map(toTransaction)
}

export async function getTransaction(db: Db, id: string): Promise<Transaction | null> {
  const [row] = await db.select().from(transactions).where(eq(transactions.id, id))
  return row ? toTransaction(row) : null
}

// Lançamento manual: nasce com source 'manual', natureza 'comum' e status 'pago' (se não vier outro).
export async function createTransaction(db: Db, input: TransactionInput): Promise<Transaction> {
  const [row] = await db
    .insert(transactions)
    .values({
      description: input.description,
      amount_cents: toCents(input.amount),
      type: input.type,
      category: input.category,
      date: input.date,
      status: input.status ?? 'pago',
      nature: 'comum',
      source: 'manual',
      notes: input.notes ?? null,
      is_recurring: input.is_recurring ?? false,
      wallet_id: input.wallet_id ?? null,
      account_id: input.account_id ?? null,
    })
    .returning()
  return toTransaction(row)
}

// Altera campos. Mudar a categoria trava a categoria; mudar a natureza trava a natureza
// (a importação do banco não mexe mais nelas). Devolve null se o lançamento não existe.
export async function updateTransaction(db: Db, id: string, patch: TransactionPatch): Promise<Transaction | null> {
  const set: Partial<typeof transactions.$inferInsert> = { updated_at: new Date() }
  if (patch.description !== undefined) set.description = patch.description
  if (patch.amount !== undefined) set.amount_cents = toCents(patch.amount)
  if (patch.type !== undefined) set.type = patch.type
  if (patch.category !== undefined) {
    set.category = patch.category
    set.category_locked = true
  }
  if (patch.date !== undefined) set.date = patch.date
  if (patch.status !== undefined) set.status = patch.status
  if (patch.notes !== undefined) set.notes = patch.notes
  if (patch.nature !== undefined) {
    set.nature = patch.nature
    set.nature_locked = true
  }
  if (patch.is_recurring !== undefined) set.is_recurring = patch.is_recurring
  if (patch.wallet_id !== undefined) set.wallet_id = patch.wallet_id
  if (patch.account_id !== undefined) set.account_id = patch.account_id
  const [row] = await db.update(transactions).set(set).where(eq(transactions.id, id)).returning()
  return row ? toTransaction(row) : null
}

export type DeleteResult = 'ok' | 'not_found' | 'imported'

// Só lançamento manual pode ser apagado; importado deve virar natureza 'ignorada'.
export async function deleteTransaction(db: Db, id: string): Promise<DeleteResult> {
  const [row] = await db.select({ source: transactions.source }).from(transactions).where(eq(transactions.id, id))
  if (!row) return 'not_found'
  if (row.source !== 'manual') return 'imported'
  await db.delete(transactions).where(eq(transactions.id, id))
  return 'ok'
}

export interface SimilarMatch {
  id: string
  description: string
  merchant: string | null
  category_locked: boolean
  nature_locked: boolean
}

// Candidatos para "aplicar aos parecidos": mesmo tipo (quem compara a chave é quem chama).
export async function listByType(db: Db, type: TransactionType): Promise<SimilarMatch[]> {
  return db
    .select({
      id: transactions.id,
      description: transactions.description,
      merchant: transactions.merchant,
      category_locked: transactions.category_locked,
      nature_locked: transactions.nature_locked,
    })
    .from(transactions)
    .where(eq(transactions.type, type))
}

// Aplica categoria e/ou natureza a vários lançamentos SEM travar (veio de uma regra).
export async function applyToIds(
  db: Db,
  ids: string[],
  values: { category?: string; nature?: TransactionNature },
): Promise<void> {
  if (ids.length === 0 || (values.category === undefined && values.nature === undefined)) return
  const set: Partial<typeof transactions.$inferInsert> = { updated_at: new Date() }
  if (values.category !== undefined) set.category = values.category
  if (values.nature !== undefined) set.nature = values.nature
  await db.update(transactions).set(set).where(inArray(transactions.id, ids))
}

// usado por rename/delete de categoria
export async function renameCategoryInTransactions(db: Db, type: TransactionType, from: string, to: string): Promise<void> {
  await db
    .update(transactions)
    .set({ category: to, updated_at: new Date() })
    .where(and(eq(transactions.type, type), eq(transactions.category, from)))
}
