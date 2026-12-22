// Bancos conectados (bank_items) e o que acontece ao registrar ou desconectar um.
import { and, eq, inArray, isNotNull } from 'drizzle-orm'
import type { Db } from '../db/client'
import { accounts, appMeta, bankItems, debtPayments, transactions } from '../db/schema'

// Bancos que o dono desconectou. Sem esta lista, um banco que continua em PLUGGY_ITEM_IDS
// voltaria sozinho na próxima importação.
const REMOVED_KEY = 'removed_bank_items'

// Hora da última leitura de cada banco e da próxima, como a Pluggy informou na última importação.
const READS_KEY = 'bank_reads'
export interface BankRead {
  read_at: string | null
  next_read_at: string | null
}

export async function getBankReads(db: Db): Promise<Record<string, BankRead>> {
  const [row] = await db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, READS_KEY))
  return row?.value && typeof row.value === 'object' && !Array.isArray(row.value) ? (row.value as Record<string, BankRead>) : {}
}

export async function saveBankReads(db: Db, reads: Record<string, BankRead>): Promise<void> {
  if (Object.keys(reads).length === 0) return
  const value = { ...(await getBankReads(db)), ...reads }
  await db.insert(appMeta).values({ key: READS_KEY, value }).onConflictDoUpdate({ target: appMeta.key, set: { value } })
}

export interface BankRef {
  itemId: string
  name: string
}

// "itemId:Nome,itemId:Nome" (o nome é opcional)
export function parsePluggyItemIds(raw: string | undefined = process.env.PLUGGY_ITEM_IDS): BankRef[] {
  const out: BankRef[] = []
  for (const part of (raw || '').split(',')) {
    const trimmed = part.trim()
    if (!trimmed) continue
    const i = trimmed.indexOf(':')
    const itemId = (i === -1 ? trimmed : trimmed.slice(0, i)).trim()
    const name = (i === -1 ? '' : trimmed.slice(i + 1)).trim()
    if (itemId && !out.some(b => b.itemId === itemId)) out.push({ itemId, name: name || 'Banco' })
  }
  return out
}

async function getRemoved(db: Db): Promise<string[]> {
  const [row] = await db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, REMOVED_KEY))
  return Array.isArray(row?.value) ? (row.value as unknown[]).filter((v): v is string => typeof v === 'string') : []
}

async function setRemoved(db: Db, ids: string[]): Promise<void> {
  await db
    .insert(appMeta)
    .values({ key: REMOVED_KEY, value: ids })
    .onConflictDoUpdate({ target: appMeta.key, set: { value: ids } })
}

// Registra os bancos de PLUGGY_ITEM_IDS que ainda não existem (e que o dono não desconectou).
// Devolve quantos entraram agora.
export async function registerEnvBanks(db: Db, refs: BankRef[] = parsePluggyItemIds()): Promise<number> {
  if (refs.length === 0) return 0
  const removed = new Set(await getRemoved(db))
  const wanted = refs.filter(r => !removed.has(r.itemId))
  if (wanted.length === 0) return 0
  const rows = await db
    .insert(bankItems)
    .values(wanted.map(r => ({ item_id: r.itemId, name: r.name })))
    .onConflictDoNothing()
    .returning({ item_id: bankItems.item_id })
  return rows.length
}

// Registro pedido pelo dono (widget de conexão): cria ou atualiza o nome e tira da lista de desconectados.
export async function registerBank(db: Db, ref: BankRef): Promise<void> {
  await db
    .insert(bankItems)
    .values({ item_id: ref.itemId, name: ref.name })
    .onConflictDoUpdate({ target: bankItems.item_id, set: { name: ref.name } })
  // o nome do banco mostrado nas contas acompanha
  await db.update(accounts).set({ bank_name: ref.name }).where(eq(accounts.item_id, ref.itemId))
  const removed = await getRemoved(db)
  if (removed.includes(ref.itemId)) await setRemoved(db, removed.filter(id => id !== ref.itemId))
}

export interface RemoveResult {
  name: string
  purged: number
}

// Desconecta: apaga o banco e as contas. Sem purge, os lançamentos importados ficam (sem conta).
// Com purge, os importados saem; lançamentos manuais que tinham sido unidos a um do banco
// ficam, só perdem o vínculo. Devolve null se o banco não existe.
export async function removeBank(db: Db, itemId: string, purge: boolean): Promise<RemoveResult | null> {
  return db.transaction(async tx => {
    const [bank] = await tx.select().from(bankItems).where(eq(bankItems.item_id, itemId))
    if (!bank) return null
    const accIds = (await tx.select({ id: accounts.id }).from(accounts).where(eq(accounts.item_id, itemId))).map(a => a.id)
    let purged = 0
    if (purge && accIds.length > 0) {
      // o que o plano já abateu das dívidas foi pago de verdade: fica como anotação, sem o lançamento
      const leaving = tx.select({ id: transactions.id }).from(transactions).where(and(inArray(transactions.account_id, accIds), eq(transactions.source, 'pluggy')))
      await tx.update(debtPayments).set({ auto: false }).where(inArray(debtPayments.transaction_id, leaving))
      const gone = await tx
        .delete(transactions)
        .where(and(inArray(transactions.account_id, accIds), eq(transactions.source, 'pluggy')))
        .returning({ id: transactions.id })
      purged = gone.length
      await tx
        .update(transactions)
        .set({ external_id: null, account_id: null })
        .where(and(inArray(transactions.account_id, accIds), isNotNull(transactions.external_id)))
    }
    await tx.delete(accounts).where(eq(accounts.item_id, itemId))
    await tx.delete(bankItems).where(eq(bankItems.item_id, itemId))
    const removed = await getRemoved(tx as unknown as Db)
    if (!removed.includes(itemId)) await setRemoved(tx as unknown as Db, [...removed, itemId])
    return { name: bank.name, purged }
  })
}
