// Chamadas à API do Poupi, tipadas. Erro do servidor ({ error }) vira ApiError com a mensagem em português.
// 401 manda para /entrar (a sessão venceu).
import { prettyBankText } from '@/lib/domain/bank-description'
import { NOTE_FORMAT } from '@/lib/domain/notes'
import type {
  ActivityEntry,
  BillNoticeSettings,
  Board,
  BoardCard,
  BoardColumn,
  Budget,
  Category,
  Debt,
  DebtInput,
  DebtPayment,
  PlanItem,
  PlanItemInput,
  PlanLink,
  PlanMark,
  Goal,
  GoalContribution,
  GoalInput,
  LastNote,
  NoteFolder,
  NotesList,
  NoteSummary,
  NoteSyncResult,
  PushDevice,
  PushInfo,
  RecurrenceOverride,
  Reminder,
  ReminderInput,
  Settings,
  Vault,
  Wallet,
  WalletInput,
  ShortcutInfo,
  WidgetInfo,
  Snapshot,
  SyncSummary,
  Transaction,
  TransactionInput,
  TransactionNature,
  TransactionPatch,
  TransactionType,
  CardLabel,
} from '@/types/finance'

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

function goToLogin() {
  if (typeof window === 'undefined') return
  if (window.location.pathname.startsWith('/entrar')) return
  const next = window.location.pathname + window.location.search
  window.location.href = `/entrar?next=${encodeURIComponent(next)}`
}

// sem resposta nesse tempo, a gravação desiste: presa, ela seguraria toda leitura nova da tela
const WRITE_TIMEOUT = 30_000
// a leitura dos bancos pode levar minutos (o servidor tem até 300 s)
const BANK_TIMEOUT = 310_000

async function request<T>(method: Method, url: string, body?: unknown, timeout = method === 'GET' ? 0 : WRITE_TIMEOUT): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: timeout ? AbortSignal.timeout(timeout) : undefined,
    })
  } catch (e) {
    if ((e as Error).name === 'TimeoutError') throw new ApiError('O servidor demorou a responder. Confira se ficou salvo antes de repetir.', 0)
    throw new ApiError('Sem conexão com o servidor. Confira a internet e tente de novo.', 0)
  }
  if (res.status === 401) {
    goToLogin()
    throw new ApiError('Sessão vencida. Entre de novo.', 401)
  }
  const data: unknown = await res.json().catch(() => undefined)
  if (!res.ok) {
    const msg = data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string' ? (data as { error: string }).error : null
    throw new ApiError(msg ?? 'Não foi possível concluir. Tente de novo.', res.status)
  }
  // resposta cortada no meio: não dá para saber o que veio
  if (data === undefined) throw new ApiError('A resposta chegou incompleta. Confira se ficou salvo antes de repetir.', 0)
  return data as T
}

const get = <T>(url: string) => request<T>('GET', url)
const post = <T>(url: string, body?: unknown, timeout?: number) => request<T>('POST', url, body ?? {}, timeout)
const patch = <T>(url: string, body: unknown) => request<T>('PATCH', url, body)
const put = <T>(url: string, body: unknown) => request<T>('PUT', url, body)
const del = <T = { ok: true }>(url: string) => request<T>('DELETE', url)

export interface GoalPatch {
  name?: string
  target?: number
  deadline?: string | null
  icon?: string
  archived?: boolean
}

export interface CardInput {
  column_id: string
  title: string
  notes?: string | null
  amount?: number | null
  due_date?: string | null
  label?: CardLabel | null
  goal_id?: string | null
}

export type CardPatch = Partial<Omit<BoardCard, 'id' | 'created_at' | 'updated_at'>>

export interface WalletCheckin {
  balance: number
  category?: string
  split?: { category: string; amount: number }[]
  received?: { amount: number; date: string }[]
  income?: { description: string; category: string }
}

export interface NoteSyncInput {
  by: string
  have: string
  update?: string
  place?: { pos: number }
  create?: { folder_id: string | null }
}

