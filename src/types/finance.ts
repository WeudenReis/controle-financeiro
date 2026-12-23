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
  // Carteira fora do banco (ex.: Caju) de onde saiu ou onde entrou; null = nenhuma
  wallet_id: string | null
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
  wallet_id?: string | null
  // conta do banco onde entrou ou saiu; conta no saldo até o banco trazer o lançamento
  account_id?: string | null
}

// Campos que podem ser alterados depois
export type TransactionPatch = Partial<
  Pick<
    Transaction,
    'description' | 'amount' | 'type' | 'category' | 'date' | 'status' | 'notes' | 'nature' | 'is_recurring' | 'wallet_id' | 'account_id'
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

// Carteira que nenhum banco conecta (cartão Caju, dinheiro em mão). O saldo é calculado:
// saldo inicial + entradas - saídas registradas nela.
export interface Wallet {
  id: string
  name: string
  balance: number
  created_at: string
}

export interface WalletInput {
  name: string
  // saldo de agora; o app ajusta o saldo inicial para bater
  balance: number
}

// Atalho do iPhone que registra as compras por aproximação numa carteira
export interface ShortcutInfo {
  wallet_id: string
  created_at: string
  // último contato do Atalho (teste ou compra); null = ainda não falou com o app
  seen_at: string | null
  last: { at: string; place: string; amount: number } | null
}

// Widget do iPhone (app Scriptable): o código só serve para baixar o desenho dele
export interface WidgetInfo {
  created_at: string
  // última vez que o iPhone buscou o widget; null = ainda não buscou
  seen_at: string | null
}

export type BankStatus = 'ok' | 'reconnect' | 'error'

export interface BankItem {
  item_id: string
  name: string
  connector_name: string | null
  status: BankStatus
  last_sync_at: string | null
  // última vez que a Pluggy leu o banco e quando vai ler de novo (null = ainda não se sabe)
  read_at: string | null
  next_read_at: string | null
  last_error: string | null
  // Dinheiro guardado neste banco (caixinhas, RDB, CDB), com o rendimento. null = o banco não informa.
  invested: number | null
  created_at: string
}

