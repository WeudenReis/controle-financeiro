// Carteiras fora do banco. O saldo nunca é gravado: saldo inicial + entradas - saídas da carteira.
import { asc, eq, sql } from 'drizzle-orm'
import type { Wallet, WalletInput } from '@/types/finance'
import { fromCents, toCents } from '@/lib/domain/money'
import type { Db } from '../db/client'
import { transactions, wallets } from '../db/schema'
import { HttpError } from '../http'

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

// Os lançamentos ficam (só perdem o vínculo com a carteira).
export async function deleteWallet(db: Db, id: string): Promise<string | null> {
  const [row] = await db.delete(wallets).where(eq(wallets.id, id)).returning({ name: wallets.name })
  return row?.name ?? null
}

// Lançamento só pode apontar para carteira que existe (senão o Postgres responderia com erro interno).
export async function assertWallet(db: Db, id: string | null | undefined): Promise<void> {
  if (!id) return
  const [row] = await db.select({ id: wallets.id }).from(wallets).where(eq(wallets.id, id))
  if (!row) throw new HttpError(400, 'Carteira não encontrada.')
}
