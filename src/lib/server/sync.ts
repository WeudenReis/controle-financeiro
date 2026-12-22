// Importação dos bancos (Pluggy) para o banco de dados.
// Uma "rodada" passa por todos os bancos registrados em bank_items: atualiza contas e saldos,
// busca só os lançamentos recentes de cada conta, classifica, aplica as regras do dono e grava.
// Cada rodada fica em sync_runs e, se algo mudou, vira UMA entrada no registro de atividade.
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, sql } from 'drizzle-orm'
import type { SyncSummary, Transaction, TransactionNature, TransactionStatus, TransactionType } from '@/types/finance'
import { cleanBankDescription, creditFundedOutflows, isOwnName, isOwnTransfer, type OwnerIdentity } from '@/lib/domain/bank-description'
import { isReadDue, READ_GRACE_MS, READ_INTERVAL_MS, READ_RETRY_MS } from '@/lib/domain/bank-reads'
import { diffDays, pluggyDateToBR, todayBR } from '@/lib/domain/dates'
import { toCents } from '@/lib/domain/money'
import { categoryFromDescription, classifyNature } from '@/lib/domain/nature'
import { mapPluggyCategory } from '@/lib/domain/pluggy-categories'
import { categoryFromMerchant, VAGUE_CATEGORIES } from '@/lib/domain/merchants'
import { normalizeDescription } from '@/lib/domain/normalize'
import { findManualMatch } from '@/lib/domain/reconcile'
import { applyRules } from '@/lib/domain/rules'
import { recordChange } from './changes'
import type { Db } from './db/client'
import { accounts, bankItems, syncRuns, transactions } from './db/schema'
import { HttpError, logText } from './http'
import {
  getCategoryMap,
  getInvested,
  getItem,
  hasPluggyCredentials,
  isReconnectionError,
  listAccounts,
  listTransactions,
  refreshItem,
  waitForItem,
  type PluggyAccount,
  type PluggyTransaction,
} from './pluggy'
import { recordPlanDebts } from './plan-debts'
import { getBankReads, registerEnvBanks, removeBank, saveBankReads, type BankRead } from './repo/banks'
import { listRules } from './repo/rules'
import { toTransaction } from './repo/transactions'

export type SyncTrigger = 'manual' | 'auto' | 'cron'

export interface RunSyncOptions {
  trigger: SyncTrigger
  // ignora o intervalo de 6 h
  force?: boolean
  // pede à Pluggy dados novos do banco antes de importar (mais lento)
  refresh?: boolean
  // importa só este banco
  itemId?: string
}

const MIN_INTERVAL_MS = 6 * 60 * 60 * 1000
// uma rodada "em andamento" com menos que isso bloqueia outra; mais velha é considerada morta
const LOCK_MS = 5 * 60 * 1000
const CHUNK = 500
// número qualquer, fixo, para o advisory lock do Postgres
const LOCK_KEY = 727_401

type TxInsert = typeof transactions.$inferInsert
type TxRow = typeof transactions.$inferSelect
type AccountRow = typeof accounts.$inferSelect
type BankRow = typeof bankItems.$inferSelect

function chunks<T>(list: T[], size = CHUNK): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

function emptySummary(skipped: boolean, now: Date): SyncSummary {
  return { skipped, imported: 0, updated: 0, removed: 0, reconciled: 0, reconnect: [], errors: [], finished_at: now.toISOString() }
}

// ── mapeamento Pluggy -> nosso modelo ───────────────────────────────────────

export interface MappedTransaction {
  external_id: string
  description: string
  amount_cents: number
  type: TransactionType
  date: string
  status: TransactionStatus
  category: string
  nature: TransactionNature
  merchant: string | null
  installment_number: number | null
  installment_total: number | null
}

// POSTED = pago; PENDING com data futura = agendado; PENDING até hoje = pendente
export function mapStatus(status: string | null | undefined, date: string, today: string): TransactionStatus {
  if (String(status || '').toUpperCase() !== 'PENDING') return 'pago'
  return date > today ? 'agendado' : 'pendente'
}

