import { desc, isNotNull } from 'drizzle-orm'
import type { Account, BankItem, Snapshot } from '@/types/finance'
import { fromCents } from '@/lib/domain/money'
import type { Db } from '../db/client'
import { accounts, bankItems, syncRuns } from '../db/schema'
import { getRev } from '../changes'
import { getRealtimeConfig } from '../realtime'
import { listBoards } from './boards'
import { getBankReads } from './banks'
import { listBudgets } from './budgets'
import { listCategories } from './categories'
import { listDebts } from './debts'
import { listGoals } from './goals'
import { getPlan } from './plan'
import { listRecurrenceOverrides } from './recurrences'
import { listRules } from './rules'
import { getSettings, getVault } from './settings'
import { listRecentTransactions } from './transactions'
import { listWallets } from './wallets'

export async function listAccounts(db: Db): Promise<Account[]> {
  const rows = await db.select().from(accounts).orderBy(accounts.bank_name, accounts.name)
  return rows.map(r => ({
    id: r.id,
    item_id: r.item_id,
    external_id: r.external_id,
    bank_name: r.bank_name,
    name: r.name,
    type: r.type,
    subtype: r.subtype,
    number: r.number,
    balance: fromCents(r.balance_cents),
    credit_limit: r.credit_limit_cents === null ? null : fromCents(r.credit_limit_cents),
    updated_at: r.updated_at.toISOString(),
  }))
}

export async function listBanks(db: Db): Promise<BankItem[]> {
  const [rows, reads] = await Promise.all([db.select().from(bankItems).orderBy(bankItems.created_at), getBankReads(db)])
  return rows.map(r => ({
    item_id: r.item_id,
    name: r.name,
    connector_name: r.connector_name,
    status: r.status,
    last_sync_at: r.last_sync_at ? r.last_sync_at.toISOString() : null,
    read_at: reads[r.item_id]?.read_at ?? null,
    next_read_at: reads[r.item_id]?.next_read_at ?? null,
    last_error: r.last_error,
    invested: r.invested_cents === null ? null : fromCents(r.invested_cents),
    created_at: r.created_at.toISOString(),
  }))
}

// fim da última importação boa (terminou e sem erro)
export async function lastSyncAt(db: Db): Promise<string | null> {
  const rows = await db
    .select({ finished_at: syncRuns.finished_at, error: syncRuns.error })
    .from(syncRuns)
    .where(isNotNull(syncRuns.finished_at))
    .orderBy(desc(syncRuns.finished_at))
  const ok = rows.find(r => !r.error && r.finished_at)
  return ok?.finished_at ? ok.finished_at.toISOString() : null
}

export function isPluggyConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean((env.PLUGGY_CLIENT_ID || '').trim() && (env.PLUGGY_CLIENT_SECRET || '').trim())
}

export async function buildSnapshot(db: Db): Promise<Snapshot> {
  // Antes de tudo o mais: quem grava muda o dado e só depois sobe o rev. Lendo o rev primeiro, o pior caso é
  // a tela recarregar à toa; lendo junto, ela podia receber dado velho com rev novo e achar que estava em dia.
  const rev = await getRev(db)
  const [transactions, accs, wallets, banks, categories, rules, overrides, goals, debts, plan, budgets, settings, vault, boards, last] = await Promise.all([
    listRecentTransactions(db),
    listAccounts(db),
    listWallets(db),
    listBanks(db),
    listCategories(db),
    listRules(db),
    listRecurrenceOverrides(db),
    listGoals(db),
    listDebts(db),
    getPlan(db),
    listBudgets(db),
    getSettings(db),
    getVault(db),
    listBoards(db),
    lastSyncAt(db),
  ])
  return {
    transactions,
    accounts: accs,
    wallets,
    banks,
    categories,
    rules,
    recurrence_overrides: overrides,
    goals,
    debts,
    plan,
    budgets,
    settings,
    vault,
    boards,
    last_sync_at: last,
    pluggy_configured: isPluggyConfigured(),
    rev,
    realtime: getRealtimeConfig(),
    server_time: new Date().toISOString(),
  }
}
