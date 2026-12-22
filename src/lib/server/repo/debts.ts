import { asc, eq } from 'drizzle-orm'
import type { Debt, DebtInput, DebtPayment } from '@/types/finance'
import { todayBR } from '@/lib/domain/dates'
import { fromCents, toCents } from '@/lib/domain/money'
import type { Db } from '../db/client'
import { HttpError } from '../http'
import { debtPayments, debts } from '../db/schema'

type DebtRow = typeof debts.$inferSelect
type PaymentRow = typeof debtPayments.$inferSelect

const centsOrNull = (v: number | null | undefined) => (v == null ? null : toCents(v))

export function toPayment(r: PaymentRow): DebtPayment {
  return { id: r.id, debt_id: r.debt_id, amount: fromCents(r.amount_cents), date: r.date, note: r.note, transaction_id: r.transaction_id, auto: r.auto, month: r.month }
}

function toDebt(r: DebtRow, payments: PaymentRow[]): Debt {
  return {
    id: r.id,
    name: r.name,
    total: fromCents(r.total_cents),
    monthly: r.monthly_cents === null ? null : fromCents(r.monthly_cents),
    note: r.note,
    created_at: r.created_at.toISOString(),
    payments: payments.map(toPayment),
  }
}

export async function listDebts(db: Db): Promise<Debt[]> {
  const [ds, ps] = await Promise.all([
    db.select().from(debts).orderBy(asc(debts.created_at), asc(debts.id)),
    db.select().from(debtPayments).orderBy(asc(debtPayments.date), asc(debtPayments.id)),
  ])
  return ds.map(d => toDebt(d, ps.filter(p => p.debt_id === d.id)))
}

export async function getDebt(db: Db, id: string): Promise<Debt | null> {
  const [d] = await db.select().from(debts).where(eq(debts.id, id))
  if (!d) return null
  const ps = await db.select().from(debtPayments).where(eq(debtPayments.debt_id, id)).orderBy(asc(debtPayments.date), asc(debtPayments.id))
  return toDebt(d, ps)
}

export async function createDebt(db: Db, input: DebtInput): Promise<Debt> {
  const [row] = await db
    .insert(debts)
    .values({ name: input.name, total_cents: toCents(input.total), monthly_cents: centsOrNull(input.monthly), note: input.note || null })
    .returning()
  return toDebt(row, [])
}

export async function updateDebt(db: Db, id: string, patch: Partial<DebtInput>): Promise<Debt | null> {
  const set: Partial<typeof debts.$inferInsert> = {}
  if (patch.name !== undefined) set.name = patch.name
  if (patch.total !== undefined) set.total_cents = toCents(patch.total)
  if (patch.monthly !== undefined) set.monthly_cents = centsOrNull(patch.monthly)
  if (patch.note !== undefined) set.note = patch.note || null
  if (Object.keys(set).length > 0) await db.update(debts).set(set).where(eq(debts.id, id))
  return getDebt(db, id)
}

// Os pagamentos saem junto (cascata no banco).
export async function deleteDebt(db: Db, id: string): Promise<boolean> {
  const rows = await db.delete(debts).where(eq(debts.id, id)).returning({ id: debts.id })
  return rows.length > 0
}

export async function addDebtPayment(db: Db, debtId: string, input: { amount: number; date?: string; note?: string | null }): Promise<DebtPayment | null> {
  const [d] = await db.select({ id: debts.id }).from(debts).where(eq(debts.id, debtId))
  if (!d) return null
  const [row] = await db
    .insert(debtPayments)
    .values({ debt_id: debtId, amount_cents: toCents(input.amount), date: input.date ?? todayBR(), note: input.note || null })
    .returning()
  return toPayment(row)
}

// A dívida escolhida precisa existir (null e ausente passam)
export async function assertDebt(db: Db, id: string | null | undefined): Promise<void> {
  if (id && !(await getDebt(db, id))) throw new HttpError(400, 'Essa dívida não existe mais.')
}