export interface Category {
  id: string
  name: string
  type: TransactionType
  // Nome do ícone do Phosphor em PascalCase (ex.: 'ForkKnife'). Nunca emoji.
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
  // Nome do ícone do Phosphor em PascalCase (ex.: 'Car', 'Buildings'). Nunca emoji.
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

export interface DebtPayment {
  id: string
  debt_id: string
  amount: number
  date: string
  note: string | null
  // lançamento do banco que é este pagamento; null = anotado na mão
  transaction_id: string | null
  // criado pelo plano do mês a partir do extrato
  auto?: boolean
  // mês do plano que ele quitou, quando não é o da data
  month?: string | null
}

// O que devo a alguém. O que falta é sempre total - pagamentos.
export interface Debt {
  id: string
  name: string
  total: number
  // quanto combinei de pagar por mês; null = sem combinado
  monthly: number | null
  note: string | null
  created_at: string
  payments: DebtPayment[]
}

export interface DebtInput {
  name: string
  total: number
  monthly?: number | null
  note?: string | null
}

// ── Plano do mês: o que entra e o que sai em cada recebimento ──
export type PlanMoment = 'salario' | 'comissao'
// entrada = o dinheiro que chega; conta = o que preciso pagar; reserva = separado para o dia a dia
export type PlanKind = 'entrada' | 'conta' | 'reserva'

export interface PlanItem {
  id: string
  kind: PlanKind
  name: string
  amount: number
  moment: PlanMoment
  // quem recebe (ou manda) no extrato, já normalizado (ver src/lib/domain/normalize.ts)
  match: string[]
  // valor que aparece no banco, quando não é o meu (conta dividida); null = o próprio valor
  match_amount: number | null
  // o valor muda todo mês: o primeiro pagamento já completa
  varies: boolean
  // primeiro e último mês ('YYYY-MM'); sem último = continua
  from_month: string
  until_month: string | null
  debt_id: string | null
}

export interface PlanItemInput {
  kind: PlanKind
  name: string
  amount: number
  moment: PlanMoment
  match?: string[]
  match_amount?: number | null
  varies?: boolean
  from_month?: string
  until_month?: string | null
  debt_id?: string | null
}

// Escolha do dono sobre um lançamento: é desta conta do plano, neste mês. item_id null = não é de nenhuma.
export interface PlanLink {
  transaction_id: string
  item_id: string | null
  month: string | null
}

// Marcação na mão de um mês. pago sem valor = o que já chegou basta.
export interface PlanMark {
  item_id: string
  month: string
  state: 'pago' | 'pulado'
  amount: number | null
  date: string | null
}

export interface Plan {
  items: PlanItem[]
  links: PlanLink[]
  marks: PlanMark[]
}

export interface Budget {
  category: string
  limit: number
}

export interface Settings {
  full_name: string
  monthly_income: number
}

// Cofre: o compromisso de não tirar da caixinha. `since` = dia em que ele fechou (null = aberto);
// `ok` = retiradas que já eram para acontecer (id do lançamento).
export interface Vault {
  since: string | null
  ok: string[]
}

// ── Quadro (kanban) ──
export type CardLabel = 'verde' | 'ambar' | 'vermelho' | 'azul' | 'cinza'

export interface BoardCard {
  id: string
  column_id: string
  title: string
  notes: string | null
  // Valor opcional ligado ao cartão (ex.: quanto custa o que está sendo planejado)
  amount: number | null
  due_date: string | null
  label: CardLabel | null
  goal_id: string | null
  // Ordem dentro da coluna (número fracionário: mover não renumera os vizinhos)
  position: number
  created_at: string
  updated_at: string
}

export interface BoardColumn {
  id: string
  board_id: string
  name: string
  position: number
  cards: BoardCard[]
}

export interface Board {
  id: string
  name: string
  position: number
  columns: BoardColumn[]
}

// ── Registro de atividade: tudo o que muda fica anotado ──
export type ActivityEntity =
  | 'transaction'
  | 'category'
  | 'rule'
  | 'recurrence'
  | 'goal'
  | 'debt'
  | 'plan'
  | 'budget'
  | 'settings'
  | 'bank'
  | 'wallet'
  | 'sync'
  | 'session'
  | 'board'
  | 'card'
  | 'note'
  | 'reminder'

export interface ActivityEntry {
  id: string
  at: string
  // Verbo curto: 'criou', 'alterou', 'apagou', 'importou', 'entrou', 'moveu'...
  action: string
  entity: ActivityEntity
  entity_id: string | null
  // Frase pronta para a tela (ex.: "Gasto de R$ 42,90 em Mercado")
  summary: string
  // De onde veio (ex.: "iPhone", "Linux", "Importação automática")
  device: string | null
}

// Como o navegador recebe avisos de mudança na hora.
// null = usar o canal local (/api/events, SSE). Preenchido = Supabase Realtime.
export interface RealtimeConfig {
  url: string
  key: string
  channel: string
}

// Tudo o que as telas precisam, em uma chamada só (GET /api/snapshot)
export interface Snapshot {
  transactions: Transaction[]
  accounts: Account[]
  wallets: Wallet[]
  banks: BankItem[]
  categories: Category[]
  rules: CategoryRule[]
  recurrence_overrides: RecurrenceOverride[]
  goals: Goal[]
  debts: Debt[]
  plan: Plan
  budgets: Budget[]
  settings: Settings
  vault: Vault
  boards: Board[]
  last_sync_at: string | null
  pluggy_configured: boolean
  // Número que sobe a cada mudança gravada; as telas comparam para saber se precisam recarregar
  rev: number
  realtime: RealtimeConfig | null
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

// ── Notas ──
// Posição do cursor dentro da nota, para outro aparelho abrir no mesmo lugar
export interface NotePlace {
  pos: number
  at: string
  // aparelho (código sorteado no navegador, sem dado pessoal)
  by: string
}

export interface NoteFolder {
  id: string
  name: string
}

export interface NoteSummary {
  id: string
  folder_id: string | null
  title: string
  preview: string
  // começo do texto, com as quebras de linha (miniatura da galeria)
  excerpt: string
  // etiquetas escritas no texto, sem o #
  tags: string[]
  pinned: boolean
  edited_at: string
  created_at: string
  deleted_at: string | null
}

export interface NotesList {
  notes: NoteSummary[]
  folders: NoteFolder[]
}

export interface NoteSyncResult {
  // o que falta neste aparelho (base64 do Yjs)
  update: string
  // o que o servidor tem agora (vetor de estado): o próximo envio leva só a diferença
  have: string
  version: number
  place: NotePlace | null
}

// A última nota escrita, para continuar em outro aparelho
export interface LastNote {
  id: string
  at: string
  by: string | null
}

// ── Lembretes ──
export type RepeatUnit = 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year'

export interface ReminderRule {
  // primeiro aviso (ISO)
  at: string
  // de quanto em quanto tempo; null = uma vez só
  every: number | null
  unit: RepeatUnit | null
  // só com unit 'week': 0 = domingo
  weekdays: number[]
  // só com minutos e horas: avisa apenas entre estes horários ('HH:MM')
  from: string | null
  to: string | null
  // último dia da repetição ('YYYY-MM-DD')
  until: string | null
}

export interface ReminderInput extends ReminderRule {
  text: string
  note_id: string | null
  // preso a uma linha da nota (o texto dela é o do lembrete); false = a nota inteira, ou sem nota
  line: boolean
  // toca de minuto em minuto até parar
  alarm: boolean
  // avisa de novo a cada tantos minutos até concluir
  insist: number | null
}

export interface Reminder extends ReminderInput {
  id: string
  // próximo da repetição; null = não há mais
  next_at: string | null
  // tocou e espera ser concluído
  due_at: string | null
  // próximo aviso de verdade (repetição, insistência ou adiado)
  ring_at: string | null
  done_at: string | null
  // quantas vezes já chamou desde que a hora chegou
  rings: number
  // parado pela nota: o item foi marcado, ou a linha (ou a nota) foi apagada
  hold: 'done' | 'gone' | null
  note_title: string | null
}

export interface PushDevice {
  id: string
  name: string
  created_at: string
  // último aviso que chegou ao serviço de notificação
  sent_at: string | null
  error: string | null
}

// Avisos das contas do plano, uma vez por dia
export interface BillNoticeSettings {
  on: boolean
  // HH:MM
  time: string
}

export interface PushInfo {
  // chave pública para o navegador assinar os avisos
  key: string
  devices: PushDevice[]
  bills: BillNoticeSettings
}