export interface MapContext {
  accountType: 'BANK' | 'CREDIT'
  hasCreditAccount: boolean
  creditBanks: string[]
  categoryMap: Map<string, string>
  rules: Parameters<typeof applyRules>[1]
  today: string
  owner: OwnerIdentity
}

// Devolve null quando o lançamento não serve (sem id ou valor zero).
export function mapPluggyTransaction(tx: PluggyTransaction, ctx: MapContext): MappedTransaction | null {
  if (!tx.id) return null
  const amount_cents = toCents(Math.abs(Number(tx.amount) || 0))
  if (amount_cents <= 0) return null
  const type: TransactionType = tx.type === 'DEBIT' ? 'despesa' : 'receita'
  const date = pluggyDateToBR(tx.date)
  const raw = (tx.description || tx.descriptionRaw || '').trim()
  const description = cleanBankDescription(raw).slice(0, 200) || 'Lançamento importado'
  const merchant = (tx.merchant?.name || tx.merchant?.businessName || '').trim().slice(0, 120) || null
  // 1º a categoria padrão do app que corresponde à da Pluggy; sem correspondência, a tradução
  // em português que a Pluggy dá; por último o texto original
  const translated = tx.categoryId ? ctx.categoryMap.get(String(tx.categoryId)) : undefined
  let category = categoryFromDescription(raw, type) || mapPluggyCategory(tx.category, type) || translated || (tx.category || '').trim() || 'Outros'
  // categoria vaga ("Pix", "Serviços"): o nome do lugar diz mais
  if (VAGUE_CATEGORIES.includes(category)) category = categoryFromMerchant(description, type) || category
  let nature = classifyNature({
    description: raw,
    type,
    accountType: ctx.accountType,
    pluggyCategory: tx.category ?? null,
    pluggyCategoryId: tx.categoryId ?? null,
    hasCreditAccount: ctx.hasCreditAccount,
    creditBanks: ctx.creditBanks,
  })
  if (nature === 'comum' && ctx.accountType === 'BANK' && isOwnTransfer(raw, ctx.owner)) nature = 'transferencia'
  if (nature === 'comum' && ctx.accountType === 'CREDIT' && isOwnName(raw, ctx.owner)) nature = 'transferencia'
  // a regra do dono (criada em "aplicar aos parecidos") vence a categoria do banco
  const rule = applyRules({ description, merchant, type }, ctx.rules)
  if (rule.category) category = rule.category
  if (rule.nature) nature = rule.nature
  const meta = tx.creditCardMetadata
  return {
    external_id: String(tx.id),
    description,
    amount_cents,
    type,
    date,
    status: mapStatus(tx.status, date, ctx.today),
    category,
    nature,
    merchant,
    installment_number: meta?.installmentNumber ?? null,
    installment_total: meta?.totalInstallments ?? null,
  }
}

// ── trava de concorrência ───────────────────────────────────────────────────

