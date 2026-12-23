'use client'

// Estado do app: um snapshot (GET /api/snapshot) em SWR, com contas derivadas memorizadas e ações
// com atualização otimista. Toda tela lê daqui; nenhuma conta de análise é refeita na tela.
import { useMemo } from 'react'
import useSWR, { mutate as globalMutate } from 'swr'
import type {
  Account,
  Board,
  BoardCard,
  BoardColumn,
  Budget,
  Category,
  Debt,
  DebtInput,
  DebtPayment,
  Goal,
  PlanItem,
  PlanItemInput,
  PlanLink,
  PlanMark,
  GoalContribution,
  GoalInput,
  Settings,
  Snapshot,
  Transaction,
  TransactionInput,
  Wallet,
  TransactionNature,
  TransactionPatch,
  TransactionType,
} from '@/types/finance'
import { isPersonTransfer, sameParty } from '@/lib/domain/merchants'
import { normalizeDescription } from '@/lib/domain/normalize'
import { monthKey, todayBR } from '@/lib/domain/dates'
import { buildInsights } from '@/lib/domain/insights'
import { dailySpend, type Daily } from '@/lib/domain/daily'
import { goalProgress } from '@/lib/domain/goals'
import { planMonth, type PlanInput, type PlanMonth } from '@/lib/domain/plan'
import { detectRecurrences, recurringTransactionIds, upcoming as upcomingOf } from '@/lib/domain/recurrence'
import { cardIds, monthHistory, monthSummary, savingsCapacity } from '@/lib/domain/summary'
import type { GoalProgress, Insight, MonthPoint, MonthSummary, Recurrence, UpcomingCharge } from '@/lib/domain/types'
import { toast } from '@/components/ui/toast'
import { useDiscreet } from './discreet'
import { api, ApiError, type CardInput, type CardPatch, type GoalPatch, type WalletCheckin } from './api'

export const SNAPSHOT_KEY = '/api/snapshot'

// ───────────── contas derivadas, uma vez por snapshot ─────────────

interface Derived {
  today: string
  covered: boolean
  month: string
  recurrences: Recurrence[]
  recurringIds: Set<string>
  history: MonthPoint[]
  capacity: number
  insights: Insight[]
  historyFor: (months: number, endMonth?: string) => MonthPoint[]
  insightsFor: (month: string) => Insight[]
  summary: (month: string) => MonthSummary
  upcoming: (days: number) => UpcomingCharge[]
  goalProgress: (goal: Goal) => GoalProgress
  planInput: PlanInput
  planMonth: (month: string) => PlanMonth
  // quanto dá para gastar hoje; null sem recebimento no plano
  daily: Daily | null
}

const derivedCache = new WeakMap<Snapshot, Derived>()

function derive(snap: Snapshot, covered: boolean): Derived {
  const today = todayBR()
  const hit = derivedCache.get(snap)
  // os textos prontos (dicas) levam o valor escrito: cobrir ou mostrar refaz
  if (hit && hit.today === today && hit.covered === covered) return hit

  const txs = snap.transactions
  const recurrences = detectRecurrences(txs, snap.recurrence_overrides, today)
  const recurringIds = recurringTransactionIds(recurrences)
  const month = monthKey(today)
  const cards = cardIds(snap.accounts)
  const capacity = savingsCapacity(txs, today, 3, cards)
  const summaries = new Map<string, MonthSummary>()
  const upcomings = new Map<number, UpcomingCharge[]>()
  const progress = new Map<string, GoalProgress>()
  const histories = new Map<string, MonthPoint[]>()
  const monthInsights = new Map<string, Insight[]>()
  const plans = new Map<string, PlanMonth>()
  const planInput: PlanInput = { plan: snap.plan, txs, debts: snap.debts, cards, today, vault: snap.vault }
  let daily: Daily | null | undefined

  const d: Derived = {
    today,
    covered,
    month,
    recurrences,
    recurringIds,
    history: monthHistory(txs, month, 6, cards),
    capacity,
    insights: buildInsights({ txs, recurrences, goals: snap.goals, month, today, cards }),
    historyFor(months, endMonth = month) {
      const k = `${endMonth}|${months}`
      let h = histories.get(k)
      if (!h) {
        h = monthHistory(txs, endMonth, months, cards)
        histories.set(k, h)
      }
      return h
    },
    insightsFor(m) {
      let i = monthInsights.get(m)
      if (!i) {
        i = buildInsights({ txs, recurrences, goals: snap.goals, month: m, today, cards })
        monthInsights.set(m, i)
      }
      return i
    },
    summary(m) {
      let s = summaries.get(m)
      if (!s) {
        s = monthSummary(txs, m, recurringIds, today, cards)
        summaries.set(m, s)
      }
      return s
    },
    upcoming(days) {
      let u = upcomings.get(days)
      if (!u) {
        u = upcomingOf(recurrences, today, days)
        upcomings.set(days, u)
      }
      return u
    },
    planInput,
    planMonth(m) {
      let p = plans.get(m)
      if (!p) {
        p = planMonth(planInput, m)
        plans.set(m, p)
      }
      return p
    },
    get daily() {
      if (daily === undefined) daily = dailySpend({ accounts: snap.accounts, banks: snap.banks, plan: planInput, planOf: d.planMonth })
      return daily
    },
    goalProgress(goal) {
      let p = progress.get(goal.id)
      if (!p) {
        p = goalProgress(goal, capacity, today)
        progress.set(goal.id, p)
      }
      return p
    },
  }
  derivedCache.set(snap, d)
  return d
}

