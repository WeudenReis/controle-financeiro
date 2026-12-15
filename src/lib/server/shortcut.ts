// Compras registradas pelo Atalho do iPhone (automação da Carteira, quando ele aproxima o cartão).
// O Atalho não tem sessão: usa um código próprio, que só serve para registrar compra numa carteira.
// Guardamos apenas o hash do código; gerar outro ou desligar invalida o anterior.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { and, desc, eq, gte } from 'drizzle-orm'
import type { ShortcutInfo, Transaction } from '@/types/finance'
import { prettyBankText } from '@/lib/domain/bank-description'
import { todayBR } from '@/lib/domain/dates'
import { categoryFromMerchant } from '@/lib/domain/merchants'
import { normalizeDescription } from '@/lib/domain/normalize'
import { applyRules } from '@/lib/domain/rules'
import type { Db } from './db/client'
import { appMeta, transactions, wallets } from './db/schema'
import { listRules } from './repo/rules'
import { toTransaction } from './repo/transactions'

const KEY = 'shortcut'
// a automação do iPhone às vezes dispara duas vezes para a mesma compra
const DUPLICATE_MS = 60_000

interface Stored {
  hash: string
  wallet_id: string
  created_at: string
  // último aviso recebido, mesmo sem valor (é como ele testa a conexão)
  seen_at: string | null
  last: ShortcutInfo['last']
}

const sha = (s: string) => createHash('sha256').update(s).digest()

async function read(db: Db): Promise<Stored | null> {
  const [row] = await db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, KEY))
  const v = row?.value as Stored | null | undefined
  return v && typeof v === 'object' && typeof v.hash === 'string' ? v : null
}

async function write(db: Db, value: Stored): Promise<void> {
  await db.insert(appMeta).values({ key: KEY, value }).onConflictDoUpdate({ target: appMeta.key, set: { value } })
}

export async function getShortcutInfo(db: Db): Promise<ShortcutInfo | null> {
  const s = await read(db)
  return s ? { wallet_id: s.wallet_id, created_at: s.created_at, seen_at: s.seen_at, last: s.last } : null
}

export async function createShortcutCode(db: Db, walletId: string): Promise<string> {
  const code = `poupi-${randomBytes(24).toString('base64url')}`
  await write(db, { hash: sha(code).toString('hex'), wallet_id: walletId, created_at: new Date().toISOString(), seen_at: null, last: null })
  return code
}

export async function removeShortcut(db: Db): Promise<void> {
  await db.delete(appMeta).where(eq(appMeta.key, KEY))
}

async function authenticate(db: Db, code: string): Promise<Stored | null> {
  const s = await read(db)
  return s && timingSafeEqual(sha(code), Buffer.from(s.hash, 'hex')) ? s : null
}

export type PurchaseResult =
  | { status: 'denied' }
  // código certo, sem carteira (foi apagada)
  | { status: 'no-wallet' }
  // código certo e nenhum valor: teste de conexão, ou o iPhone não informou
  | { status: 'no-amount'; wallet: string; place: string }
  | { status: 'ok' | 'duplicate'; wallet: string; transaction: Transaction }

export async function registerPurchase(db: Db, input: { code: string; cents: number | null; place: string }, now: Date = new Date()): Promise<PurchaseResult> {
  const auth = await authenticate(db, input.code)
  if (!auth) return { status: 'denied' }
  return db.transaction(async tx => {
    const t = tx as unknown as Db
    // trava a carteira: dois disparos juntos não passam os dois pela conferência de repetido
    const [wallet] = await t.select().from(wallets).where(eq(wallets.id, auth.wallet_id)).for('update')
    if (!wallet) return { status: 'no-wallet' }
    const place = prettyBankText(input.place.trim()).slice(0, 120)
    if (input.cents === null) {
      await write(t, { ...auth, seen_at: now.toISOString() })
      return { status: 'no-amount', wallet: wallet.name, place }
    }
    const description = place || `Compra no ${wallet.name}`
    const [repeat] = await t
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.wallet_id, wallet.id),
          eq(transactions.type, 'despesa'),
          eq(transactions.amount_cents, input.cents),
          eq(transactions.description, description),
          gte(transactions.created_at, new Date(now.getTime() - DUPLICATE_MS)),
        ),
      )
      .limit(1)
    if (repeat) return { status: 'duplicate', wallet: wallet.name, transaction: toTransaction(repeat) }

    const [row] = await t
      .insert(transactions)
      .values({
        description,
        merchant: place || null,
        amount_cents: input.cents,
        type: 'despesa',
        category: await chooseCategory(t, description),
        date: todayBR(now),
        status: 'pago',
        nature: 'comum',
        source: 'manual',
        wallet_id: wallet.id,
      })
      .returning()
    await write(t, { ...auth, seen_at: now.toISOString(), last: { at: now.toISOString(), place: description, amount: input.cents / 100 } })
    return { status: 'ok', wallet: wallet.name, transaction: toTransaction(row) }
  })
}

// Regra do dono; depois a última vez no mesmo lugar; depois o nome do lugar; senão "Outros" (aparece em Organizar).
async function chooseCategory(db: Db, place: string): Promise<string> {
  const rule = applyRules({ description: place, merchant: place, type: 'despesa' }, await listRules(db))
  if (rule.category) return rule.category
  const key = normalizeDescription(place, place)
  const recent = await db.select().from(transactions).where(eq(transactions.type, 'despesa')).orderBy(desc(transactions.date), desc(transactions.created_at)).limit(1500)
  const same = recent.find(r => r.category !== 'Outros' && normalizeDescription(r.description, r.merchant) === key)
  return same?.category ?? categoryFromMerchant(place, 'despesa') ?? 'Outros'
}