export const api = {
  snapshot: {
    // o texto de máquina do banco ("DEBITO AUTOMATICO VIVO FIBRA") vira texto de gente uma vez só, aqui
    get: async () => {
      const snap = await get<Snapshot>('/api/snapshot')
      for (const t of snap.transactions) if (t.source === 'pluggy') t.description = prettyBankText(t.description)
      return snap
    },
  },
  shortcut: {
    get: () => get<{ shortcut: ShortcutInfo | null }>('/api/shortcut'),
    create: (wallet_id: string) => post<{ code: string; shortcut: ShortcutInfo }>('/api/shortcut', { wallet_id }),
    remove: () => del('/api/shortcut'),
  },
  widget: {
    get: () => get<{ widget: WidgetInfo | null }>('/api/widget'),
    create: () => post<{ script: string; widget: WidgetInfo }>('/api/widget', {}),
    remove: () => del('/api/widget'),
  },
  rev: { get: () => get<{ rev: number; build?: string; note?: LastNote | null }>('/api/rev') },
  notes: {
    list: (q = '') => get<NotesList>(`/api/notes${q ? `?q=${encodeURIComponent(q)}` : ''}`),
    sync: (id: string, input: NoteSyncInput) => post<NoteSyncResult>(`/api/notes/${id}/sync`, { ...input, format: NOTE_FORMAT }),
    update: (id: string, p: { pinned?: boolean; folder_id?: string | null; deleted?: boolean }) => patch<NoteSummary>(`/api/notes/${id}`, p),
    // blank: limpeza da nota em branco; o servidor recusa se ela tiver texto
    remove: (id: string, blank = false) => del(`/api/notes/${id}${blank ? '?vazia=1' : ''}`),
    createFolder: (name: string) => post<NoteFolder>('/api/note-folders', { name }),
    renameFolder: (id: string, name: string) => patch<NoteFolder>(`/api/note-folders/${id}`, { name }),
    removeFolder: (id: string) => del(`/api/note-folders/${id}`),
  },
  reminders: {
    list: () => get<{ reminders: Reminder[] }>('/api/reminders').then((r) => r.reminders),
    create: (input: ReminderInput & { id: string }) => post<Reminder>('/api/reminders', input),
    update: (id: string, input: Omit<ReminderInput, 'note_id' | 'line'>) => put<Reminder>(`/api/reminders/${id}`, input),
    remove: (id: string) => del(`/api/reminders/${id}`),
    // `seen`: a hora que a tela mostra; concluir de novo o que já foi concluído não pula o próximo
    finish: (id: string, seen: string | null) => post<Reminder>(`/api/reminders/${id}/done${seen ? `?visto=${encodeURIComponent(seen)}` : ''}`),
    reopen: (id: string) => del<Reminder>(`/api/reminders/${id}/done`),
    snooze: (id: string, until: string) => post<Reminder>(`/api/reminders/${id}/snooze`, { until }),
  },
  push: {
    get: () => get<PushInfo>('/api/push'),
    save: (input: { endpoint: string; keys: { p256dh: string; auth: string }; old?: string }) => post<PushDevice>('/api/push', input),
    remove: (endpoint: string) => request<{ ok: true }>('DELETE', '/api/push', { endpoint }),
    removeDevice: (id: string) => del(`/api/push/${id}`),
    test: () => post<{ sent: number; failed: number }>('/api/push/test'),
    bills: (input: BillNoticeSettings) => request<BillNoticeSettings>('PUT', '/api/push/bills', input),
  },
  activity: {
    list: (opts: { limit?: number; before?: string; page?: number; q?: string; from?: string | null; to?: string | null; entities?: string[] } = {}) => {
      const q = new URLSearchParams()
      if (opts.limit) q.set('limit', String(opts.limit))
      if (opts.before) q.set('before', opts.before)
      if (opts.page) q.set('page', String(opts.page))
      if (opts.q?.trim()) q.set('q', opts.q.trim())
      if (opts.from) q.set('from', opts.from)
      if (opts.to) q.set('to', opts.to)
      if (opts.entities?.length) q.set('entities', opts.entities.join(','))
      const qs = q.toString()
      return get<{ entries: ActivityEntry[]; total: number }>(`/api/activity${qs ? `?${qs}` : ''}`)
    },
  },
  gate: {
    login: (password: string) => post<{ ok: true }>('/api/gate', { password }),
    logout: (all = false) => post<{ ok: true }>(`/api/gate/logout${all ? '?all=1' : ''}`),
  },
  transactions: {
    create: (input: TransactionInput) => post<Transaction>('/api/transactions', input),
    update: (id: string, p: TransactionPatch) => patch<Transaction>(`/api/transactions/${id}`, p),
    remove: (id: string) => del(`/api/transactions/${id}`),
    categorize: (id: string, input: { category?: string; nature?: TransactionNature; apply_to_similar: boolean }) =>
      post<{ updated: number }>(`/api/transactions/${id}/categorize`, input),
  },
  categories: {
    create: (input: { name: string; type: TransactionType; icon?: string }) => post<Category>('/api/categories', input),
    update: (id: string, p: { name?: string; icon?: string }) => patch<Category>(`/api/categories/${id}`, p),
    remove: (id: string) => del(`/api/categories/${id}`),
  },
  budgets: {
    set: (category: string, limit: number) => put<Budget>('/api/budgets', { category, limit }),
  },
  settings: {
    save: (s: Settings) => put<Settings>('/api/settings', s),
  },
  vault: {
    close: (closed: boolean) => put<Vault>('/api/vault', { closed }),
    mark: (transaction_id: string, meant: boolean) => put<Vault>('/api/vault', { transaction_id, meant }),
  },
  recurrences: {
    set: (input: { key: string; decision: 'sim' | 'nao' | null; label?: string | null }) =>
      put<RecurrenceOverride | { key: string; decision: null; label: null }>('/api/recurrences', input),
  },
  goals: {
    create: (input: GoalInput) => post<Goal>('/api/goals', input),
    update: (id: string, p: GoalPatch) => patch<Goal>(`/api/goals/${id}`, p),
    remove: (id: string) => del(`/api/goals/${id}`),
    addContribution: (id: string, input: { amount: number; date?: string; note?: string | null }) =>
      post<GoalContribution>(`/api/goals/${id}/contributions`, input),
    removeContribution: (id: string, cid: string) => del(`/api/goals/${id}/contributions/${cid}`),
  },
  debts: {
    create: (input: DebtInput) => post<Debt>('/api/debts', input),
    update: (id: string, p: Partial<DebtInput>) => patch<Debt>(`/api/debts/${id}`, p),
    remove: (id: string) => del(`/api/debts/${id}`),
    addPayment: (id: string, input: { amount: number; date?: string; note?: string | null }) => post<DebtPayment>(`/api/debts/${id}/payments`, input),
    removePayment: (id: string, pid: string) => del(`/api/debts/${id}/payments/${pid}`),
  },
  plan: {
    createItem: (input: PlanItemInput) => post<PlanItem>('/api/plan/items', input),
    updateItem: (id: string, p: Partial<PlanItemInput>) => patch<PlanItem>(`/api/plan/items/${id}`, p),
    removeItem: (id: string) => del(`/api/plan/items/${id}`),
    mark: (m: Omit<PlanMark, 'state'> & { state: PlanMark['state'] | null }) => put<{ ok: true }>('/api/plan/marks', m),
    link: (l: PlanLink) => put<{ ok: true }>('/api/plan/links', l),
  },
  boards: {
    create: (name: string) => post<Board>('/api/boards', { name }),
    update: (id: string, p: { name?: string; position?: number }) => patch<Board>(`/api/boards/${id}`, p),
    remove: (id: string) => del(`/api/boards/${id}`),
    createColumn: (boardId: string, name: string) => post<BoardColumn>(`/api/boards/${boardId}/columns`, { name }),
    updateColumn: (id: string, p: { name?: string; position?: number }) => patch<BoardColumn>(`/api/board-columns/${id}`, p),
    removeColumn: (id: string) => del(`/api/board-columns/${id}`),
    createCard: (input: CardInput) => post<BoardCard>('/api/board-cards', input),
    updateCard: (id: string, p: CardPatch) => patch<BoardCard>(`/api/board-cards/${id}`, p),
    removeCard: (id: string) => del(`/api/board-cards/${id}`),
  },
  wallets: {
    create: (input: WalletInput) => post<Wallet>('/api/wallets', input),
    update: (id: string, p: { name?: string; balance?: number }) => patch<Wallet>(`/api/wallets/${id}`, p),
    remove: (id: string) => del(`/api/wallets/${id}`),
    checkin: (id: string, input: WalletCheckin) => post<{ wallet: Wallet; transactions: Transaction[] }>(`/api/wallets/${id}/checkin`, input),
  },
  openFinance: {
    connectToken: (itemId?: string) => post<{ accessToken: string }>('/api/open-finance/connect-token', itemId ? { itemId } : {}),
    registerItem: (itemId: string, name: string) => post<SyncSummary>('/api/open-finance/items', { itemId, name }, BANK_TIMEOUT),
    removeItem: (itemId: string, purge = false) => del(`/api/open-finance/items/${encodeURIComponent(itemId)}${purge ? '?purge=1' : ''}`),
    sync: (opts: { force?: boolean; refresh?: boolean } = {}) => post<SyncSummary>('/api/open-finance/sync', opts, BANK_TIMEOUT),
  },
}