// Cria a linha "em andamento" se não houver outra viva. null = já tem rodada rodando.
async function acquireRun(db: Db, trigger: SyncTrigger, now: Date): Promise<string | null> {
  return db.transaction(async tx => {
    // no Postgres de verdade duas instâncias podem chegar juntas: o lock serializa a checagem
    await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KEY})`)
    const limit = new Date(now.getTime() - LOCK_MS)
    const alive = await tx
      .select({ id: syncRuns.id })
      .from(syncRuns)
      .where(and(isNull(syncRuns.finished_at), gte(syncRuns.started_at, limit)))
      .limit(1)
    if (alive.length > 0) return null
    // rodadas "em andamento" mais velhas que o limite morreram no meio: fecha com erro
    await tx
      .update(syncRuns)
      .set({ finished_at: now, error: 'Importação interrompida antes de terminar.' })
      .where(and(isNull(syncRuns.finished_at), lte(syncRuns.started_at, limit)))
    const [row] = await tx.insert(syncRuns).values({ trigger, started_at: now }).returning({ id: syncRuns.id })
    return row.id
  })
}

async function lastGoodRunAt(db: Db): Promise<Date | null> {
  const [row] = await db
    .select({ finished_at: syncRuns.finished_at })
    .from(syncRuns)
    .where(and(isNotNull(syncRuns.finished_at), isNull(syncRuns.error)))
    .orderBy(desc(syncRuns.finished_at))
    .limit(1)
  return row?.finished_at ?? null
}

// A Pluggy já leu algum banco de novo desde a última importação? Se a leitura atrasar, tenta a cada 10 min.
async function newReadWaiting(db: Db, now: Date): Promise<boolean> {
  const [reads, banks, [last]] = await Promise.all([
    getBankReads(db),
    db.select({ id: bankItems.item_id }).from(bankItems).where(eq(bankItems.status, 'ok')),
    db.select({ at: syncRuns.started_at }).from(syncRuns).orderBy(desc(syncRuns.started_at)).limit(1),
  ])
  return banks.some(b => {
    const next = reads[b.id]?.next_read_at
    if (!next || !isReadDue(next, now.getTime())) return false
    const triedAt = last?.at.getTime() ?? 0
    return triedAt < Date.parse(next) + READ_GRACE_MS || now.getTime() - triedAt >= READ_RETRY_MS
  })
}

// ── a rodada ────────────────────────────────────────────────────────────────

interface Counters {
  imported: number
  updated: number
  removed: number
  reconciled: number
  accountsChanged: boolean
  // conexões antigas que saíram porque o banco foi reconectado com outro id
  replacedItems?: Set<string>
}

interface Outcome extends Counters {
  reconnect: string[]
  errors: string[]
  okBanks: number
  // frases sobre bancos cujo estado mudou (ex.: "Itaú precisa ser reconectado")
  bankNotes: string[]
}

export async function runSync(db: Db, opts: RunSyncOptions): Promise<SyncSummary> {
  if (!hasPluggyCredentials()) {
    throw new HttpError(501, 'Credenciais da Pluggy ausentes. Preencha PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET e reinicie o servidor.')
  }
  const now = new Date()
  const registered = await registerEnvBanks(db)
  // banco recém-registrado nunca foi importado: não espera as 6 h
  const force = Boolean(opts.force) || registered > 0

  if (!force) {
    const last = await lastGoodRunAt(db)
    if (last && now.getTime() - last.getTime() < MIN_INTERVAL_MS && !(await newReadWaiting(db, now))) return emptySummary(true, now)
  }
  const runId = await acquireRun(db, opts.trigger, now)
  if (!runId) return emptySummary(true, now)

  let outcome: Outcome | null = null
  let fatal: string | null = null
  try {
    outcome = await importAll(db, opts, now)
    return await finish(db, runId, opts.trigger, outcome)
  } catch (err) {
    fatal = err instanceof Error ? err.message : 'Erro desconhecido na importação.'
    throw err
  } finally {
    // se algo inesperado derrubou a rodada, solta a trava e anota o erro
    if (fatal !== null) {
      await db
        .update(syncRuns)
        .set({ finished_at: new Date(), error: fatal.slice(0, 500) })
        .where(and(eq(syncRuns.id, runId), isNull(syncRuns.finished_at)))
        .catch(e => console.error('Falha ao fechar a rodada de importação:', e instanceof Error ? e.message : 'desconhecido'))
    }
  }
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

async function finish(db: Db, runId: string, trigger: SyncTrigger, o: Outcome): Promise<SyncSummary> {
  const finishedAt = new Date()
  // só é "rodada ruim" (e repete na próxima abertura do app) quando NENHUM banco funcionou
  const runError = o.errors.length > 0 && o.okBanks === 0 ? o.errors.join(' | ').slice(0, 500) : null
  await db
    .update(syncRuns)
    .set({ finished_at: finishedAt, imported: o.imported, updated: o.updated, removed: o.removed, reconciled: o.reconciled, error: runError })
    .where(eq(syncRuns.id, runId))

  const parts: string[] = []
  if (o.imported > 0) parts.push(plural(o.imported, 'lançamento novo', 'lançamentos novos'))
  if (o.updated > 0) parts.push(plural(o.updated, 'atualizado', 'atualizados'))
  if (o.removed > 0) parts.push(plural(o.removed, 'removido', 'removidos'))
  if (o.reconciled > 0) parts.push(plural(o.reconciled, 'unido a lançamento manual', 'unidos a lançamentos manuais'))
  if (o.accountsChanged) parts.push('contas e saldos atualizados')
  parts.push(...o.bankNotes)
  if (parts.length > 0) {
    await recordChange(db, {
      action: 'importou',
      entity: 'sync',
      entity_id: runId,
      summary: `Importação dos bancos: ${parts.join(', ')}`,
      device: trigger === 'manual' ? 'Importação manual' : 'Importação automática',
      data: { imported: o.imported, updated: o.updated, removed: o.removed, reconciled: o.reconciled },
    })
  }
  if (o.imported + o.updated + o.removed + o.reconciled > 0) await recordPlanDebts(db, 'Importação automática')
  return {
    skipped: false,
    imported: o.imported,
    updated: o.updated,
    removed: o.removed,
    reconciled: o.reconciled,
    reconnect: o.reconnect,
    errors: o.errors,
    finished_at: finishedAt.toISOString(),
  }
}

interface ReadyBank {
  bank: BankRow
  accounts: AccountRow[]
}

async function importAll(db: Db, opts: RunSyncOptions, now: Date): Promise<Outcome> {
  const banks = await db
    .select()
    .from(bankItems)
    .where(opts.itemId ? eq(bankItems.item_id, opts.itemId) : undefined)
    .orderBy(asc(bankItems.created_at), asc(bankItems.item_id))
  if (opts.itemId && banks.length === 0) throw new HttpError(404, 'Banco não encontrado.')

  const out: Outcome = { imported: 0, updated: 0, removed: 0, reconciled: 0, accountsChanged: false, reconnect: [], errors: [], okBanks: 0, bankNotes: [] }
  if (banks.length === 0) return out

  const [rules, categoryMap] = await Promise.all([listRules(db), getCategoryMap()])
  const today = todayBR(now)

  // Falha de um banco não derruba os outros
  const fail = async (bank: BankRow, err: unknown) => {
    const reconnect = isReconnectionError(err)
    const message = err instanceof Error ? err.message : 'Erro desconhecido.'
    const status = reconnect ? 'reconnect' : 'error'
    await db.update(bankItems).set({ status, last_error: message.slice(0, 500) }).where(eq(bankItems.item_id, bank.item_id))
    if (reconnect) out.reconnect.push(bank.name)
    else out.errors.push(`${bank.name}: ${message}`)
    if (bank.status !== status) out.bankNotes.push(reconnect ? `${bank.name} precisa ser reconectado` : `${bank.name} com erro na importação`)
  }

  // Fase 1: contas e saldos de todos os bancos (a classificação precisa saber se existe cartão)
  const ready: ReadyBank[] = []
  const owner: OwnerIdentity = { names: [], documents: [] }
  const reads: Record<string, BankRead> = {}
  for (const bank of banks) {
    if (out.replacedItems?.has(bank.item_id)) continue
    try {
      // Conexões do Meu Pluggy se atualizam sozinhas a cada 24 h e recusam o pedido de atualização
      if (opts.refresh && bank.connector_name !== 'MeuPluggy') {
        try {
          await refreshItem(bank.item_id)
        } catch (err) {
          // sem o refresh seguimos com o que a Pluggy já tem (a espera abaixo acusa reconexão)
          console.error('Pedido de atualização do banco falhou:', err instanceof Error ? err.message : 'desconhecido')
        }
      }
      const item = await waitForItem(bank.item_id)
      if (item.connectorName && item.connectorName !== bank.connector_name) {
        await db.update(bankItems).set({ connector_name: item.connectorName }).where(eq(bankItems.item_id, bank.item_id))
      }
      const list = await listAccounts(bank.item_id)
      if (item.readAt) {
        reads[bank.item_id] = { read_at: item.readAt, next_read_at: item.nextReadAt ?? new Date(Date.parse(item.readAt) + READ_INTERVAL_MS).toISOString() }
      }
      for (const a of list) {
        if (a.owner?.trim()) owner.names.push(a.owner.trim())
        if (a.taxNumber?.trim()) owner.documents.push(a.taxNumber.trim())
      }
      const accs = await syncAccounts(db, bank, list, out)
      ready.push({ bank, accounts: accs })
      // o guardado é um extra: se a Pluggy falhar aqui, a importação segue com o valor anterior
      try {
        const invested = await getInvested(bank.item_id)
        const cents = invested === null ? null : toCents(invested)
        if (cents !== bank.invested_cents) {
          await db.update(bankItems).set({ invested_cents: cents }).where(eq(bankItems.item_id, bank.item_id))
          out.accountsChanged = true
        }
      } catch (err) {
        console.error('Leitura do valor guardado falhou:', logText(err))
      }
      // se este banco adotou contas de outro já lido nesta rodada, o antigo sai da fila
      const mine = new Set(accs.map(a => a.id))
      for (let i = ready.length - 2; i >= 0; i--) if (ready[i].accounts.some(a => mine.has(a.id))) ready.splice(i, 1)
    } catch (err) {
      await fail(bank, err)
    }
  }
  if (ready.length === 0) return out
  // só a hora de quem teve o saldo gravado: é ela que diz o que o saldo já inclui
  await saveBankReads(db, reads)

  const cards = await db.select({ bank: accounts.bank_name }).from(accounts).where(eq(accounts.type, 'CREDIT'))
  const creditBanks = Array.from(new Set(cards.map(c => c.bank)))
  const hasCreditAccount = creditBanks.length > 0
  const pool: { manuals: Transaction[] | null } = { manuals: null }

  // Fase 2: lançamentos, conta por conta
  for (const { bank, accounts: accs } of ready) {
    try {
      for (const acc of accs) {
        const r = await importAccount(db, acc, {
          ctx: { accountType: acc.type, hasCreditAccount, creditBanks, categoryMap, rules, today, owner },
          pool,
        })
        out.imported += r.imported
        out.updated += r.updated
        out.removed += r.removed
        out.reconciled += r.reconciled
      }
      await db
        .update(bankItems)
        .set({ status: 'ok', last_sync_at: new Date(), last_error: null })
        .where(eq(bankItems.item_id, bank.item_id))
      out.okBanks++
      // voltou a funcionar, ou é a primeira importação deste banco: o app precisa saber
      if (bank.status !== 'ok') out.bankNotes.push(`${bank.name} voltou a importar`)
      else if (bank.last_sync_at === null) out.bankNotes.push(`${bank.name} conectado`)
    } catch (err) {
      await fail(bank, err)
    }
  }
  return out
}

// Grava contas novas ou alteradas (nome, saldo, limite). Devolve as linhas de TODAS as contas do banco.
function accountName(a: PluggyAccount): string {
  return (a.name || a.marketingName || 'Conta').trim().slice(0, 120)
}

async function syncAccounts(db: Db, bank: BankRow, list: PluggyAccount[], out: Counters): Promise<AccountRow[]> {
  if (list.length === 0) return []
  const existing = await db.select().from(accounts).where(inArray(accounts.external_id, list.map(a => String(a.id))))
  const byExt = new Map(existing.map(a => [a.external_id, a]))
  // Banco reconectado pode voltar com ids novos para as MESMAS contas. A conta antiga (mesmo tipo e
  // número) é adotada, e os lançamentos dela casam com os que chegarem. Sem isso, tudo entraria em dobro.
  const fresh = list.filter(a => !byExt.has(String(a.id)) && a.number)
  if (fresh.length > 0) {
    const others = await db.select().from(accounts).where(and(ne(accounts.item_id, bank.item_id), inArray(accounts.number, fresh.map(a => String(a.number)))))
    const left = new Set<string>()
    for (const a of fresh) {
      const type = a.type === 'CREDIT' ? 'CREDIT' : 'BANK'
      const old = others.find(x => x.number === a.number && x.type === type && x.subtype === (a.subtype ?? null) && (type === 'BANK' || x.name === accountName(a)))
      if (!old) continue
      await db.update(accounts).set({ external_id: String(a.id), item_id: bank.item_id }).where(eq(accounts.id, old.id))
      byExt.set(String(a.id), { ...old, external_id: String(a.id), item_id: bank.item_id })
      // pelo widget o nome chega como "MeuPluggy": continua valendo o nome que o banco já tinha
      if (bank.name !== old.bank_name) {
        bank.name = old.bank_name
        await db.update(bankItems).set({ name: old.bank_name }).where(eq(bankItems.item_id, bank.item_id))
      }
      left.add(old.item_id)
      out.accountsChanged = true
    }
    for (const itemId of Array.from(left)) {
      const rest = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.item_id, itemId)).limit(1)
      // a conexão antiga ficou sem conta nenhuma: sai, e não volta sozinha pela configuração
      if (rest.length === 0) {
        await removeBank(db, itemId, false)
        ;(out.replacedItems ??= new Set()).add(itemId)
      }
    }
  }
  const toWrite: (typeof accounts.$inferInsert)[] = []
  for (const a of list) {
    const wanted = {
      item_id: bank.item_id,
      external_id: String(a.id),
      bank_name: bank.name,
      name: accountName(a),
      type: a.type === 'CREDIT' ? ('CREDIT' as const) : ('BANK' as const),
      subtype: a.subtype ?? null,
      number: a.number ?? null,
      balance_cents: toCents(Number(a.balance) || 0),
      credit_limit_cents: a.creditData?.creditLimit == null ? null : toCents(Number(a.creditData.creditLimit) || 0),
    }
    const cur = byExt.get(wanted.external_id)
    const same =
      cur &&
      cur.item_id === wanted.item_id &&
      cur.bank_name === wanted.bank_name &&
      cur.name === wanted.name &&
      cur.type === wanted.type &&
      cur.subtype === wanted.subtype &&
      cur.number === wanted.number &&
      cur.balance_cents === wanted.balance_cents &&
      cur.credit_limit_cents === wanted.credit_limit_cents
    if (!same) toWrite.push({ ...wanted, updated_at: new Date() })
  }
  if (toWrite.length > 0) {
    out.accountsChanged = true
    await db
      .insert(accounts)
      .values(toWrite)
      .onConflictDoUpdate({
        target: accounts.external_id,
        set: {
          item_id: sql`excluded.item_id`,
          bank_name: sql`excluded.bank_name`,
          name: sql`excluded.name`,
          type: sql`excluded.type`,
          subtype: sql`excluded.subtype`,
          number: sql`excluded.number`,
          balance_cents: sql`excluded.balance_cents`,
          credit_limit_cents: sql`excluded.credit_limit_cents`,
          updated_at: sql`excluded.updated_at`,
        },
      })
  }
  return db.select().from(accounts).where(inArray(accounts.external_id, list.map(a => String(a.id))))
}

interface AccountImport {
  ctx: MapContext
  pool: { manuals: Transaction[] | null }
}

// Lançamento que o banco deixou de mandar e que pode ser o mesmo que chegou agora com outro id.
// A Pluggy apaga e recria lançamentos (a fatura fecha, o pendente efetiva, o banco é reconectado)
// sem ligar o id velho ao novo: o casamento é por tipo, valor, data próxima e texto.
const REKEY_DAYS = 5

function findRecreated(m: MappedTransaction, orphans: TxRow[]): TxRow | null {
  const key = normalizeDescription(m.description, m.merchant)
  let best: TxRow | null = null
  let bestScore = Infinity
  for (const o of orphans) {
    if (o.type !== m.type || o.amount_cents !== m.amount_cents) continue
    if ((o.installment_number ?? null) !== (m.installment_number ?? null)) continue
    const days = Math.abs(diffDays(o.date, m.date))
    if (days > REKEY_DAYS) continue
    const sameText = o.description === m.description || normalizeDescription(o.description, o.merchant) === key
    // o texto do manual é do dono, e o do pendente costuma mudar quando efetiva
    if (!sameText && o.source !== 'manual' && (o.status === 'pago' || days > 3)) continue
    const score = days + (sameText ? 0 : 10)
    if (score < bestScore) {
      best = o
      bestScore = score
    }
  }
  return best
}

// Busca tudo o que a Pluggy tem da conta (até 12 meses, páginas de 500): buscar só "os últimos dias"
// perde o lançamento que chega atrasado com data antiga, e a importação roda poucas vezes por dia.
async function importAccount(db: Db, acc: AccountRow, o: AccountImport): Promise<Omit<Counters, 'accountsChanged'>> {
  const raw = await listTransactions(acc.external_id)
  // o mesmo id pode vir duas vezes (páginas que se sobrepõem): vale o último
  const mapped = new Map<string, MappedTransaction>()
  for (const t of raw) {
    const m = mapPluggyTransaction(t, o.ctx)
    if (m) mapped.set(m.external_id, m)
  }
  if (o.ctx.accountType === 'BANK' && o.ctx.hasCreditAccount) {
    creditFundedOutflows(Array.from(mapped.values())).forEach(m => {
      if (m.nature === 'comum') m.nature = 'transferencia'
    })
  }
  // resposta vazia nunca apaga o que já temos
  if (mapped.size === 0) return { imported: 0, updated: 0, removed: 0, reconciled: 0 }

  // lançamentos que já temos, em lotes (nada de uma consulta por lançamento)
  const existing = new Map<string, TxRow>()
  for (const ids of chunks(Array.from(mapped.keys()))) {
    const rows = await db.select().from(transactions).where(inArray(transactions.external_id, ids))
    for (const r of rows) if (r.external_id) existing.set(r.external_id, r)
  }

  // data crescente: o mais antigo casa com o primeiro que chegar
  const ordered = Array.from(mapped.values()).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))

  // os que são desta conta, estão no período que a Pluggy devolveu e não vieram mais
  const known = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.account_id, acc.id), isNotNull(transactions.external_id), gte(transactions.date, ordered[0].date)))
  let orphans = known.filter(r => r.external_id && !mapped.has(r.external_id))

  const inserts: TxInsert[] = []
  const updates: { id: string; set: Partial<TxInsert> }[] = []
  const merges: { id: string; set: Partial<TxInsert> }[] = []
  const needsPool = ordered.some(m => !existing.has(m.external_id))
  if (needsPool && o.pool.manuals === null) {
    const rows = await db.select().from(transactions).where(and(eq(transactions.source, 'manual'), isNull(transactions.external_id), isNull(transactions.wallet_id)))
    o.pool.manuals = rows.map(toTransaction)
  }

  for (const m of ordered) {
    const ex = existing.get(m.external_id)
    if (ex) {
      const set = diffExisting(ex, m, acc.id)
      if (set) updates.push({ id: ex.id, set })
      continue
    }
    const recreated = findRecreated(m, orphans)
    if (recreated) {
      orphans = orphans.filter(x => x.id !== recreated.id)
      updates.push({ id: recreated.id, set: { ...diffExisting(recreated, m, acc.id), external_id: m.external_id, updated_at: new Date() } })
      continue
    }
    const manuals = o.pool.manuals ?? []
    const match = findManualMatch({ type: m.type, amount: m.amount_cents / 100, date: m.date, account_id: acc.id }, manuals)
    if (match) {
      o.pool.manuals = manuals.filter(x => x.id !== match.id)
      const set: Partial<TxInsert> = {
        external_id: m.external_id,
        account_id: acc.id,
        status: m.status,
        date: m.date,
        installment_number: m.installment_number,
        installment_total: m.installment_total,
        updated_at: new Date(),
      }
      // quem disse em que conta entrou já disse o que é (salário em dinheiro depositado não vira transferência)
      if (match.account_id) set.nature_locked = true
      else if (!match.nature_locked) set.nature = m.nature
      if (!match.merchant && m.merchant) set.merchant = m.merchant
      merges.push({ id: match.id, set })
      continue
    }
    inserts.push({
      description: m.description,
      amount_cents: m.amount_cents,
      type: m.type,
      category: m.category,
      date: m.date,
      status: m.status,
      nature: m.nature,
      source: 'pluggy',
      merchant: m.merchant,
      account_id: acc.id,
      external_id: m.external_id,
      installment_number: m.installment_number,
      installment_total: m.installment_total,
    })
  }

  // O que sobrou sumiu do banco de verdade. Se sumiu gente demais de uma vez, a resposta veio
  // incompleta: não apaga nada e tenta de novo na próxima rodada.
  const suspicious = orphans.length > 20 && orphans.length > known.length / 4
  if (suspicious) console.error(`Importação: ${orphans.length} de ${known.length} lançamentos sumiram de uma conta; nada foi apagado.`)
  const gone = suspicious ? [] : orphans.filter(r => r.source === 'pluggy').map(r => r.id)
  // o manual é do dono: só perde o vínculo com o banco
  const unlink = suspicious ? [] : orphans.filter(r => r.source === 'manual').map(r => r.id)

  return db.transaction(async tx => {
    const t = tx as unknown as Db
    let imported = 0
    for (const part of chunks(inserts)) {
      const rows = await t.insert(transactions).values(part).onConflictDoNothing().returning({ id: transactions.id })
      imported += rows.length
    }
    for (const u of updates) await t.update(transactions).set(u.set).where(eq(transactions.id, u.id))
    for (const u of merges) await t.update(transactions).set(u.set).where(eq(transactions.id, u.id))
    for (const part of chunks(gone)) await t.delete(transactions).where(inArray(transactions.id, part))
    for (const part of chunks(unlink)) {
      await t.update(transactions).set({ external_id: null, account_id: null, status: 'pago', updated_at: new Date() }).where(inArray(transactions.id, part))
    }
    return { imported, updated: updates.length, removed: gone.length, reconciled: merges.length }
  })
}

// O que muda num lançamento que já existe. null = nada mudou.
// Categoria e natureza escolhidas pelo dono (travadas) nunca mudam; o texto e a categoria de um
// lançamento manual unido ao do banco continuam sendo os do dono.
function diffExisting(ex: TxRow, m: MappedTransaction, accountId: string): Partial<TxInsert> | null {
  const set: Partial<TxInsert> = {}
  const own = ex.source === 'manual'
  if (!own && ex.description !== m.description) set.description = m.description
  if (ex.amount_cents !== m.amount_cents) set.amount_cents = m.amount_cents
  if (ex.type !== m.type) set.type = m.type
  if (ex.date !== m.date) set.date = m.date
  if (ex.status !== m.status) set.status = m.status
  if (!own && ex.merchant !== m.merchant) set.merchant = m.merchant
  if (ex.installment_number !== m.installment_number) set.installment_number = m.installment_number
  if (ex.installment_total !== m.installment_total) set.installment_total = m.installment_total
  if (ex.account_id !== accountId) set.account_id = accountId
  if (!ex.nature_locked && ex.nature !== m.nature) set.nature = m.nature
  // O banco costuma categorizar só depois que o lançamento é efetivado: aproveita nesse momento
  // ou quando estava no "Outros" de reserva. Fora isso a categoria gravada fica (renomear
  // categoria não pode ser desfeito pela importação).
  const categorize = !ex.category_locked && !own && ex.category !== m.category
  // Também melhora o que estava numa categoria vaga, quando agora há uma melhor (nome reconhecido ou regra).
  const better = VAGUE_CATEGORIES.includes(ex.category) && !VAGUE_CATEGORIES.includes(m.category)
  if (categorize && (better || ex.category === 'Outros' || (ex.status !== 'pago' && m.status === 'pago'))) set.category = m.category
  if (Object.keys(set).length === 0) return null
  set.updated_at = new Date()
  return set
}
