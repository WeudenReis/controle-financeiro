// Contrato de dados do Poupi (v2). É a fonte única dos formatos que trafegam
// entre o banco, a API (/api/*) e as telas. Valores em dinheiro aqui são em
// REAIS (number, sempre positivo, 2 casas); no banco ficam em centavos (inteiro).
// Datas de lançamento são sempre 'YYYY-MM-DD' no fuso de Brasília.

export type TransactionType = 'receita' | 'despesa'
export type TransactionStatus = 'pago' | 'pendente' | 'agendado'
export type TransactionSource = 'manual' | 'pluggy'
export type AccountType = 'BANK' | 'CREDIT'

// Natureza do lançamento. Só 'comum' entra na conta de "quanto recebi" e
// "quanto gastei". As outras existem para não contar dinheiro duas vezes:
// - transferencia: dinheiro indo de uma conta minha para outra conta minha
// - fatura: pagamento da fatura do cartão (as compras do cartão já são os gastos)
// - investimento: aplicação ou resgate (é guardar, não é gastar nem ganhar)
// - estorno: devolução de uma compra (abate do total gasto, não é renda)
// - ignorada: o dono mandou não contar
export type TransactionNature =
  | 'comum'
  | 'transferencia'
  | 'fatura'
  | 'investimento'
  | 'estorno'
  | 'ignorada'

export interface Transaction {
  id: string
  description: string
  amount: number
  type: TransactionType
  category: string
  date: string
  status: TransactionStatus
  nature: TransactionNature
  source: TransactionSource
  notes: string | null
  // Nome do estabelecimento quando o banco informa (ajuda a agrupar recorrentes)
  merchant: string | null
  account_id: string | null
  external_id: string | null
  // Compra parcelada no cartão: parcela atual e total (ex.: 3 de 10)
  installment_number: number | null
  installment_total: number | null
  // true = o dono escolheu a categoria/natureza na mão; a sincronização não mexe mais
  category_locked: boolean
  nature_locked: boolean
  // Marcado pelo dono ao lançar na mão ("repete todo mês")
  is_recurring: boolean
  created_at: string
  updated_at: string
}

// Dados para criar um lançamento manual (gasto ou ganho extra)
export interface TransactionInput {
  description: string
  amount: number
  type: TransactionType
  category: string
  date: string
  status?: TransactionStatus
  notes?: string | null
  is_recurring?: boolean
}

// Campos que podem ser alterados depois
export type TransactionPatch = Partial<
  Pick<
    Transaction,
    'description' | 'amount' | 'type' | 'category' | 'date' | 'status' | 'notes' | 'nature' | 'is_recurring'
  >
>

export interface Account {
  id: string
  item_id: string
  external_id: string
  // Nome do banco para exibir (ex.: "Nubank"), vindo do banco conectado
  bank_name: string
  name: string
  type: AccountType
  subtype: string | null
  number: string | null
  // BANK: saldo disponível. CREDIT: valor da fatura em aberto (dívida).
  balance: number
  credit_limit: number | null
  updated_at: string
}

export type BankStatus = 'ok' | 'reconnect' | 'error'

export interface BankItem {
  item_id: string
  name: string
  connector_name: string | null
  status: BankStatus
  last_sync_at: string | null
  last_error: string | null
  created_at: string
}

export interface Category {
  id: string
  name: string
  type: TransactionType
  icon: string
  is_default: boolean
}

// Regra criada quando o dono troca a categoria e pede "aplicar aos parecidos".
// key = descrição normalizada (ver src/lib/domain/normalize.ts).
export interface CategoryRule {
  id: string
  key: string
  type: TransactionType
  category: string | null
  nature: TransactionNature | null
  created_at: string
}

// Decisão do dono sobre um grupo de lançamentos: é recorrente ou não é.
export interface RecurrenceOverride {
  key: string
  decision: 'sim' | 'nao'
  label: string | null
}

export interface GoalContribution {
  id: string
  goal_id: string
  // Positivo = guardou; negativo = retirou
  amount: number
  date: string
  note: string | null
}

export interface Goal {
  id: string
  name: string
  target: number
  deadline: string | null
  icon: string
  created_at: string
  archived_at: string | null
  contributions: GoalContribution[]
}

export interface GoalInput {
  name: string
  target: number
  deadline?: string | null
  icon?: string
}

export interface Budget {
  category: string
  limit: number
}

export interface Settings {
  full_name: string
  monthly_income: number
}

// Tudo o que as telas precisam, em uma chamada só (GET /api/snapshot)
export interface Snapshot {
  transactions: Transaction[]
  accounts: Account[]
  banks: BankItem[]
  categories: Category[]
  rules: CategoryRule[]
  recurrence_overrides: RecurrenceOverride[]
  goals: Goal[]
  budgets: Budget[]
  settings: Settings
  last_sync_at: string | null
  pluggy_configured: boolean
  server_time: string
}

export interface SyncSummary {
  skipped: boolean
  imported: number
  updated: number
  removed: number
  reconciled: number
  reconnect: string[]
  errors: string[]
  finished_at: string
}