// ───────────── escrita otimista ─────────────

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message
  return e instanceof Error ? e.message : 'Algo deu errado. Tente de novo.'
}

interface Run<R> {
  optimistic?: (s: Snapshot) => Snapshot
  request: () => Promise<R>
  // troca o dado provisório pelo que o servidor devolveu
  commit?: (s: Snapshot, r: R) => Snapshot
}

function needSnapshot(s: Snapshot | undefined): Snapshot {
  if (!s) throw new Error('Os dados ainda estão carregando. Tente de novo em instantes.')
  return s
}

async function run<R>({ optimistic, request, commit }: Run<R>): Promise<R> {
  let result: R | undefined
  try {
    await globalMutate<Snapshot>(
      SNAPSHOT_KEY,
      async (current) => {
        const cur = needSnapshot(current)
        result = await request()
        // sem `commit`, mantém o resultado otimista (devolver `cur` traria de volta o estado antigo por um instante)
        return commit ? commit(cur, result) : optimistic ? optimistic(cur) : cur
      },
      {
        optimisticData: optimistic ? (current) => optimistic(needSnapshot(current)) : undefined,
        rollbackOnError: true,
        populateCache: true,
        revalidate: true,
      },
    )
  } catch (e) {
    toast.error(errorMessage(e))
    throw e
  }
  return result as R
}

let tmpSeq = 0
const tmpId = () => `tmp-${Date.now().toString(36)}-${tmpSeq++}`
// Ainda não salvo: o id vai mudar quando o servidor responder, então nada pode ser aberto por ele.
export const isSaving = (id: string) => id.startsWith('tmp-')
const nowIso = () => new Date().toISOString()

const mapPlan = (s: Snapshot, f: (p: Snapshot['plan']) => Snapshot['plan']): Snapshot => ({ ...s, plan: f(s.plan) })

const mapTx = (s: Snapshot, id: string, f: (t: Transaction) => Transaction): Snapshot => ({
  ...s,
  transactions: s.transactions.map((t) => (t.id === id ? f(t) : t)),
})

// Saldo da carteira é calculado no servidor (saldo inicial + entradas - saídas). Na tela, a mesma conta
// para a diferença entre dois estados dos lançamentos, assim o saldo acompanha a escrita otimista.
function walletEffects(txs: Transaction[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const t of txs) {
    if (!t.wallet_id || t.status === 'agendado') continue
    m.set(t.wallet_id, (m.get(t.wallet_id) ?? 0) + (t.type === 'receita' ? t.amount : -t.amount))
  }
  return m
}

function syncWallets(prev: Snapshot, next: Snapshot): Snapshot {
  if (!next.wallets.length || prev.transactions === next.transactions) return next
  const before = walletEffects(prev.transactions)
  const after = walletEffects(next.transactions)
  return {
    ...next,
    wallets: next.wallets.map((w) => {
      const d = (after.get(w.id) ?? 0) - (before.get(w.id) ?? 0)
      return d === 0 ? w : { ...w, balance: Math.round((w.balance + d) * 100) / 100 }
    }),
  }
}

const mapBoards = (s: Snapshot, f: (b: Board) => Board): Snapshot => ({ ...s, boards: s.boards.map(f) })

