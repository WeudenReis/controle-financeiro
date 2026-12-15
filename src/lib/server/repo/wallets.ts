// Carteiras fora do banco. O saldo nunca é gravado: saldo inicial + entradas - saídas da carteira.
import { asc, eq, sql } from 'drizzle-orm'
import type { Transaction, Wallet, WalletInput } from '@/types/finance'
import { todayBR } from '@/lib/domain/dates'
import { fromCents, toCents } from '@/lib/domain/money'
import type { Db } from '../db/client'
import { transactions, wallets } from '../db/schema'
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

export interface CheckinResult {
  wallet: Wallet
  // o que foi registrado pela diferença (null quando o saldo já batia)
  transaction: Transaction | null
}

// "Quanto tem na carteira agora?": a diferença para o saldo calculado vira um lançamento só.
// Menos do que o esperado = gastou sem anotar; mais = entrou algo que não foi registrado.
export async function checkinWallet(db: Db, id: string, balance: number, category?: string, today: string = todayBR()): Promise<CheckinResult | null> {
  return db.transaction(async tx => {
    const t = tx as unknown as Db
    // trava a carteira: dois aparelhos informando o saldo juntos não registram a diferença duas vezes
    await t.select({ id: wallets.id }).from(wallets).where(eq(wallets.id, id)).for('update')
    const cur = (await balances(t)).find(w => w.id === id)
    if (!cur) return null
    const diff = toCents(balance) - (cur.opening_cents + cur.moved)
    let transaction: Transaction | null = null
    if (diff !== 0) {
      const spent = diff < 0
      const [row] = await t
        .insert(transactions)
        .values({
          description: spent ? `Gastos no ${cur.name}` : `Entrada no ${cur.name}`,
          amount_cents: Math.abs(diff),
          type: spent ? 'despesa' : 'receita',
          category: category || 'Outros',
          date: today,
          status: 'pago',
          nature: 'comum',
          source: 'manual',
          wallet_id: id,
        })
        .returning()
      transaction = toTransaction(row)
    }
    return { wallet: (await one(t, id))!, transaction }
  })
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
