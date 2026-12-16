// Carteiras fora do banco. O saldo nunca é gravado: saldo inicial + entradas - saídas da carteira.
import { asc, eq, sql } from 'drizzle-orm'
import type { Transaction, Wallet, WalletInput } from '@/types/finance'
import { todayBR } from '@/lib/domain/dates'
import { fromCents, toCents } from '@/lib/domain/money'
import { planCheckin } from '@/lib/domain/wallets'
import type { Db } from '../db/client'
import { accounts, transactions, wallets } from '../db/schema'
import { HttpError } from '../http'
import { toTransaction } from './transactions'

// agendado ainda não aconteceu; natureza não importa (transferir da carteira também tira dela)
const movement = sql<string>`coalesce(sum(case when ${transactions.status} = 'agendado' then 0 when ${transactions.type} = 'receita' then ${transactions.amount_cents} else -${transactions.amount_cents} end), 0)`

async function balances(db: Db): Promise<(typeof wallets.$inferSelect & { moved: number })[]> {
  const rows = await db
    .select({ wallet: wallets, moved: movement })
    .from(wallets)
    .leftJoin(transactions, eq(transactions.wallet_id, wallets.id))
    .groupBy(wallets.id)
    .orderBy(asc(wallets.created_at))
  return rows.map(r => ({ ...r.wallet, moved: Number(r.moved) }))
}

export async function listWallets(db: Db): Promise<Wallet[]> {
  return (await balances(db)).map(w => ({
    id: w.id,
    name: w.name,
    balance: fromCents(w.opening_cents + w.moved),
    created_at: w.created_at.toISOString(),
  }))
}

async function one(db: Db, id: string): Promise<Wallet | null> {
  return (await listWallets(db)).find(w => w.id === id) ?? null
}

export async function createWallet(db: Db, input: WalletInput): Promise<Wallet> {
  const [row] = await db.insert(wallets).values({ name: input.name, opening_cents: toCents(input.balance) }).returning()
  return (await one(db, row.id))!
}

// Informar o saldo de agora ajusta o saldo inicial: os lançamentos da carteira não mudam.
export async function updateWallet(db: Db, id: string, patch: Partial<WalletInput>): Promise<Wallet | null> {
  const cur = (await balances(db)).find(w => w.id === id)
  if (!cur) return null
  const set: Partial<typeof wallets.$inferInsert> = {}
  if (patch.name !== undefined) set.name = patch.name
  if (patch.balance !== undefined) set.opening_cents = toCents(patch.balance) - cur.moved
  if (Object.keys(set).length > 0) await db.update(wallets).set(set).where(eq(wallets.id, id))
  return one(db, id)
}

export interface CheckinInput {
  // quanto tem agora
  balance: number
  // o que entrou desde a última vez, um por semana
  received?: { amount: number; date: string }[]
  income?: { description: string; category: string }
  // categoria do gasto calculado (ou do que sobrar da divisão)
  category?: string
  // parte do gasto que foi para outras categorias
  split?: { category: string; amount: number }[]
}

export interface CheckinResult {
  wallet: Wallet
  // entradas informadas e o gasto (ou a entrada não informada) da diferença
  transactions: Transaction[]
}

// "Quanto entrou e quanto tem agora?": as entradas viram ganho e a diferença vira gasto (conta em planCheckin).
export async function checkinWallet(db: Db, id: string, input: CheckinInput, today: string = todayBR()): Promise<CheckinResult | null> {
  return db.transaction(async tx => {
    const t = tx as unknown as Db
    // trava a carteira: dois aparelhos informando o saldo juntos não registram a diferença duas vezes
    await t.select({ id: wallets.id }).from(wallets).where(eq(wallets.id, id)).for('update')
    const cur = (await balances(t)).find(w => w.id === id)
    if (!cur) return null
    const [used] = await t.select({ id: transactions.id }).from(transactions).where(eq(transactions.wallet_id, id)).limit(1)
    const received = input.received ?? []
    const plan = planCheckin({
      current: cur.opening_cents + cur.moved,
      received: received.reduce((s, r) => s + toCents(r.amount), 0),
      now: toCents(input.balance),
      untouched: !used,
    })
    if (plan.opening !== null) await t.update(wallets).set({ opening_cents: plan.opening }).where(eq(wallets.id, id))

    const base = { status: 'pago' as const, nature: 'comum' as const, source: 'manual' as const, wallet_id: id }
    const rows: (typeof transactions.$inferInsert)[] = received.map(r => ({
      ...base,
      description: input.income?.description ?? `Recebido em ${cur.name}`,
      category: input.income?.category ?? 'Outros',
      amount_cents: toCents(r.amount),
      type: 'receita',
      date: r.date,
      is_recurring: true,
    }))
    const split = input.split ?? []
    const rest = plan.spent - split.reduce((s, x) => s + toCents(x.amount), 0)
    if (rest < 0) throw new HttpError(400, 'A divisão passa do que foi gasto.')
    for (const [category, cents] of [...split.map(x => [x.category, toCents(x.amount)] as const), [input.category || 'Outros', rest] as const]) {
      if (cents > 0) rows.push({ ...base, description: `Gastos no ${cur.name}`, category, amount_cents: cents, type: 'despesa', date: today })
    }
    if (plan.extra > 0) rows.push({ ...base, description: `Entrada no ${cur.name}`, category: 'Outros', amount_cents: plan.extra, type: 'receita', date: today })
    const saved = rows.length > 0 ? await t.insert(transactions).values(rows).returning() : []
    return { wallet: (await one(t, id))!, transactions: saved.map(toTransaction) }
  })
}

// Os lançamentos ficam (só perdem o vínculo com a carteira).
export async function deleteWallet(db: Db, id: string): Promise<string | null> {
  const [row] = await db.delete(wallets).where(eq(wallets.id, id)).returning({ name: wallets.name })
  return row?.name ?? null
}

// Lançamento só pode apontar para carteira que existe (senão o Postgres responderia com erro interno).
// Só conta corrente de banco recebe lançamento à mão: compra no cartão chega pela fatura
export async function assertBankAccount(db: Db, id: string | null | undefined): Promise<void> {
  if (!id) return
  const [row] = await db.select({ type: accounts.type }).from(accounts).where(eq(accounts.id, id))
  if (!row) throw new HttpError(400, 'Conta não encontrada.')
  if (row.type !== 'BANK') throw new HttpError(400, 'Escolha uma conta, não um cartão.')
}

export async function assertWallet(db: Db, id: string | null | undefined): Promise<void> {
  if (!id) return
  const [row] = await db.select({ id: wallets.id }).from(wallets).where(eq(wallets.id, id))
  if (!row) throw new HttpError(400, 'Carteira não encontrada.')
}