function sortCards(cards: BoardCard[]): BoardCard[] {
  return [...cards].sort((a, b) => a.position - b.position)
}

// ───────────── ações (estáveis: não dependem de render) ─────────────

export const snapshotActions = {
  addTransaction(input: TransactionInput) {
    const id = tmpId()
    return run<Transaction>({
      optimistic: (s) => syncWallets(s, {
        ...s,
        transactions: [
          {
            id,
            description: input.description,
            amount: input.amount,
            type: input.type,
            category: input.category,
            date: input.date,
            status: input.status ?? 'pago',
            nature: 'comum',
            source: 'manual',
            notes: input.notes ?? null,
            merchant: null,
            account_id: input.account_id ?? null,
            wallet_id: input.wallet_id ?? null,
            external_id: null,
            installment_number: null,
            installment_total: null,
            category_locked: false,
            nature_locked: false,
            is_recurring: input.is_recurring ?? false,
            created_at: nowIso(),
            updated_at: nowIso(),
          },
          ...s.transactions,
        ],
      }),
      request: () => api.transactions.create(input),
      commit: (s, tx) => syncWallets(s, { ...s, transactions: [tx, ...s.transactions.filter((t) => t.id !== id)] }),
    })
  },

  updateTransaction(id: string, patch: TransactionPatch) {
    return run<Transaction>({
      optimistic: (s) =>
        syncWallets(
          s,
          mapTx(s, id, (t) => ({
            ...t,
            ...patch,
            category_locked: patch.category !== undefined ? true : t.category_locked,
            nature_locked: patch.nature !== undefined ? true : t.nature_locked,
            updated_at: nowIso(),
          })),
        ),
      request: () => api.transactions.update(id, patch),
      commit: (s, tx) => syncWallets(s, mapTx(s, id, () => tx)),
    })
  },

  deleteTransaction(id: string) {
    return run({
      optimistic: (s) => syncWallets(s, { ...s, transactions: s.transactions.filter((t) => t.id !== id) }),
      request: () => api.transactions.remove(id),
      commit: (s) => syncWallets(s, { ...s, transactions: s.transactions.filter((t) => t.id !== id) }),
    })
  },

  // Troca categoria e/ou natureza; com apply_to_similar o servidor aplica aos parecidos e o snapshot recarrega.
  categorize(id: string, input: { category?: string; nature?: TransactionNature; apply_to_similar: boolean }) {
    return run({
      optimistic: (s) => {
        const target = s.transactions.find((t) => t.id === id)
        if (!target) return s
        const key = normalizeDescription(target.description, target.merchant)
        const person = isPersonTransfer(target.description)
        return {
          ...s,
          transactions: s.transactions.map((t) => {
            if (t.id === id) {
              return {
                ...t,
                category: input.category ?? t.category,
                nature: input.nature ?? t.nature,
                category_locked: input.category !== undefined ? true : t.category_locked,
                nature_locked: input.nature !== undefined ? true : t.nature_locked,
              }
            }
            if (!input.apply_to_similar || t.type !== target.type) return t
            const k = normalizeDescription(t.description, t.merchant)
            if (k !== key && !(person && isPersonTransfer(t.description) && sameParty(k, key))) return t
            return { ...t, category: input.category && !t.category_locked ? input.category : t.category, nature: input.nature && !t.nature_locked ? input.nature : t.nature }
          }),
          // a regra nova já vale para a lista do que falta organizar
          rules: input.apply_to_similar
            ? [...s.rules.filter((r) => !(r.key === key && r.type === target.type)), { id: tmpId(), key, type: target.type, category: input.category ?? null, nature: input.nature ?? null, created_at: nowIso() }]
            : s.rules,
        }
      },
      request: () => api.transactions.categorize(id, input),
    })
  },

  // decision null = apaga a decisão do dono (volta à detecção automática)
  setRecurrence(input: { key: string; decision: 'sim' | 'nao' | null; label?: string | null }) {
    // sem `commit` a tela voltava ao estado antigo até a revalidação chegar: a mesma troca vale nos dois momentos
    const apply = (s: Snapshot): Snapshot => ({
      ...s,
      recurrence_overrides: [
        ...s.recurrence_overrides.filter((o) => o.key !== input.key),
        ...(input.decision ? [{ key: input.key, decision: input.decision, label: input.label ?? null }] : []),
      ],
    })
    return run({
      optimistic: apply,
      request: () => api.recurrences.set(input),
      commit: (s) => apply(s),
    })
  },

  saveSettings(settings: Settings) {
    return run({
      optimistic: (s) => ({ ...s, settings }),
      request: () => api.settings.save(settings),
      commit: (s, saved) => ({ ...s, settings: saved }),
    })
  },

  closeVault(closed: boolean) {
    return run({
      optimistic: (s) => ({ ...s, vault: { ...s.vault, since: closed ? todayBR() : null } }),
      request: () => api.vault.close(closed),
      commit: (s, vault) => ({ ...s, vault }),
    })
  },

  markWithdrawal(id: string, meant: boolean) {
    return run({
      optimistic: (s) => ({ ...s, vault: { ...s.vault, ok: meant ? [...s.vault.ok, id] : s.vault.ok.filter((x) => x !== id) } }),
      request: () => api.vault.mark(id, meant),
      commit: (s, vault) => ({ ...s, vault }),
    })
  },

  addCategory(input: { name: string; type: TransactionType; icon?: string }) {
    const id = tmpId()
    return run<Category>({
      optimistic: (s) => ({ ...s, categories: [...s.categories, { id, name: input.name, type: input.type, icon: input.icon ?? 'DotsThreeCircle', is_default: false }] }),
      request: () => api.categories.create(input),
      commit: (s, c) => ({ ...s, categories: s.categories.map((x) => (x.id === id ? c : x)) }),
    })
  },

  updateCategory(id: string, patch: { name?: string; icon?: string }) {
    // o servidor renomeia a categoria nos lançamentos do mesmo tipo e leva o limite junto
    const rename = (s: Snapshot, c: Partial<Category>): Snapshot => {
      const old = s.categories.find((x) => x.id === id)
      const renamed = !!old && !!c.name && c.name !== old.name
      return {
        ...s,
        categories: s.categories.map((x) => (x.id === id ? { ...x, ...c } : x)),
        transactions: renamed ? s.transactions.map((t) => (t.type === old.type && t.category === old.name ? { ...t, category: c.name as string } : t)) : s.transactions,
        budgets: renamed && old.type === 'despesa' ? s.budgets.map((b) => (b.category === old.name ? { ...b, category: c.name as string } : b)) : s.budgets,
      }
    }
    return run<Category>({
      optimistic: (s) => rename(s, patch),
      request: () => api.categories.update(id, patch),
      commit: (s, c) => rename(s, c),
    })
  },

  deleteCategory(id: string) {
    return run({
      optimistic: (s) => ({ ...s, categories: s.categories.filter((c) => c.id !== id) }),
      request: () => api.categories.remove(id),
    })
  },

  // limit 0 apaga o limite
  setBudget(category: string, limit: number) {
    return run({
      optimistic: (s) => ({
        ...s,
        budgets: [...s.budgets.filter((b) => b.category !== category), ...(limit > 0 ? ([{ category, limit }] as Budget[]) : [])],
      }),
      request: () => api.budgets.set(category, limit),
    })
  },

  addWallet(input: { name: string; balance: number }) {
    const id = tmpId()
    return run<Wallet>({
      optimistic: (s) => ({ ...s, wallets: [...s.wallets, { id, name: input.name, balance: input.balance, created_at: nowIso() }] }),
      request: () => api.wallets.create(input),
      commit: (s, w) => ({ ...s, wallets: [...s.wallets.filter((x) => x.id !== id), w] }),
    })
  },

  // informar `balance` corrige o saldo de agora sem registrar gasto
  updateWallet(id: string, patch: { name?: string; balance?: number }) {
    return run<Wallet>({
      optimistic: (s) => ({ ...s, wallets: s.wallets.map((w) => (w.id === id ? { ...w, ...patch } : w)) }),
      request: () => api.wallets.update(id, patch),
      commit: (s, w) => ({ ...s, wallets: s.wallets.map((x) => (x.id === id ? w : x)) }),
    })
  },

  // os lançamentos ficam; só perdem o vínculo com a carteira
  deleteWallet(id: string) {
    const unlink = (s: Snapshot): Snapshot => ({
      ...s,
      wallets: s.wallets.filter((w) => w.id !== id),
      transactions: s.transactions.map((t) => (t.wallet_id === id ? { ...t, wallet_id: null } : t)),
    })
    return run({ optimistic: unlink, request: () => api.wallets.remove(id), commit: (s) => unlink(s) })
  },

  // "Quanto entrou e quanto tem agora?": o servidor registra as entradas e a diferença como gasto
  checkinWallet(id: string, input: WalletCheckin) {
    return run<{ wallet: Wallet; transactions: Transaction[] }>({
      optimistic: (s) => ({ ...s, wallets: s.wallets.map((w) => (w.id === id ? { ...w, balance: input.balance } : w)) }),
      request: () => api.wallets.checkin(id, input),
      commit: (s, r) => ({
        ...s,
        wallets: s.wallets.map((w) => (w.id === id ? r.wallet : w)),
        transactions: [...r.transactions, ...s.transactions],
      }),
    })
  },

  addGoal(input: GoalInput) {
    const id = tmpId()
    return run<Goal>({
      optimistic: (s) => ({
        ...s,
        goals: [...s.goals, { id, name: input.name, target: input.target, deadline: input.deadline ?? null, icon: input.icon ?? 'Target', created_at: nowIso(), archived_at: null, contributions: [] }],
      }),
      request: () => api.goals.create(input),
      commit: (s, g) => ({ ...s, goals: s.goals.map((x) => (x.id === id ? g : x)) }),
    })
  },

  updateGoal(id: string, patch: GoalPatch) {
    return run<Goal>({
      optimistic: (s) => ({
        ...s,
        goals: s.goals.map((g) =>
          g.id === id
            ? {
                ...g,
                name: patch.name ?? g.name,
                target: patch.target ?? g.target,
                deadline: patch.deadline !== undefined ? patch.deadline : g.deadline,
                icon: patch.icon ?? g.icon,
                archived_at: patch.archived === undefined ? g.archived_at : patch.archived ? nowIso() : null,
              }
            : g,
        ),
      }),
      request: () => api.goals.update(id, patch),
      commit: (s, g) => ({ ...s, goals: s.goals.map((x) => (x.id === id ? g : x)) }),
    })
  },

  deleteGoal(id: string) {
    return run({
      optimistic: (s) => ({ ...s, goals: s.goals.filter((g) => g.id !== id) }),
      request: () => api.goals.remove(id),
    })
  },

  // amount negativo = retirar da meta
  addContribution(goalId: string, input: { amount: number; date?: string; note?: string | null }) {
    const id = tmpId()
    return run<GoalContribution>({
      optimistic: (s) => ({
        ...s,
        goals: s.goals.map((g) =>
          g.id === goalId ? { ...g, contributions: [...g.contributions, { id, goal_id: goalId, amount: input.amount, date: input.date ?? todayBR(), note: input.note ?? null }] } : g,
        ),
      }),
      request: () => api.goals.addContribution(goalId, input),
      commit: (s, c) => ({ ...s, goals: s.goals.map((g) => (g.id === goalId ? { ...g, contributions: g.contributions.map((x) => (x.id === id ? c : x)) } : g)) }),
    })
  },

  removeContribution(goalId: string, contributionId: string) {
    return run({
      optimistic: (s) => ({ ...s, goals: s.goals.map((g) => (g.id === goalId ? { ...g, contributions: g.contributions.filter((c) => c.id !== contributionId) } : g)) }),
      request: () => api.goals.removeContribution(goalId, contributionId),
    })
  },

  // ── dívidas ──
  addDebt(input: DebtInput) {
    const id = tmpId()
    return run<Debt>({
      optimistic: (s) => ({ ...s, debts: [...s.debts, { id, name: input.name, total: input.total, monthly: input.monthly ?? null, note: input.note ?? null, created_at: nowIso(), payments: [] }] }),
      request: () => api.debts.create(input),
      commit: (s, d) => ({ ...s, debts: s.debts.map((x) => (x.id === id ? d : x)) }),
    })
  },

  updateDebt(id: string, patch: Partial<DebtInput>) {
    return run<Debt>({
      optimistic: (s) => ({ ...s, debts: s.debts.map((d) => (d.id === id ? { ...d, ...patch } : d)) }),
      request: () => api.debts.update(id, patch),
      commit: (s, d) => ({ ...s, debts: s.debts.map((x) => (x.id === id ? d : x)) }),
    })
  },

  deleteDebt(id: string) {
    return run({
      optimistic: (s) => ({ ...s, debts: s.debts.filter((d) => d.id !== id) }),
      request: () => api.debts.remove(id),
    })
  },

  addDebtPayment(debtId: string, input: { amount: number; date?: string; note?: string | null }) {
    const id = tmpId()
    const edit = (s: Snapshot, change: (p: DebtPayment[]) => DebtPayment[]): Snapshot => ({ ...s, debts: s.debts.map((d) => (d.id === debtId ? { ...d, payments: change(d.payments) } : d)) })
    return run<DebtPayment>({
      optimistic: (s) => edit(s, (p) => [...p, { id, debt_id: debtId, amount: input.amount, date: input.date ?? todayBR(), note: input.note ?? null, transaction_id: null }]),
      request: () => api.debts.addPayment(debtId, input),
      commit: (s, c) => edit(s, (p) => p.map((x) => (x.id === id ? c : x))),
    })
  },

  removeDebtPayment(debtId: string, paymentId: string) {
    return run({
      optimistic: (s) => ({ ...s, debts: s.debts.map((d) => (d.id === debtId ? { ...d, payments: d.payments.filter((p) => p.id !== paymentId) } : d)) }),
      request: () => api.debts.removePayment(debtId, paymentId),
    })
  },

  // ── plano do mês ──
  addPlanItem(input: PlanItemInput) {
    const id = tmpId()
    const item: PlanItem = { match: [], match_amount: null, varies: false, from_month: monthKey(todayBR()), until_month: null, debt_id: null, ...input, id }
    return run<PlanItem>({
      optimistic: (s) => mapPlan(s, (p) => ({ ...p, items: [...p.items, item] })),
      request: () => api.plan.createItem(input),
      commit: (s, r) => mapPlan(s, (p) => ({ ...p, items: p.items.map((x) => (x.id === id ? r : x)) })),
    })
  },

  updatePlanItem(id: string, patch: Partial<PlanItemInput>) {
    return run<PlanItem>({
      optimistic: (s) => mapPlan(s, (p) => ({ ...p, items: p.items.map((x) => (x.id === id ? { ...x, ...patch } : x)) })),
      request: () => api.plan.updateItem(id, patch),
      commit: (s, r) => mapPlan(s, (p) => ({ ...p, items: p.items.map((x) => (x.id === id ? r : x)) })),
    })
  },

  deletePlanItem(id: string) {
    return run({
      optimistic: (s) => mapPlan(s, (p) => ({ ...p, items: p.items.filter((x) => x.id !== id) })),
      request: () => api.plan.removeItem(id),
    })
  },

  // state null = tira a marcação
  markPlan(mark: Omit<PlanMark, 'state'> & { state: PlanMark['state'] | null }) {
    return run({
      optimistic: (s) =>
        mapPlan(s, (p) => {
          const rest = p.marks.filter((m) => m.item_id !== mark.item_id || m.month !== mark.month)
          return { ...p, marks: mark.state ? [...rest, { ...mark, state: mark.state }] : rest }
        }),
      request: () => api.plan.mark(mark),
    })
  },

  linkPlan(link: PlanLink) {
    return run({
      optimistic: (s) => mapPlan(s, (p) => ({ ...p, links: [...p.links.filter((l) => l.transaction_id !== link.transaction_id), link] })),
      request: () => api.plan.link(link),
    })
  },

  // ── quadro ──
  createCard(input: CardInput) {
    const id = tmpId()
    return run<BoardCard>({
      optimistic: (s) =>
        mapBoards(s, (b) => ({
          ...b,
          columns: b.columns.map((col) =>
            col.id === input.column_id
              ? {
                  ...col,
                  cards: [
                    ...col.cards,
                    {
                      id,
                      column_id: col.id,
                      title: input.title,
                      notes: input.notes ?? null,
                      amount: input.amount ?? null,
                      due_date: input.due_date ?? null,
                      label: input.label ?? null,
                      goal_id: input.goal_id ?? null,
                      position: (col.cards.reduce((m, c) => Math.max(m, c.position), 0) || 0) + 1,
                      created_at: nowIso(),
                      updated_at: nowIso(),
                    },
                  ],
                }
              : col,
          ),
        })),
      request: () => api.boards.createCard(input),
      commit: (s, card) =>
        mapBoards(s, (b) => ({ ...b, columns: b.columns.map((col) => ({ ...col, cards: col.cards.map((c) => (c.id === id ? card : c)) })) })),
    })
  },

  // Mover cartão = updateCard com column_id e position novos.
  updateCard(id: string, patch: CardPatch) {
    return run<BoardCard>({
      optimistic: (s) =>
        mapBoards(s, (b) => {
          const found = b.columns.flatMap((c) => c.cards).find((c) => c.id === id)
          if (!found) return b
          const next: BoardCard = { ...found, ...patch, updated_at: nowIso() }
          return {
            ...b,
            columns: b.columns.map((col) => {
              const without = col.cards.filter((c) => c.id !== id)
              return col.id === next.column_id ? { ...col, cards: sortCards([...without, next]) } : { ...col, cards: without }
            }),
          }
        }),
      request: () => api.boards.updateCard(id, patch),
      commit: (s, card) =>
        mapBoards(s, (b) => ({
          ...b,
          columns: b.columns.map((col) => {
            const without = col.cards.filter((c) => c.id !== id)
            return col.id === card.column_id ? { ...col, cards: sortCards([...without, card]) } : { ...col, cards: without }
          }),
        })),
    })
  },

  deleteCard(id: string) {
    return run({
      optimistic: (s) => mapBoards(s, (b) => ({ ...b, columns: b.columns.map((col) => ({ ...col, cards: col.cards.filter((c) => c.id !== id) })) })),
      request: () => api.boards.removeCard(id),
    })
  },

  createColumn(boardId: string, name: string) {
    const id = tmpId()
    return run<BoardColumn>({
      optimistic: (s) =>
        mapBoards(s, (b) =>
          b.id === boardId ? { ...b, columns: [...b.columns, { id, board_id: boardId, name, position: b.columns.reduce((m, c) => Math.max(m, c.position), -1) + 1, cards: [] }] } : b,
        ),
      request: () => api.boards.createColumn(boardId, name),
      commit: (s, col) => mapBoards(s, (b) => ({ ...b, columns: b.columns.map((c) => (c.id === id ? { ...col, cards: col.cards ?? [] } : c)) })),
    })
  },

  updateColumn(id: string, patch: { name?: string; position?: number }) {
    return run({
      optimistic: (s) => mapBoards(s, (b) => ({ ...b, columns: b.columns.map((c) => (c.id === id ? { ...c, ...patch } : c)).sort((a, z) => a.position - z.position) })),
      request: () => api.boards.updateColumn(id, patch),
    })
  },

  deleteColumn(id: string) {
    return run({
      optimistic: (s) => mapBoards(s, (b) => ({ ...b, columns: b.columns.filter((c) => c.id !== id) })),
      request: () => api.boards.removeColumn(id),
    })
  },
}

