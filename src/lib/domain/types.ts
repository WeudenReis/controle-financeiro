// Tipos de retorno das funções de domínio. Dinheiro sempre em REAIS (2 casas).
import type { Transaction, TransactionNature, TransactionType } from '@/types/finance'

export interface CategoryTotal {
  name: string
  amount: number
  // % do gasto do mês (1 casa)
  pct: number
  count: number
  // média dos até 3 meses anteriores com movimento; null se não há histórico
  average3m: number | null
  // variação contra essa média em %; null sem histórico
  deltaPct: number | null
}

export interface ExcludedBucket {
  nature: Exclude<TransactionNature, 'comum' | 'estorno'>
  total: number
  count: number
}

export interface MonthSummary {
  month: string
  income: number
  expenses: number
  // dinheiro que entrou e saiu de verdade (contas, carteiras, em mãos): compra no cartão só sai quando a fatura é paga
  received: number
  paid: number
  // fatura de cartão paga no mês; está em paid, mas não em expenses (a compra já contou no mês dela)
  invoicePaid: number
  // Pix que veio de / foi para uma conta sua que o Poupi não vê; já estão em received e paid
  ownIn: number
  ownOut: number
  // received - paid: precisa bater com o que mudou no saldo
  leftover: number
  // % do recebido que sobrou; null sem recebimento
  savingsRate: number | null
  incomeRecurring: number
  incomeExtra: number
  expensesFixed: number
  expensesInstallments: number
  expensesVariable: number
  byCategory: CategoryTotal[]
  incomeByCategory: { name: string; amount: number; pct: number; count: number }[]
  topExpenses: Transaction[]
  dailyAverage: number
  // lançamentos que contaram (natureza comum)
  transactionsCount: number
  // o que NÃO entrou na conta, por natureza (transferência, fatura, investimento, ignorada)
  excluded: ExcludedBucket[]
  // total de estornos que abateram do gasto
  refunds: number
  // despesas agendadas do mês (a pagar); não entram em expenses
  scheduled: { amount: number; count: number }
}

export interface MonthPoint {
  month: string
  income: number
  expenses: number
  received: number
  paid: number
  leftover: number
}

export type RecurrenceKind = 'fixo' | 'variavel' | 'parcelado'
export type RecurrenceFrequency = 'semanal' | 'mensal' | 'anual'

export interface Recurrence {
  key: string
  label: string
  type: TransactionType
  kind: RecurrenceKind
  frequency: RecurrenceFrequency
  amount: number
  averageAmount: number
  monthlyAmount: number
  dayOfMonth: number | null
  occurrences: number
  firstDate: string
  lastDate: string
  nextDate: string | null
  status: 'ativa' | 'encerrada'
  source: 'detectada' | 'confirmada'
  priceChangePct: number | null
  category: string
  transactionIds: string[]
  // só parcelado (null nos demais)
  installmentNumber: number | null
  installmentTotal: number | null
  remainingInstallments: number | null
  remainingAmount: number | null
  endMonth: string | null
}

export interface UpcomingCharge {
  key: string
  label: string
  date: string
  amount: number
  type: TransactionType
}

export interface GoalProgress {
  saved: number
  remaining: number
  pct: number
  done: boolean
  monthsToDeadline: number | null
  requiredPerMonth: number | null
  // mês previsto 'YYYY-MM' no ritmo da sobra média; null sem sobra
  projectedDate: string | null
  onTrack: boolean | null
  averageContribution: number
  overdue: boolean
}

export interface GoalPlanItem extends GoalProgress {
  id: string
  name: string
}

export interface GoalsPlan {
  totalRequiredPerMonth: number
  capacity: number
  gap: number
  feasible: boolean
  items: GoalPlanItem[]
}

export interface Insight {
  id: string
  tone: 'bom' | 'atencao' | 'neutro'
  title: string
  text: string
  amount?: number
}
