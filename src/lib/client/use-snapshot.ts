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
  Goal,
  GoalContribution,
  GoalInput,
  Settings,
  Snapshot,
  Transaction,
  TransactionInput,
  TransactionNature,
  TransactionPatch,
  TransactionType,
} from '@/types/finance'
import { monthKey, todayBR } from '@/lib/domain/dates'
import { buildInsights } from '@/lib/domain/insights'
import { goalProgress } from '@/lib/domain/goals'
import { detectRecurrences, recurringTransactionIds, upcoming as upcomingOf } from '@/lib/domain/recurrence'
import { monthHistory, monthSummary, savingsCapacity } from '@/lib/domain/summary'
import type { GoalProgress, Insight, MonthPoint, MonthSummary, Recurrence, UpcomingCharge } from '@/lib/domain/types'
import { toast } from '@/components/ui/toast'
import { api, ApiError, type CardInput, type CardPatch, type GoalPatch } from './api'

export const SNAPSHOT_KEY = '/api/snapshot'

// ───────────── contas derivadas, uma vez por snapshot ─────────────

interface Derived {
  today: string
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
}

const derivedCache = new WeakMap<Snapshot, Derived>()

function derive(snap: Snapshot): Derived {
  const today = todayBR()
  const hit = derivedCache.get(snap)
  if (hit && hit.today === today) return hit

  const txs = snap.transactions
  const recurrences = detectRecurrences(txs, snap.recurrence_overrides, today)
  const recurringIds = recurringTransactionIds(recurrences)
  const month = monthKey(today)
  const capacity = savingsCapacity(txs, today)
  const summaries = new Map<string, MonthSummary>()
  const upcomings = new Map<number, UpcomingCharge[]>()
  const progress = new Map<string, GoalProgress>()
  const histories = new Map<string, MonthPoint[]>()
  const monthInsights = new Map<string, Insight[]>()

  const d: Derived = {
    today,
    month,
    recurrences,
    recurringIds,
    history: monthHistory(txs, month, 6),
    capacity,
    insights: buildInsights({ txs, recurrences, goals: snap.goals, month, today }),
    historyFor(months, endMonth = month) {
      const k = `${endMonth}|${months}`
      let h = histories.get(k)
      if (!h) {
        h = monthHistory(txs, endMonth, months)
        histories.set(k, h)
      }
      return h
    },
    insightsFor(m) {
      let i = monthInsights.get(m)
      if (!i) {
        i = buildInsights({ txs, recurrences, goals: snap.goals, month: m, today })
        monthInsights.set(m, i)
      }
      return i
    },
    summary(m) {
      let s = summaries.get(m)
      if (!s) {
        s = monthSummary(txs, m, recurringIds, today)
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
const nowIso = () => new Date().toISOString()

const mapTx = (s: Snapshot, id: string, f: (t: Transaction) => Transaction): Snapshot => ({
  ...s,
  transactions: s.transactions.map((t) => (t.id === id ? f(t) : t)),
})

const mapBoards = (s: Snapshot, f: (b: Board) => Board): Snapshot => ({ ...s, boards: s.boards.map(f) })

function sortCards(cards: BoardCard[]): BoardCard[] {
  return [...cards].sort((a, b) => a.position - b.position)
}

// ───────────── ações (estáveis: não dependem de render) ─────────────

export const snapshotActions = {
  addTransaction(input: TransactionInput) {
    const id = tmpId()
    return run<Transaction>({
      optimistic: (s) => ({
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
            account_id: null,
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
      commit: (s, tx) => ({ ...s, transactions: [tx, ...s.transactions.filter((t) => t.id !== id)] }),
    })
  },

  updateTransaction(id: string, patch: TransactionPatch) {
    return run<Transaction>({
      optimistic: (s) =>
        mapTx(s, id, (t) => ({
          ...t,
          ...patch,
          category_locked: patch.category !== undefined ? true : t.category_locked,
          nature_locked: patch.nature !== undefined ? true : t.nature_locked,
          updated_at: nowIso(),
        })),
      request: () => api.transactions.update(id, patch),
      commit: (s, tx) => mapTx(s, id, () => tx),
    })
  },

  deleteTransaction(id: string) {
    return run({
      optimistic: (s) => ({ ...s, transactions: s.transactions.filter((t) => t.id !== id) }),
      request: () => api.transactions.remove(id),
    })
  },

  // Troca categoria e/ou natureza; com apply_to_similar o servidor aplica aos parecidos e o snapshot recarrega.
  categorize(id: string, input: { category?: string; nature?: TransactionNature; apply_to_similar: boolean }) {
    return run({
      optimistic: (s) =>
        mapTx(s, id, (t) => ({
          ...t,
          category: input.category ?? t.category,
          nature: input.nature ?? t.nature,
          category_locked: input.category !== undefined ? true : t.category_locked,
          nature_locked: input.nature !== undefined ? true : t.nature_locked,
        })),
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

  const derived = useMemo(() => (data ? derive(data) : null), [data])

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
    goalProgress: (goal: Goal): GoalProgress => (derived ? derived.goalProgress(goal) : goalProgress(goal, 0)),
  }
}

// Soma dos saldos das contas correntes (não conta cartão: lá o saldo é dívida da fatura)
export function bankBalance(accounts: Account[]): number {
  return accounts.filter((a) => a.type === 'BANK').reduce((s, a) => s + a.balance, 0)
}