export type SnapshotActions = typeof snapshotActions

// ───────────── hook ─────────────

const EMPTY_SET: Set<string> = new Set()
const EMPTY_ARRAY: never[] = []

export function useSnapshot() {
  const { data, error, isLoading, isValidating } = useSWR<Snapshot>(SNAPSHOT_KEY, api.snapshot.get, {
    keepPreviousData: true,
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    dedupingInterval: 2000,
  })

  const covered = useDiscreet()
  const derived = useMemo(() => (data ? derive(data, covered) : null), [data, covered])

  return {
    data,
    isLoading,
    isValidating,
    error: error as Error | undefined,
    ...snapshotActions,
    // seletores memorizados por snapshot
    recurrences: derived?.recurrences ?? (EMPTY_ARRAY as Recurrence[]),
    recurringIds: derived?.recurringIds ?? EMPTY_SET,
    history: derived?.history ?? (EMPTY_ARRAY as MonthPoint[]),
    capacity: derived?.capacity ?? 0,
    insights: derived?.insights ?? (EMPTY_ARRAY as Insight[]),
    today: derived?.today ?? todayBR(),
    historyFor: (months: number, endMonth?: string): MonthPoint[] => (derived ? derived.historyFor(months, endMonth) : (EMPTY_ARRAY as MonthPoint[])),
    insightsFor: (month: string): Insight[] => (derived ? derived.insightsFor(month) : (EMPTY_ARRAY as Insight[])),
    summary: (month: string): MonthSummary => (derived ? derived.summary(month) : monthSummary([], month)),
    upcoming: (days: number): UpcomingCharge[] => (derived ? derived.upcoming(days) : (EMPTY_ARRAY as UpcomingCharge[])),
    planMonth: derived?.planMonth ?? null,
    // só faz a conta quem usa
    get daily() {
      return derived?.daily ?? null
    },
    planInput: derived?.planInput ?? null,
    goalProgress: (goal: Goal): GoalProgress => (derived ? derived.goalProgress(goal) : goalProgress(goal, 0)),
  }
}
